/**
 * HandInputBridge — Member 2. Connects Member 3's vision pipeline to the
 * scene through the frozen InteractionFrame contract (Q003 mailbox answer).
 *
 * Q014 lifecycle model (P0 demo blocker repair):
 *  - CAMERA and TRACKING are separate concerns inside this component. The
 *    camera stream is attached to the <video> and PLAYING as soon as
 *    camera.start() resolves — never gated on MediaPipe initialization
 *    (the old code attached srcObject only inside tracker.start(), so a
 *    slow/failed/stranded tracker left a connected-but-dead preview).
 *  - Every start runs under a monotonically increasing session generation.
 *    A stale async completion (late getUserMedia, late tracker init) checks
 *    its generation before touching state or resources, so an abandoned
 *    start can never clobber a newer session's video/stream/status.
 *  - Cleanup is generation-scoped: a stale session releases only the
 *    resources IT created. Teardown always stops the CURRENT generation's
 *    services plus the inference loop, and clears srcObject + ref slots.
 *  - Phases are honest: idle → starting (camera requested) → camera-only
 *    (preview live, tracker unavailable) → tracking (preview + inference).
 *    "camera active" status is only set after playback succeeds.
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
  type SessionPhase,
} from "./handSession";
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
  onPhaseChange?: (phase: BridgePhase) => void;
  children?: React.ReactNode;
}

export type BridgePhase = SessionPhase;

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
  /** Q014: monotonically increasing session id. Every async continuation
   *  captures it and must re-own it before touching shared state. */
  const generationRef = useRef(0);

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

  /**
   * Teardown for the CURRENT session's resources (Q014): delegates to the
   * handSession teardown (stop services, detach srcObject, clear the video
   * ref slot), then clears the local service refs and transient state.
   * Safe to call when nothing is running.
   */
  const stopEverything = useCallback(() => {
    teardownHandSession(
      cameraRef.current,
      trackerRef.current,
      videoElRef.current,
      {
        detachPreview: (video) => {
          video.srcObject = null;
        },
        onVideoElement: (v) => {
          if (v === null && videoRef.current === videoElRef.current) {
            videoRef.current = null;
          }
          videoElRef.current = v;
        },
      }
    );
    cameraRef.current = null;
    trackerRef.current = null;
    latestFrameRef.current = null;
    viewportMappingRef.current = null;
  }, [videoRef]);

  // Lifecycle driven by the `active` prop: start when it turns on, stop
  // when it turns off. Each activation bumps the generation; StrictMode
  // double-mount therefore starts two sessions but only the SURVIVING one
  // (the last mounted effect run) is ever allowed to reach "starting"/
  // later phases, and the earlier one self-cancels.
  useEffect(() => {
    const generation = ++generationRef.current;
    const isLive = () => generationRef.current === generation;

    if (!active) {
      stopEverything();
      setCameraStatus("idle");
      // TrackingStatus has no "idle": "unavailable" is the honest stopped
      // state (nothing is being tracked).
      setTrackingStatus("unavailable");
      if (phase !== "idle") setPhase("idle");
      return;
    }

    runHandSession(
      {
        camera: (() => {
          const camera = new CameraService();
          cameraRef.current = camera;
          return camera;
        })(),
        tracker: (() => {
          const tracker = new HandTrackerService(cameraRef.current!, {
            modelAssetPath: "/vision/hand_landmarker.task",
            wasmBasePath: "/vision/wasm",
          });
          trackerRef.current = tracker;
          return tracker;
        })(),
      },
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
          videoRef.current = video;
        },
        attachPreview: async (video, stream) => {
          video.srcObject = stream;
          try {
            await video.play();
          } catch {
            // Autoplay rejection: not fatal; the element still holds the
            // stream (user-gesture contexts play on next interaction).
          }
        },
        detachPreview: (video) => {
          video.srcObject = null;
          if (videoRef.current === video) videoRef.current = null;
          if (videoElRef.current === video) videoElRef.current = null;
        },
        createVideo: () => {
          const video = document.createElement("video");
          video.playsInline = true;
          video.muted = true;
          return video;
        },
      },
      isLive,
      // Superseded session: handSession already released ITS resources;
      // clear the shared slots if they still point at the dead session.
      () => stopEverything()
    );

    return () => {
      // Unmount / re-run / deactivate: this generation is dead. Teardown
      // stops whatever services were registered under it (idempotent).
      if (isLive()) {
        stopEverything();
        setCameraStatus("idle");
        setTrackingStatus("unavailable");
        if (phase !== "idle") setPhase("idle");
      }
    };
    // phase intentionally excluded: re-running on phase changes would
    // restart a live session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, setCameraStatus, setTrackingStatus, setPhase, stopEverything, videoRef]);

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
