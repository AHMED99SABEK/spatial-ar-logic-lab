/**
 * Batches I3/I4 — FreeLabScene (owner: Member A). The one scene export agreed in
 * I0 (`src/freeLab/contracts/scene.ts`).
 *
 * A VIEW + INTENT SOURCE: renders the authoritative circuit and evaluation
 * it receives with the Batch H models on the existing breadboard, under the
 * same camera pose, tilt and lighting as the Guided Lab. It keeps no
 * circuit store and evaluates nothing: LED and wire states are copied from
 * `evaluation` (a missing key = unresolved), positions from `circuit`.
 *
 * Input (I4): tap selects, tap on a switch also toggles it, drag moves a
 * part with a live snapped preview validated by the contract's
 * `validatePlacement`, R / Shift+R rotates the selected part, Escape
 * cancels. Final changes go through the intents; a rejected move or rotate
 * snaps back (props unchanged) with a brief "✕" cue. Pointer/touch works
 * with no camera; a hand pinch feeds the same gesture machine.
 *
 * J1/J2: while hand tracking runs, the real hand is redrawn over the board
 * (HandOcclusionOverlay), and an index-finger pointing pose aims at parts;
 * a steady point fills a ring and then calls `onInspect` once.
 *
 * L1.1: while hand tracking runs, a compact parts tray sits in the top-left
 * corner (GestureTray + the pure `stepTray`). Point at its handle (or pinch
 * it) to open, point at a part, pinch to add it through `onAdd`. Hand frames
 * the tray owns are passed to the board as "open hand, not pointing", so a
 * tray pinch never also drags, toggles or inspects on the board.
 *
 * Camera: Member B's screen owns the camera/tracking toggles
 * (`interaction.cameraEnabled` / `trackingEnabled`); this scene hosts the
 * backdrop through the existing HandInputBridge, which leases the app's
 * single HandSessionManager (no second camera owner).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { isQuarterTurns } from "../contracts/placement";
import { FREE_LAB_MAX_COMPONENTS } from "../contracts/ports";
import type { FreeLabSceneProps } from "../contracts/scene";
import type { ComponentId, FreeLabComponentType } from "../contracts/types";
import { errorText, typeName } from "../ui/text";
import type { InteractionFrame } from "../../types/interaction";
import { BOARD, WORKSPACE_HOME } from "../../scene/boardLayout";
import { DEFAULT_CAMERA } from "../../scene/cameraFraming";
import { ContactShadow } from "../../scene/ContactShadow";
import { HandInputBridge } from "../../scene/HandInputBridge";
import { HandOcclusionOverlay } from "../../scene/HandOcclusionOverlay";
import { handFrameToViewport, hasValidDimensions, isWithinViewport } from "../../scene/handViewport";
import { SceneLights, VideoBackdrop } from "../../scene/SceneBackdrop";
import { SIMULATOR_SURFACE } from "../../scene/palette";
import { useT } from "../../i18n";
import { latestHandLandmarks } from "../../vision/handLandmarkChannel";
import { bindContextLossRecovery } from "../../scene/sceneResources";
import { Breadboard } from "../../scene/models/Breadboard";
import { Wire } from "../../scene/models/Wire";
import { FreeLabInteraction, type HandPointerFrame } from "./FreeLabInteraction";
import { FreeLabPart } from "./FreeLabParts";
import { GestureTray, type TrayFlash } from "./GestureTrayPanel";
import { TRAY_CLOSED, expireTray, stepTray, trayLayout, type TrayHand, type TrayState } from "./gestureTray";
import type { DragPreview, GestureEffect } from "./gestureMachine";
import { FREE_LAB_TILT_RAD, freeLabFramingFov } from "./freeLabFraming";
import { DWELL_IDLE, isPointingPose, pointingTip, stepDwell, type DwellState } from "./pointGesture";
import { ledSignal, renderableComponents, wireSpecs, withPreview } from "./sceneLayout";

const DESK_ROTATION: [number, number, number] = [FREE_LAB_TILT_RAD, 0, 0];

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

/** Part aimed at by a pointing hand, with quantised dwell progress (J2). */
interface PointedPart {
  readonly id: ComponentId;
  readonly progress: number;
}

interface BoardContentsProps extends Pick<FreeLabSceneProps, "circuit" | "evaluation" | "selectedComponentId"> {
  preview: DragPreview | null;
  rejectedId: ComponentId | null;
  pointed: PointedPart | null;
}

function FreeLabBoardContents({ circuit, evaluation, selectedComponentId, preview, rejectedId, pointed }: BoardContentsProps) {
  // The dragged part (and its wires) follow the snapped preview position;
  // everything else renders exactly what the props say.
  const shown = useMemo(() => withPreview(circuit, preview), [circuit, preview]);
  const components = useMemo(() => renderableComponents(shown), [shown]);
  const wires = useMemo(() => wireSpecs(shown, evaluation), [shown, evaluation]);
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
          lifted={preview?.id === c.id}
          invalid={(preview?.id === c.id && !preview.valid) || rejectedId === c.id}
          pointProgress={pointed?.id === c.id ? pointed.progress : undefined}
        />
      ))}
      {wires.map((w) => (
        <Wire key={w.id} start={w.start} end={w.end} color={w.color} signal={w.signal} />
      ))}
    </>
  );
}

/** How long a rejected drop keeps its "✕" cue after snapping back. */
const REJECTED_CUE_MS = 900;
/** Landmark samples older than this are not used for pointing (ms). */
const POINT_SAMPLE_MAX_AGE_MS = 160;
/** Dwell progress is quantised to this many steps (bounds re-renders). */
const POINT_PROGRESS_STEPS = 12;
/** How long the tray's added/rejected cue stays visible (ms). */
const TRAY_FLASH_MS = 1600;

interface TrayView {
  readonly open: boolean;
  readonly hover: FreeLabComponentType | null;
  readonly progress: number;
}
const TRAY_VIEW_CLOSED: TrayView = { open: false, hover: null, progress: 0 };
const sameTrayView = (a: TrayView, b: TrayView) => a.open === b.open && a.hover === b.hover && a.progress === b.progress;

export function FreeLabScene(props: FreeLabSceneProps) {
  const { circuit, evaluation, selectedComponentId, interaction } = props;
  const t = useT();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const workspaceRef = useRef<THREE.Group | null>(null);
  const [mirrored, setMirrored] = useState(false);
  const mirroredRef = useRef(mirrored);
  mirroredRef.current = mirrored;
  const [, setVideoTick] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const [preview, setPreview] = useState<DragPreview | null>(null);
  const [rejectedId, setRejectedId] = useState<ComponentId | null>(null);
  const [pointed, setPointed] = useState<PointedPart | null>(null);
  const dwellRef = useRef<DwellState>(DWELL_IDLE);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const trayRef = useRef<TrayState>(TRAY_CLOSED);
  const [trayView, setTrayView] = useState<TrayView>(TRAY_VIEW_CLOSED);
  const [trayFlash, setTrayFlash] = useState<{ flash: TrayFlash; status: string } | null>(null);
  const trayVisible = interaction.cameraEnabled && interaction.trackingEnabled;
  const trayVisibleRef = useRef(trayVisible);
  trayVisibleRef.current = trayVisible;

  // Intents and circuit are read at event time through a ref (never a
  // stale closure); B's intents read the store's latest state themselves.
  const propsRef = useRef(props);
  propsRef.current = props;

  // The tray geometry follows the scene box (the same box as the canvas).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize((prev) => (prev.width === r.width && prev.height === r.height ? prev : { width: r.width, height: r.height }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const showTray = useCallback((state: TrayState, progress = 0) => {
    trayRef.current = state;
    const next: TrayView = state.open || progress > 0
      ? { open: state.open, hover: state.open ? state.hover : null, progress: Math.round(progress * POINT_PROGRESS_STEPS) / POINT_PROGRESS_STEPS }
      : TRAY_VIEW_CLOSED;
    setTrayView((prev) => (sameTrayView(prev, next) ? prev : next));
  }, []);

  // Tracking off or a modal UI: the tray closes and forgets any pinch.
  useEffect(() => {
    if (!trayVisible || !interaction.enabled) showTray(TRAY_CLOSED);
  }, [trayVisible, interaction.enabled, showTray]);

  // An open tray closes itself when the hand stays away or nothing happens.
  useEffect(() => {
    if (!trayView.open) return;
    const id = window.setInterval(() => {
      const next = expireTray(trayRef.current, performance.now());
      if (next !== trayRef.current) showTray(next);
    }, 250);
    return () => window.clearInterval(id);
  }, [trayView.open, showTray]);

  useEffect(() => {
    if (!trayFlash) return;
    const id = window.setTimeout(() => setTrayFlash(null), TRAY_FLASH_MS);
    return () => window.clearTimeout(id);
  }, [trayFlash]);

  /** Add a part through the authoritative state and show the outcome. */
  const addFromTray = useCallback((type: FreeLabComponentType) => {
    const result = propsRef.current.onAdd(type);
    setTrayFlash(
      result.accepted
        ? { flash: { type, kind: "added" }, status: t("freeLab.tray.added", { name: typeName(t, type) }) }
        : { flash: { type, kind: "rejected" }, status: errorText(t, result.errors) ?? t("freeLab.tray.full") }
    );
  }, [t]);

  useEffect(() => {
    if (!rejectedId) return;
    const id = window.setTimeout(() => setRejectedId(null), REJECTED_CUE_MS);
    return () => window.clearTimeout(id);
  }, [rejectedId]);

  const onEffects = useCallback((effects: readonly GestureEffect[]) => {
    const p = propsRef.current;
    for (const effect of effects) {
      if (effect.type === "select") p.onSelect(effect.id);
      else if (effect.type === "toggle") p.onToggleSwitch(effect.id);
      else if (effect.type === "preview") setPreview(effect.preview);
      else if (effect.type === "clearPreview") setPreview(null);
      else if (effect.type === "move") {
        const result = p.onMove(effect.id, effect.position);
        if (!result.accepted) setRejectedId(effect.id);
      }
    }
  }, []);

  const onRotateSelected = useCallback((id: ComponentId, delta: 1 | -1) => {
    const p = propsRef.current;
    const c = p.circuit.components.find((x) => x.id === id);
    if (!c || !isQuarterTurns(c.rotation)) return;
    const next = (((c.rotation + delta) % 4) + 4) % 4;
    if (!isQuarterTurns(next)) return;
    const result = p.onRotate(id, next);
    if (!result.accepted) setRejectedId(id);
  }, []);

  // J2: dwell on a pointed part → the contract's onInspect (once per dwell).
  const onPoint = useCallback((hitId: ComponentId | null) => {
    const step = stepDwell(dwellRef.current, hitId, performance.now());
    dwellRef.current = step.state;
    const next = step.pointedId
      ? { id: step.pointedId, progress: Math.round(step.progress * POINT_PROGRESS_STEPS) / POINT_PROGRESS_STEPS }
      : null;
    setPointed((prev) => (prev?.id === next?.id && prev?.progress === next?.progress ? prev : next));
    if (step.inspect) propsRef.current.onInspect(step.inspect);
  }, []);

  const getComponents = useCallback(() => renderableComponents(propsRef.current.circuit), []);
  const getSelectedId = useCallback(() => propsRef.current.selectedComponentId, []);

  // Hand frames (pinch = press) reuse the Guided Lab's video→canvas mapping;
  // frames are dropped while geometry is unknown or the hand is off-canvas.
  const handInputRef = useRef<((frame: HandPointerFrame | null) => void) | null>(null);
  const registerHandInput = useCallback((handler: ((frame: HandPointerFrame | null) => void) | null) => {
    handInputRef.current = handler;
  }, []);

  /**
   * L1.1: every hand observation goes through the tray first. Frames the
   * tray owns reach the board as an open, non-pointing hand at the same
   * spot (no press, no drag, no dwell); the rest pass through unchanged.
   */
  const routeHand = useCallback((frame: HandPointerFrame | null) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (trayVisibleRef.current && rect && rect.width > 0 && rect.height > 0) {
      const p = propsRef.current;
      const hand: TrayHand | null = frame
        ? {
            x: frame.x * rect.width,
            y: frame.y * rect.height,
            grab: frame.grab,
            point: frame.point ? { x: frame.point.x * rect.width, y: frame.point.y * rect.height } : null,
          }
        : null;
      const step = stepTray(trayRef.current, {
        now: performance.now(),
        hand,
        layout: trayLayout(rect.width, rect.height),
        enabled: p.interaction.enabled,
        full: p.circuit.components.length >= FREE_LAB_MAX_COMPONENTS,
      });
      showTray(step.state, step.handleProgress);
      if (step.add) addFromTray(step.add);
      else if (step.rejected) {
        setTrayFlash({ flash: { type: step.rejected.type, kind: "rejected" }, status: t("freeLab.tray.full") });
      }
      if (frame && step.consume) {
        handInputRef.current?.({ x: frame.x, y: frame.y, grab: false, point: null });
        return;
      }
    }
    handInputRef.current?.(frame);
  }, [addFromTray, showTray, t]);
  const onHandFrame = useCallback((frame: InteractionFrame) => {
    if (frame.source !== "hand") return;
    const video = videoRef.current;
    const rect = canvasRef.current?.getBoundingClientRect();
    const mapping = {
      mirrored: mirroredRef.current,
      videoWidth: video?.videoWidth ?? 0,
      videoHeight: video?.videoHeight ?? 0,
      viewportWidth: rect?.width ?? 0,
      viewportHeight: rect?.height ?? 0,
    };
    if (!hasValidDimensions(mapping)) return;
    const point = handFrameToViewport(frame.normalizedPointer, mapping);
    if (!isWithinViewport(point)) {
      routeHand(null);
      return;
    }
    // J2: the tracker publishes the landmarks of this same observation just
    // before the frame; a pointing pose aims with the index fingertip.
    const sample = frame.grabActive ? null : latestHandLandmarks(POINT_SAMPLE_MAX_AGE_MS);
    const tip = sample && isPointingPose(sample.landmarks) ? handFrameToViewport(pointingTip(sample.landmarks), mapping) : null;
    routeHand({ x: point.x, y: point.y, grab: frame.grabActive, point: tip && isWithinViewport(tip) ? tip : null });
  }, [routeHand]);

  return (
    <div ref={containerRef} className="absolute inset-0 overflow-hidden" data-free-lab-scene="3d">
      <HandInputBridge
        videoRef={videoRef}
        onFrame={onHandFrame}
        cameraEnabled={interaction.cameraEnabled}
        trackingEnabled={interaction.trackingEnabled && interaction.cameraEnabled}
        onMirrorChange={setMirrored}
        onHandInputCancel={() => routeHand(null)}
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
              canvasRef.current = gl.domElement;
              bindContextLossRecovery(gl.domElement, () => setContextLost(true), () => setContextLost(false));
            }}
          >
            <FreeLabCameraFraming />
            <SceneLights />
            <group ref={workspaceRef} position={[...WORKSPACE_HOME]} rotation={DESK_ROTATION}>
              <FreeLabBoardContents
                circuit={circuit}
                evaluation={evaluation}
                selectedComponentId={selectedComponentId}
                preview={preview}
                rejectedId={rejectedId}
                pointed={pointed}
              />
            </group>
            <FreeLabInteraction
              workspaceRef={workspaceRef}
              getComponents={getComponents}
              getSelectedId={getSelectedId}
              enabled={interaction.enabled}
              onEffects={onEffects}
              onRotateSelected={onRotateSelected}
              onPoint={onPoint}
              registerHandInput={registerHandInput}
            />
          </Canvas>
          {/* J1: the real hand is redrawn over the 3D board while tracking. */}
          <HandOcclusionOverlay
            videoElement={videoRef.current}
            mirrored={mirrored}
            active={interaction.cameraEnabled && interaction.trackingEnabled}
          />
          {trayVisible && size.width > 0 && (
            <GestureTray
              layout={trayLayout(size.width, size.height)}
              open={trayView.open}
              hover={trayView.hover}
              handleProgress={trayView.progress}
              full={circuit.components.length >= FREE_LAB_MAX_COMPONENTS}
              flash={trayFlash?.flash ?? null}
              status={trayFlash?.status ?? null}
              onToggle={() => {
                const open = !trayRef.current.open;
                // Opened by mouse/touch: no automatic close until a hand uses it
                // (the learner closes it with the handle or by picking a part).
                showTray({ ...TRAY_CLOSED, open, lastHandAt: Number.POSITIVE_INFINITY, lastActivityAt: Number.POSITIVE_INFINITY });
              }}
              onPick={(type) => {
                showTray(TRAY_CLOSED);
                addFromTray(type);
              }}
            />
          )}
          {contextLost && (
            <div role="alert" className="pointer-events-auto absolute inset-x-3 top-3 z-10 rounded-lg border border-[#F87171]/60 bg-[#151F30]/95 p-3 text-sm text-[#F1F5F9]">
              {t("freeLab.contextLost")}
              <button type="button" className="btn ml-3" onClick={() => window.location.reload()}>
                {t("freeLab.reload")}
              </button>
            </div>
          )}
        </div>
      </HandInputBridge>
    </div>
  );
}
