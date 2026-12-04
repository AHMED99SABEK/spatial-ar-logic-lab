/**
 * WebXR surface-placement prototype — Member 2 (Q015 GO, time-boxed).
 *
 * Isolated from the main lab: an explicit "Enter AR" user action requests
 * an immersive-ar session with hit-test support. A reticle follows real
 * surface hits; tap/select places a scale-model board at the hit pose; the
 * board stays anchored to the physical table as the phone moves (local
 * reference space — anchors are optional and not required here). Exit,
 * reposition and reset clean up every hit-test source, listener and
 * render-loop reference on all paths.
 *
 * Interaction is touch/select ONLY: an immersive-ar session owns the
 * camera; MediaPipe hand tracking does NOT run during XR (no second
 * camera stream — Q015 item 4). The prototype proves placement, not
 * gestures.
 *
 * Physical scale: the lab board is 2.8×1.8 scene units. A plausible desk
 * footprint is ~0.56 m wide, so the prototype scales the board group to
 * SCALE = 0.2 (2.8·0.2 = 0.56 m).
 */

import * as THREE from "three";
import { BOARD } from "../scene/boardLayout";

/** Meters per scene unit — board footprint 2.8 u × 0.2 = 0.56 m. */
export const XR_PROTOTYPE_SCALE = 0.2;

/** Local reference space (viewer-anchored) — placement is stable because
 *  the pose is set once at placement time; an anchor could be added later
 *  (Q015: optional, never mandatory). */
export const XR_REFERENCE_SPACE_TYPE: XRReferenceSpaceType = "local";

export interface XrPrototypeCallbacks {
  onStatus: (status: XrPrototypeStatus, detail?: string) => void;
  /** True while a session is active (render loop running). */
  onSessionActive: (active: boolean) => void;
}

/** Injectable XRWebGLLayer factory — production default constructs the
 *  real layer; tests inject a stub (the browser binds XRWebGLLayer to a
 *  real XRSession, which fakes cannot satisfy). */
export type XrLayerFactory = (
  session: XrSessionLike,
  gl: WebGL2RenderingContext | WebGLRenderingContext
) => unknown;

export type XrPrototypeStatus =
  | "unsupported"
  | "ready"
  | "starting"
  | "placed"
  | "scanning"
  | "ended"
  | "error";

interface XrFrameLike {
  getHitTestResults(source: XRHitTestSource): XRHitTestResult[];
}

interface XrSessionLike {
  requestReferenceSpace(type: XRReferenceSpaceType): Promise<XRReferenceSpace>;
  requestHitTestSource?(options: { space: XRReferenceSpace }): Promise<XRHitTestSource | undefined>;
  end(): Promise<void>;
  addEventListener(type: "end", listener: () => void): void;
  removeEventListener(type: "end", listener: () => void): void;
  updateRenderState(options: { baseLayer?: XRWebGLLayer }): Promise<void>;
}

/** Structural subset of THREE.WebGLRenderer used by the prototype. */
interface GlRendererLike {
  getContext(): WebGL2RenderingContext | WebGLRenderingContext;
  xr: {
    enabled: boolean;
    setSession(session: XrSessionLike | null, spaceType: XRReferenceSpaceType): void;
    setReferenceSpaceType(type: XRReferenceSpaceType): void;
  };
}

export class WebxrSurfacePrototype {
  private session: XrSessionLike | null = null;
  private refSpace: XRReferenceSpace | null = null;
  private viewerSpace: XRReferenceSpace | null = null;
  private hitTestSource: XRHitTestSource | null = null;
  private renderer: GlRendererLike | null = null;
  private frameCb: XRFrameRequestCallback | null = null;
  private lastHitMatrix: THREE.Matrix4 | null = null;
  private placedPose: THREE.Matrix4 | null = null;
  private ended = false;
  private cb: XrPrototypeCallbacks | null = null;
  private layerFactory: XrLayerFactory = (session, gl) =>
    new XRWebGLLayer(session as unknown as XRSession, gl as WebGL2RenderingContext);

  static async isSupported(): Promise<boolean> {
    if (typeof navigator === "undefined" || !("xr" in navigator)) return false;
    try {
      return await (navigator as Navigator & { xr: XRSystem }).xr.isSessionSupported(
        "immersive-ar"
      );
    } catch {
      return false;
    }
  }

  /**
   * Enter AR. MUST be called from a user gesture (button handler). Requests
   * hit-test support; unsupported/denied/rejected sessions land in
   * onStatus("error"/"unsupported") with the session never left dangling.
   */
  async enter(
    renderer: GlRendererLike,
    cb: XrPrototypeCallbacks,
    layerFactory?: XrLayerFactory
  ): Promise<void> {
    if (layerFactory) this.layerFactory = layerFactory;
    if (this.session) return; // idempotent: one session at a time
    this.cb = cb;
    this.ended = false;

    const xr = (navigator as Navigator & { xr: XRSystem }).xr;
    if (!xr) {
      cb.onStatus("unsupported");
      return;
    }
    cb.onStatus("starting");

    let session: XrSessionLike;
    try {
      session = (await xr.requestSession("immersive-ar", {
        requiredFeatures: ["hit-test"],
        optionalFeatures: ["dom-overlay"],
      })) as unknown as XrSessionLike;
    } catch (err) {
      cb.onStatus("error", `session rejected: ${String(err)}`);
      return;
    }

    this.session = session;
    this.renderer = renderer;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType(XR_REFERENCE_SPACE_TYPE);

    try {
      const gl = renderer.getContext();
      await session.updateRenderState({
        baseLayer: this.layerFactory(session, gl) as XRWebGLLayer,
      });
      this.refSpace = await session.requestReferenceSpace(XR_REFERENCE_SPACE_TYPE);
      this.viewerSpace = await session.requestReferenceSpace("viewer");
      if (session.requestHitTestSource) {
        this.hitTestSource =
          (await session.requestHitTestSource({ space: this.viewerSpace! })) ?? null;
      }
    } catch (err) {
      cb.onStatus("error", `session setup failed: ${String(err)}`);
      void this.exit();
      return;
    }

    session.addEventListener("end", this.handleSessionEnd);
    renderer.xr.setSession(session, XR_REFERENCE_SPACE_TYPE);
    cb.onSessionActive(true);
    cb.onStatus("scanning");

    // Per-frame hit testing. Runs on Three's XR-managed loop via
    // setAnimationLoop installed by the host; this callback computes the
    // latest hit pose each frame.
    this.frameCb = (_time: DOMHighResTimeStamp, frame: XRFrame) => {
      this.processFrame(frame as unknown as XrFrameLike);
    };
  }

  /** The per-frame callback to install on the host's XR render loop
   *  (Three's setAnimationLoop passes (time, frame) in XR sessions). */
  get frameCallback(): XRFrameRequestCallback | null {
    return this.frameCb;
  }

  /** Called by the host's animation loop with the XRFrame (null in non-XR). */
  onAnimationFrame(_time: DOMHighResTimeStamp, frame: XrFrameLike | null): void {
    if (frame) this.processFrame(frame);
  }

  private processFrame(frame: XrFrameLike): void {
    if (!this.refSpace || !this.hitTestSource || this.ended) return;
    const results = frame.getHitTestResults(this.hitTestSource);
    if (results.length === 0) {
      this.lastHitMatrix = null;
      return;
    }
    const pose = results[0].getPose(this.refSpace);
    if (!pose) return;
    this.lastHitMatrix = new THREE.Matrix4().fromArray(
      pose.transform.matrix as unknown as number[]
    );
    if (!this.placedPose && this.cb) this.cb.onStatus("scanning");
  }

  /** The latest surface hit pose (world/local space), or null while scanning. */
  get currentHit(): THREE.Matrix4 | null {
    return this.lastHitMatrix;
  }

  /** True when a valid surface hit is available for reticle display. */
  get hasValidHit(): boolean {
    return this.lastHitMatrix !== null;
  }

  /**
   * Place the board at the latest hit pose. Returns the placement matrix
   * (position + yaw extracted by the host), or null when no valid hit
   * exists (Q015: tap with no surface does nothing, never guesses).
   */
  place(): { position: [number, number, number]; yaw: number } | null {
    if (!this.lastHitMatrix || !this.cb) return null;
    this.placedPose = this.lastHitMatrix.clone();
    const pos = new THREE.Vector3().setFromMatrixPosition(this.placedPose);
    // Yaw from the hit orientation's forward projection onto the plane.
    const forward = new THREE.Vector3(0, 0, -1)
      .transformDirection(this.placedPose)
      .setY(0)
      .normalize();
    const yaw = Math.atan2(-forward.x, -forward.z);
    this.cb.onStatus("placed", `${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)}`);
    return { position: [pos.x, pos.y, pos.z], yaw };
  }

  /** Reposition: clear the placement, return to scanning. */
  reposition(): void {
    this.placedPose = null;
    this.cb?.onStatus("scanning");
  }

  get isPlaced(): boolean {
    return this.placedPose !== null;
  }

  /** Exit and clean up every resource on all paths. Idempotent. */
  async exit(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.frameCb = null;
    this.lastHitMatrix = null;
    this.placedPose = null;
    const session = this.session;
    this.session = null;
    this.hitTestSource = null;
    this.refSpace = null;
    this.viewerSpace = null;
    if (this.renderer) {
      this.renderer.xr.enabled = false;
      this.renderer.xr.setSession(null, XR_REFERENCE_SPACE_TYPE);
      this.renderer = null;
    }
    if (session) {
      session.removeEventListener("end", this.handleSessionEnd);
      try {
        await session.end();
      } catch {
        // Already ended; nothing to release.
      }
    }
    this.cb?.onSessionActive(false);
    this.cb?.onStatus("ended");
  }

  private handleSessionEnd = (): void => {
    // System-initiated end (user closes app, system reclaims camera):
    // run the same cleanup as explicit exit.
    void this.exit();
  };
}

/** Board group scale for XR (physical footprint ~0.56 m). */
export function xrBoardScale(): number {
  return XR_PROTOTYPE_SCALE;
}

/** Board dimensions in meters at the prototype scale. */
export function xrBoardFootprintMeters(): { width: number; depth: number } {
  return { width: BOARD.width * XR_PROTOTYPE_SCALE, depth: BOARD.height * XR_PROTOTYPE_SCALE };
}
