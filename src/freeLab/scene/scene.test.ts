import { describe, expect, it } from "vitest";
import { FREE_LAB_COMPONENT_TYPES, portsOf } from "../contracts/ports";
import { QUARTER_TURNS, footprintRect, localToBoard } from "../contracts/placement";
import type {
  FreeLabCircuit,
  FreeLabComponent,
  FreeLabComponentType,
  FreeLabEvaluation,
  QuarterTurns,
} from "../contracts/types";
import { BREADBOARD_TOP_Y, DIP, LED, TOGGLE } from "../../scene/models/componentSpecs";
import { WIRE_RADIUS } from "../../scene/models/wireCurve";
import { MAX_FOV } from "../../scene/cameraFraming";
import { HOLE_Y, SWITCH_TERMINAL, boardPortAnchor, localPortAnchor } from "./portAnchors";
import {
  GATE_SEAT_Y,
  MIN_HIT_SIZE,
  hitRect,
  isRenderable,
  jumperColor,
  ledSignal,
  pickComponentAt,
  renderableComponents,
  seatY,
  wireSpecs,
} from "./sceneLayout";
import { FREE_LAB_MIN_FOV, freeLabEnvelopeFits, freeLabFramingFov } from "./freeLabFraming";

const EMPTY_EVAL: FreeLabEvaluation = { ports: {}, unresolved: {}, connections: {}, leds: {}, errors: [] };

function part(id: string, type: FreeLabComponentType, x: number, z: number, rotation: QuarterTurns = 0): FreeLabComponent {
  const base = { id, label: id, position: { x, z }, rotation };
  if (type === "SWITCH") return { ...base, type, value: 0 };
  if (type === "LED") return { ...base, type };
  return { ...base, type };
}

describe("port anchors", () => {
  it("defines an anchor for exactly the contract's logical ports", () => {
    for (const type of FREE_LAB_COMPONENT_TYPES) {
      for (const port of ["in1", "in2", "out"] as const) {
        const has = portsOf(type).includes(port);
        expect(localPortAnchor(type, port) !== null, `${type}:${port}`).toBe(has);
      }
    }
  });

  it("keeps every anchor inside the derived footprint at every rotation", () => {
    for (const type of FREE_LAB_COMPONENT_TYPES) {
      for (const rotation of QUARTER_TURNS) {
        const rect = footprintRect(type, { x: 0.3, z: -0.2 }, rotation);
        for (const port of portsOf(type)) {
          const a = boardPortAnchor(type, { x: 0.3, z: -0.2 }, rotation, port)!;
          expect(a[0]).toBeGreaterThanOrEqual(rect.minX - 1e-9);
          expect(a[0]).toBeLessThanOrEqual(rect.maxX + 1e-9);
          expect(a[2]).toBeGreaterThanOrEqual(rect.minZ - 1e-9);
          expect(a[2]).toBeLessThanOrEqual(rect.maxZ + 1e-9);
        }
      }
    }
  });

  it("puts gate wires beside the end pins, clear of the package body and pin legs", () => {
    const a = localPortAnchor("AND", "in1")!;
    expect(Math.abs(a.z) - WIRE_RADIUS).toBeGreaterThan(DIP.body.depth / 2);
    expect(Math.abs(a.z) - WIRE_RADIUS).toBeGreaterThan(DIP.pinRowZ + DIP.pinThickness / 2);
    expect(a.y).toBe(HOLE_Y);
    const in2 = localPortAnchor("AND", "in2")!;
    const out = localPortAnchor("AND", "out")!;
    expect(in2.x).toBe(a.x);
    expect(Math.sign(in2.z)).toBe(-Math.sign(a.z));
    expect(out.x).toBe(-a.x);
  });

  it("keeps the LED wire outside the flange and the switch wire clear of the bat", () => {
    const led = localPortAnchor("LED", "in1")!;
    expect(Math.hypot(led.x, led.z) - WIRE_RADIUS).toBeGreaterThan(LED.flangeRadius);
    const sw = localPortAnchor("SWITCH", "out")!;
    // The bat swings in X around Z at z = 0; its cap radius is the widest part.
    expect(Math.abs(sw.z) - WIRE_RADIUS).toBeGreaterThan(TOGGLE.bat.capRadius);
    expect(sw.y).toBeCloseTo(TOGGLE.housing.y + TOGGLE.housing.height + SWITCH_TERMINAL.height);
  });

  it("follows quarter-turn rotation through the contract's localToBoard", () => {
    const local = localPortAnchor("XOR", "out")!;
    for (const rotation of QUARTER_TURNS) {
      const expected = localToBoard({ x: 0.5, z: 0.2 }, rotation, { x: local.x, z: local.z });
      const got = boardPortAnchor("XOR", { x: 0.5, z: 0.2 }, rotation, "out")!;
      expect(got[0]).toBeCloseTo(expected.x);
      expect(got[2]).toBeCloseTo(expected.z);
    }
  });
});

describe("seating", () => {
  it("rests chip pin tips on the breadboard and small parts on the board plane", () => {
    expect(GATE_SEAT_Y + DIP.pinTipY).toBeCloseTo(BREADBOARD_TOP_Y);
    expect(seatY("NAND")).toBe(GATE_SEAT_Y);
    expect(seatY("SWITCH")).toBe(0);
    expect(seatY("LED")).toBe(0);
  });
});

describe("defensive rendering", () => {
  it("skips unknown types, non-finite positions and invalid rotations", () => {
    const bad = [
      { ...part("a", "AND", 0, 0), type: "FLIPFLOP" },
      part("b", "OR", Number.NaN, 0),
      { ...part("c", "LED", 0, 0), rotation: 5 },
    ] as unknown as FreeLabComponent[];
    const good = part("d", "NOT", 0.2, 0.3);
    const circuit: FreeLabCircuit = { version: 1, components: [...bad, good], connections: [] };
    expect(bad.some(isRenderable)).toBe(false);
    expect(renderableComponents(circuit)).toEqual([good]);
  });

  it("treats a missing LED key as unresolved, never as 0", () => {
    expect(ledSignal(EMPTY_EVAL, "led-1")).toBeNull();
    expect(ledSignal({ ...EMPTY_EVAL, leds: { "led-1": 0 } }, "led-1")).toBe(0);
  });
});

describe("wires", () => {
  const sw = part("sw", "SWITCH", -1.0, 0.5);
  const gate = part("g", "XOR", 0, 0);
  const led = part("led", "LED", 1.0, 0);
  const circuit: FreeLabCircuit = {
    version: 1,
    components: [sw, gate, led],
    connections: [
      { id: "c1", from: { componentId: "sw", portId: "out" }, to: { componentId: "g", portId: "in1" } },
      { id: "c2", from: { componentId: "g", portId: "out" }, to: { componentId: "led", portId: "in1" } },
      { id: "c3", from: { componentId: "ghost", portId: "out" }, to: { componentId: "g", portId: "in2" } },
      { id: "c4", from: { componentId: "g", portId: "out" }, to: { componentId: "sw", portId: "in1" } },
    ],
  };

  it("draws one wire per valid connection and skips unknown components or ports", () => {
    const wires = wireSpecs(circuit, { ...EMPTY_EVAL, connections: { c1: 1, c2: 0 } });
    expect(wires.map((w) => w.id)).toEqual(["c1", "c2"]);
    expect(wires[0].signal).toBe(1);
    expect(wires[1].signal).toBe(0);
    expect(wires[0].start).toEqual(boardPortAnchor("SWITCH", sw.position, 0, "out"));
    expect(wires[0].end).toEqual(boardPortAnchor("XOR", gate.position, 0, "in1"));
  });

  it("carries null for a connection the evaluation does not resolve", () => {
    expect(wireSpecs(circuit, EMPTY_EVAL)[0].signal).toBeNull();
  });

  it("gives each connection a stable colour", () => {
    expect(jumperColor("c1")).toBe(jumperColor("c1"));
  });
});

describe("hit targets", () => {
  it("pads the footprint and enforces the minimum size for small parts", () => {
    const led = hitRect("LED", { x: 0, z: 0 }, 0);
    expect(led.maxX - led.minX).toBeCloseTo(MIN_HIT_SIZE);
    const gate = hitRect("AND", { x: 0, z: 0 }, 1);
    const f = footprintRect("AND", { x: 0, z: 0 }, 1);
    expect(gate.maxX - gate.minX).toBeCloseTo(f.maxX - f.minX + 0.04);
  });

  it("selects the nearest centre when the targets of touching neighbours overlap", () => {
    const a = part("a", "LED", 0, 0);
    const b = part("b", "LED", 0.2, 0);
    expect(pickComponentAt({ x: 0.08, z: 0 }, [a, b])?.id).toBe("a");
    expect(pickComponentAt({ x: 0.12, z: 0 }, [a, b])?.id).toBe("b");
    expect(pickComponentAt({ x: 0.9, z: 0 }, [a, b])).toBeNull();
  });

  it("keeps a switch beside a chip selectable", () => {
    const chip = part("chip", "AND", 0, 0);
    const sw = part("sw", "SWITCH", 0.5, 0);
    expect(pickComponentAt({ x: 0.42, z: 0 }, [chip, sw])?.id).toBe("sw");
    expect(pickComponentAt({ x: 0.2, z: 0 }, [chip, sw])?.id).toBe("chip");
  });
});

describe("framing", () => {
  it.each([
    ["portrait", 390, 420],
    ["landscape", 500, 330],
    ["desktop", 860, 650],
  ])("fits the whole board in the %s scene pane", (_name, w, h) => {
    const fov = freeLabFramingFov(w, h);
    expect(fov).toBeGreaterThanOrEqual(FREE_LAB_MIN_FOV);
    expect(fov).toBeLessThan(MAX_FOV);
    expect(freeLabEnvelopeFits(fov, w, h)).toBe(true);
  });
});
