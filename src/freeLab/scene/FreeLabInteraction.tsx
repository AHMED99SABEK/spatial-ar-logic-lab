/**
 * Batch I4 — Free Lab input adapter (owner: Member A). Lives inside the
 * Canvas: converts pointer/touch events and hand-pinch frames into
 * board-local rays, picks parts, and drives the pure gesture machine.
 *
 * Effects are handed to the scene, which turns them into the contract's
 * intents. Nothing here mutates the circuit or validates a final change.
 * While `enabled` is false (a modal UI owns input) every event is ignored
 * and any gesture in progress is cancelled.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import type { ComponentId, FreeLabComponent } from "../contracts/types";
import { BREADBOARD_TOP_Y } from "../../scene/models/componentSpecs";
import { IDLE, stepGesture, type GestureEffect, type GestureState, type InputSource } from "./gestureMachine";
import { pickAlongRay, rayAtHeight, type Vec3Like } from "./sceneLayout";

/** A hand frame already mapped to canvas-normalized [0,1] coordinates. */
export interface HandPointerFrame {
  readonly x: number;
  readonly y: number;
  readonly grab: boolean;
  /** J2: index fingertip (canvas-normalized) while the hand holds a pointing pose. */
  readonly point?: { readonly x: number; readonly y: number } | null;
}

export interface FreeLabInteractionProps {
  /** The tilted workspace group; rays are transformed into its local space. */
  workspaceRef: React.RefObject<THREE.Group | null>;
  /** Latest renderable components (read at event time). */
  getComponents: () => readonly FreeLabComponent[];
  /** Currently selected component (for keyboard rotate). */
  getSelectedId: () => ComponentId | null;
  enabled: boolean;
  onEffects: (effects: readonly GestureEffect[]) => void;
  /** Keyboard rotate request for the selected part (+1 = counter-clockwise). */
  onRotateSelected: (id: ComponentId, delta: 1 | -1) => void;
  /** J2: part under a pointing fingertip (null = not pointing / nothing hit). */
  onPoint: (id: ComponentId | null) => void;
  /** Receives the hand-frame entry point (null on unmount). */
  registerHandInput: (handler: ((frame: HandPointerFrame | null) => void) | null) => void;
}

const RAYCASTER = new THREE.Raycaster();
const NDC = new THREE.Vector2();
const INVERSE = new THREE.Matrix4();

export function FreeLabInteraction({
  workspaceRef,
  getComponents,
  getSelectedId,
  enabled,
  onEffects,
  onRotateSelected,
  onPoint,
  registerHandInput,
}: FreeLabInteractionProps) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const stateRef = useRef<GestureState>(IDLE);
  const handDownRef = useRef(false);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const callbacks = useRef({ getComponents, getSelectedId, onEffects, onRotateSelected, onPoint });
  callbacks.current = { getComponents, getSelectedId, onEffects, onRotateSelected, onPoint };

  useEffect(() => {
    const canvas = gl.domElement;

    /** Board-local ray for canvas-normalized [0,1] coordinates. */
    const boardRay = (nx: number, ny: number): { origin: Vec3Like; dir: Vec3Like } | null => {
      const group = workspaceRef.current;
      if (!group) return null;
      NDC.set(nx * 2 - 1, -(ny * 2 - 1));
      RAYCASTER.setFromCamera(NDC, camera);
      group.updateWorldMatrix(true, false);
      INVERSE.copy(group.matrixWorld).invert();
      const o = RAYCASTER.ray.origin.clone().applyMatrix4(INVERSE);
      const d = RAYCASTER.ray.direction.clone().transformDirection(INVERSE);
      return { origin: [o.x, o.y, o.z], dir: [d.x, d.y, d.z] };
    };

    const feed = (kind: "down" | "move" | "up" | "cancel", source: InputSource, nx: number, ny: number) => {
      if (!enabledRef.current && kind !== "cancel") return;
      const rect = canvas.getBoundingClientRect();
      const ray = kind === "cancel" ? null : boardRay(nx, ny);
      const components = callbacks.current.getComponents();
      const board = ray ? rayAtHeight(ray.origin, ray.dir, BREADBOARD_TOP_Y) : null;
      const hitId = kind === "down" && ray ? pickAlongRay(ray.origin, ray.dir, components)?.id ?? null : null;
      const step = stepGesture(
        stateRef.current,
        { kind, source, screen: { x: nx * rect.width, y: ny * rect.height }, board, hitId },
        components
      );
      stateRef.current = step.state;
      if (step.effects.length) callbacks.current.onEffects(step.effects);
    };

    const normalized = (e: PointerEvent): [number, number] => {
      const rect = canvas.getBoundingClientRect();
      return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || !enabledRef.current) return;
      canvas.setPointerCapture?.(e.pointerId);
      canvas.focus({ preventScroll: true });
      feed("down", "pointer", ...normalized(e));
    };
    const onMove = (e: PointerEvent) => {
      if (stateRef.current.phase !== "idle") {
        feed("move", "pointer", ...normalized(e));
        canvas.style.cursor = stateRef.current.phase === "dragging" ? "grabbing" : "pointer";
        return;
      }
      if (e.pointerType !== "mouse" || !enabledRef.current) return;
      const [nx, ny] = normalized(e);
      const ray = boardRay(nx, ny);
      const hit = ray ? pickAlongRay(ray.origin, ray.dir, callbacks.current.getComponents()) : null;
      canvas.style.cursor = hit ? "grab" : "default";
    };
    const onUp = (e: PointerEvent) => {
      if (stateRef.current.phase === "idle") return;
      feed("up", "pointer", ...normalized(e));
      canvas.style.cursor = "default";
    };
    const onCancel = () => feed("cancel", "pointer", 0, 0);
    const onKey = (e: KeyboardEvent) => {
      if (!enabledRef.current) return;
      const selected = callbacks.current.getSelectedId();
      if (e.key === "Escape") {
        if (stateRef.current.phase !== "idle") feed("cancel", "pointer", 0, 0);
        else callbacks.current.onEffects([{ type: "select", id: null }]);
        return;
      }
      if (!selected || (e.key !== "r" && e.key !== "R")) return;
      e.preventDefault();
      callbacks.current.onRotateSelected(selected, e.shiftKey ? -1 : 1);
    };

    canvas.style.touchAction = "none";
    canvas.tabIndex = 0;
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onCancel);
    canvas.addEventListener("lostpointercapture", onUp);
    canvas.addEventListener("keydown", onKey);

    /** J2: pointing only aims while no gesture is in progress. */
    const aim = (frame: HandPointerFrame) => {
      const idle = stateRef.current.phase === "idle" && !frame.grab && enabledRef.current;
      const ray = idle && frame.point ? boardRay(frame.point.x, frame.point.y) : null;
      const hit = ray ? pickAlongRay(ray.origin, ray.dir, callbacks.current.getComponents()) : null;
      callbacks.current.onPoint(hit?.id ?? null);
    };

    registerHandInput((frame) => {
      if (!frame) {
        if (handDownRef.current) feed("cancel", "hand", 0, 0);
        handDownRef.current = false;
        callbacks.current.onPoint(null);
        return;
      }
      if (frame.grab && !handDownRef.current) feed("down", "hand", frame.x, frame.y);
      else if (frame.grab) feed("move", "hand", frame.x, frame.y);
      else if (handDownRef.current) feed("up", "hand", frame.x, frame.y);
      handDownRef.current = frame.grab;
      aim(frame);
    });

    return () => {
      registerHandInput(null);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("lostpointercapture", onUp);
      canvas.removeEventListener("keydown", onKey);
      if (stateRef.current.phase === "dragging") callbacks.current.onEffects([{ type: "clearPreview" }]);
      stateRef.current = IDLE;
    };
  }, [camera, gl, workspaceRef, registerHandInput]);

  // A modal UI took input: cancel whatever was in progress.
  useEffect(() => {
    if (enabled || stateRef.current.phase === "idle") return;
    const step = stepGesture(stateRef.current, { kind: "cancel", source: "pointer", screen: { x: 0, y: 0 }, board: null, hitId: null }, []);
    stateRef.current = step.state;
    handDownRef.current = false;
    if (step.effects.length) callbacks.current.onEffects(step.effects);
  }, [enabled]);

  return null;
}
