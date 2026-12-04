/**
 * Q015 prototype tests — placement/reticle logic with faked XR objects
 * (node environment). Pins: reticle only on valid hit, tap-without-hit
 * does nothing, placement pose is stable, reposition returns to scanning,
 * exit cleans up all resources on every path, double-exit is safe.
 */

import { describe, expect, it, vi } from "vitest";
import {
  WebxrSurfacePrototype,
  xrBoardFootprintMeters,
  xrBoardScale,
} from "./WebxrSurfacePrototype";

function makeHitPose(x = 0.3, y = -1.1, z = -0.8) {
  // Column-major 4×4 with a yaw-ish rotation; only position matters here.
  return {
    transform: {
      matrix: new Float32Array([
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        x, y, z, 1,
      ]) as unknown as Float32Array,
    },
  };
}

function makeFrame(results: ReturnType<typeof makeHitPose>[]) {
  return {
    getHitTestResults: vi.fn(() =>
      results.map(
        (pose) => ({ getPose: () => pose }) as unknown as XRHitTestResult
      )
    ),
  };
}

const stubLayer = () => ({ frameBuffer: null });

function makeRenderer() {
  const session: Record<string, unknown> = {
    requestReferenceSpace: vi.fn(async () => ({}) as unknown as XRReferenceSpace),
    requestHitTestSource: vi.fn(async () => ({}) as unknown as XRHitTestSource),
    end: vi.fn(async () => undefined),
    updateRenderState: vi.fn(async () => undefined),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  return {
    session,
    renderer: {
      getContext: () => ({}) as WebGL2RenderingContext,
      xr: {
        enabled: false,
        setSession: vi.fn(),
        setReferenceSpaceType: vi.fn(),
      },
    } as unknown as Parameters<WebxrSurfacePrototype["enter"]>[0],
  };
}

function navigatorWithXr(supported: boolean, session: unknown): void {
  vi.stubGlobal("navigator", {
    xr: {
      isSessionSupported: vi.fn(async () => supported),
      requestSession: vi.fn(async () => session),
    },
  });
}

describe("Q015: WebXR surface prototype", () => {
  it("board footprint is a plausible desk size (~0.56 m wide)", () => {
    expect(xrBoardScale()).toBe(0.2);
    const fp = xrBoardFootprintMeters();
    expect(fp.width).toBeCloseTo(0.56, 3);
    expect(fp.depth).toBeCloseTo(0.36, 3);
  });

  it("isSupported: false without navigator.xr, true with immersive-ar", async () => {
    vi.stubGlobal("navigator", {});
    expect(await WebxrSurfacePrototype.isSupported()).toBe(false);
    navigatorWithXr(true, {});
    expect(await WebxrSurfacePrototype.isSupported()).toBe(true);
    vi.unstubAllGlobals();
  });

  it("no hit → reticle hidden, place() is a no-op (never guesses a pose)", async () => {
    navigatorWithXr(true, makeRenderer().session);
    const { renderer } = makeRenderer();
    const proto = new WebxrSurfacePrototype();
    const statuses: string[] = [];
    await proto.enter(
      renderer,
      { onStatus: (s) => statuses.push(s), onSessionActive: () => undefined },
      stubLayer as never
    );
    proto.onAnimationFrame(0, makeFrame([])); // empty results
    expect(proto.hasValidHit).toBe(false);
    expect(proto.place()).toBeNull();
    expect(statuses).not.toContain("placed");
    await proto.exit();
    vi.unstubAllGlobals();
  });

  it("valid hit → reticle shown; place() anchors the board at the hit pose and stays stable", async () => {
    navigatorWithXr(true, makeRenderer().session);
    const { renderer } = makeRenderer();
    const proto = new WebxrSurfacePrototype();
    await proto.enter(
      renderer,
      { onStatus: () => undefined, onSessionActive: () => undefined },
      stubLayer as never
    );
    proto.onAnimationFrame(0, makeFrame([makeHitPose(0.3, -1.1, -0.8)]));
    expect(proto.hasValidHit).toBe(true);

    const pose1 = proto.place();
    expect(pose1).not.toBeNull();
    expect(pose1!.position[0]).toBeCloseTo(0.3, 6);
    expect(pose1!.position[1]).toBeCloseTo(-1.1, 6);
    expect(pose1!.position[2]).toBeCloseTo(-0.8, 6);
    expect(proto.isPlaced).toBe(true);

    // Phone moves (hit changes) — placement state persists (the board pose
    // was returned once by place() and is held by the host; scanning never
    // re-commits it without an explicit place()/reposition()).
    proto.onAnimationFrame(1, makeFrame([makeHitPose(5, -2, -9)]));
    expect(proto.isPlaced).toBe(true);
    // A second explicit place() at a NEW hit is a deliberate re-placement.
    const pose2 = proto.place();
    expect(pose2!.position[0]).toBeCloseTo(5, 6);
    expect(proto.isPlaced).toBe(true);

    await proto.exit();
    vi.unstubAllGlobals();
  });

  it("reposition clears placement and returns to scanning", async () => {
    navigatorWithXr(true, makeRenderer().session);
    const { renderer } = makeRenderer();
    const proto = new WebxrSurfacePrototype();
    const statuses: string[] = [];
    await proto.enter(
      renderer,
      { onStatus: (s) => statuses.push(s), onSessionActive: () => undefined },
      stubLayer as never
    );
    proto.onAnimationFrame(0, makeFrame([makeHitPose()]));
    proto.place();
    expect(proto.isPlaced).toBe(true);
    proto.reposition();
    expect(proto.isPlaced).toBe(false);
    expect(statuses[statuses.length - 1]).toBe("scanning");
    await proto.exit();
    vi.unstubAllGlobals();
  });

  it("exit releases the session, disables xr, nulls hit-test source; second exit is safe", async () => {
    const { session, renderer } = makeRenderer();
    navigatorWithXr(true, session);
    const proto = new WebxrSurfacePrototype();
    const sessionActive: boolean[] = [];
    await proto.enter(
      renderer,
      { onStatus: () => undefined, onSessionActive: (a) => sessionActive.push(a) },
      stubLayer as never
    );
    expect(renderer.xr.enabled).toBe(true);
    await proto.exit();
    expect(session.end).toHaveBeenCalled();
    expect(renderer.xr.enabled).toBe(false);
    expect(renderer.xr.setSession).toHaveBeenLastCalledWith(null, "local");
    expect(sessionActive[sessionActive.length - 1]).toBe(false);
    expect(proto.hasValidHit).toBe(false);
    expect(proto.isPlaced).toBe(false);
    await proto.exit(); // idempotent
    expect(session.end).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("session rejection lands in error status with no dangling session", async () => {
    vi.stubGlobal("navigator", {
      xr: {
        isSessionSupported: vi.fn(async () => true),
        requestSession: vi.fn(async () => {
          throw new Error("NotAllowedError");
        }),
      },
    });
    const { renderer } = makeRenderer();
    const proto = new WebxrSurfacePrototype();
    const statuses: [string, string?][] = [];
    await proto.enter(renderer, {
      onStatus: (s, d) => statuses.push([s, d]),
      onSessionActive: () => undefined,
    });
    expect(statuses).toContainEqual(["error", expect.stringContaining("session rejected")]);
    expect(proto.isPlaced).toBe(false);
    vi.unstubAllGlobals();
  });

  it("unsupported navigator.xr (no xr object) reports unsupported before requesting", async () => {
    vi.stubGlobal("navigator", {});
    const { renderer } = makeRenderer();
    const proto = new WebxrSurfacePrototype();
    const statuses: string[] = [];
    await proto.enter(renderer, {
      onStatus: (s) => statuses.push(s),
      onSessionActive: () => undefined,
    });
    expect(statuses).toEqual(["unsupported"]);
    vi.unstubAllGlobals();
  });
});
