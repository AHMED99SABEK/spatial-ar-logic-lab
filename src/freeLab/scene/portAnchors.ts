/**
 * Batch I3 — Free Lab port anchors (owner: Member A).
 *
 * VISUAL geometry only: where a jumper wire meets a component, so wires
 * read as plugged in next to a real pin, terminal or lead. Not part of the
 * I0 contract; Member B's engine, state and UI never consume it. Logical
 * ports come from the contract (`portsOf`); this module only decides where
 * each logical port is drawn.
 *
 * Every anchor lies inside the component's derived footprint
 * (`footprintOf`), so wires never change placement validation. Anchors are
 * component-local at rotation 0 and mapped to the board with the contract's
 * `localToBoard`, so they follow quarter-turn rotation exactly.
 *
 * Exit rules (a wire leaves each anchor vertically, see wireCurve):
 *  - gates: a hole just outside the end pin's leg, inside the pin-row
 *    footprint, clear of the package body and the leg;
 *  - switch: the top of a brass output terminal on the housing, clear of
 *    the bat's swing (the bat tilts in X around Z, the terminal sits in Z);
 *  - LED: a hole at the footprint corner beside the anode lead, clear of
 *    the flange and dome.
 */
import { localToBoard } from "../contracts/placement";
import type { BoardPosition, FreeLabComponentType, PortId, QuarterTurns } from "../contracts/types";
import { isGateType, portsOf } from "../contracts/ports";
import { BREADBOARD_TOP_Y, DIP, LED, TOGGLE, dipPinXs } from "../../scene/models/componentSpecs";
import { WIRE_RADIUS } from "../../scene/models/wireCurve";

/** Wire ends dip just below the surface so they read as plugged into a hole. */
export const HOLE_Y = BREADBOARD_TOP_Y - 0.008;

/** Brass output terminal on top of the switch housing. */
export const SWITCH_TERMINAL = {
  x: 0.09,
  z: 0.05,
  radius: 0.016,
  height: 0.014,
  /** Board-local Y of the housing top (terminal base). */
  baseY: TOGGLE.housing.y + TOGGLE.housing.height,
} as const;

/** A port anchor in component-local coordinates (rotation 0). */
export interface LocalAnchor {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Gate wires land in the hole row just outside the pin legs. */
const GATE_WIRE_Z = DIP.pinRowZ + 0.024;
const GATE_END_PIN_X = Math.max(...dipPinXs());

/** LED wire hole: footprint corner, diagonal from the dome. */
const LED_CORNER = LED.flangeRadius - 0.008;

function gateAnchor(type: FreeLabComponentType, port: PortId): LocalAnchor | null {
  if (port === "out") return { x: GATE_END_PIN_X, y: HOLE_Y, z: GATE_WIRE_Z };
  if (port === "in1") {
    // NOT has a single input: centre it on the far row like in1 elsewhere.
    return { x: -GATE_END_PIN_X, y: HOLE_Y, z: -GATE_WIRE_Z };
  }
  if (port === "in2" && portsOf(type).includes("in2")) {
    return { x: -GATE_END_PIN_X, y: HOLE_Y, z: GATE_WIRE_Z };
  }
  return null;
}

/**
 * Component-local anchor of a logical port, or null when the type has no
 * such port (callers skip the wire rather than inventing an endpoint).
 */
export function localPortAnchor(type: FreeLabComponentType, port: PortId): LocalAnchor | null {
  if (!portsOf(type).includes(port)) return null;
  if (isGateType(type)) return gateAnchor(type, port);
  if (type === "SWITCH") {
    return { x: SWITCH_TERMINAL.x, y: SWITCH_TERMINAL.baseY + SWITCH_TERMINAL.height, z: SWITCH_TERMINAL.z };
  }
  // LED in1 (anode side).
  return { x: -LED_CORNER, y: HOLE_Y, z: LED_CORNER };
}

/** Board-local [x, y, z] of a port on a placed component. */
export function boardPortAnchor(
  type: FreeLabComponentType,
  position: BoardPosition,
  rotation: QuarterTurns,
  port: PortId
): readonly [number, number, number] | null {
  const local = localPortAnchor(type, port);
  if (!local) return null;
  const p = localToBoard(position, rotation, { x: local.x, z: local.z });
  return [p.x, local.y, p.z];
}

/** Minimum clearance a vertical wire keeps from the parts it starts beside. */
export const ANCHOR_CLEARANCE = WIRE_RADIUS;
