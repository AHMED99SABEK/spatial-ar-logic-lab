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
 *
 * Batch A interaction-stability rules (demo/professor-prototype):
 *  - INPUT OWNERSHIP (A05): an active drag is owned by the source that began
 *    it. Frames from the other source never move, re-target or release it:
 *    they are ignored while a drag is live (no accidental completion, no
 *    cross-source hijack). Ownership clears only when the drag ends
 *    (release, cancel, timeout or explicit source teardown).
 *  - SOURCE-LOCAL FRESH ENGAGEMENT (A04/A05): a pinch/press that started over
 *    empty space (no target hit) ARMS that source: it may not acquire a
 *    target by later moving over one while still held. Only a fresh
 *    grabActive rising edge from that source can begin a new grab, and the
 *    source must release first after a completed or cancelled interaction
 *    (SDD 7.2 "release before another grab").
 *  - ZERO-CONFIDENCE HAND FRAMES (A05): never begin a grab, never move or
 *    rotate anything, never commit a placement, and never refresh a live
 *    drag (they cannot extend a stale one).
 *  - BOARD LOCK + REPOSITION (A02/A03): the workspace handle moves the board
 *    only while reposition mode is intentionally enabled; the drag applies
 *    the pointer delta to the workspace transform CAPTURED AT GRAB START
 *    (identical pointer → identical pose; frame-rate independent; a
 *    stationary hand cannot accumulate motion). Palm/wrist rotation applies
 *    only to reposition drags and stays within the clamp bounds.
 *  - GRAB OFFSETS (A04): a component drag keeps the pointer's board-local
 *    offset from the component's position at grab time, so picking a gate by
 *    its edge never jumps it under the pointer. Component orientation during
 *    an ordinary drag keeps its socket-compatible yaw (no wrist spin);
 *    explicit `rotateComponent` turns a held gate by a bounded step.
 *
 * Batch C interactive-switch rules (demo/professor-prototype):
 *  - Input switches are TOGGLE targets (scene-local `input-switch` kind),
 *    never draggable: a fresh confirmed pinch/press acquires the switch,
 *    holding NEVER toggles, and exactly one `input-toggle` event fires on a
 *    deliberate release over the SAME switch. Releasing elsewhere (including
 *    over the other switch), pointercancel/lost-capture, tracking loss,
 *    zero-confidence frames, camera/mirror changes (source teardown) and
 *    workspace reset all CANCEL — never toggle.
 *  - Switch presses reuse the Batch A rules verbatim: source ownership
 *    (hand frames never complete a pointer's press and vice versa),
 *    zero-confidence inertness, the tracking-loss grace window and
 *    source-local fresh engagement (a pinch that began in empty space
 *    cannot slide onto a switch and press it).
 *  - The input VALUE lives in the authoritative store; the controller only
 *    emits the toggle intent. One accepted interaction → one event → one
 *    input change → one lesson-flow notification (C04).
 */

import type {
  InteractionFrame,
  InteractionTarget,
  PlacementOutcome,
  TransformCommand,
} from "../types/interaction";
import { findSnapCandidate, type SocketAnchor, type SnapCandidate } from "./snap";
import {
  clampComponentPosition,
  clampWorkspaceTransform,
  type WorkspaceTransform,
} from "./clamp";
import type { GateType, SocketOccupancy } from "../types/circuit";

/**
 * Seconds without a frame before an active drag is cancelled (grace window).
 * Generous on purpose: a touch user may press, hesitate, then drag; and
 * pointermove dispatch cadence varies by browser/device. Hand tracking
 * (15–20 FPS) can also have 60ms+ gaps; 350ms cancelled healthy drags.
 */
export const TRACKING_LOSS_GRACE_MS = 1200;

/** Hand frames must carry at least this confidence to act (A05). The
 *  recognizer gates acceptance at minConfidence (≥ 0.4) itself; a frame at
 *  or below 0 is its synthetic tracking-loss shape. */
export const HAND_MIN_CONFIDENCE = 0.0001;

export interface ComponentEntity {
  id: string;
  gateType: GateType;
  position: [number, number, number];
  yaw: number;
  /** Spawn/home position in staging, used for cancel/invalid return. */
  stagingPosition: [number, number, number];
  locked: boolean;
}

/**
 * Batch C scene-local target for the interactive A/B input switches.
 * The FROZEN shared InteractionTarget union is untouched: the R3F bridge's
 * hit test converts the scene graph's `input-switch` userData into this
 * shape. Switches are toggles, never draggable — no transform, no snap,
 * no placement. Acquisition → deliberate release on the SAME switch →
 * exactly one `input-toggle` event.
 */
export type SwitchTarget = { kind: "input-switch"; id: "a" | "b" };

export interface HitTestResult {
  target: InteractionTarget | SwitchTarget;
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
    /** Source that began the drag — the only source that can drive it. */
    source: "hand" | "pointer";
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
    /** A02: workspace transform captured at grab start — the pointer delta
     *  is applied to THIS, never to the (moving) current pose. */
    grabWorkspace: WorkspaceTransform;
    /** A04: pointer's board-local offset from the component's grab-time
     *  position, preserved through the drag so the gate never jumps. */
    grabOffset: [number, number, number];
  } | null;
  hoverTarget: InteractionTarget | null;
  snapPreview: SnapCandidate | null;
  /**
   * Batch C02: a pinch/press acquired on an input switch and is being held.
   * Nothing moves — the switch toggles ONLY on a deliberate release over
   * the SAME switch; any other end (cancel, tracking loss, source teardown,
   * release elsewhere) is a cancellation. Exactly like an activeDrag it is
   * owned by the source that began it (A05 ownership rules).
   */
  activeSwitchPress: {
    target: SwitchTarget;
    source: "hand" | "pointer";
    lastFrameTime: number;
  } | null;
  /** Batch C01: hovered input switch (visual feedback only). */
  hoverSwitch: SwitchTarget | null;
}

/** Per-source engagement bookkeeping (A04/A05). */
interface SourceEngagement {
  /** Source is currently sending grabActive=true frames. */
  pressed: boolean;
  /** A press over empty space (or a refused/locked target): this press may
   *  not acquire a target later while still held. */
  blocked: boolean;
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
    }
  | {
      /** Batch B03: a grab was attempted on a locked (lesson-order) inventory
       *  component. Surfaces the why-it's-locked explanation; no state
       *  changed. targetId identifies the refused component. */
      type: "component-locked";
      targetId: string;
      gateType: GateType;
    }
  | {
      /** Batch C02: a deliberate pinch/press acquired on an input switch and
       *  was released over the SAME switch — toggle that input exactly once.
       *  Emitted only on the commit path; every other end is silent. The
       *  value itself lives in the authoritative store; the UI applies the
       *  single input-toggle action. */
      type: "input-toggle";
      switchId: "a" | "b";
    };

/** Vertical NDC band re-exported for hosts that normalize scene transforms
 *  (definition in clamp.ts). */
export { VISIBLE_NDC_BAND } from "./clamp";

/** Pointer-drag sensitivity for board repositioning (NDC per full drag). */
export const REPOSITION_SENSITIVITY = { x: 4, y: 2 } as const;

export class SceneController {
  private state: SceneState;
  private deps: SceneControllerDeps;
  private listeners: ((event: SceneEvent) => void)[] = [];
  /** Whether the workspace may be moved/rotated via the perimeter handle. */
  private repositionEnabled = false;

  constructor(deps: SceneControllerDeps, initial?: Partial<SceneState>) {
    this.deps = deps;
    this.state = {
      components: [],
      workspace: { position: [0, -0.8, -4], yaw: 0 },
      activeDrag: null,
      hoverTarget: null,
      snapPreview: null,
      activeSwitchPress: null,
      hoverSwitch: null,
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

  isRepositionEnabled(): boolean {
    return this.repositionEnabled;
  }

  /**
   * A02 requirement 3–6: enable/disable the board's reposition mode. The
   * board is locked (default) during normal Build/Test interaction; only an
   * intentionally enabled reposition mode permits handle drags. Changing the
   * mode during an active handle drag cancels it safely.
   */
  setRepositionEnabled(enabled: boolean): void {
    if (this.repositionEnabled === enabled) return;
    this.repositionEnabled = enabled;
    const drag = this.state.activeDrag;
    if (!enabled && drag && drag.target.kind === "workspace-handle") {
      // Leaving reposition mode mid-drag: cancel, never commit — the
      // workspace keeps its current clamped transform (no snap-back jumps).
      this.clearDrag();
    }
  }

  /** A02 requirement 7: reset the board to its home transform. */
  resetWorkspace(): void {
    this.setRepositionEnabled(false);
    // C02: reset cancels any held switch press (a stale press must never
    // toggle after the board state it referenced is gone).
    this.clearSwitchPress();
    const home: WorkspaceTransform = {
      position: [0, -0.8, -4],
      yaw: 0,
    };
    this.state = { ...this.state, workspace: home };
    this.emit({
      type: "transform",
      command: {
        target: { kind: "workspace-handle", id: "workspace-perimeter" },
        position: home.position,
        quaternion: yawToQuaternion(home.yaw),
        phase: "move",
      },
    });
  }

  /** Spawn a new gate instance in staging (SDD 6.4).
   *  Idempotent per id (Batch B04): a component with the same id is never
   *  duplicated — reissuing a spawn for an existing instance is a no-op, so
   *  repeated button presses, rerenders and StrictMode double-invocations
   *  cannot mint duplicates. */
  spawnGate(
    gateType: GateType,
    stagingPosition: [number, number, number],
    id: string
  ): string {
    if (this.findComponent(id)) return id;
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

  /**
   * Batch B (B01/B02/B06): move an UNPLACED component's home slot (its
   * staging position, and its position unless it is mid-drag) — used when
   * the responsive tray switches arrangement. A held or locked component is
   * never teleported (B05: no interrupting active drags).
   */
  setComponentStaging(id: string, stagingPosition: [number, number, number]): void {
    const component = this.findComponent(id);
    if (!component || component.locked) return;
    component.stagingPosition = [...stagingPosition] as [number, number, number];
    const drag = this.state.activeDrag;
    const held =
      drag !== null && drag.target.kind === "component" && drag.target.id === id;
    if (!held) {
      component.position = [...stagingPosition] as [number, number, number];
      this.emit({
        type: "transform",
        command: { target: { kind: "component", id }, position: [...stagingPosition], phase: "move" },
      });
    }
  }

  removeComponent(id: string): void {
    this.state = {
      ...this.state,
      components: this.state.components.filter((c) => c.id !== id),
    };
  }

  /**
   * Batch B04/B05: the UI's spawn-command entry point. Refuses duplicates
   * (placed or unplaced instance of the type already exists) and lesson
   * order (XOR before AND) — a pressed tile can therefore never mint a
   * second copy. Returns the id of the created instance, or null when
   * refused. The caller decides fallback behavior (e.g. highlighting the
   * existing instance instead).
   */
  requestInventorySpawn(
    gateType: GateType,
    stagingPosition: [number, number, number],
    id: string,
    occupancy: SocketOccupancy
  ): string | null {
    if (this.spawnBlocked(gateType, occupancy)) return null;
    return this.spawnGate(gateType, stagingPosition, id);
  }

  /**
   * Batch B (B04): guided-order duplicate guard. At most one instance per
   * required gate type, and a gate whose socket is already filled is never
   * re-spawned. Returns true when the spawn must be refused.
   */
  private spawnBlocked(gateType: GateType, occupancy: SocketOccupancy): boolean {
    // Placed gates never respawn (socket filled — the placed instance IS
    // the one instance), and the lesson inventory is one-per-type: no
    // existing instance of the type → no second copy. Non-lesson gate
    // types (OR/NOT harness path) follow the same one-instance rule.
    if ((Object.values(occupancy) as string[]).some((g) => g === gateType)) {
      return true;
    }
    return this.state.components.some((c) => c.gateType === gateType);
  }

  /**
   * Batch B03: true when the guided lesson order holds this gate type back
   * (AND pending → XOR not grabbable yet). Sockets already filled never
   * count — that case is "placed", not "locked".
   */
  private lessonOrderLocks(
    gateType: GateType,
    occupancy: SocketOccupancy
  ): boolean {
    if (gateType !== "XOR") return false;
    return occupancy.gate_slot_1 === null;
  }

  /**
   * Batch B01: ONE authoritative inventory — exactly the required gates,
   * never more. Idempotent: removes extraneous duplicates of the required
   * types and (re)creates missing instances at their tray slots without
   * touching existing components (held or placed ones keep their state).
   * When a required gate's socket is already filled but no component
   * exists (restart with persisted occupancy, or a sync racing the
   * placement event), the instance is created AT its socket, locked — the
   * socket occupancy is the authority, and a placed gate must never
   * respawn in the tray. Returns the ids that exist after synchronization.
   */
  syncInventory(
    placements: ReadonlyArray<{
      id: string;
      gateType: "AND" | "XOR";
      stagingPosition: [number, number, number];
    }>,
    occupancy: SocketOccupancy
  ): string[] {
    // Drop duplicates of a required type beyond the authoritative instance,
    // and any non-required stray a legacy spawn path may have minted.
    this.state = {
      ...this.state,
      components: this.state.components.filter((c) => {
        if (c.gateType !== "AND" && c.gateType !== "XOR") return true;
        const placement = placements.find((p) => p.gateType === c.gateType);
        if (c.id === placement?.id) return true;
        // A component of a required type but with a different id is a stray
        // duplicate UNLESS it is placed in its socket (occupancy matches).
        return (Object.values(occupancy) as string[]).some((g) => g === c.gateType);
      }),
    };
    for (const placement of placements) {
      const placedSocketId = (Object.keys(occupancy) as Array<keyof SocketOccupancy>).find(
        (socketId) => occupancy[socketId] === placement.gateType
      );
      const existing = this.findComponent(placement.id);
      if (existing) {
        if (placedSocketId) {
          // Reconcile: occupancy says placed — the instance lives in its
          // socket, locked, whatever its interim state was.
          const anchor = this.deps.socketAnchors.find(
            (a) => a.socketId === placedSocketId
          );
          if (anchor && !existing.locked) {
            existing.position = [...anchor.position] as [number, number, number];
            existing.yaw = anchor.allowedYaw;
            existing.locked = true;
          }
        } else {
          // Keep the authoritative slot as the home, without teleporting a
          // held component (B05).
          this.setComponentStaging(placement.id, placement.stagingPosition);
        }
        continue;
      }
      if (placedSocketId) {
        // Missing instance for a FILLED socket: create it AT the socket,
        // locked (placed gates never respawn in the tray).
        const anchor = this.deps.socketAnchors.find((a) => a.socketId === placedSocketId);
        if (anchor) {
          this.spawnGate(placement.gateType, [...anchor.position] as [number, number, number], placement.id);
          const created = this.findComponent(placement.id);
          if (created) {
            created.position = [...anchor.position] as [number, number, number];
            created.yaw = anchor.allowedYaw;
            created.locked = true;
          }
        }
        continue;
      }
      this.spawnGate(placement.gateType, placement.stagingPosition, placement.id);
    }
    return this.state.components.map((c) => c.id);
  }

  /** Apply an input frame from any source (hand or pointer). */
  handleFrame(frame: InteractionFrame, occupancy: SocketOccupancy): void {
    const now = frame.timestamp;
    const drag = this.state.activeDrag;

    if (drag && now - drag.lastFrameTime > TRACKING_LOSS_GRACE_MS) {
      this.cancelActiveDrag("tracking-lost");
      return;
    }
    const press = this.state.activeSwitchPress;
    if (press && now - press.lastFrameTime > TRACKING_LOSS_GRACE_MS) {
      // Stale press (total silence past the grace window): cancel — the
      // frame that arrives late must be inert for it (a late release can
      // never toggle a press that tracking already lost).
      this.clearSwitchPress();
      return;
    }

    // A05: a zero-confidence hand frame never acts — it cannot grab, move,
    // rotate, commit, or refresh a live drag/press.
    const deadHand = frame.source === "hand" && !this.handFrameActionable(frame);

    if (drag) {
      if (frame.source === drag.source && deadHand && !frame.grabActive) {
        // The recognizer's synthetic loss-release (Q017 P0-3): a hand
        // release with confidence 0 is tracking loss, never a deliberate
        // release — cancel, never commit.
        this.cancelActiveDrag("tracking-lost");
        return;
      }
      if (drag.source !== frame.source || deadHand) {
        // A05 ownership: only the owning source drives the live drag; other
        // sources and inert hand frames are ignored here. The frame also
        // never counts as engagement for the other source.
        this.trackEngagement(frame, deadHand);
        return;
      }
      if (frame.grabActive) {
        if (drag.target.kind === "component") this.dragComponent(frame, occupancy);
        else this.dragWorkspace(frame);
        return;
      }
      this.releaseDrag(occupancy);
      return;
    }

    if (press) {
      // Batch C02: switch activation FSM — reuses the drag rules verbatim.
      if (frame.source === press.source && deadHand && !frame.grabActive) {
        // Synthetic loss-release: tracking loss, never a deliberate toggle.
        this.clearSwitchPress();
        return;
      }
      if (press.source !== frame.source || deadHand) {
        // A05 ownership: only the owning source may drive or release the
        // press; the other source's frames never count (also not as its
        // own engagement — mirrored from the drag branch above).
        this.trackEngagement(frame, deadHand);
        return;
      }
      if (frame.grabActive) {
        // Held: engagement maintained. NEVER toggles while held (C02).
        press.lastFrameTime = frame.timestamp;
        return;
      }
      // Deliberate release by the owning source: commit ONLY if the
      // pointer is over the SAME switch that was acquired.
      this.clearSwitchPress();
      const hit = this.deps.hitTest(frame.normalizedPointer);
      if (hit && hit.target.kind === "input-switch" && hit.target.id === press.target.id) {
        this.emit({ type: "input-toggle", switchId: press.target.id });
      }
      // Release anywhere else (including over the other switch): cancel.
      return;
    }

    if (!drag && !press) {
      if (frame.grabActive) {
        if (deadHand) {
          this.trackEngagement(frame, true);
          return; // A05: zero-confidence cannot begin a grab.
        }
        this.tryBeginGrab(frame, occupancy);
        return;
      }
      // Idle: update hover highlight only.
      this.trackEngagement(frame, false);
      if (frame.source === "hand" && !this.handFrameActionable(frame)) return;
      const hit = this.deps.hitTest(frame.normalizedPointer);
      const hoverSwitch =
        hit && hit.target.kind === "input-switch" ? hit.target : null;
      const hoverTarget: InteractionTarget | null =
        hit && hit.target.kind !== "input-switch" ? hit.target : null;
      this.state = {
        ...this.state,
        hoverTarget,
        hoverSwitch,
        snapPreview: null,
      };
    }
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
    // C02: total silence cancels a held switch press the same way — a
    // stale press can never toggle on a late release.
    const press = this.state.activeSwitchPress;
    if (press && now - press.lastFrameTime > TRACKING_LOSS_GRACE_MS) {
      this.clearSwitchPress();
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
    this.clearDrag();
    void reason;
  }

  /**
   * A05 requirement 9: cancel input state for one source (tracking
   * disabled, camera interruption, mirror change, session replacement).
   * Cancels a drag owned by that source; blocks its held grab; clears its
   * hover contribution. The other source's interaction is untouched.
   */
  cancelSource(source: "hand" | "pointer", reason: "user" | "tracking-lost" = "tracking-lost"): void {
    const drag = this.state.activeDrag;
    if (drag && drag.source === source) {
      this.cancelActiveDrag(reason);
    }
    // C02: a switch press owned by the cancelled source is disarmed the
    // same way — cancel, never toggle (mirror/camera change, tracking
    // toggle-off, pointercancel, lost capture, session replacement).
    const press = this.state.activeSwitchPress;
    if (press && press.source === source) {
      this.clearSwitchPress();
    }
    this.engagement.set(source, { pressed: false, blocked: false });
  }

  /**
   * A04 requirement 5: explicit bounded rotation for a HELD component (the
   * deliberate replacement for wrist-driven spin). Applies yaw around the
   * grabbed pose, keeps socket-compatible orientation via the normal snap
   * validation, and refreshes the live snap preview.
   */
  rotateHeldComponent(deltaYaw: number, occupancy: SocketOccupancy): void {
    const drag = this.state.activeDrag;
    if (!drag || drag.target.kind !== "component") return;
    const component = this.findComponent(drag.target.id);
    if (!component || component.locked) return;
    component.yaw = drag.grabbedYaw + deltaYaw;
    drag.moved = true;
    this.refreshSnapPreviewFor(drag, component, occupancy);
    this.emit({
      type: "transform",
      command: {
        target: drag.target,
        position: component.position,
        quaternion: yawToQuaternion(component.yaw),
        phase: "move",
      },
    });
  }

  private engagement = new Map<"hand" | "pointer", SourceEngagement>([
    ["hand", { pressed: false, blocked: false }],
    ["pointer", { pressed: false, blocked: false }],
  ]);

  /** True when a hand frame is allowed to act at all (A05). */
  private handFrameActionable(frame: InteractionFrame): boolean {
    return frame.confidence > HAND_MIN_CONFIDENCE;
  }

  /**
   * Track per-source engagement state (A04/A05). A press that began over
   * empty space / a refused target marks the source BLOCKED for the rest of
   * the press; only a fresh rising edge (release → press) can grab again.
   */
  private trackEngagement(frame: InteractionFrame, dead: boolean): void {
    const e = this.engagement.get(frame.source)!;
    if (frame.grabActive) {
      if (!e.pressed) {
        // Rising edge: a fresh press starts unblocked unless the frame
        // itself is inert (zero-confidence).
        e.pressed = true;
        e.blocked = dead;
      }
    } else {
      e.pressed = false;
      e.blocked = false;
    }
  }

  /**
   * Grab attempt on a grabActive rising edge (A04). A pinch started over
   * empty space (a previously blocked press) must not acquire a target by
   * moving over it while held.
   */
  private tryBeginGrab(frame: InteractionFrame, occupancy: SocketOccupancy): void {
    this.trackEngagement(frame, false);
    const e = this.engagement.get(frame.source)!;
    if (e.blocked) {
      return; // this press began with nothing (or was dead): it cannot grab
    }

    const hit = this.deps.hitTest(frame.normalizedPointer);
    if (!hit) {
      // SDD 7.2.4: no target → no drag begins. The press stays blocked
      // until release (A04 requirement 2).
      e.blocked = true;
      return;
    }

    // Batch C02: an input switch is a TOGGLE, not a drag target. A fresh
    // confirmed pinch/press over a switch acquires the press (visual
    // engagement); the toggle itself happens only on a deliberate release
    // over the SAME switch. Switches never become drags (C07/C08).
    if (hit.target.kind === "input-switch") {
      this.state = {
        ...this.state,
        activeSwitchPress: {
          target: hit.target,
          source: frame.source,
          lastFrameTime: frame.timestamp,
        },
        hoverTarget: null,
        hoverSwitch: hit.target,
        snapPreview: null,
      };
      return;
    }

    if (hit.target.kind === "component") {
      const component = this.findComponent(hit.target.id);
      if (!component) {
        e.blocked = true;
        return;
      }
      if (component.locked) {
        e.blocked = true;
        return;
      }
      // Batch B03: XOR (and any lesson-order-locked gate) stays visible in
      // the tray but cannot be grabbed prematurely — the refusal carries the
      // component id so the UI can explain the locked state. Locked means
      // placed-in-socket OR held back by the guided order (gate type placed
      // in NO socket yet while another required gate is still pending).
      const placedInSocket = (Object.values(occupancy) as string[]).some(
        (gate) => gate === component.gateType
      );
      if (placedInSocket) {
        e.blocked = true;
        return;
      }
      if (this.lessonOrderLocks(component.gateType, occupancy)) {
        e.blocked = true;
        this.emit({
          type: "component-locked",
          targetId: component.id,
          gateType: component.gateType,
        });
        return;
      }
    } else {
      // Workspace handle: only in reposition mode (A02/A03). Locked → the
      // press is blocked, so a later move over a gate cannot grab it either.
      if (!this.repositionEnabled) {
        e.blocked = true;
        return;
      }
    }

    const palmYaw = frame.palmQuaternion ? yawFromQuaternion(frame.palmQuaternion) : null;
    const component = hit.target.kind === "component" ? this.findComponent(hit.target.id) : undefined;
    const grabbedYaw = component ? component.yaw : this.state.workspace.yaw;
    // A04 requirement 7/8: the drag plane is the SOCKET-ROW height
    // (boardSocketWorldY semantics — the production SceneBridge converts
    // through the inverse board matrix), so drag coordinates, socket
    // anchors and the render group agree in board-local space. The
    // grab-plane Y is captured at grab time from the component's position.
    const grabPlaneY = component ? component.position[1] : 0;
    const world = component
      ? this.deps.pointerToWorld(frame.normalizedPointer, grabPlaneY)
      : [0, 0, 0];
    // A04 review check 3: the offset is HORIZONTAL ONLY. The plane-vs-gate
    // height difference would otherwise put a y component (~0.34) into the
    // offset, lifting the held gate above the board and consuming most of
    // the snap radius in the vertical axis — a drop visually centered on
    // the socket could miss. Horizontal pick-up accuracy is preserved;
    // vertical placement stays at the plane/anchor height by construction.
    const grabOffset: [number, number, number] = component
      ? [world[0] - component.position[0], 0, world[2] - component.position[2]]
      : [0, 0, 0];

    this.state = {
      ...this.state,
      hoverTarget: null,
      snapPreview: null,
      activeDrag: {
        target: hit.target,
        source: frame.source,
        grabPointer: { ...frame.normalizedPointer },
        grabbedYaw,
        grabbedPalmYaw: palmYaw,
        lastFrameTime: frame.timestamp,
        moved: false,
        grabPlaneY,
        grabWorkspace: {
          position: [...this.state.workspace.position] as [number, number, number],
          yaw: this.state.workspace.yaw,
        },
        grabOffset,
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
    // Horizontal offset only (see tryBeginGrab): the held gate tracks the
    // pointer in x/z and stays at the drag-plane height in y — the same
    // height as the socket anchors, so the full snap radius is available
    // in the plane where placement is decided.
    const target: [number, number, number] = [
      world[0] - drag.grabOffset[0],
      world[1],
      world[2] - drag.grabOffset[2],
    ];
    const clamped = clampComponentPosition(target, planeY);

    // A03 requirements 1/4: an ordinary drag NEVER applies wrist/palm yaw —
    // the component keeps its grabbed (socket-compatible) orientation.
    // Deliberate rotation is rotateHeldComponent's job, not the wrist's.
    const yaw = drag.grabbedYaw;

    component.position = clamped;
    component.yaw = yaw;
    drag.lastFrameTime = frame.timestamp;
    drag.moved = true;

    this.refreshSnapPreviewFor(drag, component, occupancy);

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

  private refreshSnapPreviewFor(
    drag: NonNullable<SceneState["activeDrag"]>,
    component: ComponentEntity,
    occupancy: SocketOccupancy
  ): void {
    const preview = findSnapCandidate(
      component.yaw,
      component.position,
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
  }

  private dragWorkspace(frame: InteractionFrame): void {
    const drag = this.state.activeDrag!;
    // A02: only reposition mode moves the board; a mode change during the
    // drag cancels it, so this guard is defense in depth.
    if (!this.repositionEnabled) {
      this.clearDrag();
      return;
    }
    // A02 root fix: apply the pointer delta to the transform captured at
    // GRAB START. Identical pointer → identical pose; no per-frame
    // accumulation; frame-rate independent.
    const dx = frame.normalizedPointer.x - drag.grabPointer.x;
    const dy = frame.normalizedPointer.y - drag.grabPointer.y;
    const base = drag.grabWorkspace;

    // A03 requirements 2/3: rotation is intentional and bounded — palm yaw
    // drives the board ONLY in reposition mode, around the grabbed pose,
    // clamped by clampWorkspaceTransform.
    let yaw = base.yaw;
    if (frame.palmQuaternion) {
      const palmYaw = yawFromQuaternion(frame.palmQuaternion);
      const basePalm = drag.grabbedPalmYaw ?? palmYaw;
      yaw = drag.grabbedYaw + (palmYaw - basePalm);
    }

    const candidate: WorkspaceTransform = {
      position: [
        base.position[0] + dx * REPOSITION_SENSITIVITY.x,
        base.position[1] - dy * REPOSITION_SENSITIVITY.y,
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

    this.engagement.set(drag.source, { pressed: false, blocked: false });

    if (drag.target.kind === "component") {
      this.emit({ type: "snap-preview", targetId: drag.target.id, preview: null });
    }

    if (target.kind === "workspace-handle") {
      this.emit({ type: "transform", command: { target, phase: "release" } });
      this.clearDrag();
      return;
    }

    const component = this.findComponent(target.id);
    this.clearDrag();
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
      this.returnToStaging(component, target, "release");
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

  /** Return an unlocked component to staging (cancel/empty-space path). */
  private returnToStaging(
    component: ComponentEntity,
    target: InteractionTarget,
    phase: "cancel" | "release"
  ): void {
    if (component.locked) return;
    component.position = [...component.stagingPosition] as [number, number, number];
    component.yaw = 0;
    this.emit({
      type: "transform",
      command: { target, position: component.stagingPosition, phase },
    });
  }

  private clearDrag(): void {
    this.state = { ...this.state, activeDrag: null, snapPreview: null };
  }

  /** C02: end a held switch press WITHOUT toggling (cancellation path). */
  private clearSwitchPress(): void {
    if (!this.state.activeSwitchPress) return;
    this.state = { ...this.state, activeSwitchPress: null };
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
