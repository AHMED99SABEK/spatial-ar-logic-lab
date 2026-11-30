/**
 * LabScene — Member 2's top-level R3F scene (SDD 6.2, 7.3).
 * Camera-relative desk-style board, staging area, perimeter handle, and the
 * unified input path: pointer/touch events and hand-interaction frames are
 * normalized to the SAME InteractionFrame contract and feed the same
 * SceneController. Touch-first is the guaranteed path (SDD Day-3 gate).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { useAppStore } from "../store/useAppStore";
import { evaluateCircuit } from "../types/circuit";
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
  stagingSlotForIndex,
} from "./boardLayout";
import { CircuitBoard } from "./CircuitBoard";
import { GateModule, type GateVisualState } from "./GateModule";
import { WorkspaceHandle, type HandleVisualState } from "./WorkspaceHandle";

interface SceneVisualComponent {
  id: string;
  gateType: "AND" | "XOR" | "OR" | "NOT";
  position: [number, number, number];
  yaw: number;
  state: GateVisualState;
}

const DEFAULT_CAMERA: [number, number, number] = [0, 2.2, 3.2];
const DESK_ROTATION: [number, number, number] = [-0.55, 0, 0];

export interface LabSceneProps {
  onPlacementOutcome?: (outcome: PlacementOutcome) => void;
  /** Member 3's hand tracking will call this through a ref-registered
   *  emitter once the vision pipeline lands (contract in INTEGRATION_CONTRACTS.md). */
  handFrameEmitterRef?: React.MutableRefObject<((frame: InteractionFrame) => void) | null>;
}

export function LabScene({ onPlacementOutcome, handFrameEmitterRef }: LabSceneProps) {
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
  const [workspace, setWorkspace] = useState({ position: [0, -0.8, -4] as [number, number, number], yaw: 0 });

  const controllerRef = useRef<SceneController | null>(null);
  const spawnCounter = useRef(0);

  // --- SceneController wiring ---------------------------------------------
  // Stub deps; the in-canvas SceneBridge injects raycast-backed
  // implementations once mounted (SceneController.setDeps).
  const controller =
    controllerRef.current ?? (controllerRef.current = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: () => null,
      pointerToWorld: () => [0, 0, 0] as [number, number, number],
    }));

  useEffect(() => {
    const onEvent = (event: SceneEvent) => {
      if (event.type === "placement") {
        if (event.outcome.kind === "placed") {
          const outcome = event.outcome;
          setSocketGate(outcome.socketId as "gate_slot_1" | "gate_slot_2", outcome.gateType);
          setComponents((cs) => cs.map((c) =>
            c.gateType === outcome.gateType
              ? { ...c, state: "locked" as GateVisualState }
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
                  }
                : c
            )
          );
        } else if (cmd.position) {
          setWorkspace({ position: cmd.position as [number, number, number], yaw: cmd.quaternion ? yawFromQuaternion(cmd.quaternion) : workspace.yaw });
        }
      }
    };
    return controller.subscribe(onEvent);
  }, [controller, onPlacementOutcome, setSocketGate, workspace.yaw]);

  // --- Command channel (spawn / reset) ------------------------------------
  const handleCommand = useCallback(
    (command: SceneCommand) => {
      if (command.type === "spawn-gate") {
        const index = spawnCounter.current++;
        const id = `gate-${command.gateType}-${index}`;
        const staging = stagingSlotForIndex(index);
        controller.spawnGate(command.gateType, staging, id);
        setComponents((cs) => [
          ...cs,
          { id, gateType: command.gateType, position: staging, yaw: 0, state: "idle" },
        ]);
      }
      if (command.type === "reset-workspace") {
        setWorkspace({ position: [0, -0.8, -4], yaw: 0 });
      }
    },
    [controller]
  );

  // Expose the command channel + hand-frame entry point to the outside.
  useEffect(() => {
    if (handFrameEmitterRef) {
      handFrameEmitterRef.current = (frame: InteractionFrame) => {
        controller.handleFrame(frame, useAppStore.getState().sockets);
      };
    }
  }, [controller, handFrameEmitterRef]);

  const highlightSocket =
    lessonPhase === "place-and" ? "gate_slot_1" : lessonPhase === "place-xor" ? "gate_slot_2" : null;

  return (
    <div className="absolute inset-0">
      <Canvas
        camera={{ position: DEFAULT_CAMERA, fov: 50, near: 0.1, far: 50 }}
        dpr={[1, 1.3]}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.setClearColor(new THREE.Color("#0B1220"), 0.35);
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
            />
          ))}
        </group>
        <SceneBridge
          controller={controller}
          setHandleState={setHandleState}
          onCommand={handleCommand}
        />
      </Canvas>
    </div>
  );
}

function SceneLights() {
  return (
    <>
      <hemisphereLight args={["#bcd8e8", "#1a2432", 0.9]} />
      <directionalLight position={[3, 6, 2]} intensity={1.1} />
    </>
  );
}

/**
 * Lives inside the Canvas: performs real raycast hit tests against cached
 * interactive objects and converts pointer events to InteractionFrames.
 */
function SceneBridge({
  controller,
  setHandleState,
  onCommand,
}: {
  controller: SceneController;
  setHandleState: (s: HandleVisualState) => void;
  onCommand: (command: SceneCommand) => void;
}) {
  const { camera, scene, gl } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const interactiveCache = useRef<THREE.Object3D[]>([]);
  const lastPointer = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });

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

  const pointerToWorld = useCallback(
    (pointer: { x: number; y: number }, planeY: number): [number, number, number] => {
      raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
      const out = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(plane, out)) {
        return [out.x, out.y, out.z];
      }
      return [0, planeY, -3];
    },
    [camera, raycaster]
  );

  // Patch the controller deps (contract: hitTest/pointerToWorld are the
  // canvas-owning implementations; the pure controller stays testable).
  useEffect(() => {
    controller.setDeps({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest,
      pointerToWorld,
    });
  }, [controller, hitTest, pointerToWorld]);

  const toFrame = (e: ThreeEvent<PointerEvent>, grabActive: boolean): InteractionFrame => ({
    source: "pointer",
    normalizedPointer: { x: e.pointer.x, y: e.pointer.y },
    grabActive,
    confidence: 1,
    timestamp: performance.now(),
  });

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

  return (
    <mesh
      visible={false}
      position={[0, -10, 0]}
      onPointerMove={(e) => {
        e.stopPropagation();
        lastPointer.current = { x: e.pointer.x, y: e.pointer.y };
        if (!controller.getState().activeDrag) {
          const hit = hitTest(e.pointer);
          setHandleState(hit?.target.kind === "workspace-handle" ? "hover" : "idle");
        }
        controller.handleFrame(toFrame(e, isDragging(controller)), useAppStore.getState().sockets);
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        lastPointer.current = { x: e.pointer.x, y: e.pointer.y };
        controller.handleFrame(toFrame(e, true), useAppStore.getState().sockets);
        const hit = hitTest(e.pointer);
        if (hit?.target.kind === "workspace-handle") setHandleState("grabbed");
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        controller.handleFrame(toFrame(e, false), useAppStore.getState().sockets);
        setHandleState("idle");
      }}
      onPointerCancel={(e) => {
        e.stopPropagation();
        controller.handleFrame(toFrame(e, false), useAppStore.getState().sockets);
        setHandleState("idle");
      }}
    >
      <boxGeometry args={[0.01, 0.01, 0.01]} />
    </mesh>
  );
}

function isDragging(controller: SceneController): boolean {
  return controller.getState().activeDrag !== null;
}
