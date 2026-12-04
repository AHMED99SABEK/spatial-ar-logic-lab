/**
 * HandInputBridge — Member 2. Connects Member 3's vision pipeline to the
 * scene through the frozen InteractionFrame contract (Q003 mailbox answer).
 *
 * Round-3 lifecycle model (Q017 P0):
 *  - The bridge LEASES the app-wide HandSessionManager (handSessionManager.ts)
 *    — ONE camera/tracker/video bundle for the whole app, ever. No two
 *    HandInputBridge instances (or a StrictMode double-mount) can create
 *    competing CameraServices: acquisition is serialized inside the manager,
 *    and a remount within the deferred-release window REUSES the live
 *    bundle (the camera stays warm across page navigation).
 *  - SPLIT INTENTS (Q016): `cameraEnabled` (live preview + touch lesson) and
 *    `trackingEnabled` (MediaPipe on top). Toggling tracking does NOT touch
 *    the camera (tracker.stopLoopOnly preserves the stream, per Member 3's
 *    Q013 answer); turning the camera off cancels inference and releases
 *    all media. Tracking-true with camera-false never silently starts the
 *    camera — the camera follows ONLY its own explicit intent.
 *  - EXPLICIT INTENT ONLY: the effect keys on the intent booleans — never
 *    on camera status — so status churn can never start or restart
 *    acquisition. Callback refs are stable; ordinary re-renders do not
 *    restart the camera.
 *  - "active" is honest: the manager reports camera "active" only after the
 *    preview is playing with live tracks and nonzero, advancing frames.
 *
 * The bridge never starts the camera without the host's explicit action
 * (SDD §2.3). It deliberately does NOT render lesson UI; Member 1 hosts it.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import type { InteractionFrame } from "../types/interaction";
import { HandReticle } from "./HandReticle";
import { handSessionManager, type SessionPhase } from "./handSessionManager";
import type { ViewportMapping } from "./handViewport";

export interface HandInputBridgeProps {
  /** Ref that receives the live camera <video> element (for LabScene's
   *  VideoBackdrop) or null when the camera is unavailable. Updated
   *  reactively: a replacement element is pushed as soon as the manager
   *  creates it (P0-2: no polling, no one-time binding). */
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
  /** Emitter slot registered into LabScene's handFrameEmitterRef. */
  onFrame: (frame: InteractionFrame) => void;
  /** @deprecated Compat alias: maps to cameraEnabled+trackingEnabled.
   *  Use the split intents instead (Q016). */
  active?: boolean;
  /** Camera intent (Q016): live preview + touch. Independent of tracking. */
  cameraEnabled: boolean;
  /** Tracking intent (Q016): MediaPipe inference on top of an enabled
   *  camera. true with cameraEnabled=false does NOT start the camera. */
  trackingEnabled: boolean;
  /** Optional reactive notification when the manager creates/replaces/
   *  clears the preview element (P0-2: hosts adopt it without polling). */
  onVideoElementChange?: (video: HTMLVideoElement | null) => void;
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
  onVideoElementChange,
  onPhaseChange,
  children,
}: HandInputBridgeProps) {
  const [phase, setPhaseState] = useState<BridgePhase>("idle");

  // Q012 P0: the reticle mapping measures THIS container — the region the
  // video element and canvas actually fill (the bridge's own bounds).
  const containerRef = useRef<HTMLDivElement | null>(null);
  // Stable callbacks: ordinary re-renders never restart acquisition.
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;
  const onPhaseChangeRef = useRef(onPhaseChange);
  onPhaseChangeRef.current = onPhaseChange;
  const videoRefStable = useRef(videoRef);
  videoRefStable.current = videoRef;
  const latestFrameRef = useRef<InteractionFrame | null>(null);
  const [reticleTick, setReticleTick] = useState(0);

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

  const setPhase = useCallback(
    (next: BridgePhase) => {
      setPhaseState(next);
      onPhaseChangeRef.current?.(next);
    },
    []
  );

  // Compat: `active` maps to both intents; split props win when present.
  const cameraIntent = active !== undefined ? active : cameraEnabled;
  const trackingIntent = active !== undefined ? active : trackingEnabled;

  /** Reactive video-element publication (P0-2): the ref (and a state tick
   *  so hosts re-render) update the moment the manager creates or clears
   *  the element — no polling, no one-time ref callbacks. */
  const [videoTick, setVideoTick] = useState(0);
  const onVideoElementChangeRef = useRef(onVideoElementChange);
  onVideoElementChangeRef.current = onVideoElementChange;
  const publishVideo = useCallback(
    (video: HTMLVideoElement | null) => {
      videoRefStable.current.current = video;
      onVideoElementChangeRef.current?.(video);
      setVideoTick((n) => n + 1);
    },
    []
  );

  // Lease the manager for this component's mount. Callbacks route through
  // stable closures; the lease handle is stable across renders. Intents
  // are pushed via a separate effect so intent CHANGES reconcile without
  // re-leasing (and without re-running this effect).
  const leaseRef = useRef<ReturnType<typeof handSessionManager.lease> | null>(null);
  useEffect(() => {
    const lease = handSessionManager.lease({
      onPhase: (p) => setPhase(p),
      onCameraStatus: (s) => setCameraStatus(s),
      onTrackingStatus: (s) => setTrackingStatus(s),
      onVideoElement: (video) => publishVideo(video),
      onHandFrame: (frame) => {
        onFrameRef.current(frame);
        latestFrameRef.current = frame;
      },
      attachPreview: async (video, stream) => {
        video.srcObject = stream;
        // play() rejection is NOT swallowed — the manager gates readiness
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
      },
      createVideo: () => {
        const video = document.createElement("video");
        video.playsInline = true;
        video.muted = true;
        return video;
      },
    });
    leaseRef.current = lease;
    // Release on unmount: the manager defers full teardown so a remount
    // (StrictMode, page navigation) reuses the live bundle.
    return () => {
      lease.release();
      leaseRef.current = null;
      latestFrameRef.current = null;
    };
    // Stable setters/refs only — this effect runs once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setCameraStatus, setTrackingStatus, setPhase, publishVideo]);

  // Intent reconciliation (P0-1): keyed ONLY on the intent booleans —
  // never on camera status. Toggling tracking reconciles through the
  // manager (stopLoopOnly/start on the SAME stream) without re-leasing.
  useEffect(() => {
    leaseRef.current?.setIntents(cameraIntent, trackingIntent);
  }, [cameraIntent, trackingIntent]);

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
  void videoTick;

  useEffect(() => {
    if (phase !== "tracking") return;
    const video = videoRefStable.current.current;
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
