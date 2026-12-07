/**
 * Batch H regression tests — procedural component library, breadboard
 * layout, LED state mapping, generated wires and hitbox alignment.
 * Pure geometry/material checks (node environment, no WebGL).
 */
import * as THREE from "three";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { BOARD, SOCKET_ANCHORS, SWITCH_HITBOX, LED_POS, SWITCH_A_POS, SWITCH_B_POS } from "../boardLayout";
import { disposeAllResources } from "../sceneResources";
import {
  BREADBOARD_TOP_Y,
  DIP,
  GATE_HITBOX,
  LED,
  LOGIC_EXPRESSION,
  LOGIC_INPUT_COUNT,
  LOGIC_MODEL_TYPES,
  SWITCH_HITBOX_Y,
  TOGGLE,
  dipPinXs,
  dipVisualBounds,
  ledVisual,
  toggleTopY,
} from "./componentSpecs";
import {
  ROW_LETTERS,
  TOP_FACE,
  breadboardLayout,
  socketsStraddleChannel,
  textureSize,
} from "./breadboardLayout";
import { drawBreadboard } from "./breadboardTexture";
import {
  clearSharedAssets,
  dipBodyGeometry,
  dipPinsGeometry,
  icBodyMaterial,
  icMarkingMaterial,
  ledDomeMaterial,
  sharedAssetCount,
  standardMaterial,
  toggleBatGeometry,
  toggleCapGeometry,
  wireMaterial,
} from "./sharedAssets";
import { WIRE_RADIUS, wireCurve, wireGeometry, wireLift, wireSegments } from "./wireCurve";
import { WIRE_COLORS, guidedWires } from "./guidedWiring";
import { stepToggleSpring, toggleBatAngle } from "./ToggleSwitchModel";
import { gateShadowScale, surfaceYBelow } from "../GateModule";

beforeAll(() => {
  // Minimal DOM canvas for canvas-texture creation in the node test env.
  if (typeof globalThis.document === "undefined") {
    (globalThis as { document?: unknown }).document = {
      createElement: () => ({ width: 0, height: 0, getContext: () => null }),
    };
  }
});

afterEach(() => {
  disposeAllResources();
  clearSharedAssets();
});

function bbox(g: THREE.BufferGeometry): THREE.Box3 {
  g.computeBoundingBox();
  return g.boundingBox as THREE.Box3;
}

describe("H02 — seven logic models (specs)", () => {
  it("covers exactly the seven basic gates with distinct markings", () => {
    expect([...LOGIC_MODEL_TYPES]).toEqual(["AND", "OR", "NOT", "NAND", "NOR", "XOR", "XNOR"]);
    const expressions = LOGIC_MODEL_TYPES.map((t) => LOGIC_EXPRESSION[t]);
    expect(new Set(expressions).size).toBe(7);
    expect(LOGIC_INPUT_COUNT.NOT).toBe(1);
    expect(LOGIC_MODEL_TYPES.filter((t) => LOGIC_INPUT_COUNT[t] === 2)).toHaveLength(6);
  });

  it("is a generic DIP-14 on the breadboard pitch (consistent proportions)", () => {
    expect(dipPinXs()).toHaveLength(DIP.pinsPerSide);
    const xs = dipPinXs();
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeCloseTo(DIP.pinPitch, 9);
    expect(DIP.pinRowZ * 2).toBeCloseTo(0.32, 9); // straddles the centre channel: rows e/f
  });

  it("seated in a socket, the pin tips touch the breadboard surface", () => {
    for (const anchor of SOCKET_ANCHORS) {
      expect(anchor.position[1] + DIP.pinTipY).toBeCloseTo(BREADBOARD_TOP_Y, 9);
      expect(anchor.position[1] + DIP.bodyBottomY).toBeGreaterThan(BREADBOARD_TOP_Y);
    }
  });
});

describe("H06 — hitboxes contain the visible geometry", () => {
  it("logic module bounds sit inside the unchanged gate hitbox", () => {
    const { min, max } = dipVisualBounds();
    const half = [GATE_HITBOX.width / 2, GATE_HITBOX.height / 2, GATE_HITBOX.depth / 2];
    for (let i = 0; i < 3; i++) {
      expect(min[i]).toBeGreaterThanOrEqual(-half[i]);
      expect(max[i]).toBeLessThanOrEqual(half[i]);
    }
  });

  it("real pin + body geometry matches the declared visual bounds", () => {
    const pins = bbox(dipPinsGeometry());
    const { min, max } = dipVisualBounds();
    expect(pins.min.y).toBeCloseTo(min[1], 6);
    expect(Math.abs(pins.min.z)).toBeLessThanOrEqual(Math.abs(min[2]));
    expect(pins.max.x).toBeLessThanOrEqual(max[0]);
    const body = bbox(dipBodyGeometry());
    expect(body.max.x - body.min.x).toBeCloseTo(DIP.body.width, 6);
    expect(body.max.y - body.min.y).toBeCloseTo(DIP.body.height, 6);
  });

  it("toggle switch stays inside its hit area at every bat angle", () => {
    expect(TOGGLE.housing.width).toBeLessThanOrEqual(SWITCH_HITBOX.width);
    expect(TOGGLE.housing.depth).toBeLessThanOrEqual(SWITCH_HITBOX.depth);
    expect(TOGGLE.housing.y).toBeGreaterThanOrEqual(SWITCH_HITBOX_Y.min);
    expect(toggleTopY()).toBeLessThanOrEqual(SWITCH_HITBOX_Y.max);
    // Bat geometry pivots at its base and never exceeds the declared length;
    // the cap (centred on the tip) is accounted for in toggleTopY.
    const bat = bbox(toggleBatGeometry());
    expect(bat.min.y).toBeGreaterThanOrEqual(-1e-6);
    expect(bat.max.y).toBeLessThanOrEqual(TOGGLE.bat.length + 1e-6);
    expect(bbox(toggleCapGeometry()).max.y).toBeCloseTo(TOGGLE.bat.capRadius, 6);
  });

  it("LED stays on the board surface at the LED position", () => {
    expect(LED_POS[0] + LED.flangeRadius).toBeLessThan(BOARD.width / 2);
    expect(BREADBOARD_TOP_Y + LED.leadStandoff + LED.bodyHeight + LED.domeRadius).toBeLessThan(0.42); // under the "Y" tag
  });
});

describe("H01 — breadboard layout", () => {
  const layout = breadboardLayout();

  it("has numbered columns, lettered rows a–j and a centre channel", () => {
    expect(layout.columnXs).toHaveLength(26);
    expect(layout.numberedColumns[0]).toBe(1);
    expect(layout.numberedColumns).toContain(5);
    expect(layout.numberedColumns.at(-1)).toBe(26);
    expect(ROW_LETTERS).toHaveLength(10);
    expect(layout.rowZ.e).toBeLessThan(layout.channel.zMin);
    expect(layout.rowZ.f).toBeGreaterThan(layout.channel.zMax);
  });

  it("keeps the existing sockets on the centre channel", () => {
    expect(socketsStraddleChannel(layout)).toBe(true);
  });

  it("puts every hole, rail and label inside the printed top face", () => {
    const zs = [...Object.values(layout.rowZ), ...layout.rails.map((r) => r.z), ...layout.rails.map((r) => r.lineZ)];
    for (const z of zs) expect(Math.abs(z)).toBeLessThan(TOP_FACE.depth / 2);
    for (const x of [...layout.columnXs, ...layout.letterX]) expect(Math.abs(x)).toBeLessThan(TOP_FACE.width / 2);
    // Rails never overlap the terminal strips.
    for (const rail of layout.rails) expect(Math.abs(rail.z)).toBeGreaterThan(Math.abs(layout.rowZ.a));
  });

  it("has a red (+) and blue (−) rail pair on each long edge", () => {
    const far = layout.rails.filter((r) => r.z < 0).map((r) => r.polarity).sort();
    const near = layout.rails.filter((r) => r.z > 0).map((r) => r.polarity).sort();
    expect(far).toEqual(["+", "-"]);
    expect(near).toEqual(["+", "-"]);
  });

  it("draws holes, numbers, letters and polarity marks", () => {
    const texts: string[] = [];
    let rects = 0;
    const ctx = {
      fillRect: () => { rects++; },
      fillText: (t: string) => { texts.push(t); },
      createLinearGradient: () => ({ addColorStop: () => undefined }),
      fillStyle: "", font: "", textAlign: "", textBaseline: "",
    } as unknown as CanvasRenderingContext2D;
    const [w, h] = textureSize();
    drawBreadboard(ctx, w, h);
    expect(texts).toEqual(expect.arrayContaining(["1", "26", "a", "j", "+", "−"]));
    expect(rects).toBeGreaterThan(26 * 10 * 2); // every terminal hole drawn
  });
});

describe("H02 — shared geometry and materials", () => {
  it("reuses one instance per kind across all components", () => {
    expect(dipBodyGeometry()).toBe(dipBodyGeometry());
    expect(dipPinsGeometry()).toBe(dipPinsGeometry());
    expect(standardMaterial("pinMetal")).toBe(standardMaterial("pinMetal"));
    expect(icBodyMaterial()).toBe(icBodyMaterial(1));
    const before = sharedAssetCount();
    for (let i = 0; i < 20; i++) {
      dipBodyGeometry();
      icMarkingMaterial("NAND");
    }
    icMarkingMaterial("NAND");
    expect(sharedAssetCount()).toBeLessThanOrEqual(before + 2);
  });

  it("uses black satin packages and metallic pins", () => {
    const body = icBodyMaterial();
    const pins = standardMaterial("pinMetal");
    expect(body.color.getHex()).toBeLessThan(0x202020);
    expect(body.roughness).toBeGreaterThan(0.4);
    expect(pins.metalness).toBeGreaterThan(0.9);
    expect(pins.roughness).toBeLessThan(0.4);
  });

  it("dimmed (inventory-locked) bodies get their own transparent material", () => {
    const dim = icBodyMaterial(0.55);
    expect(dim).not.toBe(icBodyMaterial());
    expect(dim.transparent).toBe(true);
    expect(dim.opacity).toBeCloseTo(0.55);
    expect(icBodyMaterial().transparent).toBe(false);
  });
});

describe("H03 — LED state from the evaluator bit", () => {
  it("maps 1 → lit with glow and 0 → dark without glow", () => {
    const on = ledVisual(1, "red");
    const off = ledVisual(0, "red");
    expect(on.on).toBe(true);
    expect(on.emissiveIntensity).toBeGreaterThan(1);
    expect(on.glowOpacity).toBeGreaterThan(0);
    expect(off).toMatchObject({ on: false, emissiveIntensity: 0, glowOpacity: 0, poolOpacity: 0 });
    expect(on.domeColor).not.toBe(off.domeColor);
  });

  it("uses translucent dome materials with emissive only when ON", () => {
    const on = ledDomeMaterial("red", true);
    const off = ledDomeMaterial("red", false);
    expect(on).not.toBe(off);
    expect(on.transparent && off.transparent).toBe(true);
    expect(on.emissiveIntensity).toBeGreaterThan(1);
    expect(off.emissiveIntensity).toBe(0);
    expect(ledDomeMaterial("red", true)).toBe(on);
  });
});

describe("H04 — generated wires", () => {
  const a = [-1, 0.08, 0.5] as const;
  const b = [0.6, 0.08, 0.3] as const;

  it("starts and ends exactly at the given endpoints", () => {
    const curve = wireCurve(a, b);
    expect(curve.getPoint(0).toArray()).toEqual([...a]);
    const end = curve.getPoint(1);
    expect(end.x).toBeCloseTo(b[0]);
    expect(end.y).toBeCloseTo(b[1]);
    expect(end.z).toBeCloseTo(b[2]);
  });

  it("arches smoothly above both ends and leaves the holes vertically", () => {
    const curve = wireCurve(a, b);
    const mid = curve.getPoint(0.5);
    expect(mid.y).toBeGreaterThan(Math.max(a[1], b[1]) + wireLift(a, b) * 0.9);
    const tangent = curve.getTangent(0);
    expect(Math.abs(tangent.y)).toBeGreaterThan(0.99);
    // No kinks: consecutive samples stay close (smooth, continuous).
    const pts = curve.getPoints(64);
    for (let i = 1; i < pts.length; i++) expect(pts[i].distanceTo(pts[i - 1])).toBeLessThan(0.08);
  });

  it("builds a lightweight tube and disposes it cleanly", () => {
    const geometry = wireGeometry(a, b);
    expect(geometry.parameters.radius).toBe(WIRE_RADIUS);
    expect(wireSegments(a, b)).toBeLessThanOrEqual(40);
    let disposed = false;
    geometry.addEventListener("dispose", () => { disposed = true; });
    geometry.dispose();
    expect(disposed).toBe(true);
  });

  it("HIGH wires get an emissive lift; materials are shared per colour/state", () => {
    expect(wireMaterial("#2f6fde", 1).emissiveIntensity).toBeGreaterThan(0);
    expect(wireMaterial("#2f6fde", 0).emissiveIntensity).toBe(0);
    expect(wireMaterial("#2f6fde", 1)).toBe(wireMaterial("#2f6fde", 1));
  });
});

describe("H04 — guided circuit wiring", () => {
  it("copies evaluator signals verbatim (never recomputes a gate)", () => {
    // Deliberately inconsistent inputs: a recomputing wire would show 1.
    const wires = guidedWires({ inputA: 1, inputB: 1, andOutput: 0, finalOutput: 1 });
    const byId = Object.fromEntries(wires.map((w) => [w.id, w]));
    expect(byId["a-to-and"].signal).toBe(1);
    expect(byId["b-to-and"].signal).toBe(1);
    expect(byId["b-to-xor"].signal).toBe(1);
    expect(byId["and-to-xor"].signal).toBe(0);
    expect(byId["xor-to-led"].signal).toBe(1);
    expect(byId["and-to-xor"].color).toBe(WIRE_COLORS.andOutput);
  });

  it("plugs every wire into the board surface", () => {
    for (const w of guidedWires({ inputA: 0, inputB: 0, andOutput: 0, finalOutput: 0 })) {
      for (const p of [w.start, w.end]) {
        expect(Math.abs(p[0])).toBeLessThan(BOARD.width / 2);
        expect(Math.abs(p[2])).toBeLessThan(BOARD.height / 2);
        expect(p[1]).toBeLessThanOrEqual(BREADBOARD_TOP_Y);
      }
    }
  });

  it("never passes through a seated chip, switch housing or LED", () => {
    const solids: THREE.Box3[] = [
      ...SOCKET_ANCHORS.map(
        (s) =>
          new THREE.Box3(
            new THREE.Vector3(s.position[0] - DIP.body.width / 2, s.position[1] + DIP.bodyBottomY, -DIP.body.depth / 2),
            new THREE.Vector3(s.position[0] + DIP.body.width / 2, s.position[1] + DIP.bodyBottomY + DIP.body.height, DIP.body.depth / 2)
          )
      ),
      ...[SWITCH_A_POS, SWITCH_B_POS].map(
        (p) =>
          new THREE.Box3(
            new THREE.Vector3(p[0] - TOGGLE.housing.width / 2, TOGGLE.housing.y, p[2] - TOGGLE.housing.depth / 2),
            new THREE.Vector3(p[0] + TOGGLE.housing.width / 2, TOGGLE.housing.y + TOGGLE.housing.height, p[2] + TOGGLE.housing.depth / 2)
          )
      ),
      new THREE.Box3(
        new THREE.Vector3(LED_POS[0] - LED.flangeRadius, BREADBOARD_TOP_Y + LED.leadStandoff, -LED.flangeRadius),
        new THREE.Vector3(LED_POS[0] + LED.flangeRadius, 0.4, LED.flangeRadius)
      ),
    ];
    for (const w of guidedWires({ inputA: 1, inputB: 1, andOutput: 1, finalOutput: 0 })) {
      const pts = wireCurve(w.start, w.end).getPoints(80);
      for (const p of pts) {
        for (const box of solids) {
          expect(box.clone().expandByScalar(WIRE_RADIUS).containsPoint(p), `${w.id} hits a component`).toBe(false);
        }
      }
    }
  });
});

describe("H05 — switch animation and gate shadows", () => {
  it("toggle spring converges to the new throw with a small, bounded overshoot", () => {
    let state = { angle: toggleBatAngle(0), velocity: 0 };
    const target = toggleBatAngle(1);
    let minAngle = Infinity;
    for (let i = 0; i < 60; i++) {
      state = stepToggleSpring(state.angle, state.velocity, target, 1 / 60);
      minAngle = Math.min(minAngle, state.angle);
    }
    expect(state.angle).toBeCloseTo(target, 2);
    expect(target - minAngle).toBeLessThan(0.12);
  });

  it("a long frame (tab resume) cannot destabilise the spring", () => {
    const next = stepToggleSpring(toggleBatAngle(0), 0, toggleBatAngle(1), 5);
    expect(Math.abs(next.angle)).toBeLessThan(1);
  });

  it("shadows land on the board or the bench and grow with height", () => {
    expect(surfaceYBelow(0, 0)).toBeCloseTo(BREADBOARD_TOP_Y + 0.003);
    expect(surfaceYBelow(2.05, 0.5)).toBeLessThan(0.05);
    expect(gateShadowScale(0)).toBe(1);
    expect(gateShadowScale(0.3)).toBeGreaterThan(1);
    expect(gateShadowScale(10)).toBeLessThanOrEqual(1.6);
  });
});
