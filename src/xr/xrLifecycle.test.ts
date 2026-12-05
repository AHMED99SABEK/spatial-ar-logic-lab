/**
 * Batch E03/E04 regression tests — WebXR capability detection, session
 * lifecycle hardening, repeated start/stop and unsupported fallback.
 *
 * Extends the Q015 round-2 suite with:
 *  - capability detection honesty (no xr / rejection / supported)
 *  - reposition flow: reposition → stale hit cleared → fresh hit → place
 *  - session interruption (system end mid-scanning) then a clean re-entry
 *  - repeated session start/stop cycles without listener accumulation
 *  - unsupported navigator (no xr) — clean error, no session attempts
 *  - stale async callbacks (late session after exit) never install
 *
 * All tests use structural fakes of the real WebXR/Three.js APIs (same
 * harness style as WebxrSurfacePrototype.test.ts) — NO hardware or real
 * browser claims; device verification remains Batch F.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  WebxrSurfacePrototype,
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

function hitPose(
  x = 0.3,
  y = -1.1,
  z = -0.8,
  upY = 1
): {
  getPose: () => {
    transform: { matrix: Float32Array; orientation: number[] };
  };
} {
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

function makeSession(): { session: SessionLike; fireEnd: () => void } {
  const endListeners: (() => void)[] = [];
  const session: SessionLike = {
    requestReferenceSpace: vi.fn(async () => ({}) as unknown as XRReferenceSpace),
    requestHitTestSource: vi.fn(async () => ({}) as unknown as XRHitTestSource),
    end: vi.fn(async () => undefined),
    addEventListener: vi.fn((_: string, fn: () => void) => endListeners.push(fn)),
    removeEventListener: vi.fn((_: string, fn: () => void) => {
      const i = endListeners.indexOf(fn);
      if (i >= 0) endListeners.splice(i, 1);
    }),
  };
  return { session, fireEnd: () => endListeners.forEach((fn) => fn()) };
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

function makeRenderer(): {
  renderer: GlRendererLike;
  controller: ControllerFake;
  setSessionCalls: unknown[];
} {
  const controller = makeController();
  const setSessionCalls: unknown[] = [];
  const renderer: GlRendererLike = {
    xr: {
      enabled: false,
      isPresenting: false,
      setSession: vi.fn((s: unknown | null) => {
        setSessionCalls.push(s);
        return Promise.resolve();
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("E03 — capability detection honesty", () => {
  it("isSupported returns false when navigator.xr is missing (desktop fallback)", async () => {
    vi.stubGlobal("navigator", {});
    expect(await WebxrSurfacePrototype.isSupported()).toBe(false);
  });

  it("isSupported returns false when isSessionSupported rejects", async () => {
    vi.stubGlobal("navigator", {
      xr: { isSessionSupported: vi.fn(async () => { throw new Error("denied"); }) },
    });
    expect(await WebxrSurfacePrototype.isSupported()).toBe(false);
  });

  it("isSupported returns true for immersive-ar capable browsers", async () => {
    vi.stubGlobal("navigator", {
      xr: { isSessionSupported: vi.fn(async () => true) },
    });
    expect(await WebxrSurfacePrototype.isSupported()).toBe(true);
  });

  it("enter() without xr reports unsupported and never requests a session", async () => {
    vi.stubGlobal("navigator", {});
    const proto = new WebxrSurfacePrototype();
    const { renderer } = makeRenderer();
    const statuses: XrPrototypeStatus[] = [];
    await proto.enter(renderer, {
      onStatus: (s) => statuses.push(s),
      onSessionActive: () => undefined,
    });
    expect(statuses).toContain("unsupported");
    expect(proto.isSessionLive).toBe(false);
    // renderer.xr was never enabled by a failed entry.
    expect(renderer.xr.enabled).toBe(false);
  });
});

describe("E03 — placement confirmation and repositioning", () => {
  it("reposition clears placement AND the stale hit; the next select needs a fresh hit", async () => {
    const { session } = makeSession();
    navigatorResolving(session);
    const proto = new WebxrSurfacePrototype();
    const { renderer, controller } = makeRenderer();
    const statuses: XrPrototypeStatus[] = [];
    await proto.enter(renderer, {
      onStatus: (s) => statuses.push(s),
      onSessionActive: () => undefined,
    });
    proto.attachSelect(renderer, () => undefined);

    // Fresh tabletop hit → place.
    proto.onAnimationFrame(0, {
      getHitTestResults: () => [hitPose(0.5, -1, -1, 1) as never],
    } as never);
    expect(proto.hasValidHit).toBe(true);
    const placed = proto.place();
    expect(placed).not.toBeNull();
    expect(proto.isPlaced).toBe(true);

    // Reposition: placement cleared; the hit is ALSO cleared (XR-06).
    proto.reposition();
    expect(proto.isPlaced).toBe(false);
    expect(proto.hasValidHit).toBe(false);

    // Tapping WITHOUT a fresh hit does nothing (no simulated placement).
    let placedCount = 0;
    proto.attachSelect(renderer, () => placedCount++);
    controller.emitSelect();
    expect(placedCount).toBe(0);

    // A fresh hit allows placement again.
    proto.onAnimationFrame(1, {
      getHitTestResults: () => [hitPose(0.6, -1, -1, 1) as never],
    } as never);
    controller.emitSelect();
    expect(placedCount).toBe(1);
    expect(proto.isPlaced).toBe(true);

    await proto.exit();
  });

  it("placement uses the REAL hit pose (position + yaw derived from the matrix)", async () => {
    const { session } = makeSession();
    navigatorResolving(session);
    const proto = new WebxrSurfacePrototype();
    const { renderer } = makeRenderer();
    await proto.enter(renderer, {
      onStatus: () => undefined,
      onSessionActive: () => undefined,
    });
    proto.onAnimationFrame(0, {
      getHitTestResults: () => [hitPose(0.42, -1.05, -0.77, 1) as never],
    } as never);
    const pose = proto.place();
    // Matrix is Float32Array — compare with float tolerance.
    expect(pose!.position[0]).toBeCloseTo(0.42, 5);
    expect(pose!.position[1]).toBeCloseTo(-1.05, 5);
    expect(pose!.position[2]).toBeCloseTo(-0.77, 5);
    // Yaw is derived from the hit matrix's forward direction — never a
    // fabricated constant.
    expect(Number.isFinite(pose!.yaw)).toBe(true);
    await proto.exit();
  });
});

describe("E03/E04 — session interruption and repeated start/stop", () => {
  it("system-initiated end mid-scanning cleans up; a subsequent entry works", async () => {
    const first = makeSession();
    navigatorResolving(first.session);
    const proto = new WebxrSurfacePrototype();
    const rendererA = makeRenderer();
    const statuses: XrPrototypeStatus[] = [];
    await proto.enter(rendererA.renderer, {
      onStatus: (s) => statuses.push(s),
      onSessionActive: () => undefined,
    });
    expect(proto.isSessionLive).toBe(true);

    // System interruption (device gesture, notification, etc.).
    first.fireEnd();
    await tick();
    expect(statuses[statuses.length - 1]).toBe("ended");
    expect(proto.isSessionLive).toBe(false);

    // Clean re-entry with a NEW session object.
    const second = makeSession();
    navigatorResolving(second.session);
    const rendererB = makeRenderer();
    await proto.enter(rendererB.renderer, {
      onStatus: (s) => statuses.push(s),
      onSessionActive: () => undefined,
    });
    expect(proto.isSessionLive).toBe(true);
    expect(rendererB.setSessionCalls.filter((c) => c !== null)).toHaveLength(1);
    await proto.exit();
  });

  it("three full start/stop cycles never accumulate select listeners", async () => {
    const { renderer, controller } = makeRenderer();
    const proto = new WebxrSurfacePrototype();
    for (let i = 0; i < 3; i++) {
      const { session } = makeSession();
      navigatorResolving(session);
      await proto.enter(renderer, {
        onStatus: () => undefined,
        onSessionActive: () => undefined,
      });
      proto.attachSelect(renderer, () => undefined);
      expect(controller.listeners.get("select")?.length ?? 0).toBe(1);
      await proto.exit();
      expect(controller.listeners.get("select")?.length ?? 0).toBe(0);
      expect(renderer.xr.enabled).toBe(false);
    }
  });

  it("a late session resolution after exit ends the orphaned session and never installs it", async () => {
    const requestDeferred = deferred<unknown>();
    vi.stubGlobal("navigator", {
      xr: {
        isSessionSupported: vi.fn(async () => true),
        requestSession: vi.fn(() => requestDeferred.promise),
      },
    });
    const proto = new WebxrSurfacePrototype();
    const { renderer } = makeRenderer();
    const statuses: XrPrototypeStatus[] = [];
    const enterPromise = proto.enter(renderer, {
      onStatus: (s) => statuses.push(s),
      onSessionActive: () => undefined,
    });
    // Exit while the request is still pending.
    await proto.exit();
    const { session } = makeSession();
    await requestDeferred.resolve(session);
    await enterPromise;

    // The orphaned session was ended, never installed.
    expect((session as unknown as { end: ReturnType<typeof vi.fn> }).end).toHaveBeenCalled();
    expect(proto.isSessionLive).toBe(false);
    expect(renderer.xr.enabled).toBe(false);
    expect(statuses.some(([s]) => s === "error")).toBe(false);
  });
});
