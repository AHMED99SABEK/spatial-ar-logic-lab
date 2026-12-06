/**
 * LabScene — Member 2's top-level R3F scene (SDD 6.2, 7.3).
 * Camera-relative desk-style board, staging area, perimeter handle, and the
 * unified input path: pointer/touch events and hand-interaction frames are
 * normalized to the SAME InteractionFrame contract and feed the same
 * SceneController. Touch-first is the guaranteed path (SDD Day-3 gate).
 *
 * Batch A: `mirrored` is the bridge's AUTHORITATIVE mirror flag (actual
 * camera facing + user override) — used by the video presentation, and
 * by the hand viewport mapping. `repositionMode` gates board movement
 * (A02/A03); mode and session changes cancel active drags (A05).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useAppStore } from "../store/useAppStore";
import { SIMULATOR_SURFACE } from "./palette";
import { evaluateCircuit, type SocketId } from "../types/circuit";
import type {
  InteractionFrame,
  PlacementOutcome,
  SceneCommand,
} from "../types/interaction";
import {
  SceneController,
  yawFromQuaternion,
  type HitTestResult,
  type SceneEvent,
} from "../interaction/SceneController";
import { clampWorkspaceTransform } from "../interaction/clamp";
import {
  SNAP_RADIUS,
  SOCKET_ANCHORS,
  WORKSPACE_HOME,
  WORKSPACE_TILT_RAD,
  INVENTORY_IDS,
  trayLayoutForAspect,
  BOARD,
} from "./boardLayout";
import { CircuitBoard } from "./CircuitBoard";
import { GateModule, type GateVisualState } from "./GateModule";
import { InventoryTray, slotStateFor } from "./InventoryTray";
import { WorkspaceHandle, type HandleVisualState } from "./WorkspaceHandle";
import { useT } from "../i18n";
import { bindContextLossRecovery, registerResource } from "./sceneResources";
import { hoveredGateId, gateStateWithHover } from "./hoverLayout";
import { framingFov } from "./cameraFraming";
import {
  reconcileInventoryVisuals,
  sceneGraphMembershipKey,
  type SceneVisualComponent,
} from "./inventoryVisuals";
import {
  handFrameToViewport,
  hasValidDimensions,
  isWithinViewport,
  viewportToNdc,
  type ViewportMapping,
} from "./handViewport";


/**
 * Camera pose (Q008 usability pass): elevated position over the board with
 * the view meeting the board surface at ~35° (with the flatter
 * WORKSPACE_TILT_RAD). Renders the board as a tall readable band instead of
 * the grazing sliver mobile testing reported. All board corners + staging
 * slots stay inside the visible NDC band (verified by projection math).
 */
const DEFAULT_CAMERA: [number, number, number] = [0, 4.4, 0.5];
const DEFAULT_LOOK_AT: [number, number, number] = [...WORKSPACE_HOME];
const DESK_ROTATION: [number, number, number] = [WORKSPACE_TILT_RAD, 0, 0];

/**
 * P0.02: BOARD-LOCAL is the single authoritative interaction space.
 * The controller consumes board-local socket anchors (the same space the
 * renderer uses for gates inside the workspace group), and drag mapping
 * converts pointer rays into board-local via the LIVE board matrix. The old
 * world-space anchors + fixed drag plane made dragged/placed gates render
 * double-transformed (world position parented inside the group) and would
 * desync entirely when the workspace moves.
 */

/** Live board matrix (recomputed on workspace move/rotate) and its inverse. */
function makeBoardMatrices(
  position: readonly [number, number, number],
  yaw: number
): { board: THREE.Matrix4; boardInverse: THREE.Matrix4 } {
  const euler = new THREE.Euler(DESK_ROTATION[0], yaw, 0, "YXZ");
  const board = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(euler),
    new THREE.Vector3(1, 1, 1)
  );
  return { board, boardInverse: board.clone().invert() };
}

/** World-space height of the board socket row, from the live matrix. */
function boardSocketWorldY(board: THREE.Matrix4): number {
  return new THREE.Vector3(...SOCKET_ANCHORS[0].position).applyMatrix4(board).y;
}

export interface LabSceneProps {
  onPlacementOutcome?: (outcome: PlacementOutcome) => void;
  /**
   * Batch C04: ONE authoritative input-toggle path. The scene emits the
   * deliberate switch activation (pinch/touch/mouse on the 3D switches);
   * the host applies the single input action that also serves the
   * conventional A/B buttons — store update + lessonFlow.onTestCombination
   * + test feedback, reading live state at commit time.
   */
  onInputToggle?: (switchId: "a" | "b") => void;
  /** Member 3's hand tracking will call this through a ref-registered
   *  emitter once the vision pipeline lands (contract in INTEGRATION_CONTRACTS.md). */
  handFrameEmitterRef?: React.MutableRefObject<((frame: InteractionFrame) => void) | null>;
  /** Camera-feed video element owned by Member 3's CameraFeed. When null
   *  (no camera / denied / touch-only), the scene renders over the dark
   *  fallback background instead — composition boundary per SDD 6.1. */
  videoElement?: HTMLVideoElement | null;
  /** A01: the bridge's AUTHORITATIVE resolved mirror flag (actual camera
   *  facing + user override) — the video presentation and the hand
   *  viewport mapping use the SAME value, so the reticle, the interaction
   *  ray and the video can never disagree. */
  mirrored?: boolean;
  /** A02: board reposition mode — the perimeter handle may move/rotate the
   *  board only while this is intentionally enabled; locked otherwise. */
  repositionMode?: boolean;
  /**
   * A05: receives the scene's hand-source cancel function (for the host to
   * call when the bridge reports a mirror/camera/session change that must
   * invalidate hand-side interaction). Registered once per scene; the host
   * stores it in a ref. Unregistering on unmount is the host's cleanup.
   */
  onHandCancelRegister?: (cancel: (() => void) | null) => void;
}

export function LabScene({
  onPlacementOutcome,
  onInputToggle,
  handFrameEmitterRef,
  videoElement,
  mirrored = false,
  repositionMode = false,
  onHandCancelRegister,
}: LabSceneProps) {
  // Q012 P0: the hand mapping must be built from LIVE state at emit time.
  // The emitter closure below only re-subscribes when its dependencies
  // change, so reading props/store inside it went stale (old camera
  // facing / detached video element after the camera starts or switches).
  // Refs keep the closure correct without re-creating it.
  const videoElementRef = useRef<HTMLVideoElement | null>(videoElement ?? null);
  videoElementRef.current = videoElement ?? null;
  const mirroredRef = useRef(mirrored);
  mirroredRef.current = mirrored;
  /** Canvas element registered by SceneBridge once mounted — the mapping's
   *  viewport dimensions come from THIS element's bounds, which is the
   *  actual interactive area (not window.innerWidth/Height, which differs
   *  when the canvas host is inset). */
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);

  /**
   * Q012 P0: current video→viewport mapping, evaluated NOW. Returns null
   * when geometry is unknown (video metadata not loaded / canvas not laid
   * out) — callers must not send coordinates in that case. The viewport is
   * the canvas's bounding rect; the video intrinsic size is read live.
   * A01: `mirrored` is the bridge's authoritative flag.
   */
  const getHandViewportMapping = useCallback((): ViewportMapping | null => {
    const video = videoElementRef.current;
    const canvasEl = canvasElRef.current;
    const rect = canvasEl?.getBoundingClientRect();
    const mapping: ViewportMapping = {
      mirrored: mirroredRef.current,
      videoWidth: video?.videoWidth ?? 0,
      videoHeight: video?.videoHeight ?? 0,
      viewportWidth: rect?.width ?? 0,
      viewportHeight: rect?.height ?? 0,
    };
    if (!hasValidDimensions(mapping)) return null;
    return mapping;
  }, []);
  const sockets = useAppStore((s) => s.sockets);
  const inputA = useAppStore((s) => s.inputA);
  const inputB = useAppStore((s) => s.inputB);
  const lessonPhase = useAppStore((s) => s.lessonPhase);
  const setSocketGate = useAppStore((s) => s.setSocketGate);

  const { andOutput, finalOutput } = useMemo(
    () => evaluateCircuit({ a: inputA, b: inputB }),
    [inputA, inputB]
  );

  const [components, setComponents] = useState<SceneVisualComponent[]>([]);
  const [handleState, setHandleState] = useState<HandleVisualState>("idle");
  /** Socket the dragged gate is hovering near (Q008 item 6). */
  const [snapHintSocket, setSnapHintSocket] = useState<SocketId | null>(null);
  const [workspace, setWorkspace] = useState({ position: [...WORKSPACE_HOME] as [number, number, number], yaw: 0 });
  const [contextLost, setContextLost] = useState(false);
  // Batch B02: canvas aspect drives the responsive tray arrangement. Read
  // from the canvas element (the interactive area — not the window) and
  // tracked through resize events by the SceneBridge below.
  const [canvasAspect, setCanvasAspect] = useState(0);
  /** B03: id of the inventory component whose locked grab was just refused
   *  (drives the why-locked caption in the scene and the tray hint). */
  const [lockedNoticeId, setLockedNoticeId] = useState<string | null>(null);
  /** B05: id of the inventory component the tray tile/button highlighted
   *  (attention pulse); clears after a few seconds. */
  const [highlightId, setHighlightId] = useState<string | null>(null);
  /** B05: the spawn command consumed a RESTORE (missing unplaced instance
   *  re-created) vs a REFUSAL (existing instance highlighted). */
  const [restoredNotice, setRestoredNotice] = useState<string | null>(null);
  /**
   * Batch C01: hover/engagement state of the interactive A/B switches,
   * derived from the controller's live state. Hover changes arrive with
   * idle frames (no controller event fires), so a lightweight interval
   * mirrors the controller state into React at UI rate — the controller
   * remains the authority; this is presentation-only (the reticle uses
   * the same sampling pattern). */
  const [switchVisual, setSwitchVisual] = useState<{
    a: "idle" | "hover" | "engaged";
    b: "idle" | "hover" | "engaged";
  }>({ a: "idle", b: "idle" });
  // Batch E01: hovered idle gate (from the controller's hoverTarget) —
  // presentation-only; live interaction states always win (hoverLayout).
  const [hoverId, setHoverId] = useState<string | null>(null);
  // Latest visual component list for the UI-rate hover lookup (kept in a
  // ref so the sync interval reads fresh data without re-subscribing).
  const componentsVisualRef = useRef<SceneVisualComponent[]>([]);
  // Batch E02: previous tray arrangement; a threshold crossing invalidates
  // board-local drag geometry → cancel active pointer interaction safely.
  const prevArrangementRef = useRef<"beside" | "below" | null>(null);

  // P0.02: live board matrices — recompute whenever the workspace moves or
  // rotates. The controller and drag mapping convert through boardInverse
  // so interaction targets follow the rendered board.
  const boardMatrices = useMemo(
    () => makeBoardMatrices(workspace.position, workspace.yaw),
    [workspace.position, workspace.yaw]
  );

  // --- Batch B: pre-populated inventory (B01/B02/B04) ----------------------
  // The tray layout is derived from the LIVE canvas aspect (responsive:
  // beside-board when wide, below-board on narrow phones). Until the canvas
  // reports its size, the below-board row is the safe default (it fits
  // every aspect); the sync effect re-homes slots when the real aspect
  // arrives. 0-aspect guard keeps first paint deterministic.
  const trayLayout = useMemo(
    () => trayLayoutForAspect(canvasAspect > 0 ? canvasAspect : 0.42),
    [canvasAspect]
  );

  const trayPlacements = useMemo(
    () => [
      {
        id: INVENTORY_IDS.and,
        gateType: "AND" as const,
        stagingPosition: trayLayout.slotAnd,
      },
      {
        id: INVENTORY_IDS.xor,
        gateType: "XOR" as const,
        stagingPosition: trayLayout.slotXor,
      },
    ],
    [trayLayout]
  );

  const controllerRef = useRef<SceneController | null>(null);
  // A04: scene-graph change announcer (set by SceneBridge once the canvas
  // exists) — spawn fires it to refresh the interactive-object cache.
  const canvasAnnounceRef = useRef<(() => void) | null>(null);
  // Transient invalid-flash timeout per component; kept in a ref so event
  // handling never re-creates the subscription.
  const flashTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  // --- SceneController wiring ---------------------------------------------
  // Stub deps; the in-canvas SceneBridge injects raycast-backed
  // implementations once mounted (SceneController.setDeps). P0.02: the
  // controller speaks BOARD-LOCAL (matching the renderer's group space).
  const controller =
    controllerRef.current ?? (controllerRef.current = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: () => null,
      pointerToWorld: () => [0, 0, 0] as [number, number, number],
    }));

  // Batch E02: a tray-arrangement threshold crossing (portrait ↔ landscape)
  // invalidates the board-local drag geometry for BOTH input sources — the
  // tray slots (the drag targets) re-home and the viewport mapping rebuilds
  // asynchronously. Cancel BOTH pointer and hand interactions on the flip
  // (review finding: pointer cancellation alone does not guarantee hand
  // safety — a grabbed object following a stale mapping for one frame could
  // wrong-snap). Only the in-flight drag is disarmed; placements, circuit
  // inputs and lesson progress are untouched. Same-side resizes (ordinary
  // window resizing) do NOT cancel — the predicate fires only on a
  // threshold crossing.
  useEffect(() => {
    if (canvasAspect <= 0) return;
    const prev = prevArrangementRef.current;
    const arrangement = trayLayout.arrangement;
    if (prev !== null && prev !== arrangement) {
      controller.cancelSource("pointer", "user");
      controller.cancelSource("hand", "tracking-lost");
    }
    prevArrangementRef.current = arrangement;
  }, [trayLayout, canvasAspect, controller]);

  // A02 requirements 3–6: the board is locked by default; movement is
  // permitted only while reposition mode is intentionally enabled. Mode
  // changes during an active handle drag cancel safely (controller-side).
  useEffect(() => {
    controller.setRepositionEnabled(repositionMode);
  }, [controller, repositionMode]);

  // A05 requirement 9: expose the hand-source cancel so the host can disarm
  // hand interaction when the mirror config, camera session or tracking
  // intent changes (the bridge reports those).
  useEffect(() => {
    const cancel = () => controller.cancelSource("hand", "tracking-lost");
    onHandCancelRegister?.(cancel);
    return () => onHandCancelRegister?.(null);
  }, [controller, onHandCancelRegister]);

  // Batch C01: presentation-only mirror of the controller's switch
  // hover/press state at UI rate (see switchVisual comment above).
  // Batch E01: the same interval derives the hovered idle gate from the
  // controller's hoverTarget — hover is presentation-only and never
  // overrides a live interaction state (see hoverLayout.ts).
  useEffect(() => {
    const sync = () => {
      const s = controller.getState();
      const next = {
        a: s.activeSwitchPress?.target.id === "a"
          ? "engaged"
          : s.hoverSwitch?.id === "a"
            ? "hover"
            : "idle",
        b: s.activeSwitchPress?.target.id === "b"
          ? "engaged"
          : s.hoverSwitch?.id === "b"
            ? "hover"
            : "idle",
      } as typeof switchVisual;
      setSwitchVisual((cur) =>
        cur.a === next.a && cur.b === next.b ? cur : next
      );
      // Batch E01: hover id for idle gates.
      setHoverId(hoveredGateId(s.hoverTarget, componentsVisualRef.current));
    };
    sync();
    const id = window.setInterval(sync, 100);
    return () => window.clearInterval(id);
  }, [controller]);

  /**
   * B01/B07: ONE authoritative inventory synchronization — seeds the AND
   * and XOR ICs on mount, keeps them exactly-one-per-type after any store
   * transition (placement unlock, Build/Test switch, camera/mirror change
   * causing rerenders, StrictMode double-mount) and re-homes slots when
   * the tray arrangement changes. Placed gates never respawn in the tray
   * (the controller's syncInventory refuses); the store's socket occupancy
   * stays the single progression authority. StrictMode-safe: the effect is
   * idempotent (same controller, same placements → no change).
   */
  useEffect(() => {
    const occupancy = useAppStore.getState().sockets;
    controller.syncInventory(trayPlacements, occupancy);
    // Mirror the controller's (possibly corrected) entity list into the
    // visual layer: add missing instances, drop strays the sync removed.
    // G01: the reconcile is idempotent — it returns the SAME array when
    // nothing meaningful changed, so React bails out (no commit). The
    // visual list is deliberately NOT a dependency of this effect (it used
    // to be, which re-ran the sync after every commit → render loop).
    const authoritative = controller.getState().components;
    setComponents((prev) => reconcileInventoryVisuals(prev, authoritative) as SceneVisualComponent[]);
  }, [controller, trayPlacements, sockets]);

  // Hover lookup reads the latest committed visual list from a ref.
  useEffect(() => {
    componentsVisualRef.current = components;
  }, [components]);

  useEffect(() => {
    const clearFlash = (id: string) => {
      const timers = flashTimers.current;
      const existing = timers.get(id);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        setComponents((cs) =>
          cs.map((c) => (c.id === id && c.state === "invalid-flash" ? { ...c, state: "idle" } : c))
        );
        timers.delete(id);
      }, 700);
      timers.set(id, timer);
    };

    const onEvent = (event: SceneEvent) => {
      if (event.type === "placement") {
        if (event.outcome.kind === "placed") {
          const outcome = event.outcome;
          setSocketGate(outcome.socketId as "gate_slot_1" | "gate_slot_2", outcome.gateType);
          setComponents((cs) => cs.map((c) =>
            c.gateType === outcome.gateType
              ? { ...c, state: "locked" as GateVisualState, dragging: false }
              : c
          ));
        }
        onPlacementOutcome?.(event.outcome);
      }
      if (event.type === "input-toggle") {
        // Batch C04: the single switch-activation exit point. No input
        // value is computed here — the host's one authoritative action
        // reads the live store at commit time.
        onInputToggle?.(event.switchId);
      }
      if (event.type === "transform") {
        const cmd = event.command;
        if (cmd.target.kind === "component") {
          setComponents((cs) =>
            cs.map((c) =>
              c.id === cmd.target.id
                ? {
                    ...c,
                    position: (cmd.position ?? c.position) as [number, number, number],
                    yaw: cmd.quaternion ? yawFromQuaternion(cmd.quaternion) : c.yaw,
                    state: cmd.phase === "start" || cmd.phase === "move" ? "grabbed" : c.state,
                    // Eased motion after release/cancel (placement animation,
                    // return-to-staging); 1:1 follow while dragging.
                    dragging: cmd.phase === "start" || cmd.phase === "move",
                  }
                : c
            )
          );
        } else if (cmd.position) {
          // A02 req. 8: clamp the incoming board transform so the projected
          // board stays usable inside the viewport (identical inputs produce
          // identical poses; the clamp is pure and frame-rate independent).
          const clamped = clampWorkspaceTransform({
            position: cmd.position as [number, number, number],
            yaw: cmd.quaternion ? yawFromQuaternion(cmd.quaternion) : workspace.yaw,
          });
          setWorkspace(clamped);
        }
      }
      if (event.type === "snap-preview") {
        setComponents((cs) =>
          cs.map((c) => {
            if (c.id !== event.targetId) return c;
            if (event.preview === null) {
              return c.state === "snap-ok" || c.state === "snap-bad"
                ? { ...c, state: "grabbed" }
                : c;
            }
            return {
              ...c,
              state: event.preview.compatible ? "snap-ok" : "snap-bad",
            };
          })
        );
        // Socket-side feedback (Q008 item 6): the socket under the dragged
        // gate lights up so the gate↔socket pairing reads at a glance.
        setSnapHintSocket(
          event.preview ? (event.preview.socketId as SocketId) : null
        );
      }
      if (event.type === "invalid-flash") {
        setComponents((cs) =>
          cs.map((c) => (c.id === event.targetId ? { ...c, state: "invalid-flash" } : c))
        );
        clearFlash(event.targetId);
      }
      if (event.type === "component-locked") {
        // B03: a grab on a lesson-locked inventory chip was refused — show
        // the why-locked notice on that chip and its tray pad. Transient,
        // like the invalid flash; cleared by a timeout.
        setLockedNoticeId(event.targetId);
        const noticeKey = `lock:${event.targetId}`;
        const existing = flashTimers.current.get(noticeKey);
        if (existing) clearTimeout(existing);
        flashTimers.current.set(
          noticeKey,
          setTimeout(() => setLockedNoticeId((cur) => (cur === event.targetId ? null : cur)), 2600)
        );
      }
    };
    const unsubscribe = controller.subscribe(onEvent);
    return () => {
      unsubscribe();
      for (const timer of flashTimers.current.values()) clearTimeout(timer);
      flashTimers.current.clear();
    };
  }, [controller, onPlacementOutcome, onInputToggle, setSocketGate, workspace.yaw]);

  // --- Command channel (spawn / reset) ------------------------------------
  /**
   * Batch B05: the tray tiles/buttons no longer SPAWN copies — the
   * inventory is pre-populated. A spawn-gate command now means "make the
   * requested IC grabbable and draw attention to it":
   *  - Existing unplaced instance → highlight it (amber pulse) + notice.
   *  - Placed / lesson-locked → highlight + explanation, never a copy.
   *  - Missing unplaced instance (defensive restore, allowed by the brief)
   *    → recreate at its tray slot, at most one.
   * The command therefore can never mint a duplicate (B04) and never
   * interrupts an active drag (this path only READS controller state; the
   * highlight is a visual flag on an idle chip).
   */
  const handleCommand = useCallback(
    (command: SceneCommand) => {
      if (command.type === "spawn-gate") {
        const gateType = command.gateType;
        const occupancy = useAppStore.getState().sockets;
        const inventoryId =
          gateType === "AND" ? INVENTORY_IDS.and : gateType === "XOR" ? INVENTORY_IDS.xor : null;

        // Non-lesson gate types (OR/NOT harness path) keep the legacy
        // one-instance spawn behavior via the guarded request.
        if (inventoryId === null) {
          const index = controller.getState().components.length;
          const id = `gate-${gateType}-${index}`;
          const staging: [number, number, number] = index % 2 === 0
            ? trayPlacements[0].stagingPosition
            : trayPlacements[1].stagingPosition;
          const created = controller.requestInventorySpawn(gateType, staging, id, occupancy);
          if (created) {
            setComponents((cs) => [
              ...cs,
              { id, gateType, position: [...staging], yaw: 0, state: "idle", dragging: false },
            ]);
          }
          return;
        }

        const placement = trayPlacements.find((p) => p.gateType === gateType);
        const placed = (Object.values(occupancy) as string[]).some((g) => g === gateType);
        const existing = controller
          .getState()
          .components.find((c) => c.id === inventoryId && !c.locked);
        if (placed || existing) {
          // B05: select/reveal — highlight the existing instance; no new
          // instance is ever created.
          setHighlightId(inventoryId);
          const timerKey = `hl:${inventoryId}`;
          const existingTimer = flashTimers.current.get(timerKey);
          if (existingTimer) clearTimeout(existingTimer);
          flashTimers.current.set(
            timerKey,
            setTimeout(() => setHighlightId((cur) => (cur === inventoryId ? null : cur)), 2600)
          );
          return;
        }
        // Defensive restore (B05): the valid unplaced inventory instance is
        // missing — recreate at its tray slot, at most one.
        if (placement) {
          controller.spawnGate(gateType, placement.stagingPosition, inventoryId);
          setComponents((cs) => [
            ...cs,
            {
              id: inventoryId,
              gateType,
              position: [...placement.stagingPosition] as [number, number, number],
              yaw: 0,
              state: "idle",
              dragging: false,
            },
          ]);
          setRestoredNotice(inventoryId);
          const timerKey = `rs:${inventoryId}`;
          const existingTimer = flashTimers.current.get(timerKey);
          if (existingTimer) clearTimeout(existingTimer);
          flashTimers.current.set(
            timerKey,
            setTimeout(() => setRestoredNotice((cur) => (cur === inventoryId ? null : cur)), 2600)
          );
        }
      }
      if (command.type === "reset-workspace") {
        controller.resetWorkspace();
        setWorkspace({ position: [...WORKSPACE_HOME] as [number, number, number], yaw: 0 });
      }
    },
    [controller, trayPlacements]
  );

  // A04 requirement 6: newly spawned gates must be selectable IMMEDIATELY.
  // This effect runs AFTER React has mounted the new GateModule group into
  // the three.js scene graph — the announce is therefore strictly
  // post-mount. G01: keyed on component MEMBERSHIP (ids), not the full
  // list — drags, eases and visual-state changes reuse the same groups and
  // never need a scene-graph traversal. The bridge's 1 s sweep remains as
  // a backstop.
  const membershipKey = sceneGraphMembershipKey(components);
  useEffect(() => {
    canvasAnnounceRef.current?.();
  }, [membershipKey]);

  // Expose the command channel + hand-frame entry point to the outside.
  useEffect(() => {
    if (handFrameEmitterRef) {      handFrameEmitterRef.current = (frame: InteractionFrame) => {
        // G-2 fix (GUI_UX_REPORT): the InteractionFrame contract documents
        // normalizedPointer as [0,1] origin top-left OF THE VIDEO FRAME —
        // which is what the recognizer emits (MediaPipe landmark
        // convention). The controller consumes NDC [-1,1] y-up in VIEWPORT
        // space (matching SceneBridge's pointer-event conversion at the
        // source). Q012 P0: the mapping is resolved at emit time via
        // getHandViewportMapping (live video metadata + canvas rect), and
        // frames are dropped while geometry is unknown — never guessed.
        // A01 req. 5/9: a mapped position OUTSIDE the viewport (hand over
        // the cropped-off band of the video, or an invalid geometry) never
        // acquires objects or commits placements — drop the frame.
        // Pointer frames already arrive as viewport NDC and pass through.
        let ndcPoint = frame.normalizedPointer;
        if (frame.source === "hand") {
          const mapping = getHandViewportMapping();
          if (mapping === null) return; // camera/canvas not ready yet
          const viewportPoint = handFrameToViewport(
            frame.normalizedPointer,
            mapping
          );
          if (!isWithinViewport(viewportPoint)) return;
          ndcPoint = viewportToNdc(viewportPoint);
        }
        const ndcFrame: InteractionFrame = { ...frame, normalizedPointer: ndcPoint };
        controller.handleFrame(ndcFrame, useAppStore.getState().sockets);
      };
    }
  }, [controller, handFrameEmitterRef, getHandViewportMapping]);

  const highlightSocket =
    lessonPhase === "place-and" ? "gate_slot_1" : lessonPhase === "place-xor" ? "gate_slot_2" : null;

  // Batch B: tray slot states derive from the AUTHORITATIVE socket
  // occupancy (the same source the tiles read) plus the transient
  // highlight/lock notices driven by scene events.
  const t = useT();
  // B05: restoredNotice drives a highlight pulse on the restored chip so the
  // learner sees where it reappeared (same visual channel as a tile press).
  const effectiveHighlightId = restoredNotice ?? highlightId;
  const andSlotState = slotStateFor("AND", sockets, effectiveHighlightId === INVENTORY_IDS.and);
  const xorSlotState = slotStateFor("XOR", sockets, effectiveHighlightId === INVENTORY_IDS.xor);
  const gateLocked = (id: string, state: GateVisualState): GateVisualState => {
    if (state === "grabbed" || state === "snap-ok" || state === "snap-bad" || state === "invalid-flash") {
      return state; // live interaction always wins visually
    }
    if (lockedNoticeId === id) return "invalid-flash"; // refused grab → visible pulse
    return state;
  };

  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* Camera-overlay composition boundary (SDD 6.1): Member 3's video
          feed sits UNDER a fully transparent canvas. When no camera is
          available, the neutral lab-bench surface shows through instead —
          Q012 P1: warm-white bench tones (no dark error-state look), fully
          unobstructed behind the transparent canvas. A01: `mirrored` is
          the bridge's resolved flag (actual facing + override) — the SAME
          flag the hand mapping applies, so preview and ray stay aligned. */}
      {videoElement ? (
        <VideoBackdrop videoElement={videoElement} mirrored={mirrored} />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(ellipse at 50% 115%, ${SIMULATOR_SURFACE.bottom} 0%, ${SIMULATOR_SURFACE.top} 62%)`,
          }}
        />
      )}
      <Canvas
        className="absolute inset-0"
        camera={{ position: DEFAULT_CAMERA, fov: 50, near: 0.1, far: 50 }}
        dpr={[1, 1.3]}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        onCreated={({ gl, camera }) => {
          // Q004 framing fix: aim the camera at the board center. Applied
          // here (once) rather than per-frame; the camera pose is static.
          camera.lookAt(...DEFAULT_LOOK_AT);
          camera.updateProjectionMatrix();
          // Transparent so the camera feed / fallback shows through.
          gl.setClearColor(0x000000, 0);
          bindContextLossRecovery(
            gl.domElement,
            () => setContextLost(true),
            () => setContextLost(false)
          );
        }}
        onPointerMissed={() => {
          // Tap on empty space: not an error; hover clears naturally.
        }}
      >
        <CameraFraming />
        <SceneLights />
        <group
          position={workspace.position}
          rotation={DESK_ROTATION}
          rotation-y={workspace.yaw}
        >
          {/* Batch E01: soft contact shadow under the board — grounds the
              workspace against the camera feed / bench backdrop without
              shadow maps (SDD 7.5 budget). renderOrder keeps it behind. */}
          <ContactShadow
            position={[0, -BOARD.thickness / 2 - 0.02, 0]}
            size={[BOARD.width * 1.28, BOARD.height * 1.5]}
          />
          <CircuitBoard
            sockets={sockets}
            inputA={inputA}
            inputB={inputB}
            andOutput={andOutput}
            finalOutput={finalOutput}
            highlightSocket={highlightSocket}
            snapHintSocket={snapHintSocket}
            switchAState={switchVisual.a}
            switchBState={switchVisual.b}
            switchOnText={t("workspace.switchOn")}
            switchOffText={t("workspace.switchOff")}
          />
          <InventoryTray
            layout={trayLayout}
            andState={andSlotState}
            xorState={xorSlotState}
            label={t("workspace.inventory")}
            lockedCaption={t("workspace.trayLocked")}
          />
          <WorkspaceHandle state={handleState} />
          {components.map((c) => {
            // Batch B03: a lesson-locked (not-yet-unlocked) inventory chip
            // renders dimmed with the inventory-locked state so it reads as
            // visible-but-not-grabbable; the tray's LOCKED caption explains.
            const isLessonLocked =
              !snapHintSocket && // no live drag feedback to override
              c.id === INVENTORY_IDS.xor &&
              sockets.gate_slot_1 === null &&
              c.state === "idle";
            return (
              <GateModule
                key={c.id}
                gateType={c.gateType}
                position={c.position}
                yaw={c.yaw}
                state={gateStateWithHover(
                  c.id,
                  isLessonLocked ? "inventory-locked" : gateLocked(c.id, c.state),
                  hoverId
                )}
                interactionId={c.id}
                animating={!c.dragging}
                lockedOpacity={isLessonLocked ? 0.55 : undefined}
              />
            );
          })}
        </group>
        <SceneBridge
          controller={controller}
          boardMatrices={boardMatrices}
          setHandleState={setHandleState}
          onCommand={handleCommand}
          canvasElRef={canvasElRef}
          canvasAnnounceRef={canvasAnnounceRef}
          repositionMode={repositionMode}
          onAspectChange={setCanvasAspect}
        />
      </Canvas>
      {contextLost && (
        <div className="pointer-events-auto absolute inset-x-3 top-3 z-10 rounded-lg border border-[#F87171]/60 bg-[#151F30]/95 p-3 text-sm text-[#F1F5F9]">
          3D context lost. Tap to attempt recovery, or reload the page.
          <button className="btn ml-3" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Renders Member 3's live camera video element as the scene backdrop.
 * The element is owned by the bridge; we only mount it here. Front
 * (user-facing) cameras are mirrored for natural selfie presentation —
 * the same mirror the hand mapping applies (handViewport.ts), so the
 * reticle and the interaction ray stay aligned with the preview (D027).
 */
function VideoBackdrop({ videoElement, mirrored }: { videoElement: HTMLVideoElement; mirrored: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    videoElement.className = "absolute inset-0 h-full w-full object-cover";
    if (mirrored) videoElement.style.transform = "scaleX(-1)";
    else videoElement.style.transform = "";
    host.appendChild(videoElement);
    return () => {
      if (videoElement.parentElement === host) host.removeChild(videoElement);
    };
  }, [videoElement, mirrored]);
  return <div ref={hostRef} className="absolute inset-0" />;
}

/** Batch E01: one shared soft contact-shadow texture (radial-gradient
 *  canvas). Cheap fake shadows ground the board and gates WITHOUT shadow
 *  maps — the SDD 7.5 performance budget stays intact. Registered in the
 *  scene resource registry for explicit disposal. */
let CONTACT_SHADOW_TEXTURE: THREE.CanvasTexture | null = null;
function contactShadowTexture(): THREE.CanvasTexture {
  if (CONTACT_SHADOW_TEXTURE) return CONTACT_SHADOW_TEXTURE;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, "rgba(0,0,0,0.38)");
    g.addColorStop(0.55, "rgba(0,0,0,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  CONTACT_SHADOW_TEXTURE = registerResource(new THREE.CanvasTexture(canvas));
  return CONTACT_SHADOW_TEXTURE;
}

/** Shared shadow material — same lifetime as the shared texture (E04). */
let CONTACT_SHADOW_MATERIAL: THREE.MeshBasicMaterial | null = null;
function contactShadowMaterial(texture: THREE.CanvasTexture): THREE.MeshBasicMaterial {
  if (CONTACT_SHADOW_MATERIAL) return CONTACT_SHADOW_MATERIAL;
  CONTACT_SHADOW_MATERIAL = registerResource(
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      toneMapped: false,
    })
  );
  return CONTACT_SHADOW_MATERIAL;
}

/** One shadow blob: a horizontal plane slightly above the given surface.
 *  The material is SHARED (one per app, cached with the texture) — repeated
 *  scene mounts re-use it instead of leaking registry entries (E04 review
 *  fix). Per-instance opacity is applied through mesh-level color
 *  multiplication is not needed here: the single board shadow uses the
 *  shared default opacity. */
function ContactShadow({
  position,
  size,
}: {
  position: [number, number, number];
  size: [number, number];
}) {
  const texture = useMemo(() => contactShadowTexture(), []);
  const material = useMemo(() => contactShadowMaterial(texture), [texture]);
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} material={material} renderOrder={-1}>
      <planeGeometry args={size} />
    </mesh>
  );
}

function SceneLights() {
  return (
    <>
      {/* Phase C (P0.03): neutral studio lighting for the realistic
          electronics palette — metallic pins/copper traces need an
          environment map to render as metal. The env map is PMREM-filtered
          from three's built-in RoomEnvironment, generated locally at
          runtime (no network, no HDR fetch). Key light from the camera
          side; soft ambient floor keeps the ivory breadboard readable.
          Batch E01: contact shadows are FAKE (gradient planes), not shadow
          maps — depth grounding without the SDD 7.5 shadow-budget cost. */}
      <RoomEnvironmentSetup />
      <hemisphereLight args={["#f2f4f5", "#3a3f42", 1.1]} />
      <directionalLight position={[0, 6, 4]} intensity={1.3} />
      <directionalLight position={[-4, 3, -2]} intensity={0.35} color="#e8dcc8" />
    </>
  );
}

/**
 * Applies a PMREM-processed RoomEnvironment as scene.environment (reflections
 * only — background stays transparent for the camera feed). drei's
 * <Environment> with no props fetches default cubemap files over the
 * network and crashes the app when they 404, so this is done manually
 * against the renderer instead.
 */
function RoomEnvironmentSetup() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04);
    const previous = scene.environment;
    scene.environment = roomEnv.texture;
    return () => {
      scene.environment = previous;
      roomEnv.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

/**
 * Lives inside the Canvas: performs real raycast hit tests against cached
 * interactive objects and converts pointer events to InteractionFrames.
 */
/**
 * G02: responsive framing — adapts ONLY the vertical fov to the canvas size
 * (pose fixed) so the board fills the HUD-free area on desktop and the A/B
 * switches are not clipped on narrow phones. Picking raycasts through this
 * same live camera, so interaction geometry stays in sync.
 */
function CameraFraming() {
  const camera = useThree((s) => s.camera);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const fov = framingFov(width, height);
    if (Math.abs(camera.fov - fov) < 0.01) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, width, height, invalidate]);
  return null;
}

function SceneBridge({
  controller,
  boardMatrices,
  setHandleState,
  onCommand,
  canvasElRef,
  canvasAnnounceRef,
  repositionMode,
  onAspectChange,
}: {
  controller: SceneController;
  /** P0.02: live board matrices from LabScene (recomputed on move/rotate). */
  boardMatrices: { board: THREE.Matrix4; boardInverse: THREE.Matrix4 };
  setHandleState: (s: HandleVisualState) => void;
  onCommand: (command: SceneCommand) => void;
  /** Q012 P0: registers this canvas so LabScene's hand mapping uses the
   *  real interactive-area bounds instead of window dimensions. */
  canvasElRef: React.MutableRefObject<HTMLCanvasElement | null>;
  /** A04: spawn-driven cache-refresh announcer (fires the canvas event). */
  canvasAnnounceRef: React.MutableRefObject<(() => void) | null>;
  /** A04: hover/handle visuals track the reposition affordance. */
  repositionMode: boolean;
  /** Batch B02: reports the canvas width/height ratio so LabScene can pick
   *  the responsive tray arrangement (beside vs below the board). */
  onAspectChange: (aspect: number) => void;
}) {
  const { camera, scene, gl } = useThree();
  // Q017 P0-3: drive the controller's time-based cancellation every frame —
  // frames may stop ALTOGETHER (covered camera, throttled tab); without a
  // frame, the grace check inside handleFrame would never run.
  // performance.now() matches the recognizer's frame timestamps (both are
  // page-uptime-based, NOT the R3F clock that restarts near 0).
  useFrame(() => {
    controller.tick(performance.now());
  });
  // Q012 P0: expose the canvas element to LabScene's hand-mapping builder.
  // Batch B02: a ResizeObserver reports the LIVE canvas aspect so the tray
  // arrangement follows orientation/window changes (portrait ↔ landscape).
  useEffect(() => {
    canvasElRef.current = gl.domElement;
    const el = gl.domElement;
    const report = () => {
      const w = el.clientWidth || el.width;
      const h = el.clientHeight || el.height;
      if (w > 0 && h > 0) onAspectChange(w / h);
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (canvasElRef.current === el) canvasElRef.current = null;
    };
  }, [gl, canvasElRef, onAspectChange]);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const interactiveCache = useRef<THREE.Object3D[]>([]);
  const lastPointer = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });

// Shared temp objects: no per-frame allocations in input handlers (SDD 7.5).
const PLANE_UP_TMP = new THREE.Vector3();
const BOARD_PLANE_TMP = new THREE.Plane();

  // Refresh the interactive-object cache. A04 requirement 6: newly spawned
  // gates must be selectable IMMEDIATELY — the scene graph announces
  // changes ("lab-scene-graph-changed" on the canvas, fired on spawn),
  // and a periodic sweep (1 s) remains as a backstop for anything the
  // event channel misses.
  const refreshCache = useCallback(() => {
    const found: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      const kind = obj.userData?.interactionKind;
      if (kind === "workspace-handle" || kind === "component" || kind === "input-switch") {
        found.push(obj);
      }
    });
    interactiveCache.current = found;
  }, [scene]);

  useEffect(() => {
    const id = window.setInterval(refreshCache, 1000);
    refreshCache();
    const canvasEl = gl.domElement;
    const onGraphChanged = () => refreshCache();
    canvasEl.addEventListener("lab-scene-graph-changed", onGraphChanged);
    canvasAnnounceRef.current = () => {
      canvasEl.dispatchEvent(new CustomEvent("lab-scene-graph-changed"));
    };
    return () => {
      window.clearInterval(id);
      canvasEl.removeEventListener("lab-scene-graph-changed", onGraphChanged);
      if (canvasAnnounceRef.current) canvasAnnounceRef.current = null;
    };
  }, [refreshCache, gl, canvasAnnounceRef]);

  const hitTest = useCallback(
    (pointer: { x: number; y: number }): HitTestResult | null => {
      raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), camera);
      const hits = raycaster.intersectObjects(interactiveCache.current, true);
      for (const hit of hits) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj && !obj.userData?.interactionKind) obj = obj.parent;
        if (!obj) continue;
        if (obj.userData.interactionKind === "workspace-handle") {
          return { target: { kind: "workspace-handle", id: "workspace-perimeter" }, depth: hit.distance };
        }
        if (obj.userData.interactionKind === "component") {
          return { target: { kind: "component", id: obj.userData.interactionId as string }, depth: hit.distance };
        }
        if (obj.userData.interactionKind === "input-switch") {
          // Batch C: the scene-local switch target (id "a" | "b" — from
          // userData, never trusted blindly; unknown ids hit nothing).
          const switchId = obj.userData.switchId;
          if (switchId === "a" || switchId === "b") {
            return { target: { kind: "input-switch", id: switchId }, depth: hit.distance };
          }
        }
      }
      return null;
    },
    [camera, raycaster]
  );

  // Drag mapping (P0.02): the pointer ray intersects a HORIZONTAL world
  // plane at the live socket-row height (well-conditioned: the camera looks
  // down at ~35–40°, so the ray always crosses a horizontal plane cleanly),
  // then the world intersection is converted into BOARD-LOCAL coordinates
  // via the inverse board matrix. The controller compares board-local gate
  // positions against board-local socket anchors — one space, and when the
  // workspace moves, the matrices recompute so the gate follows the pointer
  // on screen and still snaps to the rendered socket.
  const pointerToWorld = useCallback(
    (pointer: { x: number; y: number }): [number, number, number] => {
      raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), camera);
      const plane = BOARD_PLANE_TMP.set(
        PLANE_UP_TMP.set(0, 1, 0),
        -boardSocketWorldY(boardMatrices.board)
      );
      const out = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(plane, out)) {
        out.applyMatrix4(boardMatrices.boardInverse);
        return [out.x, out.y, out.z];
      }
      // Ray parallel to the plane: fall back to the board-local home of
      // socket 1 (a real anchor, never a fabricated origin).
      const anchor = SOCKET_ANCHORS[0].position;
      return [anchor[0], anchor[1], anchor[2]];
    },
    [camera, raycaster, boardMatrices]
  );

  // Patch the controller deps (contract: hitTest/pointerToWorld are the
  // canvas-owning implementations; the pure controller stays testable).
  // P0.02: socketAnchors are board-local, matching the render group.
  useEffect(() => {
    controller.setDeps({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest,
      pointerToWorld,
    });
  }, [controller, hitTest, pointerToWorld]);

  const toFrame = (
    normalized: { x: number; y: number },
    grabActive: boolean
  ): InteractionFrame => ({
    source: "pointer",
    normalizedPointer: normalized,
    grabActive,
    confidence: 1,
    timestamp: performance.now(),
  });

  // Pointer input attaches to the CANVAS ELEMENT directly (SDD 7.3: one
  // pointer controller for mouse/touch/stylus). An R3F mesh-based listener
  // would only fire when the pointer ray intersects that specific mesh,
  // which is not guaranteed for drags across empty space.
  // Batch A review check 4: pointer ID ownership. The pointer that BEGAN
  // the interaction owns it — frames from any other pointer (a second
  // finger) are ignored for grab/release so a second touch can never move
  // or finish the first touch's drag; lostpointercapture cancels, never
  // commits.
  useEffect(() => {
    const canvasEl = gl.domElement;
    /** Pointer id whose down started the current/last interaction
     *  (null = none). Mouse (persistent id) behaves as before. */
    let activePointerId: number | null = null;
    let pointerDown = false;

    const toNormalized = (e: PointerEvent): { x: number; y: number } => {
      const rect = canvasEl.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y: -(((e.clientY - rect.top) / rect.height) * 2 - 1),
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (activePointerId !== null && e.pointerId !== activePointerId) {
        // A second touch while another pointer owns the interaction: it
        // must not start a competing grab (the controller's grab logic is
        // per-SOURCE, not per-pointer — the bridge enforces per-pointer
        // ownership here). Swallow it entirely.
        return;
      }
      const normalized = toNormalized(e);
      lastPointer.current = normalized;
      activePointerId = e.pointerId;
      pointerDown = true;
      canvasEl.setPointerCapture(e.pointerId);
      controller.handleFrame(toFrame(normalized, true), useAppStore.getState().sockets);
      const hit = hitTest(normalized);
      setHandleState(
        hit?.target.kind === "workspace-handle" && repositionMode ? "grabbed" : "idle"
      );
    };
    const onPointerMove = (e: PointerEvent) => {
      if (pointerDown && e.pointerId !== activePointerId) return; // foreign pointer
      const normalized = toNormalized(e);
      lastPointer.current = normalized;
      if (!controller.getState().activeDrag) {
        const hit = hitTest(normalized);
        // A04: the handle advertises hover ONLY in reposition mode —
        // otherwise the perimeter must not invite grabs it will refuse.
        setHandleState(
          hit?.target.kind === "workspace-handle" && repositionMode ? "hover" : "idle"
        );
      }
      controller.handleFrame(
        toFrame(normalized, isDragging(controller)),
        useAppStore.getState().sockets
      );
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId) return; // foreign pointer up: never releases the owner's drag
      if (canvasEl.hasPointerCapture(e.pointerId)) {
        canvasEl.releasePointerCapture(e.pointerId);
      }
      activePointerId = null;
      pointerDown = false;
      controller.handleFrame(toFrame(toNormalized(e), false), useAppStore.getState().sockets);
      setHandleState("idle");
    };
    const onPointerCancel = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId) return;
      if (canvasEl.hasPointerCapture(e.pointerId)) {
        canvasEl.releasePointerCapture(e.pointerId);
      }
      activePointerId = null;
      pointerDown = false;
      // A05 req. 7: pointercancel / lost capture CANCELS the drag — never
      // commits a placement. The controller's release path is skipped by
      // sending a source-owned cancel instead of a release frame.
      controller.cancelSource("pointer", "user");
      setHandleState("idle");
    };
    const onLostPointerCapture = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId) return;
      // Review check 4: implicit capture loss (element removal, browser
      // takeover) must cancel the owner's drag — never place. Same
      // semantics as pointercancel.
      activePointerId = null;
      pointerDown = false;
      controller.cancelSource("pointer", "user");
      setHandleState("idle");
    };

    canvasEl.addEventListener("pointerdown", onPointerDown);
    canvasEl.addEventListener("pointermove", onPointerMove);
    canvasEl.addEventListener("pointerup", onPointerUp);
    canvasEl.addEventListener("pointercancel", onPointerCancel);
    canvasEl.addEventListener("lostpointercapture", onLostPointerCapture);
    return () => {
      canvasEl.removeEventListener("pointerdown", onPointerDown);
      canvasEl.removeEventListener("pointermove", onPointerMove);
      canvasEl.removeEventListener("pointerup", onPointerUp);
      canvasEl.removeEventListener("pointercancel", onPointerCancel);
      canvasEl.removeEventListener("lostpointercapture", onLostPointerCapture);
    };
  }, [controller, gl, hitTest, repositionMode]);

  // Expose commands upward via canvas events (custom DOM event channel).
  useEffect(() => {
    const canvasEl = gl.domElement;
    const onSceneCommand = (ev: Event) => {
      const detail = (ev as CustomEvent<SceneCommand>).detail;
      onCommand(detail);
    };
    canvasEl.addEventListener("scene-command", onSceneCommand as EventListener);
    return () => canvasEl.removeEventListener("scene-command", onSceneCommand as EventListener);
  }, [gl, onCommand]);

  return null;
}

function isDragging(controller: SceneController): boolean {
  return controller.getState().activeDrag !== null;
}
