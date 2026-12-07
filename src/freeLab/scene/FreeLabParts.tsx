/**
 * Batch I3 — Free Lab component renderers (owner: Member A).
 *
 * Presentation only. Each part reuses a Batch H model (LogicChipModel,
 * ToggleSwitchModel, LedModel) at the contract's board-local position and
 * quarter-turn rotation; every visual state comes from props (the circuit
 * and the engine's evaluation). Shared geometries and materials come from
 * sharedAssets and are never disposed per component.
 */
import { memo } from "react";
import { footprintRect, quarterTurnsToRadians } from "../contracts/placement";
import { isGateType } from "../contracts/ports";
import type { FreeLabComponent, Signal } from "../contracts/types";
import { ContactShadow } from "../../scene/ContactShadow";
import { TextLabel } from "../../scene/TextLabel";
import { STATE } from "../../scene/palette";
import { BREADBOARD_TOP_Y, DIP, LED } from "../../scene/models/componentSpecs";
import { LedModel } from "../../scene/models/LedModel";
import { LogicChipModel } from "../../scene/models/LogicChipModel";
import { ToggleSwitchModel } from "../../scene/models/ToggleSwitchModel";
import {
  cornerBracketsGeometry,
  flatArcGeometry,
  flatRingGeometry,
  markerMaterial,
  standardMaterial,
  terminalPostGeometry,
} from "../../scene/models/sharedAssets";
import { SWITCH_TERMINAL } from "./portAnchors";
import { labelY, seatY } from "./sceneLayout";

const noRaycast = () => null;

/** Colours used for state markers (each paired with a shape or text cue). */
export const MARKER_COLORS = {
  selected: "#0b6bcb",
  unresolved: STATE.amber,
  pointed: STATE.teal,
} as const;

const SELECTION_GAP = 0.03;
const SELECTION_ARM = 0.07;
const SELECTION_BAR = 0.012;
const POINT_RING_GAP = 0.06;
const POINT_RING_WIDTH = 0.025;
const POINT_TRACK_COLOR = "#cbd5e1";

export interface FreeLabPartProps {
  component: FreeLabComponent;
  selected: boolean;
  /** LED only: the engine's lit state (null = unresolved). */
  ledSignal?: Signal;
  /** Being dragged (I4): the part floats slightly above the board. */
  lifted?: boolean;
  /** Placement preview is invalid or a move was just rejected (I4). */
  invalid?: boolean;
  /** J2: aimed at by a pointing hand; 0..1 dwell progress toward "explain". */
  pointProgress?: number;
}

function SwitchTerminal() {
  return (
    <mesh
      geometry={terminalPostGeometry(SWITCH_TERMINAL.radius, SWITCH_TERMINAL.height)}
      material={standardMaterial("pinMetal")}
      position={[SWITCH_TERMINAL.x, SWITCH_TERMINAL.baseY + SWITCH_TERMINAL.height / 2, SWITCH_TERMINAL.z]}
      raycast={noRaycast}
    />
  );
}

/** Amber ring + "?" tag: an LED whose input the engine could not resolve. */
function UnresolvedLedMarker() {
  return (
    <mesh
      name="led-unresolved-ring"
      geometry={flatRingGeometry(LED.flangeRadius + 0.03, LED.flangeRadius + 0.05)}
      material={markerMaterial(MARKER_COLORS.unresolved)}
      position={[0, BREADBOARD_TOP_Y + 0.004, 0]}
      raycast={noRaycast}
    />
  );
}

/** Corner brackets around the rotated footprint: selection by shape, not colour. */
function SelectionBrackets({ component }: { component: FreeLabComponent }) {
  const r = footprintRect(component.type, { x: 0, z: 0 }, component.rotation);
  const geometry = cornerBracketsGeometry(
    r.maxX - r.minX + 2 * SELECTION_GAP,
    r.maxZ - r.minZ + 2 * SELECTION_GAP,
    SELECTION_ARM,
    SELECTION_BAR
  );
  return (
    <mesh
      name="selection-brackets"
      geometry={geometry}
      material={markerMaterial(MARKER_COLORS.selected)}
      position={[0, BREADBOARD_TOP_Y + SELECTION_BAR / 2 + 0.002, 0]}
      raycast={noRaycast}
    />
  );
}

/** Track ring + filling arc around a part the learner is pointing at (J2). */
function PointDwellRing({ component, progress }: { component: FreeLabComponent; progress: number }) {
  const r = footprintRect(component.type, { x: 0, z: 0 }, component.rotation);
  const outer = Math.max(r.maxX - r.minX, r.maxZ - r.minZ) / 2 + POINT_RING_GAP;
  const inner = outer - POINT_RING_WIDTH;
  const y = BREADBOARD_TOP_Y + 0.006;
  return (
    <group name="point-dwell">
      <mesh geometry={flatRingGeometry(inner, outer)} material={markerMaterial(POINT_TRACK_COLOR)} position={[0, y, 0]} raycast={noRaycast} />
      {progress > 0 && (
        <mesh geometry={flatArcGeometry(inner, outer, progress)} material={markerMaterial(MARKER_COLORS.pointed)} position={[0, y + 0.002, 0]} raycast={noRaycast} />
      )}
    </group>
  );
}

function labelFor(component: FreeLabComponent, ledSignal: Signal | undefined): { text: string; accent: string } {
  if (component.type === "SWITCH") {
    return { text: `${component.label} = ${component.value}`, accent: component.value ? STATE.teal : STATE.neutral };
  }
  if (component.type === "LED") {
    const s = ledSignal ?? null;
    if (s === null) return { text: `${component.label} = ?`, accent: MARKER_COLORS.unresolved };
    return { text: `${component.label} = ${s}`, accent: s ? STATE.teal : STATE.neutral };
  }
  return { text: component.label, accent: STATE.neutral };
}

function PartModel({ component, ledSignal, invalid }: { component: FreeLabComponent; ledSignal?: Signal; invalid: boolean }) {
  if (isGateType(component.type)) {
    return (
      <>
        <LogicChipModel type={component.type} opacity={invalid ? 0.55 : undefined} />
        <ContactShadow position={[0, BREADBOARD_TOP_Y - seatY(component.type) + 0.003, 0]} size={[DIP.body.width * 1.25, DIP.body.depth * 2.2]} />
      </>
    );
  }
  if (component.type === "SWITCH") {
    return (
      <>
        <ToggleSwitchModel value={component.value} />
        <SwitchTerminal />
      </>
    );
  }
  return (
    <>
      <LedModel output={ledSignal === 1 ? 1 : 0} color="red" />
      {(ledSignal ?? null) === null && <UnresolvedLedMarker />}
    </>
  );
}

/** Height a dragged part floats above its seat. */
export const DRAG_LIFT = 0.08;

/**
 * One placed component. The outer group carries the board position (the
 * live drag preview while dragging); the rotated inner group carries the model so
 * labels and brackets stay upright and axis-aligned with the footprint.
 */
export const FreeLabPart = memo(function FreeLabPart({ component, selected, ledSignal, lifted = false, invalid = false, pointProgress }: FreeLabPartProps) {
  const label = labelFor(component, ledSignal);
  const lift = lifted ? DRAG_LIFT : 0;
  return (
    <group
      name={`free-lab-part:${component.id}`}
      position={[component.position.x, lift, component.position.z]}
      userData={{ freeLabComponentId: component.id }}
    >
      <group position={[0, seatY(component.type), 0]} rotation={[0, quarterTurnsToRadians(component.rotation), 0]}>
        <PartModel component={component} ledSignal={ledSignal} invalid={invalid} />
      </group>
      {selected && <SelectionBrackets component={component} />}
      {pointProgress !== undefined && <PointDwellRing component={component} progress={pointProgress} />}
      <TextLabel
        text={invalid ? `✕ ${label.text}` : selected ? `▸ ${label.text}` : label.text}
        width={0.34}
        position={[0, labelY(component.type), 0]}
        accent={invalid ? STATE.amber : selected ? MARKER_COLORS.selected : label.accent}
      />
    </group>
  );
});
