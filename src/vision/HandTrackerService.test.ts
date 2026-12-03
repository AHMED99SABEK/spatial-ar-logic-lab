/**
 * HandTrackerService status-honesty tests — G-1 (GUI_UX_REPORT).
 *
 * The full tracker requires MediaPipe + a real camera; the status DECISION
 * is extracted as a pure function (`nextTrackingStatus`) so the regression
 * is unit-testable: the tracking chip must never claim "tracking" once the
 * hand has been gone longer than the report threshold.
 */

import { describe, expect, it } from "vitest";
import { nextTrackingStatus } from "./HandTrackerService";

describe("nextTrackingStatus (G-1: chip must not lie when the hand is lost)", () => {
  it("hand seen → tracking", () => {
    expect(nextTrackingStatus(true, 1000, 900)).toBe("tracking");
  });

  it("hand seen → tracking even if never seen before", () => {
    expect(nextTrackingStatus(true, 1000, null)).toBe("tracking");
  });

  it("hand absent within grace → keep previous status (null)", () => {
    // 300 ms since last hand — inside the 600 ms report threshold; the
    // freeze-frame contract (scene pause) completes before re-labeling.
    expect(nextTrackingStatus(false, 1000, 700)).toBeNull();
  });

  it("hand absent beyond threshold → searching", () => {
    // 601 ms since last hand — the chip must flip to "searching"
    // (UI: "Show your hand to the camera") instead of staying green.
    expect(nextTrackingStatus(false, 1301, 700)).toBe("searching");
  });

  it("hand absent, never seen → keep previous (no spurious searching before first hand)", () => {
    expect(nextTrackingStatus(false, 10_000, null)).toBeNull();
  });

  it("hand returns after loss → tracking again", () => {
    expect(nextTrackingStatus(true, 5000, 1000)).toBe("tracking");
  });

  it("boundary: exactly at threshold keeps previous (strictly greater flips)", () => {
    expect(nextTrackingStatus(false, 1300, 700)).toBeNull(); // exactly 600
    expect(nextTrackingStatus(false, 1300.001, 700)).toBe("searching");
  });
});
