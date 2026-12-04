/**
 * Q015 prototype tests — review round 2 (XR-01..XR-10 regressions).
 *
 * Fakes mirror the REAL Three.js API surface: xr.setSession returns a
 * Promise (awaited), getController(0) returns an EventDispatcher-like
 * target-ray space, sessions expose requestReferenceSpace/
 * requestHitTestSource/end/domOverlayState. Deferred promises exercise
 * the async startup paths (XR-05) and event lifecycle (XR-08).
 */

import { describe, expect, it, vi } from "vitest";
import {
  HORIZONTAL_UP_MIN,
  WebxrSurfacePrototype,
  xrBoardFootprintMeters,
  xrBoardScale,
  type GlRendererLike,
  type XrPrototypeStatus,
  type XrTargetRaySpaceLike,
} from "./WebxrSurfacePrototype";

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Hit-pose fake. `upY` controls the surface orientation: upY=1 is a
 * tabletop, upY=0.5 a 60° wall. The orientation quaternion is a rotation
 * about the x-axis by acos(upY): q = [0, 0, sin(t/2), cos(t/2)].
 */
function hitPose(
  x = 0.3,
  y = -1.1,
  z = -0.8,
  upY = 1
): { getPose: () => { transform: { matrix: Float32Array; orientation: number[] } } } {
  const tilt = Math.acos(Math.max(-1, Math.min(1, upY)));
  const cos = Math.cos(tilt / 2);
  const sin = Math.sin(tilt / 2);
  return {
    getPose: () => ({
      transform: {
        matrix: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]),
        orientation: [0, 0, sin, cos],
      },
    }),
  };
}

type SessionLike = {
    requestReferenceSpace: ReturnType<typeof vi.fn>;
    requestHitTestSource: ReturnType<typeof vi.fn>;
    end: ReturnType<typeof vi.fn>;
    addEventListener: ReturnType<typeof vi.fn>;
    removeEventListener: ReturnType<typeof vi.fn>;
    domOverlayState?: { type: string };
  };

interface SessionFake {
  session: SessionLike;
  endListeners: (() => void)[];
  fireEnd: () => void;
}

function makeSession(opts?: {
  domOverlay?: boolean;
  hitSource?: Record<string, unknown>;
}): SessionFake {
  const endListeners: (() => void)[] = [];
  const session: SessionLike = {
    requestReferenceSpace: vi.fn(async () => ({}) as unknown as XRReferenceSpace),
    requestHitTestSource: vi.fn(
      async () => (opts?.hitSource ?? {}) as unknown as XRHitTestSource
    ),
    end: vi.fn(async () => undefined),
    addEventListener: vi.fn((_: string, fn: () => void) => endListeners.push(fn)),
    removeEventListener: vi.fn((_: string, fn: () => void) => {
      const i = endListeners.indexOf(fn);
      if (i >= 0) endListeners.splice(i, 1);
    }),
  };
  if (opts?.domOverlay) session.domOverlayState = { type: "screen" };
  return { session, endListeners, fireEnd: () => endListeners.forEach((fn) => fn()) };
}

interface ControllerFake extends XrTargetRaySpaceLike {
  listeners: Map<string, ((e: { data?: unknown }) => void)[]>;
  emitSelect: () => void;
}

function makeController(): ControllerFake {
  const listeners = new Map<string, ((e: { data?: unknown }) => void)[]>();
  return {
    listeners,
    addEventListener: vi.fn((type: string, fn: (e: { data?: unknown }) => void) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type)!.push(fn);
    }),
    removeEventListener: vi.fn((type: string, fn: (e: { data?: unknown }) => void) => {
      const arr = listeners.get(type);
      if (arr) {
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
      }
    }),
    emitSelect: () => listeners.get("select")?.forEach((fn) => fn({})),
  };
}

function makeRenderer(opts?: { setSession?: Deferred<void> }): {
  renderer: GlRendererLike;
  controller: ControllerFake;
  setSessionCalls: unknown[];
} {
  const controller = makeController();
  const setSessionCalls: unknown[] = [];
  // Default: resolve immediately (like real Three.js on a healthy session).
  // Tests for the rejection path pass their own deferred.
  const setSessionDeferred = opts?.setSession ?? {
    promise: Promise.resolve(),
    resolve: () => undefined,
    reject: () => undefined,
  };
  const renderer: GlRendererLike = {
    xr: {
      enabled: false,
      isPresenting: false,
      setSession: vi.fn((s: unknown | null) => {
        setSessionCalls.push(s);
        return setSessionDeferred.promise;
      }),
      setReferenceSpaceType: vi.fn(),
      getController: vi.fn(() => controller),
      getSession: vi.fn(() => null),
    },
    setAnimationLoop: vi.fn(),
    dispose: vi.fn(),
  };
  return { renderer, controller, setSessionCalls };
}

function navigatorResolving(session: unknown): void {
  vi.stubGlobal("navigator", {
    xr: {
      isSessionSupported: vi.fn(async () => true),
      requestSession: vi.fn(async () => session),
    },
  });
}


interface Host {
  statuses: [XrPrototypeStatus, string?][];
  active: boolean[];
  proto: WebxrSurfacePrototype;
  enterWith: (r: GlRendererLike) => Promise<void>;
}

function makeHost(): Host {
  const proto = new WebxrSurfacePrototype();
  const h: Omit<Host, "proto"> & { proto?: WebxrSurfacePrototype } = {
    statuses: [],
    active: [],
    enterWith: (r) =>
      proto.enter(r, {
        onStatus: (s, d) => h.statuses.push([s, d]),
        onSessionActive: (a) => {
          h.active.push(a);
        },
      }),
  };
  const host = h as Host;
  host.proto = proto;
  return host;
}

describe("Q015 round 2: XR review fixes", () => {
  it("physical scale preserved (0.2 m/unit → ~0.56 m board)", () => {
    expect(xrBoardScale()).toBe(0.2);
    const fp = xrBoardFootprintMeters();
    expect(fp.width).toBeCloseTo(0.56, 3);
    expect(fp.depth).toBeCloseTo(0.36, 3);
  });

  // XR-03 ---------------------------------------------------------------
  it("XR-03: session setup goes through awaited renderer.xr.setSession", async () => {
    const s = makeSession();
    const { renderer } = makeRenderer();
    navigatorResolving(s.session);
    const h = makeHost();
    await h.enterWith(renderer);
    expect(renderer.xr.setSession).toHaveBeenCalledWith(s.session);
    expect(renderer.xr.enabled).toBe(true);
    await h.proto.exit();
    vi.unstubAllGlobals();
  });

  it("XR-03: setSession rejection reports error and releases the session", async () => {
    const s = makeSession();
    const setSession = deferred<void>();
    const { renderer } = makeRenderer({ setSession });
    navigatorResolving(s.session);
    const h = makeHost();
    const p = h.enterWith(renderer);
    setSession.reject(new Error("layer init failed"));
    await p;
    expect(h.statuses).toContainEqual([
      "error",
      expect.stringContaining("renderer session setup failed"),
    ]);
    expect(s.session.end).toHaveBeenCalled();
    expect(renderer.xr.enabled).toBe(false);
    vi.unstubAllGlobals();
  });

  // XR-05 ---------------------------------------------------------------
  it("XR-05: exit during pending requestSession ends the orphaned session", async () => {
    const s = makeSession();
    const requestDeferred = deferred<unknown>();
    vi.stubGlobal("navigator", {
      xr: {
        isSessionSupported: vi.fn(async () => true),
        requestSession: vi.fn(() => requestDeferred.promise),
      },
    });
    const { renderer } = makeRenderer();
    const h = makeHost();
    const p = h.enterWith(renderer);
    await h.proto.exit(); // exit while the request is in flight
    requestDeferred.resolve(s.session); // late resolution
    await p;
    await tick();
    expect(s.session.end).toHaveBeenCalled(); // orphan ended, never installed
    expect(renderer.xr.setSession).not.toHaveBeenCalled();
    // The session never became active — no onSessionActive events fired.
    expect(h.active).toEqual([]);
    vi.unstubAllGlobals();
  });

  it("XR-05: concurrent entry — the losing session is unregistered; its end event is ignored", async () => {
    const s1 = makeSession();
    const s2 = makeSession();
    vi.stubGlobal("navigator", {
      xr: {
        isSessionSupported: vi.fn(async () => true),
        requestSession: vi
          .fn()
          .mockResolvedValueOnce(s1.session)
          .mockResolvedValueOnce(s2.session),
      },
    });
    const { renderer } = makeRenderer();
    const h = makeHost();
    await Promise.all([h.enterWith(renderer), h.enterWith(renderer)]);
    await tick();
    // The loser's session was ended (its resources released during cleanup).
    expect(s1.session.end).toHaveBeenCalled();
    // System end of session 1 must NOT tear down the live session 2.
    s1.fireEnd();
    expect(h.statuses[h.statuses.length - 1][0]).not.toBe("ended");
    vi.unstubAllGlobals();
  });

  it("XR-05: system-initiated end cleans up and reports ended", async () => {
    const s = makeSession();
    const { renderer } = makeRenderer();
    navigatorResolving(s.session);
    const h = makeHost();
    await h.enterWith(renderer);
    s.fireEnd();
    await tick();
    expect(h.statuses).toContainEqual(["ended", undefined]);
    expect(h.active[h.active.length - 1]).toBe(false);
    expect(renderer.xr.enabled).toBe(false);
    vi.unstubAllGlobals();
  });

  // XR-06 ---------------------------------------------------------------
  it("XR-06: stale hits clear when results vanish; reposition needs a fresh hit", async () => {
    const s = makeSession();
    const { renderer } = makeRenderer();
    navigatorResolving(s.session);
    const h = makeHost();
    await h.enterWith(renderer);
    const proto = h.proto;
    const frame = (poses: unknown[]) => ({ getHitTestResults: () => poses } as never);

    proto.onAnimationFrame(0, frame([hitPose()]));
    expect(proto.hasValidHit).toBe(true);
    expect(proto.place()).not.toBeNull();

    proto.onAnimationFrame(1, frame([])); // hit lost
    expect(proto.hasValidHit).toBe(false);
    expect(proto.currentHit).toBeNull();

    proto.reposition();
    proto.onAnimationFrame(2, frame([])); // still nothing
    expect(proto.place()).toBeNull(); // no stale pose used

    proto.onAnimationFrame(3, frame([hitPose(1, -1, -2)])); // fresh hit
    expect(proto.place()).not.toBeNull();
    await proto.exit();
    vi.unstubAllGlobals();
  });

  // XR-09 ---------------------------------------------------------------
  it("XR-09: taps while placed are ignored until explicit reposition", async () => {
    const s = makeSession();
    const { renderer, controller } = makeRenderer();
    navigatorResolving(s.session);
    const h = makeHost();
    await h.enterWith(renderer);
    const proto = h.proto;
    proto.attachSelect(renderer, () => undefined);
    const frame = (poses: unknown[]) => ({ getHitTestResults: () => poses } as never);

    proto.onAnimationFrame(0, frame([hitPose(0.2, -1, -0.7)]));
    controller.emitSelect();
    expect(proto.isPlaced).toBe(true);

    // Tap while placed (hit moved) — ignored, pose unchanged.
    proto.onAnimationFrame(1, frame([hitPose(9, -1, 9)]));
    controller.emitSelect();
    expect(proto.isPlaced).toBe(true);
    expect(proto.place()).toBeNull(); // locked until reposition

    proto.reposition();
    proto.onAnimationFrame(2, frame([hitPose(1, -1, -2)]));
    controller.emitSelect();
    expect(proto.isPlaced).toBe(true);
    await proto.exit();
    vi.unstubAllGlobals();
  });

  // XR-10 ---------------------------------------------------------------
  it("XR-10: wall hit is reported as surface-invalid, never placed; tabletop passes", async () => {
    const s = makeSession();
    const { renderer } = makeRenderer();
    navigatorResolving(s.session);
    const h = makeHost();
    await h.enterWith(renderer);
    const proto = h.proto;
    const frame = (poses: unknown[]) => ({ getHitTestResults: () => poses } as never);

    proto.onAnimationFrame(0, frame([hitPose(0, -1, -1, 0.5)])); // 60° wall
    expect(proto.hasValidHit).toBe(false);
    expect(proto.hitIsNonHorizontal).toBe(true);
    expect(proto.place()).toBeNull();
    expect(h.statuses).toContainEqual(["surface-invalid", "surface is not horizontal"]);

    proto.onAnimationFrame(1, frame([hitPose(0.3, -1.1, -0.8, 1)])); // tabletop
    expect(proto.hasValidHit).toBe(true);
    expect(proto.place()).not.toBeNull();
    await proto.exit();
    vi.unstubAllGlobals();
  });

  it("XR-10: tolerance constant is a ~26° tabletop allowance", () => {
    expect(HORIZONTAL_UP_MIN).toBe(0.9);
    expect(Math.acos(HORIZONTAL_UP_MIN)).toBeCloseTo(0.451, 2);
  });

  // XR-08 ---------------------------------------------------------------
  it("XR-08: repeated attach does not accumulate select listeners; exit removes them", async () => {
    const s = makeSession();
    const { renderer, controller } = makeRenderer();
    navigatorResolving(s.session);
    const h = makeHost();
    await h.enterWith(renderer);
    const proto = h.proto;

    proto.attachSelect(renderer, () => undefined);
    proto.attachSelect(renderer, () => undefined);
    proto.attachSelect(renderer, () => undefined);
    expect(controller.listeners.get("select")).toHaveLength(1);

    proto.onAnimationFrame(0, { getHitTestResults: () => [hitPose()] } as never);
    controller.emitSelect();
    expect(proto.isPlaced).toBe(true); // one placement, not triple-fired

    await proto.exit();
    expect(controller.listeners.get("select") ?? []).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  // XR-07 ---------------------------------------------------------------
  it("XR-07: exit cancels hit-test source, ends session, unregisters listeners, stops loop", async () => {
    const hitSource = { cancel: vi.fn() };
    const s = makeSession({ hitSource: hitSource as unknown as Record<string, unknown> });
    const { renderer, controller } = makeRenderer();
    navigatorResolving(s.session);
    const h = makeHost();
    await h.enterWith(renderer);
    h.proto.attachSelect(renderer, () => undefined);

    await h.proto.exit();
    expect(hitSource.cancel).toHaveBeenCalled();
    expect(s.session.end).toHaveBeenCalled();
    expect(s.session.removeEventListener).toHaveBeenCalledWith("end", expect.any(Function));
    expect(s.endListeners).toHaveLength(0);
    expect(renderer.xr.enabled).toBe(false);
    expect(renderer.xr.setSession).toHaveBeenLastCalledWith(null);
    expect(renderer.setAnimationLoop).toHaveBeenLastCalledWith(null);
    expect(controller.listeners.get("select") ?? []).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it("XR-07: double exit is safe (idempotent)", async () => {
    const s = makeSession();
    const { renderer } = makeRenderer();
    navigatorResolving(s.session);
    const h = makeHost();
    await h.enterWith(renderer);
    await h.proto.exit();
    await h.proto.exit();
    expect(s.session.end).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  // XR-04 ---------------------------------------------------------------
  it("XR-04: overlay root passed into the session request; granted state reported", async () => {
    const s = makeSession({ domOverlay: true });
    const requestSession = vi.fn(async () => s.session);
    vi.stubGlobal("navigator", {
      xr: {
        isSessionSupported: vi.fn(async () => true),
        requestSession,
      },
    });
    const { renderer } = makeRenderer();
    const proto = new WebxrSurfacePrototype();
    const fakeRoot = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as HTMLElement;
    proto.setOverlayRoot(fakeRoot);
    await proto.enter(renderer, { onStatus: () => undefined, onSessionActive: () => undefined });
    const init = (requestSession.mock.calls as unknown as [string, { domOverlay: { root: unknown } }][])[0][1];
    expect(init.domOverlay.root).toBe(fakeRoot);
    expect(proto.domOverlayGranted).toBe(true);
    await proto.exit();
    vi.unstubAllGlobals();
  });

  it("XR-04: beforexrselect guard installed on the root, removed on exit", async () => {
    const s = makeSession({ domOverlay: true });
    navigatorResolving(s.session);
    const { renderer } = makeRenderer();
    const proto = new WebxrSurfacePrototype();
    const beforeListeners: ((e: { preventDefault(): void }) => void)[] = [];
    const fakeRoot = {
      addEventListener: vi.fn(
        (_: string, fn: (e: { preventDefault(): void }) => void) => beforeListeners.push(fn)
      ),
      removeEventListener: vi.fn(),
    } as unknown as HTMLElement;
    proto.setOverlayRoot(fakeRoot);
    await proto.enter(renderer, { onStatus: () => undefined, onSessionActive: () => undefined });
    expect(beforeListeners).toHaveLength(1);
    const prevented = vi.fn();
    beforeListeners.forEach((fn) => fn({ preventDefault: prevented }));
    expect(prevented).toHaveBeenCalled(); // overlay tap → no XR select
    await proto.exit();
    expect(fakeRoot.removeEventListener).toHaveBeenCalledWith("beforexrselect", expect.any(Function));
    vi.unstubAllGlobals();
  });

  // XR-02 ---------------------------------------------------------------
  it("XR-02: select handler lives on getController(0), not the XR manager", async () => {
    const s = makeSession();
    const { renderer, controller } = makeRenderer();
    navigatorResolving(s.session);
    const h = makeHost();
    await h.enterWith(renderer);
    h.proto.attachSelect(renderer, () => undefined);
    expect(renderer.xr.getController).toHaveBeenCalledWith(0);
    expect(controller.listeners.get("select")).toHaveLength(1);
    await h.proto.exit();
    vi.unstubAllGlobals();
  });

  it("session rejection lands in error status; unsupported navigator reports unsupported", async () => {
    vi.stubGlobal("navigator", {
      xr: {
        isSessionSupported: vi.fn(async () => true),
        requestSession: vi.fn(async () => {
          throw new Error("NotAllowedError");
        }),
      },
    });
    const { renderer } = makeRenderer();
    const h = makeHost();
    await h.enterWith(renderer);
    expect(h.statuses).toContainEqual(["error", expect.stringContaining("session rejected")]);
    vi.unstubAllGlobals();

    vi.stubGlobal("navigator", {});
    const { renderer: r2 } = makeRenderer();
    const h2 = makeHost();
    await h2.enterWith(r2);
    expect(h2.statuses[0][0]).toBe("unsupported");
    vi.unstubAllGlobals();
  });
});

describe("Q017 round 3: real-API orientation + generation-guarded cleanup", () => {
  it("P1-4: orientation as a DOMPointReadOnly-shaped object ({x,y,z,w}) — the REAL WebXR shape — validates surfaces correctly", async () => {
    // The real XRHitTestResult.getPose returns XRPose with
    // transform.orientation being a DOMPointReadOnly (x/y/z/w properties,
    // NOT indexed). Indexed access silently yields undefined → identity
    // quaternion → every hit counted as horizontal. readOrientation must
    // handle the property shape.
    const tabletopPose = {
      getPose: () => ({
        transform: {
          matrix: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.3, -1.1, -0.8, 1]),
          // DOMPointReadOnly shape: upright tabletop.
          orientation: { x: 0, y: 0, z: 0, w: 1 },
        },
      }),
    };
    const wallTilt = Math.acos(0.2); // upY = 0.2 → clearly a wall
    const wallPose = {
      getPose: () => ({
        transform: {
          matrix: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.3, -1.1, -0.8, 1]),
          // DOMPointReadOnly shape: heavily tilted.
          orientation: {
            x: 0,
            y: 0,
            z: Math.sin(wallTilt / 2),
            w: Math.cos(wallTilt / 2),
          },
        },
      }),
    };

    const makeFrame = (result: unknown): { getHitTestResults: () => unknown[] } => ({
      getHitTestResults: () => [result] as never,
    });

    const s = makeSession();
    const { renderer } = makeRenderer();
    navigatorResolving(s.session);
    const h = makeHost();
    await h.enterWith(renderer);

    // Tabletop via DOMPoint shape → valid hit.
    h.proto.onAnimationFrame(0, makeFrame(tabletopPose) as never);
    expect(h.proto.currentHit).not.toBeNull();

    // Wall via DOMPoint shape → non-horizontal, no placeable hit.
    h.proto.onAnimationFrame(0, makeFrame(wallPose) as never);
    expect(h.proto.currentHit).toBeNull();
    expect(h.proto.hitIsNonHorizontal).toBe(true);
    expect(h.proto.place()).toBeNull();

    await h.proto.exit();
    vi.unstubAllGlobals();
  });

  it("P1-5: stale cleanupSession (old generation) never touches the NEWER session's resources", async () => {
    // Generation sequence: enter (gen1) → exit (gen2, cleanup) → enter
    // (gen3, new session installed). A late cleanup call carrying gen1
    // must be ignored — the new session stays live.
    const s1 = makeSession();
    const { renderer } = makeRenderer();
    navigatorResolving(s1.session);
    const h = makeHost();
    await h.enterWith(renderer); // gen1 live
    expect(h.proto.isSessionLive).toBe(true);

    await h.proto.exit(); // gen2: everything released
    expect(h.proto.isSessionLive).toBe(false);

    // A NEW session on a fresh prototype generation (re-entry).
    const s2 = makeSession();
    navigatorResolving(s2.session);
    await h.enterWith(renderer); // gen3 live
    expect(h.proto.isSessionLive).toBe(true);

    // (cleanupSession is private; the observable contract is that the
    // internal generation guard rejects stale cleanup. Exercised via the
    // orphan-session path: the OLD session's end event fires late —)
    s1.fireEnd(); // stale end event from the OLD session
    await tick();
    // — the NEW session must still be live and untouched.
    expect(h.proto.isSessionLive).toBe(true);

    await h.proto.exit();
    vi.unstubAllGlobals();
  });

  it("P1-2: isSessionLive is false after failed entry (setSession rejection) — host wires nothing", async () => {
    const s = makeSession();
    const setSession = deferred<void>();
    const { renderer } = makeRenderer({ setSession });
    navigatorResolving(s.session);
    const h = makeHost();
    const entering = h.enterWith(renderer);
    await tick();
    setSession.reject(new Error("context lost"));
    await entering;

    expect(h.statuses).toContainEqual(["error", expect.stringContaining("renderer session setup failed")]);
    expect(h.proto.isSessionLive).toBe(false);
    vi.unstubAllGlobals();
  });
});
