/**
 * HandInputBridge — Member 2. Connects Member 3's vision pipeline to the
 * scene through the frozen InteractionFrame contract (Q003 mailbox answer).
 *
 * Responsibilities (scene side of the Day 4 integration):
 *  - own the <video> element used for both camera preview and inference
 *  - start CameraService + HandTrackerService, mirror their status into the
 *    store so Member 1's HUD can render tracking state
 *  - forward every emitted frame into LabScene's handFrameEmitterRef
 *  - render the hand reticle (SDD §4.4) from the same frames
 *  - degrade to touch-only on any failure — the lesson stays playable
 *
 * This component deliberately does NOT render lesson UI; Member 1 hosts it
 * inside their lab screen and passes children through.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { CameraService } from "../camera/CameraService";
import { HandTrackerService } from "../vision/HandTrackerService";
import { useAppStore } from "../store/useAppStore";
import type { InteractionFrame } from "../types/interaction";
import { HandReticle } from "./HandReticle";
import type { ViewportMapping } from "./handViewport";

export interface HandInputBridgeProps {
  /** Ref that receives the live camera <video> element (for LabScene's
   *  VideoBackdrop) or null when the camera is unavailable. */
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
  /** Emitter slot registered into LabScene's handFrameEmitterRef. */
  onFrame: (frame: InteractionFrame) => void;
  /** When true, start camera + tracking; when false, stop everything.
   *  The bridge owns the full lifecycle; toggling is idempotent. */
  active: boolean;
  onPhaseChange?: (phase: "idle" | "starting" | "tracking" | "touch-only") => void;
  children?: React.ReactNode;
}

type BridgePhase = "idle" | "starting" | "tracking" | "touch-only";

export function HandInputBridge({
  videoRef,
  onFrame,
  active,
  onPhaseChange,
  children,
}: HandInputBridgeProps) {
  const [phase, setPhaseState] = useState<BridgePhase>("idle");

  const cameraRef = useRef<CameraService | null>(null);
  const trackerRef = useRef<HandTrackerService | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  // Q012 P0: the reticle mapping measures THIS container — the region the
  // video element and canvas actually fill (the bridge's own bounds).
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;
  const latestFrameRef = useRef<InteractionFrame | null>(null);
  const [reticleTick, setReticleTick] = useState(0);

  // D027: one shared video→viewport mapping (mirror + cover crop) for BOTH
  // the reticle position and the interaction ray (LabScene consumes it
  // through viewportMappingRef). Rebuilt each reticle sample tick from the
  // LIVE video intrinsic size + viewport, so orientation changes and camera
  // switches are picked up.
  const viewportMappingRef = useRef<ViewportMapping | null>(null);
  const [mappingTick, setMappingTick] = useState(0);
  const setMapping = useCallback((next: ViewportMapping) => {
    viewportMappingRef.current = next;
    setMappingTick((n) => n + 1);
  }, []);

  const setCameraStatus = useAppStore((s) => s.setCameraStatus);
  const setTrackingStatus = useAppStore((s) => s.setTrackingStatus);
  const cameraFacing = useAppStore((s) => s.settings.cameraFacing);

  const setPhase = useCallback(
    (next: BridgePhase) => {
      setPhaseState(next);
      onPhaseChange?.(next);
    },
    [onPhaseChange]
  );

  // Lifecycle driven by the `active` prop: start when it turns on, stop when
  // it turns off. The bridge never starts the camera without the host's
  // explicit action (SDD §2.3: request camera only after user intent).
  useEffect(() => {
    let cancelled = false;

    if (!active) {
      trackerRef.current?.stop();
      cameraRef.current?.stop();
      if (videoElRef.current && videoRef.current === videoElRef.current) {
        videoRef.current = null;
      }
      videoElRef.current = null;
      latestFrameRef.current = null;
      if (phase !== "idle") setPhase("idle");
      return;
    }

    const run = async () => {
      if (phase === "starting" || phase === "tracking") return;
      setPhase("starting");

      const video = document.createElement("video");
      video.playsInline = true;
      video.muted = true;
      videoElRef.current = video;
      videoRef.current = video;

      const camera = new CameraService();
      cameraRef.current = camera;

      const tracker = new HandTrackerService(camera, {
        modelAssetPath: "/vision/hand_landmarker.task",
        wasmBasePath: "/vision/wasm",
      });
      trackerRef.current = tracker;
      tracker.setCallbacks({
        onStatus: (status) => setTrackingStatus(status),
        onFrame: (frame) => {
          if (frame === null) return; // recognizer emits null for skipped frames
          onFrameRef.current(frame);
          latestFrameRef.current = frame;
        },
      });

      try {
        const stream = await camera.start({
          onStatus: (status) => setCameraStatus(status),
        });
        if (cancelled) return;
        setCameraStatus("active");

        const ok = await tracker.start(video, stream);
        if (cancelled) return;
        if (!ok) {
          // MediaPipe unavailable: camera preview may still run, but hand
          // input is off — touch-only.
          setTrackingStatus("unavailable");
          setPhase("touch-only");
          return;
        }
        setPhase("tracking");
      } catch {
        // Camera denied/unavailable: everything degrades to touch.
        setTrackingStatus("unavailable");
        setPhase("touch-only");
      }
    };
    void run();

    return () => {
      cancelled = true;
    };
    // phase intentionally excluded: re-running on phase changes would
    // restart a live session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, setCameraStatus, setTrackingStatus, setPhase, videoRef]);

  // Reticle sampling: pull the latest frame at a UI-friendly rate instead
  // of per-frame React state (SDD §3.5 high-frequency rule). The store
  // drives re-renders; the ref drives content. The same tick refreshes the
  // viewport mapping from the LIVE video intrinsic size, so orientation
  // changes and camera switches stay reflected (D027).
  useEffect(() => {
    if (phase !== "tracking") return;
    const id = window.setInterval(() => setReticleTick((n) => n + 1), 100);
    return () => window.clearInterval(id);
  }, [phase]);
  void reticleTick;
  void mappingTick;

  useEffect(() => {
    if (phase !== "tracking") return;
    const video = videoElRef.current;
    const container = containerRef.current;
    if (!video || !container) return;
    const update = () => {
      // Q012 P0: viewport dimensions come from the bridge container's
      // bounding rect (the area the video and canvas actually fill), not
      // window.innerWidth/Height. Skip until BOTH geometries are known —
      // an invalid mapping would place the reticle and ray at a guessed
      // position.
      const rect = container.getBoundingClientRect();
      if (!video.videoWidth || !video.videoHeight) return;
      if (rect.width <= 0 || rect.height <= 0) return;
      setMapping({
        mirrored: cameraFacing === "user",
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        viewportWidth: rect.width,
        viewportHeight: rect.height,
      });
    };
    update();
    window.addEventListener("resize", update);
    video.addEventListener("loadedmetadata", update);
    return () => {
      window.removeEventListener("resize", update);
      video.removeEventListener("loadedmetadata", update);
    };
  }, [phase, cameraFacing, reticleTick, setMapping]);

  const mapping = viewportMappingRef.current;

  return (
    <div ref={containerRef} className="relative h-full w-full">
      {children}
      {phase === "tracking" && latestFrameRef.current && mapping && (
        <HandReticle
          frame={latestFrameRef.current as InteractionFrame}
          mapping={mapping}
        />
      )}
    </div>
  );
}
