/**
 * SceneController — Member 2. The single authority for target selection,
 * transforms, snap preview and commit (INTEGRATION_CONTRACTS.md).
 *
 * It is deliberately Three.js-free and React-free: it consumes
 * InteractionFrames (from hand tracking OR pointer/touch, same contract) and
 * emits TransformCommands / PlacementOutcomes that the R3F layer applies.
 * This keeps the full gesture/priority state machine unit-testable.
 *
 * SDD 7.2 rules implemented here:
 *  - active drag owns the gesture until release, cancel, or tracking timeout
 *  - component hitboxes beat the perimeter handle on overlap
 *  - no target hit on grab start → no drag begins
 *  - one pinch/release sequence produces exactly one interaction result
 *  - release must occur before another grab can begin
 */

import type {
  InteractionFrame,
  InteractionTarget,
  PlacementOutcome,
  TransformCommand,
} from "../types/interaction";
import { findSnapCandidate, type SocketAnchor, type SnapCandidate } from "./snap";
import { clampComponentPosition, clampWorkspaceTransform, type WorkspaceTransform } from "./clamp";
import type { GateType, SocketOccupancy } from "../types/circuit";

/**
 * Seconds without a frame before an active drag is cancelled (grace window).
 * Generous on purpose: a touch user may press, hesitate, then drag; and
 * pointermove dispatch cadence varies by browser/device. Hand tracking
 * (15–20 FPS) can also have 60ms+ gaps; 350ms cancelled healthy drags.
 */
export const TRACKING_LOSS_GRACE_MS = 1200;

export interface ComponentEntity {
  id: string;
  gateType: GateType;
  position: [number, number, number];
  yaw: number;
  /** Spawn/home position in staging, used for cancel/invalid return. */
  stagingPosition: [number, number, number];
  locked: boolean;
}

export interface HitTestResult {
  target: InteractionTarget;
  depth: number;
}

export interface SceneControllerDeps {
  /** Map a normalized pointer to a hit target. Depth = distance along ray. */
  hitTest: (pointer: { x: number; y: number }) => HitTestResult | null;
  /** Map a normalized pointer to a world point on the active drag plane. */
  pointerToWorld: (
    pointer: { x: number; y: number },
    dragPlaneY: number
  ) => [number, number, number];
  socketAnchors: readonly SocketAnchor[];
  snapRadius: number;
}

export interface SceneState {
  components: ComponentEntity[];
  workspace: WorkspaceTransform;
  activeDrag: {
    target: InteractionTarget;
    grabPointer: { x: number; y: number };
    grabbedYaw: number;
    grabbedPalmYaw: number | null;
    lastFrameTime: number;
    moved: boolean;
    /** Frozen drag-plane anchor: the component's position at grab time
     *  (SDD 7.1 "camera-facing drag plane at the object's initial depth").
     *  Recomputing it from the moving position each frame makes the plane
     *  jitter and drags diverge from the pointer. */
    grabPlaneY: number;
  } | null;
  hoverTarget: InteractionTarget | null;
  snapPreview: SnapCandidate | null;
}

export type SceneEvent =
  | { type: "transform"; command: TransformCommand }
  | { type: "placement"; outcome: PlacementOutcome }
  | { type: "tracking-lost-cancel" }
  | {
      /** Live snap preview during a component drag: the socket the gate
       *  would land in, and whether it would be accepted. null on clear. */
      type: "snap-preview";
      targetId: string;
      preview: { socketId: string; compatible: boolean } | null;
    }
  | {
      /** Transient visual pulse after a rejected drop (SDD 6.5 red feedback).
       *  The renderer clears it; the controller carries no timers. */
      type: "invalid-flash";
      targetId: string;
      reason: string;
    };

export class SceneController {
  private state: SceneState;
  private deps: SceneControllerDeps;
  private listeners: ((event: SceneEvent) => void)[] = [];

  constructor(deps: SceneControllerDeps, initial?: Partial<SceneState>) {
    this.deps = deps;
    this.state = {
      components: [],
      workspace: { position: [0, -0.8, -4], yaw: 0 },
      activeDrag: null,
      hoverTarget: null,
      snapPreview: null,
      ...initial,
    };
  }

  /**
   * Replace the hit-test/pointer-mapping deps. The pure/test constructor
   * takes stubs; the R3F canvas injects raycast-backed implementations
   * once mounted. Same contract, real geometry.
   */
  setDeps(deps: SceneControllerDeps): void {
    this.deps = deps;
  }

  subscribe(listener: (event: SceneEvent) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  getState(): Readonly<SceneState> {
    return this.state;
  }

  /** Spawn a new gate instance in staging (SDD 6.4). */
  spawnGate(
    gateType: GateType,
    stagingPosition: [number, number, number],
    id: string
  ): string {
    const component: ComponentEntity = {
      id,
      gateType,
      position: [...stagingPosition] as [number, number, number],
      yaw: 0,
      stagingPosition: [...stagingPosition] as [number, number, number],
      locked: false,
    };
    this.state = { ...this.state, components: [...this.state.components, component] };
    return id;
  }

  removeComponent(id: string): void {
    this.state = {
      ...this.state,
      components: this.state.components.filter((c) => c.id !== id),
    };
  }

  /** Apply an input frame from any source (hand or pointer). */
  handleFrame(frame: InteractionFrame, occupancy: SocketOccupancy): void {
    const now = frame.timestamp;
    const drag = this.state.activeDrag;

    if (drag && now - drag.lastFrameTime > TRACKING_LOSS_GRACE_MS) {
      this.cancelActiveDrag("tracking-lost");
      return;
    }

    if (frame.grabActive && drag && drag.target.kind === "component") {
      this.dragComponent(frame, occupancy);
      return;
    }
    if (frame.grabActive && drag && drag.target.kind === "workspace-handle") {
      this.dragWorkspace(frame);
      return;
    }

    if (frame.grabActive && !drag) {
      this.beginGrab(frame, occupancy);
      return;
    }

    if (!frame.grabActive && drag) {
      // Q017 P0-3: a hand release with confidence 0 is the recognizer's
      // SYNTHETIC tracking-loss frame (pointer at 0.5,0.5, frozen hand
      // drop) — never a genuine deliberate release. Genuine releases pass
      // the recognizer's minConfidence gate (≥ 0.5); pointer frames carry
      // confidence 1. A loss must never commit a placement: cancel.
      if (frame.source === "hand" && frame.confidence <= 0) {
        this.cancelActiveDrag("tracking-lost");
        return;
      }
      this.releaseDrag(occupancy);
      return;
    }

    // Idle: update hover highlight only.
    const hit = this.deps.hitTest(frame.normalizedPointer);
    this.state = { ...this.state, hoverTarget: hit ? hit.target : null, snapPreview: null };
  }

  /**
   * Time driver for total-silence cancellation (Q017 P0-3): frames may stop
   * ALTOGETHER (camera covered, recognizer stall, tab throttling) — no
   * next frame would ever trigger the grace check above. The host's render
   * loop calls this; an active drag whose last frame is older than the
   * grace window is cancelled without any frame arriving.
   */
  tick(now: number): void {
    const drag = this.state.activeDrag;
    if (drag && now - drag.lastFrameTime > TRACKING_LOSS_GRACE_MS) {
      this.cancelActiveDrag("tracking-lost");
    }
  }

  /** Explicit cancel (camera interrupted, tracking lost, UI request). */
  cancelActiveDrag(reason: "user" | "tracking-lost"): void {
    const drag = this.state.activeDrag;
    if (!drag) return;
    this.emit({ type: "tracking-lost-cancel" });
    if (drag.target.kind === "component") {
      this.emit({ type: "snap-preview", targetId: drag.target.id, preview: null });
      const component = this.findComponent(drag.target.id);
      if (component && !component.locked) {
        this.emit({
          type: "transform",
          command: {
            target: drag.target,
            position: component.stagingPosition,
            phase: "cancel",
          },
        });
        component.position = [...component.stagingPosition] as [number, number, number];
      }
    }
    this.state = { ...this.state, activeDrag: null, snapPreview: null };
    void reason;
  }

  private beginGrab(frame: InteractionFrame, occupancy: SocketOccupancy): void {
    const hit = this.deps.hitTest(frame.normalizedPointer);
    if (!hit) return; // SDD 7.2.4: no target → no drag begins.

    if (hit.target.kind === "component") {
      const component = this.findComponent(hit.target.id);
      if (!component || component.locked) return;
      // A gate occupying a socket is locked in place for the lesson; the
      // socket occupancy is the authority the UI reports.
      const placedInSocket = (Object.values(occupancy) as string[]).some(
        (gate) => gate === component.gateType
      );
      if (placedInSocket) return;
    }

    const palmYaw = frame.palmQuaternion ? yawFromQuaternion(frame.palmQuaternion) : null;
    const grabbedYaw =
      hit.target.kind === "component"
        ? (this.findComponent(hit.target.id)?.yaw ?? 0)
        : this.state.workspace.yaw;

    this.state = {
      ...this.state,
      activeDrag: {
        target: hit.target,
        grabPointer: { ...frame.normalizedPointer },
        grabbedYaw,
        grabbedPalmYaw: palmYaw,
        lastFrameTime: frame.timestamp,
        moved: false,
        grabPlaneY:
          hit.target.kind === "component"
            ? (this.findComponent(hit.target.id)?.position[1] ?? 0)
            : 0,
      },
    };
    this.emit({
      type: "transform",
      command: { target: hit.target, phase: "start" },
    });
  }

  private dragComponent(frame: InteractionFrame, occupancy: SocketOccupancy): void {
    const drag = this.state.activeDrag!;
    const component = this.findComponent(drag.target.id);
    if (!component) {
      this.cancelActiveDrag("tracking-lost");
      return;
    }

    const planeY = drag.grabPlaneY;
    const world = this.deps.pointerToWorld(frame.normalizedPointer, planeY);
    const clamped = clampComponentPosition(world, planeY);

    let yaw = component.yaw;
    if (frame.palmQuaternion) {
      const palmYaw = yawFromQuaternion(frame.palmQuaternion);
      const base = drag.grabbedPalmYaw ?? palmYaw;
      yaw = drag.grabbedYaw + (palmYaw - base);
    }

    component.position = clamped;
    component.yaw = yaw;
    drag.lastFrameTime = frame.timestamp;
    drag.moved = true;

    const preview = findSnapCandidate(
      yaw,
      clamped,
      this.deps.socketAnchors,
      occupancy,
      component.gateType,
      this.deps.snapRadius
    );
    this.state = { ...this.state, snapPreview: preview };

    this.emit({
      type: "snap-preview",
      targetId: drag.target.id,
      preview: preview
        ? { socketId: preview.socketId, compatible: preview.compatible }
        : null,
    });

    this.emit({
      type: "transform",
      command: {
        target: drag.target,
        position: clamped,
        quaternion: yawToQuaternion(yaw),
        phase: "move",
      },
    });
  }

  private dragWorkspace(frame: InteractionFrame): void {
    const drag = this.state.activeDrag!;
    const dx = frame.normalizedPointer.x - drag.grabPointer.x;
    const dy = frame.normalizedPointer.y - drag.grabPointer.y;
    const base = this.state.workspace;

    let yaw = base.yaw;
    if (frame.palmQuaternion) {
      const palmYaw = yawFromQuaternion(frame.palmQuaternion);
      const basePalm = drag.grabbedPalmYaw ?? palmYaw;
      yaw = drag.grabbedYaw + (palmYaw - basePalm);
    }

    const candidate: WorkspaceTransform = {
      position: [
        base.position[0] + dx * 4,
        base.position[1] - dy * 2,
        base.position[2],
      ],
      yaw,
    };
    const clamped = clampWorkspaceTransform(candidate);

    drag.lastFrameTime = frame.timestamp;
    drag.moved = true;
    this.state = { ...this.state, workspace: clamped };

    this.emit({
      type: "transform",
      command: {
        target: drag.target,
        position: clamped.position,
        quaternion: yawToQuaternion(clamped.yaw),
        phase: "move",
      },
    });
  }

  private releaseDrag(occupancy: SocketOccupancy): void {
    const drag = this.state.activeDrag!;
    const target = drag.target;

    if (drag.target.kind === "component") {
      this.emit({ type: "snap-preview", targetId: drag.target.id, preview: null });
    }

    if (target.kind === "workspace-handle") {
      this.emit({ type: "transform", command: { target, phase: "release" } });
      this.state = { ...this.state, activeDrag: null, snapPreview: null };
      return;
    }

    const component = this.findComponent(target.id);
    this.state = { ...this.state, activeDrag: null, snapPreview: null };
    if (!component) return;

    const candidate = findSnapCandidate(
      component.yaw,
      component.position,
      this.deps.socketAnchors,
      occupancy,
      component.gateType,
      this.deps.snapRadius
    );

    // Release outside every socket zone is a cancellation, not a failure
    // (SDD 6.5), and it returns the part to staging.
    if (candidate === null) {
      component.position = [...component.stagingPosition] as [number, number, number];
      component.yaw = 0;
      this.emit({
        type: "transform",
        command: { target, position: component.stagingPosition, phase: "release" },
      });
      this.emit({ type: "placement", outcome: { kind: "cancelled" } });
      return;
    }

    if (!candidate.compatible) {
      component.position = [...component.stagingPosition] as [number, number, number];
      component.yaw = 0;
      this.emit({
        type: "invalid-flash",
        targetId: target.id,
        reason: candidate.reason,
      });
      this.emit({
        type: "transform",
        command: { target, position: component.stagingPosition, phase: "release" },
      });
      this.emit({
        type: "placement",
        outcome: {
          kind: "invalid",
          socketId: candidate.socketId,
          gateType: component.gateType,
          reason: candidate.reason,
        },
      });
      return;
    }

    const anchor = this.deps.socketAnchors.find(
      (a) => a.socketId === candidate.socketId
    )!;
    component.position = [...anchor.position] as [number, number, number];
    component.yaw = anchor.allowedYaw;
    component.locked = true;
    this.emit({
      type: "transform",
      command: {
        target,
        position: component.position,
        quaternion: yawToQuaternion(anchor.allowedYaw),
        phase: "release",
      },
    });
    this.emit({
      type: "placement",
      outcome: {
        kind: "placed",
        socketId: candidate.socketId,
        gateType: component.gateType,
      },
    });
  }

  private findComponent(id: string): ComponentEntity | undefined {
    return this.state.components.find((c) => c.id === id);
  }

  private emit(event: SceneEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}

/** Yaw (rotation about Y) extracted from a quaternion. */
export function yawFromQuaternion(q: readonly [number, number, number, number]): number {
  const [, y, , w] = q;
  return 2 * Math.atan2(y, w);
}

export function yawToQuaternion(yaw: number): [number, number, number, number] {
  const half = yaw / 2;
  return [0, Math.sin(half), 0, Math.cos(half)];
}
