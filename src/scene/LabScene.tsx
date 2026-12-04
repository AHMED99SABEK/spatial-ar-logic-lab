/**
 * LabScene — Member 2's top-level R3F scene (SDD 6.2, 7.3).
 * Camera-relative desk-style board, staging area, perimeter handle, and the
 * unified input path: pointer/touch events and hand-interaction frames are
 * normalized to the SAME InteractionFrame contract and feed the same
 * SceneController. Touch-first is the guaranteed path (SDD Day-3 gate).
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
import {
  SNAP_RADIUS,
  SOCKET_ANCHORS,
  WORKSPACE_HOME,
  WORKSPACE_TILT_RAD,
  stagingSlotForIndex,
} from "./boardLayout";
import { CircuitBoard } from "./CircuitBoard";
import { GateModule, type GateVisualState } from "./GateModule";
import { WorkspaceHandle, type HandleVisualState } from "./WorkspaceHandle";
import { bindContextLossRecovery } from "./sceneResources";
import {
  handFrameToViewport,
  hasValidDimensions,
  viewportToNdc,
  type ViewportMapping,
} from "./handViewport";

interface SceneVisualComponent {
  id: string;
  gateType: "AND" | "XOR" | "OR" | "NOT";
  position: [number, number, number];
  yaw: number;
  state: GateVisualState;
  /** Live drag follow (no smoothing) vs eased motion (placement/return). */
  dragging: boolean;
}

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
  /** Member 3's hand tracking will call this through a ref-registered
   *  emitter once the vision pipeline lands (contract in INTEGRATION_CONTRACTS.md). */
  handFrameEmitterRef?: React.MutableRefObject<((frame: InteractionFrame) => void) | null>;
  /** Camera-feed video element owned by Member 3's CameraFeed. When null
   *  (no camera / denied / touch-only), the scene renders over the dark
   *  fallback background instead — composition boundary per SDD 6.1. */
  videoElement?: HTMLVideoElement | null;
}

export function LabScene({ onPlacementOutcome, handFrameEmitterRef, videoElement }: LabSceneProps) {
  // Q012 P0: the hand mapping must be built from LIVE state at emit time.
  // The emitter closure below only re-subscribes when its dependencies
  // change, so reading props/store inside it went stale (old camera
  // facing / detached video element after the camera starts or switches).
  // Refs keep the closure correct without re-creating it.
  const cameraFacing = useAppStore((s) => s.settings.cameraFacing);
  const videoElementRef = useRef<HTMLVideoElement | null>(videoElement ?? null);
  videoElementRef.current = videoElement ?? null;
  const cameraFacingRef = useRef(cameraFacing === "user");
  cameraFacingRef.current = cameraFacing === "user";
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
   */
  const getHandViewportMapping = useCallback((): ViewportMapping | null => {
    const video = videoElementRef.current;
    const canvasEl = canvasElRef.current;
    const rect = canvasEl?.getBoundingClientRect();
    const mapping: ViewportMapping = {
      mirrored: cameraFacingRef.current,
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

  // P0.02: live board matrices — recompute whenever the workspace moves or
  // rotates. The controller and drag mapping convert through boardInverse
  // so interaction targets follow the rendered board.
  const boardMatrices = useMemo(
    () => makeBoardMatrices(workspace.position, workspace.yaw),
    [workspace.position, workspace.yaw]
  );

  const controllerRef = useRef<SceneController | null>(null);
  const spawnCounter = useRef(0);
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
          setWorkspace({ position: cmd.position as [number, number, number], yaw: cmd.quaternion ? yawFromQuaternion(cmd.quaternion) : workspace.yaw });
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
    };
    const unsubscribe = controller.subscribe(onEvent);
    return () => {
      unsubscribe();
      for (const timer of flashTimers.current.values()) clearTimeout(timer);
      flashTimers.current.clear();
    };
  }, [controller, onPlacementOutcome, setSocketGate, workspace.yaw]);

  // --- Command channel (spawn / reset) ------------------------------------
  const handleCommand = useCallback(
    (command: SceneCommand) => {
      if (command.type === "spawn-gate") {
        // Lesson-order guard (D021 Task A): XOR may not spawn before the AND
        // objective is satisfied. Socket occupancy stays the honest circuit
        // state — the out-of-order gate simply never enters the scene.
        if (
          command.gateType === "XOR" &&
          useAppStore.getState().sockets.gate_slot_1 === null
        ) {
          return;
        }
        // Duplicate-spawn guard: a gate already occupying its socket is
        // never re-spawned, so progression/occupancy cannot double-count.
        const occupied = (Object.values(useAppStore.getState().sockets) as string[]).some(
          (gate) => gate === command.gateType
        );
        if (occupied) return;
        const index = spawnCounter.current++;
        const id = `gate-${command.gateType}-${index}`;
        const staging = stagingSlotForIndex(index);
        controller.spawnGate(command.gateType, staging, id);
        setComponents((cs) => [
          ...cs,
          { id, gateType: command.gateType, position: staging, yaw: 0, state: "idle", dragging: false },
        ]);
      }
      if (command.type === "reset-workspace") {
        setWorkspace({ position: [...WORKSPACE_HOME] as [number, number, number], yaw: 0 });
      }
    },
    [controller]
  );

  // Expose the command channel + hand-frame entry point to the outside.
  useEffect(() => {
    if (handFrameEmitterRef) {
      handFrameEmitterRef.current = (frame: InteractionFrame) => {
        // G-2 fix (GUI_UX_REPORT): the InteractionFrame contract documents
        // normalizedPointer as [0,1] origin top-left OF THE VIDEO FRAME —
        // which is what the recognizer emits (MediaPipe landmark
        // convention). The controller consumes NDC [-1,1] y-up in VIEWPORT
        // G-2 fix (GUI_UX_REPORT): the InteractionFrame contract documents
        // normalizedPointer as [0,1] origin top-left OF THE VIDEO FRAME —
        // which is what the recognizer emits (MediaPipe landmark
        // convention). The controller consumes NDC [-1,1] y-up in VIEWPORT
        // space (matching SceneBridge's pointer-event conversion at the
        // source). Q012 P0: the mapping is resolved at emit time via
        // getHandViewportMapping (live video metadata + canvas rect), and
        // frames are dropped while geometry is unknown — never guessed.
        // Pointer frames already arrive as viewport NDC and pass through.
        let ndcPoint = frame.normalizedPointer;
        if (frame.source === "hand") {
          const mapping = getHandViewportMapping();
          if (mapping === null) return; // camera/canvas not ready yet
          const viewportPoint = handFrameToViewport(
            frame.normalizedPointer,
            mapping
          );
          ndcPoint = viewportToNdc(viewportPoint);
        }
        const ndcFrame: InteractionFrame = { ...frame, normalizedPointer: ndcPoint };
        controller.handleFrame(ndcFrame, useAppStore.getState().sockets);
      };
    }
  }, [controller, handFrameEmitterRef, getHandViewportMapping]);

  const highlightSocket =
    lessonPhase === "place-and" ? "gate_slot_1" : lessonPhase === "place-xor" ? "gate_slot_2" : null;

  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* Camera-overlay composition boundary (SDD 6.1): Member 3's video
          feed sits UNDER a fully transparent canvas. When no camera is
          available, the neutral lab-bench surface shows through instead —
          Q012 P1: warm-white bench tones (no dark error-state look), fully
          unobstructed behind the transparent canvas. */}
      {videoElement ? (
        <VideoBackdrop videoElement={videoElement} mirrored={cameraFacing === "user"} />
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
        <SceneLights />
        <group
          position={workspace.position}
          rotation={DESK_ROTATION}
          rotation-y={workspace.yaw}
        >
          <CircuitBoard
            sockets={sockets}
            inputA={inputA}
            inputB={inputB}
            andOutput={andOutput}
            finalOutput={finalOutput}
            highlightSocket={highlightSocket}
            snapHintSocket={snapHintSocket}
          />
          <WorkspaceHandle state={handleState} />
          {components.map((c) => (
            <GateModule
              key={c.id}
              gateType={c.gateType}
              position={c.position}
              yaw={c.yaw}
              state={c.state}
              interactionId={c.id}
              animating={!c.dragging}
            />
          ))}
        </group>
        <SceneBridge
          controller={controller}
          boardMatrices={boardMatrices}
          setHandleState={setHandleState}
          onCommand={handleCommand}
          canvasElRef={canvasElRef}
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

function SceneLights() {
  return (
    <>
      {/* Phase C (P0.03): neutral studio lighting for the realistic
          electronics palette — metallic pins/copper traces need an
          environment map to render as metal. The env map is PMREM-filtered
          from three's built-in RoomEnvironment, generated locally at
          runtime (no network, no HDR fetch). Key light from the camera
          side; soft ambient floor keeps the ivory breadboard readable.
          No shadows (SDD 7.5 perf budget). */}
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
function SceneBridge({
  controller,
  boardMatrices,
  setHandleState,
  onCommand,
  canvasElRef,
}: {
  controller: SceneController;
  /** P0.02: live board matrices from LabScene (recomputed on move/rotate). */
  boardMatrices: { board: THREE.Matrix4; boardInverse: THREE.Matrix4 };
  setHandleState: (s: HandleVisualState) => void;
  onCommand: (command: SceneCommand) => void;
  /** Q012 P0: registers this canvas so LabScene's hand mapping uses the
   *  real interactive-area bounds instead of window dimensions. */
  canvasElRef: React.MutableRefObject<HTMLCanvasElement | null>;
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
  useEffect(() => {
    canvasElRef.current = gl.domElement;
    return () => {
      if (canvasElRef.current === gl.domElement) canvasElRef.current = null;
    };
  }, [gl, canvasElRef]);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const interactiveCache = useRef<THREE.Object3D[]>([]);
  const lastPointer = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });

// Shared temp objects: no per-frame allocations in input handlers (SDD 7.5).
const PLANE_UP_TMP = new THREE.Vector3();
const BOARD_PLANE_TMP = new THREE.Plane();

  // Refresh the interactive-object cache when the scene graph changes.
  const refreshCache = useCallback(() => {
    const found: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      const kind = obj.userData?.interactionKind;
      if (kind === "workspace-handle") {
        found.push(obj);
      } else if (kind === "component") {
        // Use the gate group itself; the hidden hitbox child widens the target.
        found.push(obj);
      }
    });
    interactiveCache.current = found;
  }, [scene]);

  useEffect(() => {
    const id = window.setInterval(refreshCache, 1000);
    refreshCache();
    return () => window.clearInterval(id);
  }, [refreshCache]);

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
  useEffect(() => {
    const canvasEl = gl.domElement;

    const toNormalized = (e: PointerEvent): { x: number; y: number } => {
      const rect = canvasEl.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y: -(((e.clientY - rect.top) / rect.height) * 2 - 1),
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      const normalized = toNormalized(e);
      lastPointer.current = normalized;
      canvasEl.setPointerCapture(e.pointerId);
      controller.handleFrame(toFrame(normalized, true), useAppStore.getState().sockets);
      const hit = hitTest(normalized);
      setHandleState(hit?.target.kind === "workspace-handle" ? "grabbed" : "idle");
    };
    const onPointerMove = (e: PointerEvent) => {
      const normalized = toNormalized(e);
      lastPointer.current = normalized;
      if (!controller.getState().activeDrag) {
        const hit = hitTest(normalized);
        setHandleState(hit?.target.kind === "workspace-handle" ? "hover" : "idle");
      }
      controller.handleFrame(
        toFrame(normalized, isDragging(controller)),
        useAppStore.getState().sockets
      );
    };
    const onPointerUp = (e: PointerEvent) => {
      if (canvasEl.hasPointerCapture(e.pointerId)) {
        canvasEl.releasePointerCapture(e.pointerId);
      }
      controller.handleFrame(toFrame(toNormalized(e), false), useAppStore.getState().sockets);
      setHandleState("idle");
    };
    const onPointerCancel = (e: PointerEvent) => {
      if (canvasEl.hasPointerCapture(e.pointerId)) {
        canvasEl.releasePointerCapture(e.pointerId);
      }
      controller.handleFrame(toFrame(toNormalized(e), false), useAppStore.getState().sockets);
      setHandleState("idle");
    };

    canvasEl.addEventListener("pointerdown", onPointerDown);
    canvasEl.addEventListener("pointermove", onPointerMove);
    canvasEl.addEventListener("pointerup", onPointerUp);
    canvasEl.addEventListener("pointercancel", onPointerCancel);
    return () => {
      canvasEl.removeEventListener("pointerdown", onPointerDown);
      canvasEl.removeEventListener("pointermove", onPointerMove);
      canvasEl.removeEventListener("pointerup", onPointerUp);
      canvasEl.removeEventListener("pointercancel", onPointerCancel);
    };
  }, [controller, gl, hitTest]);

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
