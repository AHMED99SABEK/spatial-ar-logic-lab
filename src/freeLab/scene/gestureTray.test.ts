import { beforeEach, describe, expect, it } from "vitest";
import { validatePlacement } from "../contracts/placement";
import { FREE_LAB_COMPONENT_TYPES, FREE_LAB_MAX_COMPONENTS } from "../contracts/ports";
import type { FreeLabComponent, FreeLabComponentType } from "../contracts/types";
import { useFreeLabStore } from "../state";
import { handFrameToViewport } from "../../scene/handViewport";
import { IDLE, stepGesture, type GestureEffect, type GestureState } from "./gestureMachine";
import {
  TRAY_CLOSED,
  TRAY_HOVER_GRACE_MS,
  TRAY_IDLE_CLOSE_MS,
  TRAY_LOST_CLOSE_MS,
  TRAY_OPEN_DWELL_MS,
  expireTray,
  onTrayHandle,
  stepTray,
  trayCellAt,
  trayLayout,
  type TrayHand,
  type TrayLayout,
  type TrayState,
  type TrayStep,
} from "./gestureTray";

/** Scene boxes measured from the app: phone portrait, phone landscape, desktop. */
const SIZES = { portrait: [390, 353], landscape: [492, 333], desktop: [928, 658] } as const;
const L = trayLayout(...SIZES.desktop);

const center = (layout: TrayLayout, type: FreeLabComponentType) => {
  const r = layout.cells.find((c) => c.type === type)!.rect;
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
};
const handleCenter = (layout: TrayLayout) => ({ x: layout.handle.x + layout.handle.w / 2, y: layout.handle.y + layout.handle.h / 2 });
const BOARD_SPOT = { x: 600, y: 400 };

const open = (p: { x: number; y: number }): TrayHand => ({ ...p, grab: false, point: null });
const pointing = (p: { x: number; y: number }): TrayHand => ({ ...p, grab: false, point: p });
const pinch = (p: { x: number; y: number }): TrayHand => ({ ...p, grab: true, point: null });

/** Feed timed hand frames (null = lost) and collect every step. */
class Driver {
  state: TrayState = TRAY_CLOSED;
  now = 1000;
  steps: TrayStep[] = [];
  constructor(public layout: TrayLayout = L, public full = false, public enabled = true) {}
  feed(hand: TrayHand | null, dt = 33): TrayStep {
    this.now += dt;
    const step = stepTray(this.state, { now: this.now, hand, layout: this.layout, enabled: this.enabled, full: this.full });
    this.state = step.state;
    this.steps.push(step);
    return step;
  }
  hold(hand: TrayHand | null, ms: number, dt = 33): TrayStep {
    let last = this.feed(hand, dt);
    for (let t = dt; t < ms; t += dt) last = this.feed(hand, dt);
    return last;
  }
  adds(): FreeLabComponentType[] {
    return this.steps.flatMap((s) => (s.add ? [s.add] : []));
  }
  /** Open by pointing at the handle for the full dwell. */
  openByPoint(): void {
    this.hold(pointing(handleCenter(this.layout)), TRAY_OPEN_DWELL_MS + 70);
    expect(this.state.open).toBe(true);
    this.feed(open(BOARD_SPOT)); // point away (re-arms the handle dwell)
  }
}

describe("parts tray layout", () => {
  for (const [name, [w, h]] of Object.entries(SIZES)) {
    it(`fits all nine parts compactly in the ${name} scene (${w}×${h})`, () => {
      const layout = trayLayout(w, h);
      expect(layout.cells.map((c) => c.type)).toEqual([...FREE_LAB_COMPONENT_TYPES]);
      expect(layout.cells).toHaveLength(9);
      const within = (r: { x: number; y: number; w: number; h: number }) =>
        r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
      expect(within(layout.handle)).toBe(true);
      expect(within(layout.panel)).toBe(true);
      for (const c of layout.cells) {
        expect(c.rect.w).toBeGreaterThanOrEqual(44); // touch-target size
        expect(c.rect.x).toBeGreaterThanOrEqual(layout.panel.x);
        expect(c.rect.x + c.rect.w).toBeLessThanOrEqual(layout.panel.x + layout.panel.w);
        expect(c.rect.y + c.rect.h).toBeLessThanOrEqual(layout.panel.y + layout.panel.h);
      }
      // Small enough not to hide the circuit: under a third of the scene.
      expect((layout.panel.w * (layout.panel.h + layout.handle.h)) / (w * h)).toBeLessThan(1 / 3);
    });
  }

  it("hit-tests each part at its centre and leaves no dead zones between cells", () => {
    for (const type of FREE_LAB_COMPONENT_TYPES) expect(trayCellAt(L, center(L, type))).toBe(type);
    const a = L.cells[0].rect;
    const b = L.cells[1].rect;
    expect(trayCellAt(L, { x: (a.x + a.w + b.x) / 2, y: a.y + a.h / 2 })).not.toBeNull();
    expect(trayCellAt(L, BOARD_SPOT)).toBeNull();
    expect(trayCellAt(L, null)).toBeNull();
    expect(onTrayHandle(L, handleCenter(L))).toBe(true);
    expect(onTrayHandle(L, BOARD_SPOT)).toBe(false);
  });

  it("uses the same mirrored / unmirrored video mapping as the hand pointer", () => {
    const [w, h] = SIZES.desktop;
    const plain = { mirrored: false, videoWidth: 640, videoHeight: 480, viewportWidth: w, viewportHeight: h };
    const mirror = { ...plain, mirrored: true };
    const target = center(L, "XOR");
    // Invert object-cover for the unmirrored camera: the raw video point
    // whose pointer lands on the XOR cell.
    const scale = Math.max(w / 640, h / 480);
    const raw = { x: (target.x - (w - 640 * scale) / 2) / (640 * scale), y: (target.y - (h - 480 * scale) / 2) / (480 * scale) };
    const px = (v: { x: number; y: number }) => ({ x: v.x * w, y: v.y * h });
    expect(trayCellAt(L, px(handFrameToViewport(raw, plain)))).toBe("XOR");
    // Mirrored preview: the same raw point is shown on the far side…
    const flipped = px(handFrameToViewport(raw, mirror));
    expect(flipped.x).toBeCloseTo(w - target.x, 5);
    expect(trayCellAt(L, flipped)).toBeNull();
    // …and the hand that appears over the XOR cell (raw x mirrored) hits it.
    expect(trayCellAt(L, px(handFrameToViewport({ x: 1 - raw.x, y: raw.y }, mirror)))).toBe("XOR");
  });
});

describe("opening the tray deliberately", () => {
  it("opens after a steady point on the handle, not before, and does not toggle again while held", () => {
    const d = new Driver();
    const mid = d.hold(pointing(handleCenter(L)), TRAY_OPEN_DWELL_MS / 2);
    expect(d.state.open).toBe(false);
    expect(mid.handleProgress).toBeGreaterThan(0.3);
    expect(mid.consume).toBe(true); // the board's point-to-learn does not run under the handle
    d.hold(pointing(handleCenter(L)), TRAY_OPEN_DWELL_MS);
    expect(d.state.open).toBe(true);
    d.hold(pointing(handleCenter(L)), TRAY_OPEN_DWELL_MS * 3);
    expect(d.state.open).toBe(true);
  });

  it("does not open from an open hand resting over the handle, or a brief point", () => {
    const d = new Driver();
    d.hold(open(handleCenter(L)), 3000);
    expect(d.state.open).toBe(false);
    d.hold(pointing(handleCenter(L)), TRAY_OPEN_DWELL_MS - 200);
    d.feed(open(BOARD_SPOT));
    d.hold(pointing(handleCenter(L)), TRAY_OPEN_DWELL_MS - 200);
    expect(d.state.open).toBe(false);
  });

  it("opens with a pinch on the handle and owns that whole pinch", () => {
    const d = new Driver();
    d.feed(open(handleCenter(L)));
    const s = d.feed(pinch(handleCenter(L)));
    expect(d.state.open).toBe(true);
    expect(s.consume).toBe(true);
    expect(d.hold(pinch(center(L, "AND")), 500).consume).toBe(true);
    expect(d.adds()).toEqual([]); // dragging the held pinch onto a part adds nothing
  });

  it("closes from the handle the same way", () => {
    const d = new Driver();
    d.openByPoint();
    d.hold(pointing(handleCenter(L)), TRAY_OPEN_DWELL_MS + 70);
    expect(d.state.open).toBe(false);
  });
});

describe("adding parts with a pinch", () => {
  for (const type of FREE_LAB_COMPONENT_TYPES) {
    it(`adds exactly one ${type} and closes the tray`, () => {
      const d = new Driver();
      d.openByPoint();
      d.hold(pointing(center(L, type)), 200);
      expect(d.state.hover).toBe(type);
      const s = d.feed(pinch(center(L, type)));
      expect(s.add).toBe(type);
      expect(s.consume).toBe(true);
      expect(d.state.open).toBe(false);
      expect(d.adds()).toEqual([type]);
    });
  }

  it("a sustained pinch adds one part and is never passed to the board", () => {
    const d = new Driver();
    d.openByPoint();
    d.feed(open(center(L, "NAND")));
    d.feed(pinch(center(L, "NAND")));
    const held = d.steps.length;
    d.hold(pinch(center(L, "NAND")), 3000);
    d.hold(pinch(BOARD_SPOT), 1000); // dragging the same pinch over the board
    expect(d.steps.slice(held).every((s) => s.consume && !s.add)).toBe(true);
    expect(d.adds()).toEqual(["NAND"]);
  });

  it("needs a deliberate re-open before another part: re-pinching at the same spot adds nothing", () => {
    const d = new Driver();
    d.openByPoint();
    d.feed(open(center(L, "OR")));
    d.feed(pinch(center(L, "OR")));
    d.feed(open(center(L, "OR")));
    const again = d.feed(pinch(center(L, "OR")));
    expect(again.add).toBeNull();
    expect(again.consume).toBe(false); // the tray is closed: this pinch belongs to the board
    expect(d.adds()).toEqual(["OR"]);
    d.openByPoint();
    d.feed(open(center(L, "OR")));
    d.feed(pinch(center(L, "OR")));
    expect(d.adds()).toEqual(["OR", "OR"]);
  });

  it("accepts a pinch that lands just off the hovered cell within the grace window only", () => {
    const nand = center(L, "NAND");
    const edge = { x: L.panel.x + 1, y: nand.y }; // inside the panel padding, outside every cell
    expect(trayCellAt(L, edge)).toBeNull();
    const inTime = new Driver();
    inTime.openByPoint();
    inTime.feed(pointing(nand));
    expect(inTime.feed(pinch(edge), TRAY_HOVER_GRACE_MS - 100).add).toBe("NAND");
    const late = new Driver();
    late.openByPoint();
    late.feed(pointing(nand));
    const s = late.feed(pinch(edge), TRAY_HOVER_GRACE_MS + 50);
    expect(s.add).toBeNull();
    expect(s.consume).toBe(true);
    expect(late.state.open).toBe(true); // a missed pinch inside the panel keeps the tray
  });

  it("a pinch away from the open tray dismisses it without reaching the board", () => {
    const d = new Driver();
    d.openByPoint();
    const s = d.feed(pinch(BOARD_SPOT));
    expect(s.add).toBeNull();
    expect(s.consume).toBe(true);
    expect(d.state.open).toBe(false);
    expect(d.hold(pinch(BOARD_SPOT), 300).consume).toBe(true);
    expect(d.feed(open(BOARD_SPOT)).consume).toBe(true); // the release is the tray's too
    expect(d.feed(pinch(BOARD_SPOT)).consume).toBe(false); // the next pinch is the board's
  });

  it("refuses a part when the board is full and stays open", () => {
    const d = new Driver(L, true);
    d.openByPoint();
    d.feed(open(center(L, "LED")));
    const s = d.feed(pinch(center(L, "LED")));
    expect(s.add).toBeNull();
    expect(s.rejected).toEqual({ type: "LED", reason: "full" });
    expect(d.state.open).toBe(true);
  });
});

describe("tracking loss and modal UI", () => {
  it("cancels a hover and never adds a part when tracking is lost mid-selection", () => {
    const d = new Driver();
    d.openByPoint();
    d.hold(pointing(center(L, "XNOR")), 200);
    expect(d.state.hover).toBe("XNOR");
    const lost = d.feed(null);
    expect(lost.add).toBeNull();
    expect(d.state.hover).toBeNull();
    // Tracking resumes with the pinch already closed: it must be re-formed.
    const resumed = d.hold(pinch(center(L, "XNOR")), 400);
    expect(resumed.consume).toBe(true);
    expect(d.adds()).toEqual([]);
    d.feed(open(center(L, "XNOR")));
    d.feed(pinch(center(L, "XNOR")));
    expect(d.adds()).toEqual(["XNOR"]);
  });

  it("closes itself when the hand stays away, but survives a brief dropout", () => {
    const d = new Driver();
    d.openByPoint();
    d.feed(null, 200);
    d.feed(open(BOARD_SPOT), 200);
    expect(d.state.open).toBe(true);
    d.feed(null, 10);
    expect(expireTray(d.state, d.now + TRAY_LOST_CLOSE_MS + 1).open).toBe(false);
  });

  it("closes after a long idle period with the hand present", () => {
    const d = new Driver();
    d.openByPoint();
    d.hold(open(BOARD_SPOT), TRAY_IDLE_CLOSE_MS + 200, 100);
    expect(d.state.open).toBe(false);
  });

  it("keeps a tray opened by mouse or touch open until the learner closes it or a hand takes over", () => {
    const byPointer: TrayState = { ...TRAY_CLOSED, open: true, lastHandAt: Number.POSITIVE_INFINITY, lastActivityAt: Number.POSITIVE_INFINITY };
    expect(expireTray(byPointer, 1_000_000).open).toBe(true);
    // A hand that then appears and leaves again starts the normal timers.
    const d = new Driver();
    d.state = byPointer;
    d.feed(open(center(L, "AND")));
    d.feed(null);
    expect(expireTray(d.state, d.now + TRAY_LOST_CLOSE_MS + 1).open).toBe(false);
  });

  it("closes and ignores input while a modal UI owns it", () => {
    const d = new Driver();
    d.openByPoint();
    d.enabled = false;
    d.feed(open(center(L, "AND")));
    const s = d.feed(pinch(center(L, "AND")));
    expect(d.state.open).toBe(false);
    expect(s.add).toBeNull();
    expect(s.consume).toBe(false);
  });
});

describe("no conflicts with board gestures", () => {
  it("leaves pinch-drag and point-to-learn on the board untouched while the tray is closed", () => {
    const d = new Driver();
    d.feed(open(BOARD_SPOT));
    expect(d.feed(pinch(BOARD_SPOT)).consume).toBe(false);
    expect(d.hold(pinch({ x: 650, y: 420 }), 300).consume).toBe(false);
    d.feed(open(BOARD_SPOT));
    expect(d.hold(pointing(BOARD_SPOT), 900).consume).toBe(false);
    expect(d.state.open).toBe(false);
  });

  it("a tray pinch over a switch never selects, toggles or drags it on the board", () => {
    // Replay the scene's routing: frames the tray consumes reach the board's
    // gesture machine as an open hand, exactly as FreeLabScene forwards them.
    const sw: FreeLabComponent = { id: "sw", label: "SW 1", type: "SWITCH", value: 0, position: { x: 0, z: 0 }, rotation: 0 };
    const d = new Driver();
    let board: GestureState = IDLE;
    let down = false;
    const effects: GestureEffect[] = [];
    const route = (hand: TrayHand) => {
      const step = d.feed(hand);
      const grab = step.consume ? false : hand.grab;
      const kind = grab && !down ? "down" : grab ? "move" : down ? "up" : null;
      down = grab;
      if (!kind) return;
      const r = stepGesture(board, { kind, source: "hand", screen: { x: hand.x, y: hand.y }, board: { x: 0, z: 0 }, hitId: "sw" }, [sw]);
      board = r.state;
      effects.push(...r.effects);
    };
    // Open by pinching the handle, then add a part with a pinch: a switch is
    // "under" every pinch, yet the board sees no press at all.
    route(open(handleCenter(L)));
    route(pinch(handleCenter(L)));
    route(open(center(L, "SWITCH")));
    route(pinch(center(L, "SWITCH")));
    for (let i = 0; i < 20; i++) route(pinch({ x: 300 + i * 10, y: 300 }));
    route(open(BOARD_SPOT));
    expect(effects).toEqual([]);
    expect(d.adds()).toEqual(["SWITCH"]);
    // With the tray closed, the same pinch on the switch is a normal tap.
    route(pinch(BOARD_SPOT));
    route(open(BOARD_SPOT));
    expect(effects).toEqual([{ type: "select", id: "sw" }, { type: "toggle", id: "sw" }]);
  });
});

describe("tray adds go through the authoritative store", () => {
  beforeEach(() => useFreeLabStore.getState().reset());
  const S = useFreeLabStore.getState;

  it("places every type at a legal cell and enforces the component limit", () => {
    for (const type of FREE_LAB_COMPONENT_TYPES) expect(S().addComponent(type)).toMatchObject({ accepted: true });
    while (S().model.circuit.components.length < FREE_LAB_MAX_COMPONENTS) {
      expect(S().addComponent("LED").accepted).toBe(true);
    }
    // The tray now reports "full", and the store would refuse anyway.
    const d = new Driver(L, S().model.circuit.components.length >= FREE_LAB_MAX_COMPONENTS);
    d.openByPoint();
    d.feed(open(center(L, "OR")));
    expect(d.feed(pinch(center(L, "OR"))).rejected).toEqual({ type: "OR", reason: "full" });
    expect(S().addComponent("OR")).toMatchObject({ accepted: false, errors: [{ code: "component-limit" }] });
    expect(S().model.circuit.components).toHaveLength(FREE_LAB_MAX_COMPONENTS);
  });

  it("never places a part illegally when the board runs out of room first", () => {
    let last = S().addComponent("XNOR");
    while (last.accepted) last = S().addComponent("XNOR");
    expect(last).toMatchObject({ accepted: false, errors: [{ code: "board-full" }] });
    const parts = S().model.circuit.components;
    expect(parts.length).toBeLessThan(FREE_LAB_MAX_COMPONENTS);
    for (const c of parts) expect(validatePlacement(c, parts).ok).toBe(true);
  });
});
