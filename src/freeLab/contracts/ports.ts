/**
 * Batch I0 — logical port table (owner: Member B).
 *
 * Logical ports are abstract educational module ports, independent of any
 * physical DIP-14 pinout and of where Member A draws the port endpoints.
 */
import { LOGIC_INPUT_COUNT, LOGIC_MODEL_TYPES } from "../../scene/models/componentSpecs";
import type {
  FreeLabComponentType,
  FreeLabGateType,
  InputPortId,
  OutputPortId,
  PortId,
  PortKey,
  PortRef,
} from "./types";

/** The seven logic modules, in the same order as Batch H's model list. */
export const FREE_LAB_GATE_TYPES: readonly FreeLabGateType[] = LOGIC_MODEL_TYPES;

/** Every placeable component type (palette order). */
export const FREE_LAB_COMPONENT_TYPES: readonly FreeLabComponentType[] = [
  ...FREE_LAB_GATE_TYPES,
  "SWITCH",
  "LED",
];

/** Software maximum number of components in one Free Lab circuit. */
export const FREE_LAB_MAX_COMPONENTS = 12;

export interface PortLayout {
  readonly inputs: readonly InputPortId[];
  readonly outputs: readonly OutputPortId[];
}

const TWO_INPUT: PortLayout = { inputs: ["in1", "in2"], outputs: ["out"] };
const ONE_INPUT: PortLayout = { inputs: ["in1"], outputs: ["out"] };

function gatePorts(type: FreeLabGateType): PortLayout {
  return LOGIC_INPUT_COUNT[type] === 1 ? ONE_INPUT : TWO_INPUT;
}

/**
 * Ports per component type:
 *   two-input gates: in1, in2, out · NOT: in1, out · SWITCH: out · LED: in1
 */
export const PORTS: Readonly<Record<FreeLabComponentType, PortLayout>> = {
  ...(Object.fromEntries(FREE_LAB_GATE_TYPES.map((t) => [t, gatePorts(t)])) as Record<
    FreeLabGateType,
    PortLayout
  >),
  SWITCH: { inputs: [], outputs: ["out"] },
  LED: { inputs: ["in1"], outputs: [] },
};

export function isGateType(type: FreeLabComponentType): type is FreeLabGateType {
  return type !== "SWITCH" && type !== "LED";
}

/** All ports of a component type, inputs first. */
export function portsOf(type: FreeLabComponentType): readonly PortId[] {
  const p = PORTS[type];
  return [...p.inputs, ...p.outputs];
}

export function hasPort(type: FreeLabComponentType, portId: PortId): boolean {
  return portsOf(type).includes(portId);
}

export function isInputPort(portId: PortId): portId is InputPortId {
  return portId === "in1" || portId === "in2";
}

export function isOutputPort(portId: PortId): portId is OutputPortId {
  return portId === "out";
}

/** Canonical string key for a port (used in evaluation maps). */
export function portKey(ref: PortRef): PortKey {
  return `${ref.componentId}:${ref.portId}`;
}
