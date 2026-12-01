import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CameraError, CameraService } from "./CameraService";

/**
 * Minimal MediaStream mock matching what CameraService touches.
 */
function makeTrack(): MediaStreamTrack {
  const listeners = new Map<string, Set<() => void>>();
  return {
    kind: "video",
    readyState: "live",
    stop: vi.fn(() => {
      (track as { readyState: string }).readyState = "ended";
    }),
    addEventListener: vi.fn((type: string, fn: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    }),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn((ev: { type: string }) => {
      listeners.get(ev.type)?.forEach((fn) => fn());
      return true;
    }),
  } as unknown as MediaStreamTrack & { dispatchEvent: unknown };
}

let track: MediaStreamTrack & { dispatchEvent: unknown };
let stream: MediaStream;

beforeEach(() => {
  track = makeTrack() as MediaStreamTrack & { dispatchEvent: unknown };
  stream = {
    getVideoTracks: vi.fn(() => [track]),
    getTracks: vi.fn(() => [track]),
  } as unknown as MediaStream;
  vi.stubGlobal(
    "navigator",
    {
      mediaDevices: {
        getUserMedia: vi.fn(async () => stream),
      },
    },
  );
  vi.stubGlobal("window", { isSecureContext: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CameraService", () => {
  it("starts the camera with video-only constraints and reports active", async () => {
    const statuses: string[] = [];
    const cam = new CameraService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    await cam.start();
    // start() begins with a cleanup stop(), so idle precedes requesting/active.
    expect(statuses).toEqual(["idle", "requesting", "active"]);
    const gum = vi.mocked(navigator.mediaDevices.getUserMedia);
    expect(gum).toHaveBeenCalledWith(
      expect.objectContaining({
        video: expect.objectContaining({ facingMode: { ideal: "environment" } }),
        audio: false,
      }),
    );
    expect(cam.isActive()).toBe(true);
    expect(cam.getFacing()).toBe("environment");
  });

  it("stops all tracks and reports idle", async () => {
    const statuses: string[] = [];
    const cam = new CameraService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    await cam.start();
    await cam.stop();
    expect(track.stop).toHaveBeenCalled();
    expect(statuses).toContain("idle");
    expect(cam.isActive()).toBe(false);
  });

  it("maps permission denial to denied status and CameraError", async () => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(
      new DOMException("denied", "NotAllowedError"),
    );
    const statuses: string[] = [];
    const cam = new CameraService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    await expect(cam.start()).rejects.toBeInstanceOf(CameraError);
    expect(statuses).toContain("denied");
  });

  it("maps NotReadableError to camera-busy / busy status", async () => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(
      new DOMException("busy", "NotReadableError"),
    );
    const cam = new CameraService();
    await expect(cam.start()).rejects.toMatchObject({ code: "camera-busy" });
  });

  it("reports insecure context before requesting permission", async () => {
    vi.stubGlobal("window", { isSecureContext: false });
    const cam = new CameraService();
    await expect(cam.start()).rejects.toMatchObject({ code: "insecure-context" });
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });

  it("reports unavailable when getUserMedia API is missing", async () => {
    vi.stubGlobal("navigator", {});
    const cam = new CameraService();
    await expect(cam.start()).rejects.toMatchObject({ code: "unsupported" });
  });

  it("detects external track interruption", async () => {
    const statuses: string[] = [];
    const cam = new CameraService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    await cam.start();
    // Simulate OS-level camera interruption (lock screen, camera takeover).
    (track as unknown as { readyState: string }).readyState = "ended";
    track.dispatchEvent({ type: "ended" } as Event);
    expect(statuses).toContain("interrupted");
    expect(cam.isActive()).toBe(false);
  });

  it("stop() is safe when never started", async () => {
    const cam = new CameraService();
    await expect(cam.stop()).resolves.toBeUndefined();
  });

  it("switchFacing restarts with the new facing mode", async () => {
    const cam = new CameraService();
    await cam.start();
    await cam.switchFacing("user");
    expect(cam.getFacing()).toBe("user");
    const gum = vi.mocked(navigator.mediaDevices.getUserMedia);
    expect(gum).toHaveBeenLastCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ facingMode: { ideal: "user" } }) }),
    );
  });
});
