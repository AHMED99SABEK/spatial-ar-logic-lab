/**
 * Camera-setup escape-hatch tests (Q010, Member 1 Batch 1).
 *
 * The escape mechanism must:
 *  - arm only while the user is genuinely stuck (bridge active, Continue
 *    locked, bridge past idle),
 *  - disarm the moment Continue unlocks for real,
 *  - never delay or gate the normal success path,
 *  - stay honest for every camera failure state (Continue unlocked
 *    without any timeout).
 */

import { describe, expect, it } from "vitest";
import {
  canContinueFromSetup,
  isStuckWaitingForSetup,
  type CameraStatus,
  type SetupPhase,
  type TrackingStatus,
} from "./setupEscape";

function stuck(
  camera: CameraStatus,
  tracking: TrackingStatus,
  phase: SetupPhase
): boolean {
  return isStuckWaitingForSetup(true, canContinueFromSetup(camera, tracking, phase), phase);
}

describe("canContinueFromSetup (honest Continue locking)", () => {
  it("unlocks when tracking is genuinely live", () => {
    expect(canContinueFromSetup("active", "tracking", "tracking")).toBe(true);
  });

  it("unlocks when the tracker honestly reports unavailable (touch-only)", () => {
    expect(canContinueFromSetup("active", "unavailable", "touch-only")).toBe(true);
  });

  it("unlocks immediately for every camera failure state (no timeout needed)", () => {
    for (const camera of ["denied", "unavailable", "busy", "interrupted"] as const) {
      expect(canContinueFromSetup(camera, "unavailable", "idle")).toBe(true);
    }
  });

  it("stays locked while the tracker is initializing/searching with a live camera", () => {
    expect(canContinueFromSetup("active", "initializing", "tracking")).toBe(false);
    expect(canContinueFromSetup("active", "searching", "tracking")).toBe(false);
    expect(canContinueFromSetup("active", "lost", "tracking")).toBe(false);
  });

  it("stays locked while the camera is still requesting", () => {
    expect(canContinueFromSetup("requesting", "initializing", "starting")).toBe(false);
  });

  it("stays locked when nothing was started yet", () => {
    expect(canContinueFromSetup("idle", "unavailable", "idle")).toBe(false);
  });
});

describe("isStuckWaitingForSetup (Q010 recovery arming)", () => {
  it("arms when the bridge runs but no hand is ever detected", () => {
    expect(stuck("active", "searching", "tracking")).toBe(true);
  });

  it("arms while the stack is still starting", () => {
    expect(stuck("requesting", "initializing", "starting")).toBe(true);
  });

  it("disarms the moment Continue unlocks (never gates the success path)", () => {
    expect(stuck("active", "tracking", "tracking")).toBe(false);
    expect(stuck("active", "unavailable", "touch-only")).toBe(false);
  });

  it("disarms for honest camera failures (Continue is already available)", () => {
    expect(stuck("denied", "unavailable", "touch-only")).toBe(false);
    expect(stuck("unavailable", "unavailable", "idle")).toBe(false);
  });

  it("never arms before the user requested the camera", () => {
    expect(stuck("idle", "unavailable", "idle")).toBe(false);
    expect(
      isStuckWaitingForSetup(false, canContinueFromSetup("active", "searching", "tracking"), "tracking")
    ).toBe(false);
  });

  it("never arms while the bridge is still idle", () => {
    expect(isStuckWaitingForSetup(true, false, "idle")).toBe(false);
  });
});
