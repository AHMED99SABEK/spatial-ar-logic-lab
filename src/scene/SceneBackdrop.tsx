/**
 * Shared scene backdrop pieces (Member A), used by the Guided Lab
 * (LabScene) and Free Lab (FreeLabScene): the camera-video backdrop and
 * the studio lighting. Moved verbatim out of LabScene in Batch I3.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useThree } from "@react-three/fiber";

/**
 * Renders Member 3's live camera video element as the scene backdrop.
 * The element is owned by the bridge; we only mount it here. Front
 * (user-facing) cameras are mirrored for natural selfie presentation —
 * the same mirror the hand mapping applies (handViewport.ts), so the
 * reticle and the interaction ray stay aligned with the preview (D027).
 */
export function VideoBackdrop({ videoElement, mirrored }: { videoElement: HTMLVideoElement; mirrored: boolean }) {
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

export function SceneLights() {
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
      {/* H05: warm key from upper front-right gives the rounded board
          edges, chip packages and chrome bats readable shading; cool sky /
          warm bench hemisphere keeps the ivory surface from flattening.
          Same light count as before (no extra shader cost). */}
      <hemisphereLight args={["#eef3f7", "#4a4238", 0.95]} />
      <directionalLight position={[2.5, 6, 5]} intensity={1.45} color="#fff4e6" />
      <directionalLight position={[-4, 3, -2]} intensity={0.4} color="#dfe8f2" />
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
