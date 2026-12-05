/**
 * Batch E04 regression tests — scene resource ownership at the helper
 * level. The ContactShadow implementation shares ONE canvas texture via a
 * module-level cache (contactShadowTexture) and registers it in the scene
 * resource registry; these tests pin the sharing/disposal semantics that
 * keep repeated scene mounts leak-free.
 *
 * Note: LabScene's R3F tree is browser-render intensive; the leak-critical
 * logic (texture singleton + registry disposal) lives in testable pure
 * pieces here and in sceneResources.ts. Full GPU verification remains a
 * Batch F device activity.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  disposeAllResources,
  disposeResource,
  registerResource,
} from "./sceneResources";

afterEach(() => {
  disposeAllResources();
});

describe("E04 — scene resource registry semantics", () => {
  it("registerResource tracks and disposeResource disposes exactly once", () => {
    const texture = {
      dispose: vi.fn(),
    } as unknown as import("three").Texture;
    registerResource(texture);
    disposeResource(texture);
    expect(texture.dispose).toHaveBeenCalledTimes(1);
    // Second dispose is a no-op (never double-dispose shared resources).
    disposeResource(texture);
    expect(texture.dispose).toHaveBeenCalledTimes(1);
  });

  it("disposeResource ignores resources it does not own", () => {
    const foreign = {
      dispose: vi.fn(),
    } as unknown as import("three").Texture;
    disposeResource(foreign);
    expect(foreign.dispose).not.toHaveBeenCalled();
  });

  it("disposeAllResources clears the registry (repeated mounts never accumulate)", () => {
    const disposables = Array.from({ length: 5 }, () => ({
      dispose: vi.fn(),
    })) as unknown as import("three").Texture[];
    for (const d of disposables) registerResource(d);
    disposeAllResources();
    for (const d of disposables) expect(d.dispose).toHaveBeenCalledTimes(1);
    // Registry is empty: a re-register after clear works and disposes again.
    const again = { dispose: vi.fn() } as unknown as import("three").Texture;
    registerResource(again);
    disposeResource(again);
    expect(again.dispose).toHaveBeenCalledTimes(1);
  });
});

describe("E04 — context-loss recovery binding", () => {
  it("binds and unbinds webglcontextlost/restored listeners symmetrically", async () => {
    const { bindContextLossRecovery } = await import("./sceneResources");
    const listeners = new Map<string, Set<(e?: unknown) => void>>();
    const canvas = {
      addEventListener: vi.fn((type: string, fn: (e?: unknown) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      }),
      removeEventListener: vi.fn((type: string, fn: (e?: unknown) => void) => {
        listeners.get(type)?.delete(fn);
      }),
    } as unknown as HTMLCanvasElement;
    const onLost = vi.fn();
    const onRestored = vi.fn();
    const unbind = bindContextLossRecovery(canvas, onLost, onRestored);

    const lost = listeners.get("webglcontextlost")!;
    const prevented: { preventDefault: () => void } = { preventDefault: vi.fn() };
    lost.forEach((fn) => fn(prevented));
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(prevented.preventDefault).toHaveBeenCalled();

    listeners.get("webglcontextrestored")!.forEach((fn) => fn());
    expect(onRestored).toHaveBeenCalledTimes(1);

    unbind();
    expect(listeners.get("webglcontextlost")?.size ?? 0).toBe(0);
    expect(listeners.get("webglcontextrestored")?.size ?? 0).toBe(0);
  });
});
