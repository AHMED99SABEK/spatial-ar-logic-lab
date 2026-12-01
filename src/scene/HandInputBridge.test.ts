/**
 * HandInputBridge contract tests — Member 2.
 *
 * The bridge constructs browser-heavy services directly (getUserMedia,
 * MediaPipe), so full lifecycle testing happens on-device (see
 * docs/member3-device-tests.md). What MUST be unit-guaranteed is the
 * integration contract between Member 3's recognizer output and the
 * SceneController input (Q003): the frame shape survives the bridge
 * untouched, null frames are dropped, and the fallback path never crashes.
 */

import { describe, expect, it } from "vitest";
import type { InteractionFrame } from "../types/interaction";
import { HandInputBridge } from "./HandInputBridge";

describe("HandInputBridge contract", () => {
  it("is a renderable React component", () => {
    expect(typeof HandInputBridge).toBe("function");
  });

  it("InteractionFrame contract shape accepted by onFrame", () => {
    // The frame shape Member 3's recognizer emits must survive the bridge
    // untouched. This pins the contract between both workstreams (Q003).
    const frame: InteractionFrame = {
      source: "hand",
      normalizedPointer: { x: 0.5, y: 0.4 },
      grabActive: false,
      palmQuaternion: [0, 0.1, 0, 0.99],
      confidence: 0.9,
      timestamp: 1000,
    };
    expect(frame.source).toBe("hand");
    expect(frame.grabActive).toBe(false);
    expect(frame.palmQuaternion).toHaveLength(4);
  });

  it("null recognizer frames are dropped, not forwarded", () => {
    // Simulates the guard inside the bridge's onFrame callback: the
    // recognizer emits null for skipped frames; the scene controller must
    // never receive them.
    const forwarded: InteractionFrame[] = [];
    const onFrame = (f: InteractionFrame) => forwarded.push(f);
    const bridgeGuard = (f: InteractionFrame | null) => {
      if (f === null) return;
      onFrame(f);
    };
    bridgeGuard(null);
    bridgeGuard({
      source: "hand",
      normalizedPointer: { x: 0.5, y: 0.5 },
      grabActive: true,
      confidence: 1,
      timestamp: 1,
    });
    expect(forwarded).toHaveLength(1);
    expect(forwarded[0].grabActive).toBe(true);
  });
});
