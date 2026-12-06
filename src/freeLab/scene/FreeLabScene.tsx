/**
 * Batch I3 — FreeLabScene (owner: Member A). The one scene export agreed in
 * I0 (`src/freeLab/contracts/scene.ts`).
 *
 * A VIEW + INTENT SOURCE: renders the authoritative circuit and evaluation
 * it receives with the Batch H models on the existing breadboard, under the
 * same camera pose, tilt and lighting as the Guided Lab. It keeps no
 * circuit store and evaluates nothing: LED and wire states are copied from
 * `evaluation` (a missing key = unresolved), positions from `circuit`.
 *
 * Camera: Member B's screen owns the camera/tracking toggles
 * (`interaction.cameraEnabled` / `trackingEnabled`); this scene hosts the
 * backdrop through the existing HandInputBridge, which leases the app's
 * single HandSessionManager (no second camera owner).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import type { FreeLabSceneProps } from "../contracts/scene";
import { BOARD, WORKSPACE_HOME, WORKSPACE_TILT_RAD } from "../../scene/boardLayout";
import { DEFAULT_CAMERA } from "../../scene/cameraFraming";
import { ContactShadow } from "../../scene/ContactShadow";
import { HandInputBridge } from "../../scene/HandInputBridge";
import { SceneLights, VideoBackdrop } from "../../scene/SceneBackdrop";
import { SIMULATOR_SURFACE } from "../../scene/palette";
import { bindContextLossRecovery } from "../../scene/sceneResources";
import { Breadboard } from "../../scene/models/Breadboard";
import { Wire } from "../../scene/models/Wire";
import { FreeLabPart } from "./FreeLabParts";
import { freeLabFramingFov } from "./freeLabFraming";
import { ledSignal, renderableComponents, wireSpecs } from "./sceneLayout";

const DESK_ROTATION: [number, number, number] = [WORKSPACE_TILT_RAD, 0, 0];

/** Adapts only the vertical fov to the pane size (pose stays fixed). */
function FreeLabCameraFraming() {
  const camera = useThree((s) => s.camera);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const fov = freeLabFramingFov(width, height);
    if (Math.abs(camera.fov - fov) < 0.01) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, width, height, invalidate]);
  return null;
}

function FreeLabBoardContents({ circuit, evaluation, selectedComponentId }: Pick<FreeLabSceneProps, "circuit" | "evaluation" | "selectedComponentId">) {
  const components = useMemo(() => renderableComponents(circuit), [circuit]);
  const wires = useMemo(() => wireSpecs(circuit, evaluation), [circuit, evaluation]);
  return (
    <>
      <ContactShadow position={[0, -BOARD.thickness / 2 - 0.02, 0]} size={[BOARD.width * 1.28, BOARD.height * 1.5]} />
      <Breadboard />
      {components.map((c) => (
        <FreeLabPart
          key={c.id}
          component={c}
          selected={c.id === selectedComponentId}
          ledSignal={c.type === "LED" ? ledSignal(evaluation, c.id) : undefined}
        />
      ))}
      {wires.map((w) => (
        <Wire key={w.id} start={w.start} end={w.end} color={w.color} signal={w.signal} />
      ))}
    </>
  );
}

export function FreeLabScene(props: FreeLabSceneProps) {
  const { circuit, evaluation, selectedComponentId, interaction } = props;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [mirrored, setMirrored] = useState(false);
  const [, setVideoTick] = useState(0);
  const [contextLost, setContextLost] = useState(false);

  return (
    <div className="absolute inset-0 overflow-hidden" data-free-lab-scene="3d">
      <HandInputBridge
        videoRef={videoRef}
        onFrame={() => {
          /* Free Lab hand gestures: see I4 (pointer/touch is the input path). */
        }}
        cameraEnabled={interaction.cameraEnabled}
        trackingEnabled={interaction.trackingEnabled && interaction.cameraEnabled}
        onMirrorChange={setMirrored}
        onVideoElementChange={() => setVideoTick((n) => n + 1)}
        onPhaseChange={(phase) => {
          if (phase === "idle") setVideoTick((n) => n + 1);
        }}
      >
        <div className="absolute inset-0">
          {videoRef.current ? (
            <VideoBackdrop videoElement={videoRef.current} mirrored={mirrored} />
          ) : (
            <div
              className="absolute inset-0"
              style={{ background: `radial-gradient(ellipse at 50% 115%, ${SIMULATOR_SURFACE.bottom} 0%, ${SIMULATOR_SURFACE.top} 62%)` }}
            />
          )}
          <Canvas
            className="absolute inset-0"
            camera={{ position: [...DEFAULT_CAMERA], fov: 50, near: 0.1, far: 50 }}
            dpr={[1, 1.3]}
            gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
            onCreated={({ gl, camera }) => {
              camera.lookAt(...WORKSPACE_HOME);
              camera.updateProjectionMatrix();
              gl.setClearColor(0x000000, 0);
              bindContextLossRecovery(gl.domElement, () => setContextLost(true), () => setContextLost(false));
            }}
          >
            <FreeLabCameraFraming />
            <SceneLights />
            <group position={[...WORKSPACE_HOME]} rotation={DESK_ROTATION}>
              <FreeLabBoardContents circuit={circuit} evaluation={evaluation} selectedComponentId={selectedComponentId} />
            </group>
          </Canvas>
          {contextLost && (
            <div role="alert" className="pointer-events-auto absolute inset-x-3 top-3 z-10 rounded-lg border border-[#F87171]/60 bg-[#151F30]/95 p-3 text-sm text-[#F1F5F9]">
              3D context lost. Reload the page to recover.
              <button type="button" className="btn ml-3" onClick={() => window.location.reload()}>
                Reload
              </button>
            </div>
          )}
        </div>
      </HandInputBridge>
    </div>
  );
}
