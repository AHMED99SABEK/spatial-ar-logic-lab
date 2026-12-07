import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BOARD } from "../../scene/boardLayout";
import { DIP, HOLE_PITCH, LED, LOGIC_MODEL_TYPES, TOGGLE, dipVisualBounds } from "../../scene/models/componentSpecs";
import { TOP_FACE } from "../../scene/models/breadboardLayout";
import {
  FREE_LAB_COMPONENT_TYPES,
  FREE_LAB_GATE_TYPES,
  FREE_LAB_MAX_COMPONENTS,
  PLACEMENT_BOUNDS,
  PLACEMENT_GRID,
  PORTS,
  QUARTER_TURNS,
  footprintOf,
  footprintRect,
  hasPort,
  isOnGrid,
  localToBoard,
  portKey,
  portsOf,
  quarterTurnsToRadians,
  rectsOverlap,
  rotateOffset,
  snapToGrid,
  validatePlacement,
  type FreeLabCircuit,
  type FreeLabEvaluation,
  type FreeLabSceneProps,
  type PlacementCandidate,
  type Signal,
} from "./index";

describe("I0 component and port contract", () => {
  it("supports exactly the seven Batch H logic modules plus SWITCH and LED", () => {
    expect(FREE_LAB_GATE_TYPES).toEqual(LOGIC_MODEL_TYPES);
    expect(FREE_LAB_COMPONENT_TYPES).toEqual([
      "AND", "OR", "NOT", "NAND", "NOR", "XOR", "XNOR", "SWITCH", "LED",
    ]);
  });

  it("uses the agreed logical port names", () => {
    for (const t of ["AND", "OR", "NAND", "NOR", "XOR", "XNOR"] as const) {
      expect(portsOf(t)).toEqual(["in1", "in2", "out"]);
    }
    expect(portsOf("NOT")).toEqual(["in1", "out"]);
    expect(portsOf("SWITCH")).toEqual(["out"]);
    expect(portsOf("LED")).toEqual(["in1"]);
    expect(hasPort("NOT", "in2")).toBe(false);
    expect(hasPort("LED", "out")).toBe(false);
  });

  it("gives every type at most one output and inputs named in1/in2", () => {
    for (const t of FREE_LAB_COMPONENT_TYPES) {
      expect(PORTS[t].outputs.length).toBeLessThanOrEqual(1);
      for (const p of PORTS[t].inputs) expect(["in1", "in2"]).toContain(p);
    }
  });

  it("keys ports as componentId:portId", () => {
    expect(portKey({ componentId: "c7", portId: "in2" })).toBe("c7:in2");
  });

  it("sets the software component limit to 12", () => {
    expect(FREE_LAB_MAX_COMPONENTS).toBe(12);
  });

  it("represents unresolved signals as null, never as 0", () => {
    const unresolved: Signal = null;
    expect(unresolved).not.toBe(0);
  });
});

describe("I0 coordinate system is derived from Batch H constants", () => {
  // Assert the DERIVATION, not today's numbers, so Member A can tune model
  // geometry (names and meanings stay fixed) without breaking the contract.
  it("derives the grid, bounds and footprints from Member A's model specs", () => {
    expect(PLACEMENT_GRID).toBe(HOLE_PITCH);
    expect(PLACEMENT_BOUNDS).toEqual({
      minX: -TOP_FACE.width / 2,
      maxX: TOP_FACE.width / 2,
      minZ: -TOP_FACE.depth / 2,
      maxZ: TOP_FACE.depth / 2,
    });
    const dip = dipVisualBounds();
    for (const gate of FREE_LAB_GATE_TYPES) {
      expect(footprintOf(gate)).toEqual({ width: DIP.body.width, depth: dip.max[2] - dip.min[2] });
    }
    expect(footprintOf("SWITCH")).toEqual({ width: TOGGLE.housing.width, depth: TOGGLE.housing.depth });
    expect(footprintOf("LED")).toEqual({ width: LED.flangeRadius * 2, depth: LED.flangeRadius * 2 });
  });

  it("keeps the placement area inside the board", () => {
    expect(PLACEMENT_BOUNDS.maxX).toBeLessThanOrEqual(BOARD.width / 2);
    expect(PLACEMENT_BOUNDS.maxZ).toBeLessThanOrEqual(BOARD.height / 2);
    expect(PLACEMENT_BOUNDS.minX).toBe(-PLACEMENT_BOUNDS.maxX);
  });

  it("rotates offsets exactly like three.js rotation.y", () => {
    for (const q of QUARTER_TURNS) {
      const m = new THREE.Matrix4().makeRotationY(quarterTurnsToRadians(q));
      const v = new THREE.Vector3(0.3, 0, -0.1).applyMatrix4(m);
      const r = rotateOffset({ x: 0.3, z: -0.1 }, q);
      expect(r.x).toBeCloseTo(v.x, 10);
      expect(r.z).toBeCloseTo(v.z, 10);
    }
  });

  it("transforms a port offset by rotation, then translation", () => {
    const p = localToBoard({ x: 1, z: 0.5 }, 1, { x: 0.35, z: 0 });
    expect(p.x).toBeCloseTo(1, 10);
    expect(p.z).toBeCloseTo(0.15, 10);
  });

  it("swaps footprint width and depth on odd quarter turns", () => {
    const r0 = footprintRect("XOR", { x: 0, z: 0 }, 0);
    const r1 = footprintRect("XOR", { x: 0, z: 0 }, 1);
    const f = footprintOf("XOR");
    expect(r0.maxX - r0.minX).toBeCloseTo(f.width);
    expect(r1.maxX - r1.minX).toBeCloseTo(f.depth);
    expect(r1.maxZ - r1.minZ).toBeCloseTo(f.width);
  });
});

describe("I0 placement validation", () => {
  const at = (id: string, type: PlacementCandidate["type"], x: number, z: number, rotation: 0 | 1 | 2 | 3 = 0) =>
    ({ id, type, position: { x, z }, rotation }) as PlacementCandidate;

  it("snaps to the 0.1 grid without float noise", () => {
    expect(snapToGrid({ x: 0.349, z: -0.051 })).toEqual({ x: 0.3, z: -0.1 });
    expect(isOnGrid({ x: 0.3, z: -0.7 })).toBe(true);
    expect(isOnGrid({ x: 0.35, z: 0 })).toBe(false);
  });

  it("rejects off-grid, out-of-bounds and invalid rotation", () => {
    expect(validatePlacement(at("a", "AND", 0.05, 0), [])).toMatchObject({ ok: false, errors: [{ code: "off-grid" }] });
    expect(validatePlacement(at("a", "AND", 1.2, 0), [])).toMatchObject({ ok: false, errors: [{ code: "out-of-bounds" }] });
    expect(validatePlacement({ ...at("a", "LED", 0, 0), rotation: 4 as never }, [])).toMatchObject({
      ok: false,
      errors: [{ code: "invalid-rotation" }],
    });
  });

  it("rejects non-finite coordinates and unknown types before anything else", () => {
    expect(validatePlacement(at("a", "AND", Number.NaN, 0), [])).toMatchObject({
      ok: false,
      errors: [{ code: "invalid-position" }],
    });
    expect(validatePlacement(at("a", "LED", 0, Number.POSITIVE_INFINITY), [])).toMatchObject({
      ok: false,
      errors: [{ code: "invalid-position" }],
    });
    expect(validatePlacement(at("a", "BUFFER" as never, 0, 0), [])).toMatchObject({
      ok: false,
      errors: [{ code: "unknown-type" }],
    });
  });

  it("reports overlaps with both ids, allows touching edges, ignores itself", () => {
    const chip = at("g1", "AND", 0, 0);
    expect(validatePlacement(at("g2", "OR", 0.3, 0), [chip])).toMatchObject({
      ok: false,
      errors: [{ code: "overlap", componentIds: ["g2", "g1"] }],
    });
    expect(rectsOverlap(footprintRect("AND", { x: 0, z: 0 }, 0), footprintRect("AND", { x: 0.7, z: 0 }, 0))).toBe(false);
    expect(validatePlacement(at("g1", "AND", 0, 0, 2), [chip])).toEqual({ ok: true });
  });

  it("fits all six half-adder components on the existing board", () => {
    const halfAdder = [
      at("swA", "SWITCH", -1.1, -0.3),
      at("swB", "SWITCH", -1.1, 0.3),
      at("xor", "XOR", 0, -0.3),
      at("and", "AND", 0, 0.3),
      at("sum", "LED", 1.1, -0.3),
      at("carry", "LED", 1.1, 0.3),
    ];
    for (const c of halfAdder) {
      expect(validatePlacement(c, halfAdder)).toEqual({ ok: true });
    }
  });
});

describe("I0 scene contract shape", () => {
  it("accepts a read-only circuit, evaluation and intent callbacks", () => {
    const circuit: FreeLabCircuit = {
      version: 1,
      components: [
        { id: "s1", label: "SW 1", type: "SWITCH", position: { x: -1, z: 0 }, rotation: 0, value: 1 },
        { id: "l1", label: "LED 1", type: "LED", position: { x: 1, z: 0 }, rotation: 0 },
      ],
      connections: [{ id: "w1", from: { componentId: "s1", portId: "out" }, to: { componentId: "l1", portId: "in1" } }],
    };
    const evaluation: FreeLabEvaluation = {
      ports: { "s1:out": 1, "l1:in1": 1 },
      unresolved: {},
      connections: { w1: 1 },
      leds: { l1: 1 },
      errors: [],
    };
    const props: FreeLabSceneProps = {
      circuit,
      evaluation,
      selectedComponentId: null,
      interaction: { enabled: true, cameraEnabled: false, trackingEnabled: false, reducedMotion: false },
      onSelect: () => {},
      onMove: () => ({ accepted: false, errors: [{ code: "overlap", componentIds: ["s1", "l1"] }] }),
      onRotate: () => ({ accepted: true }),
      onToggleSwitch: () => ({ accepted: true }),
      onInspect: () => {},
      onAdd: () => ({ accepted: false, errors: [{ code: "component-limit", componentIds: [] }] }),
    };
    expect(props.onMove("s1", { x: 1, z: 0 })).toMatchObject({ accepted: false });
    expect(props.evaluation.leds.l1).toBe(1);
  });
});
