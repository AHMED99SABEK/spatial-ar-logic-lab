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
 * Batch A (A01): the bridge owns the ONE authoritative mirror
 * configuration. It resolves the mirrored flag from the camera's ACTUAL
 * hardware facing (announced by the manager on camera start/replacement)
 * plus the user's Auto/Mirrored/Unmirrored override, and hands the SAME
 * resolved flag to the reticle AND to the scene (onMirrorChange) so the
 * video presentation, reticle, interaction ray and viewport mapping can
 * never diverge. A mirror or camera change cancels hand-side interaction
 * (via onHandInputCancel) and requires fresh engagement.
 *
 * The bridge never starts the camera without the host's explicit action
 * (SDD §2.3). It deliberately does NOT render lesson UI; Member 1 hosts it.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import type { InteractionFrame } from "../types/interaction";
import { resolveMirrored, type ActualFacing } from "../camera/mirrorMode";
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
  /**
   * Batch A A01: the authoritative resolved mirror flag — same value for
   * the video presentation, reticle, interaction ray and viewport mapping.
   * Fires on mount and whenever the underlying camera or override changes.
   */
  onMirrorChange?: (mirrored: boolean) => void;
  /**
   * Batch A A05: the camera or mirror configuration changed (or the
   * session ended) while hand input was live — hosts cancel hand-side
   * interaction and require fresh engagement. Pointer/touch interaction
   * is NOT affected.
   */
  onHandInputCancel?: () => void;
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
  onMirrorChange,
  onHandInputCancel,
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
  const onMirrorChangeRef = useRef(onMirrorChange);
  onMirrorChangeRef.current = onMirrorChange;
  const onHandInputCancelRef = useRef(onHandInputCancel);
  onHandInputCancelRef.current = onHandInputCancel;
  const videoRefStable = useRef(videoRef);
  videoRefStable.current = videoRef;
  const latestFrameRef = useRef<InteractionFrame | null>(null);
  const [reticleTick, setReticleTick] = useState(0);

  // Batch A A01: authoritative mirror state. actualFacing is whatever the
  // manager last announced from the live hardware; mirrorMode is the user
  // override from settings. Both resolve through resolveMirrored into the
  // single `mirrored` flag consumed by the reticle and reported upward.
  const actualFacingRef = useRef<ActualFacing>(null);
  const [actualFacingTick, setActualFacingTick] = useState(0);
  const cameraFacing = useAppStore((s) => s.settings.cameraFacing);
  const mirrorMode = useAppStore((s) => s.settings.mirrorMode);

  const mirrored = resolveMirrored(mirrorMode, actualFacingRef.current, cameraFacing);
  const mirroredRef = useRef(mirrored);
  const setMirror = useCallback((next: boolean) => {
    if (mirroredRef.current === next) return;
    mirroredRef.current = next;
    // Mirror changes invalidate the viewport coordinate mapping: cancel
    // hand-side interaction; fresh engagement re-acquires (A01 req. 10).
    onHandInputCancelRef.current?.();
    onMirrorChangeRef.current?.(next);
  }, []);
  // Publish the resolved flag (idempotent via mirroredRef guard).
  useEffect(() => {
    setMirror(mirrored);
    // Report initial value too when the host mounted before any camera.
    if (mirroredRef.current === mirrored) onMirrorChangeRef.current?.(mirrored);
  }, [mirrored, setMirror]);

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
      // A01: hardware-facing announcements (camera start/replacement).
      onCameraFacing: (facing) => {
        actualFacingRef.current = facing;
        setActualFacingTick((n) => n + 1);
      },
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
      // Leaving the screen with a live hand interaction: cancel it (A05
      // req. 9 — session replacement cancels applicable gestures).
      onHandInputCancelRef.current?.();
      lease.release();
      leaseRef.current = null;
      latestFrameRef.current = null;
    };
    // Stable setters/refs only — this effect runs once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setCameraStatus, setTrackingStatus, setPhase, publishVideo]);

  // A05 requirement 9: camera-off / tracking-off cancels hand-side input
  // (the controller-side drag is owned by whichever source began it; the
  // hand source is explicitly disarmed here). Pointer input is untouched.
  useEffect(() => {
    if (!cameraIntent || !trackingIntent) {
      onHandInputCancelRef.current?.();
    }
  }, [cameraIntent, trackingIntent]);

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
  void actualFacingTick;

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
        // A01: the AUTHORITATIVE resolved mirror flag (actual facing +
        // override), never the bare requested preference.
        mirrored: mirroredRef.current,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        viewportWidth: rect.width,
        viewportHeight: rect.height,
      });
    };
    update();
    // A01 req. 7: rebuild on camera replacement (loadedmetadata),
    // orientation change / viewport resize, and mirror changes.
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    video.addEventListener("loadedmetadata", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      video.removeEventListener("loadedmetadata", update);
    };
  }, [phase, mirrorMode, cameraFacing, actualFacingTick, reticleTick, setMapping]);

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
