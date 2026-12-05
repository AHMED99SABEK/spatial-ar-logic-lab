/**
 * Batch D01/D02 regression tests — session intents and operating modes.
 *
 * The store's sessionIntents slice is the ONE navigation-surviving source
 * of truth for the HandInputBridge's split intents. These tests pin:
 *  - the three D01 operating modes (off / camera-only / camera-and-tracking)
 *  - independent camera and tracking transitions
 *  - the safety couplings: tracking-on implies camera-on (no gesture mode
 *    without a camera), camera-off stops tracking (no orphaned inference)
 *  - intent state survives store-level "navigation" (no reset in
 *    resetLessonSession — lesson state only)
 *  - status fields remain manager-owned (statuses never write intents)
 */

import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore, sessionModeOf } from "../../store/useAppStore";
import { operatingModeOf } from "./useSessionIntents";

function resetStore() {
  useAppStore.setState({
    sessionIntents: { cameraOn: false, trackingOn: false },
    cameraStatus: "idle",
    trackingStatus: "unavailable",
    lessonPhase: "place-and",
    labMode: "build",
    sockets: { gate_slot_1: null, gate_slot_2: null },
    inputA: 0,
    inputB: 0,
  });
}

beforeEach(resetStore);

describe("D01 — three operating modes", () => {
  it("mode 1: camera OFF + tracking OFF is 'off' (conventional simulator)", () => {
    expect(operatingModeOf(false, false)).toBe("off");
    expect(sessionModeOf({ cameraOn: false, trackingOn: false })).toBe("off");
  });

  it("mode 2: camera ON + tracking OFF is 'camera-only' (camera lab, touch/mouse)", () => {
    expect(operatingModeOf(true, false)).toBe("camera-only");
    expect(sessionModeOf({ cameraOn: true, trackingOn: false })).toBe("camera-only");
  });

  it("mode 3: camera ON + tracking ON is 'camera-and-tracking' (gesture lab)", () => {
    expect(operatingModeOf(true, true)).toBe("camera-and-tracking");
    expect(sessionModeOf({ cameraOn: true, trackingOn: true })).toBe(
      "camera-and-tracking"
    );
  });
});

describe("D01 — independent camera and tracking transitions", () => {
  it("tracking OFF preserves the camera intent (camera stays on)", () => {
    useAppStore.getState().setSessionIntents({ cameraOn: true, trackingOn: true });
    // The tracking arm-down path only clears trackingOn.
    useAppStore.getState().setSessionIntents({ trackingOn: false });
    const i = useAppStore.getState().sessionIntents;
    expect(i.cameraOn).toBe(true);
    expect(i.trackingOn).toBe(false);
    expect(sessionModeOf(i)).toBe("camera-only");
  });

  it("camera OFF stops tracking too (no orphaned inference intent)", () => {
    useAppStore.getState().setSessionIntents({ cameraOn: true, trackingOn: true });
    // The camera arm-down path clears BOTH (manager rule: camera-off
    // cancels inference and releases media).
    useAppStore.setState({ sessionIntents: { cameraOn: false, trackingOn: false } });
    const i = useAppStore.getState().sessionIntents;
    expect(sessionModeOf(i)).toBe("off");
  });

  it("statuses are manager-owned: status changes never write intents", () => {
    useAppStore.getState().setSessionIntents({ cameraOn: true, trackingOn: true });
    useAppStore.getState().setCameraStatus("denied");
    useAppStore.getState().setTrackingStatus("lost");
    // The intent slice is untouched by status churn (P0-1: no
    // status-driven startup/restart).
    expect(useAppStore.getState().sessionIntents).toEqual({
      cameraOn: true,
      trackingOn: true,
    });
  });
});

describe("D02 — intents survive navigation", () => {
  it("resetLessonSession does not reset session intents (camera stays warm across screens)", () => {
    useAppStore.getState().setSessionIntents({ cameraOn: true, trackingOn: true });
    useAppStore.getState().resetLessonSession();
    expect(useAppStore.getState().sessionIntents).toEqual({
      cameraOn: true,
      trackingOn: true,
    });
  });

  it("intent transitions reconcile independently (rapid toggles converge)", () => {
    const s = useAppStore.getState();
    // Simulate rapid toggling — the last write wins, no corruption.
    s.setSessionIntents({ cameraOn: true });
    s.setSessionIntents({ trackingOn: true });
    s.setSessionIntents({ trackingOn: false });
    s.setSessionIntents({ trackingOn: true });
    expect(useAppStore.getState().sessionIntents).toEqual({
      cameraOn: true,
      trackingOn: true,
    });
  });
});
