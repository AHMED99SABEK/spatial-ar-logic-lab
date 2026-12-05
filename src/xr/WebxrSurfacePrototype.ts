/**
 * WebXR surface-placement prototype — Member 2 (Q015 GO, review round 2).
 *
 * Addresses XR-01..XR-10 from the independent review:
 *  - XR-02/04/08: select input via Three.js' xr.getController(0) ("select"
 *    event), ONE handler installed per session start and removed on exit;
 *    DOM overlay controls are guarded by `beforexrselect` (preventDefault
 *    stops overlay taps from becoming XR select input); a genuine fallback
 *    is documented when domOverlay is unavailable.
 *  - XR-03: session setup goes through `renderer.xr.setSession(session)`
 *    (awaited, rejection handled) — Three.js owns the XR-compatible
 *    context and render-layer initialization. No manual XRWebGLLayer.
 *  - XR-05: generation-guarded async startup — concurrent Enter clicks,
 *    exit during pending requestSession, unmount during initialization,
 *    late session resolution, and system-initiated end all resolve through
 *    one `isLive` check per continuation; the losing generation never
 *    installs a session.
 *  - XR-06/09/10: stale hit matrices are cleared every frame without a
 *    valid pose; reposition requires a FRESH valid hit; placement taps
 *    are ignored until the user explicitly repositions; hit orientation
 *    is validated as near-horizontal (a vertical hit is reported, not
 *    placed — no board on a wall).
 *  - XR-07: exit cancels the hit-test source, stops the host animation
 *    loop, removes the controller/listener set, and releases session/
 *    reference spaces. Unmount cleanup mirrors exit.
 *
 * Interaction is touch/select ONLY: an immersive-ar session owns the
 * camera; MediaPipe does NOT run during XR (no second camera stream).
 * The prototype proves placement, not gestures.
 *
 * Physical scale: the lab board is 2.8×1.8 scene units; footprint
 * 2.8·0.2 = 0.56 m at SCALE = 0.2.
 */

import * as THREE from "three";
import { BOARD } from "../scene/boardLayout";

/** Meters per scene unit — board footprint 2.8 u × 0.2 = 0.56 m. */
export const XR_PROTOTYPE_SCALE = 0.2;

/** Local reference space (viewer-anchored) — placement is stable because
 *  the pose is set once at placement time; anchors optional (Q015). */
export const XR_REFERENCE_SPACE_TYPE: XRReferenceSpaceType = "local";

/** A hit counts as "tabletop" when its up vector is within this tolerance
 *  of vertical (cos of the tilt angle). 0.9 ≈ ≤ 25.8° tilt. */
export const HORIZONTAL_UP_MIN = 0.9;

export type XrPrototypeStatus =
  | "unsupported"
  | "ready"
  | "starting"
  | "scanning"
  | "surface-invalid"
  | "placed"
  | "ended"
  | "error";

export interface XrPrototypeCallbacks {
  onStatus: (status: XrPrototypeStatus, detail?: string) => void;
  /** True while a session is active (render loop running). */
  onSessionActive: (active: boolean) => void;
}

/** Structural subset of THREE.WebGLRenderer used by the prototype. */
export interface GlRendererLike {
  xr: {
    enabled: boolean;
    isPresenting: boolean;
    /** Three.js promise API — awaited; rejection handled (XR-03). */
    setSession(session: unknown | null): Promise<void>;
    setReferenceSpaceType(type: XRReferenceSpaceType): void;
    getController(index: number): XrTargetRaySpaceLike;
    getSession(): unknown;
  };
  setAnimationLoop(
    cb: ((time: DOMHighResTimeStamp, frame?: unknown) => void) | null
  ): void;
  dispose(): void;
}

/** Structural subset of THREE.XRTargetRaySpace (EventDispatcher). */
export interface XrTargetRaySpaceLike {
  addEventListener(type: "select", fn: (e: { data?: unknown }) => void): void;
  removeEventListener(type: "select", fn: (e: { data?: unknown }) => void): void;
}

/** Structural XRFrame subset the prototype consumes (XRFrame satisfies
 *  it; test fakes build the same shape). */
export interface XrFrameLike {
  getHitTestResults(source: XRHitTestSource): XrHitTestResultLike[];
}

interface XrHitTestResultLike {
  /** Structural: the real XRHitTestResult.getPose matches (XRPose has
   *  transform.matrix + orientation as DOMPointReadOnly {x,y,z,w}). */
  getPose(space: XRReferenceSpace): XrPoseLike | null;
}

/** Structural XRPose subset. The REAL orientation is a DOMPointReadOnly
 *  with x/y/z/w properties — NOT an indexed array. The adapter below
 *  reads both shapes (real DOMPointReadOnly + test fakes). */
export interface XrPoseLike {
  transform: {
    matrix: Float32Array | number[];
    orientation: DOMPointReadOnly | { x: number; y: number; z: number; w: number } | number[];
  };
}

/** Read a quaternion from a DOMPointReadOnly ({x,y,z,w}) or an indexed
 *  array ([x,y,z,w]) — the real WebXR API provides the former. */
function readOrientation(
  o: XrPoseLike["transform"]["orientation"]
): THREE.Quaternion {
  if (typeof o === "object" && o !== null && "x" in o) {
    const p = o as { x: number; y: number; z: number; w: number };
    return new THREE.Quaternion(p.x, p.y, p.z, p.w);
  }
  const a = o as number[];
  return new THREE.Quaternion(a[0], a[1], a[2], a[3]);
}

interface XrSessionLike {
  requestReferenceSpace(type: XRReferenceSpaceType): Promise<XRReferenceSpace>;
  requestHitTestSource?(options: {
    space: XRReferenceSpace;
  }): Promise<XRHitTestSource | undefined>;
  end(): Promise<void>;
  addEventListener(type: "end", listener: () => void): void;
  removeEventListener(type: "end", listener: () => void): void;
  readonly domOverlayState?: { type: string } | undefined;
}

export class WebxrSurfacePrototype {
  private generation = 0;
  private session: XrSessionLike | null = null;
  private sessionEndListener: (() => void) | null = null;
  private refSpace: XRReferenceSpace | null = null;
  private viewerSpace: XRReferenceSpace | null = null;
  private hitTestSource: XRHitTestSource | null = null;
  private renderer: GlRendererLike | null = null;
  private controller: XrTargetRaySpaceLike | null = null;
  private selectListener: ((e: { data?: unknown }) => void) | null = null;
  private beforeSelectHandler: ((e: { preventDefault(): void }) => void) | null = null;
  private lastHit: { matrix: THREE.Matrix4; upY: number } | null = null;
  private placedPose: { position: [number, number, number]; yaw: number } | null = null;
  private cb: XrPrototypeCallbacks | null = null;
  private overlayRoot: HTMLElement | null = null;
  /** XR-04: whether the session granted dom-overlay (host reads this to
   *  decide between overlay controls and the documented fallback). */
  domOverlayAvailable = false;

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

  /** Register the DOM overlay root BEFORE enter() (XR-04). */
  setOverlayRoot(root: HTMLElement | null): void {
    this.overlayRoot = root;
  }
  private resolveOverlayRoot(): HTMLElement | null {
    return this.overlayRoot;
  }

  /**
   * Enter AR. MUST be called from a user gesture. Generation-guarded
   * (XR-05): concurrent calls bump the generation — only the newest
   * continues; a session resolving late (after exit/supersession) is
   * ended immediately and never installed.
   */
  async enter(renderer: GlRendererLike, cb: XrPrototypeCallbacks): Promise<void> {
    const generation = ++this.generation;
    const isLive = () => this.generation === generation;

    if (renderer.xr.getSession()) {
      cb.onStatus("error", "a session is already active");
      return;
    }
    this.cb = cb;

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
        // XR-04: host registers its control panel as the overlay root.
        domOverlay: this.resolveOverlayRoot()
          ? ({ root: this.resolveOverlayRoot() } as XRDOMOverlayInit)
          : undefined,
      })) as unknown as XrSessionLike;
    } catch (err) {
      if (!isLive()) return; // superseded while requesting
      cb.onStatus("error", `session rejected: ${String(err)}`);
      return;
    }
    if (!isLive()) {
      // Exit/entry raced the request: end the orphaned session (XR-05).
      try {
        void session.end().catch(() => undefined);
      } catch {
        // Already ended.
      }
      return;
    }

    this.session = session;
    this.renderer = renderer;
    this.domOverlayAvailable = !!session.domOverlayState?.type;
    const overlayRoot = this.resolveOverlayRoot();
    if (this.domOverlayAvailable && overlayRoot) {
      // XR-04: overlay taps must NOT become XR select input.
      this.beforeSelectHandler = (e) => e.preventDefault();
      overlayRoot.addEventListener(
        "beforexrselect",
        this.beforeSelectHandler as EventListener
      );
    }

    this.sessionEndListener = () => {
      // System-initiated end (XR-05): same cleanup as explicit exit.
      this.handleEnded(generation);
    };
    session.addEventListener("end", this.sessionEndListener);

    // XR-03: Three.js owns XR context/layer init; await, handle failure.
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType(XR_REFERENCE_SPACE_TYPE);
    try {
      await renderer.xr.setSession(session as unknown);
    } catch (err) {
      if (!isLive()) return;
      cb.onStatus("error", `renderer session setup failed: ${String(err)}`);
      this.cleanupSession(generation);
      return;
    }
    if (!isLive()) {
      this.cleanupSession(generation);
      return;
    }

    try {
      this.refSpace = await session.requestReferenceSpace(XR_REFERENCE_SPACE_TYPE);
      this.viewerSpace = await session.requestReferenceSpace("viewer");
      if (session.requestHitTestSource) {
        this.hitTestSource =
          (await session.requestHitTestSource({ space: this.viewerSpace })) ?? null;
      }
    } catch (err) {
      if (!isLive()) return;
      cb.onStatus("error", `hit-test setup failed: ${String(err)}`);
      void this.exit();
      return;
    }
    if (!isLive()) {
      this.cleanupSession(generation);
      return;
    }

    cb.onSessionActive(true);
    cb.onStatus("scanning");
  }

  /**
   * Install the select handler on Three's controller 0 (XR-02). One
   * listener per session; removed on exit (XR-08). Placement is gated by
   * place()'s conditions (XR-06/09/10).
   */
  attachSelect(renderer: GlRendererLike, onPlaced: () => void): void {
    if (this.selectListener && this.controller) {
      // XR-08: never accumulate — drop any previous registration first.
      this.controller.removeEventListener("select", this.selectListener);
    }
    const controller = renderer.xr.getController(0);
    this.controller = controller;
    this.selectListener = () => {
      const result = this.place();
      if (result) onPlaced();
    };
    controller.addEventListener("select", this.selectListener);
  }

  private handleEnded(generation: number): void {
    // Stale end events from orphaned sessions are ignored (XR-05).
    if (generation !== this.generation) return;
    const cb = this.cb;
    this.cleanupSession(generation);
    cb?.onSessionActive(false);
    cb?.onStatus("ended");
  }

  /** Release session-scoped resources (XR-07). Idempotent. Generation-
   *  guarded: a stale cleanup (from a superseded enter/exit race) must
   *  never touch a NEWER session's resources (Q017 P1-5). */
  private cleanupSession(generation: number): void {
    if (generation !== this.generation) {
      // A newer generation owns the session/ref spaces/controller now —
      // this cleanup is stale; do not touch them.
      return;
    }
    if (this.hitTestSource) {
      // XR-07: explicitly cancel the hit-test subscription.
      const src = this.hitTestSource as unknown as { cancel?: () => void };
      try {
        src.cancel?.();
      } catch {
        // Some implementations release the source with the session.
      }
    }
    this.hitTestSource = null;
    this.refSpace = null;
    this.viewerSpace = null;
    const overlayRoot = this.resolveOverlayRoot();
    if (this.beforeSelectHandler && overlayRoot) {
      overlayRoot.removeEventListener(
        "beforexrselect",
        this.beforeSelectHandler as EventListener
      );
    }
    this.beforeSelectHandler = null;
    if (this.session) {
      if (this.sessionEndListener) {
        this.session.removeEventListener("end", this.sessionEndListener);
        this.sessionEndListener = null;
      }
      try {
        void this.session.end().catch(() => undefined);
      } catch {
        // Already ended.
      }
      this.session = null;
    }
    if (this.renderer) {
      this.renderer.xr.enabled = false;
      // Symmetry with setSession(session): Three.js teardown (XR-03).
      // Rejection (already torn down / session gone) is handled.
      void (this.renderer.xr as { setSession(s: null): Promise<void> })
        .setSession(null)
        .catch(() => undefined);
      // XR-01/07: the host also stops its own loop; this guarantees the
      // XR loop is not left running after cleanup.
      this.renderer.setAnimationLoop(null);
      this.renderer = null;
    }
    if (this.controller && this.selectListener) {
      // XR-08: remove the exact listener installed for this session.
      this.controller.removeEventListener("select", this.selectListener);
    }
    this.controller = null;
    this.selectListener = null;
    this.lastHit = null;
  }

  /** Called by the host's animation loop with the XRFrame (null outside XR). */
  onAnimationFrame(_time: DOMHighResTimeStamp, frame: XrFrameLike | null): void {
    if (!frame || !this.refSpace || !this.hitTestSource) return;
    const results = frame.getHitTestResults(this.hitTestSource);
    if (results.length === 0) {
      // XR-06: no valid pose this frame → stale hit must not linger.
      this.lastHit = null;
      return;
    }
    const pose = results[0].getPose(this.refSpace);
    if (!pose) {
      this.lastHit = null;
      return;
    }
    // Real WebXR: orientation is a DOMPointReadOnly ({x,y,z,w}), not an
    // indexed array — readOrientation handles both (fakes may use arrays).
    const orientation = readOrientation(pose.transform.orientation);
    // XR-10: hit surface must be near-horizontal (tabletop), not a wall.
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(orientation);
    this.lastHit = {
      matrix: new THREE.Matrix4().fromArray(pose.transform.matrix as unknown as number[]),
      upY: up.y,
    };
  }

  /** A fresh, near-horizontal hit exists this frame (reticle condition). */
  get hasValidHit(): boolean {
    return this.lastHit !== null && this.lastHit.upY >= HORIZONTAL_UP_MIN;
  }

  /** Latest hit exists but is NOT horizontal (e.g. a wall) — surfacing
   *  state so the host can message instead of silently failing (XR-10). */
  get hitIsNonHorizontal(): boolean {
    return this.lastHit !== null && this.lastHit.upY < HORIZONTAL_UP_MIN;
  }

  get currentHit(): THREE.Matrix4 | null {
    return this.hasValidHit ? this.lastHit!.matrix : null;
  }

  get isPlaced(): boolean {
    return this.placedPose !== null;
  }

  get domOverlayGranted(): boolean {
    return this.domOverlayAvailable;
  }

  /** True while THIS prototype's session is installed and live — the host
   *  installs its loop/select wiring only when this is true after enter()
   *  resolves (Q017 P1-2: never wire a failed/superseded entry). */
  get isSessionLive(): boolean {
    return this.session !== null && this.renderer !== null;
  }

  /** The committed placement pose (null until placed). The host applies it
   *  exactly once per reposition cycle (XR-09). */
  get currentPlacedPose(): { position: [number, number, number]; yaw: number } | null {
    return this.placedPose ? { ...this.placedPose } : null;
  }

  /**
   * Place at the latest valid hit. Conditions (XR-06/09/10): a fresh
   * near-horizontal hit exists, and we are not already placed (unless
   * reposition() cleared it). Returns the pose or null.
   */
  place(): { position: [number, number, number]; yaw: number } | null {
    if (!this.hasValidHit) {
      if (this.lastHit && this.lastHit.upY < HORIZONTAL_UP_MIN) {
        this.cb?.onStatus("surface-invalid", "surface is not horizontal");
      }
      return null;
    }
    if (this.placedPose) return null; // XR-09: ignore taps while placed
    const m = this.lastHit!.matrix;
    const pos = new THREE.Vector3().setFromMatrixPosition(m);
    const forward = new THREE.Vector3(0, 0, -1).transformDirection(m).setY(0).normalize();
    const yaw = Math.atan2(-forward.x, -forward.z);
    this.placedPose = { position: [pos.x, pos.y, pos.z], yaw };
    this.cb?.onStatus("placed", `${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)}`);
    return { ...this.placedPose };
  }

  /** Reposition: clear placement AND the current hit — a fresh valid hit
   *  is required before the next placement (XR-06). */
  reposition(): void {
    this.placedPose = null;
    this.lastHit = null;
    this.cb?.onStatus("scanning");
  }

  /** Exit: bump the generation (kills all pending continuations), then
   *  cancel hit-test, remove listeners, stop the loop, end the session.
   *  Idempotent (XR-05/07). */
  async exit(): Promise<void> {
    const hadSession = this.session !== null || this.renderer !== null;
    const generation = ++this.generation;
    if (hadSession) {
      this.cleanupSession(generation);
      this.cb?.onSessionActive(false);
      this.cb?.onStatus("ended");
    }
    this.placedPose = null;
  }

  /** Unmount cleanup (XR-07): identical to exit, plus callback drop. */
  async dispose(): Promise<void> {
    await this.exit();
    this.cb = null;
    this.overlayRoot = null;
  }
}

/** Board group scale for XR (physical footprint ~0.56 m). */
export function xrBoardScale(): number {
  return XR_PROTOTYPE_SCALE;
}

/** Board dimensions in meters at the prototype scale. */
export function xrBoardFootprintMeters(): { width: number; depth: number } {
  return { width: BOARD.width * XR_PROTOTYPE_SCALE, depth: BOARD.height * XR_PROTOTYPE_SCALE };
}
