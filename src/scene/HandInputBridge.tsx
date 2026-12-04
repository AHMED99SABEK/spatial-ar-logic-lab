/**
 * HandInputBridge — Member 2. Connects Member 3's vision pipeline to the
 * scene through the frozen InteractionFrame contract (Q003 mailbox answer).
 *
 * Round-2 lifecycle model (Q014 P0 review + Q016 conditional approval):
 *  - SPLIT INTENTS: `cameraEnabled` (live preview + touch lesson) and
 *    `trackingEnabled` (MediaPipe on top). Disabling tracking preserves
 *    the camera stream; disabling the camera releases everything. The
 *    legacy `active` prop maps to camera+tracking for compatibility.
 *  - EXPLICIT INTENT ONLY: the effect keys on the intent booleans — never
 *    on camera status — so permission grants/denials or status churn can
 *    never start or restart acquisition (no camera-status-driven
 *    activation). Callback refs are stable; ordinary re-renders do not
 *    restart the camera.
 *  - GENERATION-SCOPED CLEANUP: every session captures ITS OWN resources;
 *    cleanup (exit, supersession, unmount) releases exactly those — the
 *    global refs are only pointers, never the teardown target. Generation
 *    ownership is invalidated synchronously on cleanup/unmount.
 *  - PREVIEW READY GATE: "camera active" is reported only after the stream
 *    is attached, play() resolved (its rejection is NOT swallowed), and
 *    the element has nonzero dimensions (reactive readiness wait).
 *  - MediaPipe failure degrades to camera-only; the working preview stays.
 *
 * The bridge never starts the camera without the host's explicit action
 * (SDD §2.3). It deliberately does NOT render lesson UI; Member 1 hosts it.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { CameraService } from "../camera/CameraService";
import { HandTrackerService } from "../vision/HandTrackerService";
import { useAppStore } from "../store/useAppStore";
import type { InteractionFrame } from "../types/interaction";
import { HandReticle } from "./HandReticle";
import {
  runHandSession,
  teardownHandSession,
  type SessionCamera,
  type SessionMode,
  type SessionPhase,
  type SessionTracker,
} from "./handSession";
import type { ViewportMapping } from "./handViewport";

export interface HandInputBridgeProps {
  /** Ref that receives the live camera <video> element (for LabScene's
   *  VideoBackdrop) or null when the camera is unavailable. */
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
  /** Emitter slot registered into LabScene's handFrameEmitterRef. */
  onFrame: (frame: InteractionFrame) => void;
  /** @deprecated Compat alias: maps to cameraEnabled+trackingEnabled.
   *  Use the split intents instead (Q016). */
  active?: boolean;
  /** Camera intent (Q016): live preview + touch. Independent of tracking. */
  cameraEnabled: boolean;
  /** Tracking intent (Q016): MediaPipe inference on top of an enabled
   *  camera. true with cameraEnabled=false is clamped (tracking requires
   *  the camera); clamping happens through the same explicit user action. */
  trackingEnabled: boolean;
  onPhaseChange?: (phase: BridgePhase) => void;
  children?: React.ReactNode;
}

export type BridgePhase = SessionPhase;

export function HandInputBridge({
  videoRef,
  onFrame,
  active,
  cameraEnabled,
  trackingEnabled,
  onPhaseChange,
  children,
}: HandInputBridgeProps) {
  const [phase, setPhaseState] = useState<BridgePhase>("idle");

  // Global pointers to the LIVE session's resources. NOT teardown targets:
  // cleanup always uses the generation-captured copies (round-2 item A).
  const cameraRef = useRef<CameraService | null>(null);
  const trackerRef = useRef<HandTrackerService | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  // Q012 P0: the reticle mapping measures THIS container — the region the
  // video element and canvas actually fill (the bridge's own bounds).
  const containerRef = useRef<HTMLDivElement | null>(null);
  // Stable callbacks (round-2 item A): ordinary re-renders never restart
  // acquisition — the lifecycle effect keys on intents only.
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;
  const onPhaseChangeRef = useRef(onPhaseChange);
  onPhaseChangeRef.current = onPhaseChange;
  const videoRefStable = useRef(videoRef);
  videoRefStable.current = videoRef;
  const latestFrameRef = useRef<InteractionFrame | null>(null);
  const [reticleTick, setReticleTick] = useState(0);
  /** Monotonically increasing session id; invalidated synchronously on
   *  cleanup/unmount (round-2 item A). */
  const generationRef = useRef(0);

  // D027: one shared video→viewport mapping (mirror + cover crop) for BOTH
  // the reticle position and the interaction ray. Rebuilt each reticle
  // sample tick from the LIVE video intrinsic size + viewport.
  const viewportMappingRef = useRef<ViewportMapping | null>(null);
  const [mappingTick, setMappingTick] = useState(0);
  const setMapping = useCallback((next: ViewportMapping) => {
    viewportMappingRef.current = next;
    setMappingTick((n) => n + 1);
  }, []);

  const setCameraStatus = useAppStore((s) => s.setCameraStatus);
  const setTrackingStatus = useAppStore((s) => s.setTrackingStatus);
  const cameraFacing = useAppStore((s) => s.settings.cameraFacing);

  const setPhase = useCallback((next: BridgePhase) => {
    setPhaseState(next);
    onPhaseChangeRef.current?.(next);
  }, []);

  // Compat: `active` maps to both intents; split props win when present.
  const cameraIntent = active !== undefined ? active : cameraEnabled;
  const trackingIntent = active !== undefined ? active : trackingEnabled && cameraEnabled;

  /**
   * Release ONE generation's resources. The camera/tracker/video passed in
   * are the generation-captured instances — never re-read from the global
   * refs, so a stale cleanup cannot destroy a newer session (round-2 A).
   * Generation ownership is invalidated synchronously BEFORE any async
   * stop runs.
   */
  const releaseGeneration = useCallback(
    (
      resources: {
        camera: SessionCamera | null;
        tracker: SessionTracker | null;
        video: HTMLVideoElement | null;
      },
      clearGlobalSlots: boolean
    ) => {
      generationRef.current++; // synchronous ownership invalidation
      teardownHandSession(resources.camera, resources.tracker, resources.video, {
        detachPreview: (video) => {
          video.srcObject = null;
        },
        onVideoElement: (v) => {
          if (clearGlobalSlots && v === null) {
            const videoEl = videoElRef.current;
            if (videoRefStable.current && videoRefStable.current.current === videoEl) {
              videoRefStable.current.current = null;
            }
            videoElRef.current = null;
          }
        },
      });
      if (clearGlobalSlots) {
        latestFrameRef.current = null;
        viewportMappingRef.current = null;
      }
    },
    []
  );

  // Lifecycle driven ONLY by the intent booleans (round-2 A: no
  // camera-status-driven activation). setCameraStatus/setTrackingStatus
  // are stable zustand setters; setPhase is a stable useCallback; the
  // refs are stable — ordinary re-renders do NOT re-run this effect.
  useEffect(() => {
    if (!cameraIntent) {
      // Camera off ⇒ everything off (Q016 rule): release the LIVE session.
      releaseGeneration(
        { camera: cameraRef.current, tracker: trackerRef.current, video: videoElRef.current },
        true
      );
      cameraRef.current = null;
      trackerRef.current = null;
      setCameraStatus("idle");
      // TrackingStatus has no "idle": "unavailable" is the honest stopped
      // state (nothing is being tracked).
      setTrackingStatus("unavailable");
      setPhase("idle");
      return;
    }

    const generation = ++generationRef.current;
    const isLive = () => generationRef.current === generation;
    // Generation-captured resources (cleanup scope — round-2 item A).
    const owned = {
      camera: null as SessionCamera | null,
      tracker: null as SessionTracker | null,
      video: null as HTMLVideoElement | null,
    };

    const camera = new CameraService();
    cameraRef.current = camera;
    owned.camera = camera;
    const tracker = new HandTrackerService(cameraRef.current, {
      modelAssetPath: "/vision/hand_landmarker.task",
      wasmBasePath: "/vision/wasm",
    });
    trackerRef.current = tracker;
    owned.tracker = tracker;

    const mode: SessionMode = trackingIntent ? "gesture" : "camera";

    runHandSession(
      { camera, tracker },
      mode,
      {
        onPhase: setPhase,
        onCameraStatus: setCameraStatus,
        onTrackingStatus: setTrackingStatus,
        onHandFrame: (frame) => {
          onFrameRef.current(frame);
          latestFrameRef.current = frame;
        },
        onVideoElement: (video) => {
          videoElRef.current = video;
          videoRefStable.current.current = video;
          owned.video = video;
        },
        attachPreview: async (video, stream) => {
          video.srcObject = stream;
          // play() rejection is NOT swallowed — handSession gates readiness
          // on the outcome. Surface the failure via console for diagnosis.
          try {
            await video.play();
          } catch (err) {
            console.warn("[HandInputBridge] video.play() rejected:", err);
            throw err;
          }
        },
        detachPreview: (video) => {
          video.srcObject = null;
          if (videoRefStable.current.current === video) {
            videoRefStable.current.current = null;
          }
          if (videoElRef.current === video) videoElRef.current = null;
          if (owned.video === video) owned.video = null;
        },
        createVideo: () => {
          const video = document.createElement("video");
          video.playsInline = true;
          video.muted = true;
          return video;
        },
      },
      isLive
    );

    return () => {
      // Unmount / intent change: THIS generation is dead — invalidated
      // synchronously, then only ITS captured resources are released.
      releaseGeneration(owned, true);
      cameraRef.current = null;
      trackerRef.current = null;
      setCameraStatus("idle");
      setTrackingStatus("unavailable");
      setPhase("idle");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraIntent, trackingIntent, releaseGeneration, setCameraStatus, setTrackingStatus, setPhase]);

  // Reticle sampling: pull the latest frame at a UI-friendly rate instead
  // of per-frame React state (SDD §3.5 high-frequency rule). The store
  // drives re-renders; the ref drives content. The same tick refreshes the
  // viewport mapping from the LIVE video intrinsic size.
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
