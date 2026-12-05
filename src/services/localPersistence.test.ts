/**
 * localPersistence regression tests — D021 Task F (SDD §10.2).
 *
 *  - enum validation of every persisted preference field
 *  - safe recovery from malformed or obsolete preference/history records
 *  - old-format lesson records (missing new fields) are dropped
 *  - storage failure (quota/private-mode) never breaks reads or writes
 *  - bounded history + one append per completed session
 *  - no secrets/chat/camera data keys are ever written
 *
 * Runs in the node environment with a memory (or throwing) storage stub.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  appendLessonRecord,
  loadLessonHistory,
  loadPreferences,
  loadTutorialSeen,
  savePreferences,
  type LessonRecord,
} from "./localPersistence";

class MemoryStorage {
  map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

const storage = new MemoryStorage();
vi.stubGlobal("window", { localStorage: storage });

const VALID_PREFS = {
  language: "en" as const,
  fontSize: "default" as const,
  interaction: "auto" as const,
  cameraFacing: "environment" as const,
  mirrorMode: "auto" as const,
};

const VALID_RECORD: LessonRecord = {
  completedAt: 1700000000000,
  durationMs: 123456,
  objectives: 3,
  placementAttempts: 2,
  testsCompleted: 2,
};

function seed(key: string, value: unknown): void {
  storage.setItem(`spatial-ar-logic-lab:v1:${key}`, JSON.stringify(value));
}

beforeEach(() => {
  storage.clear();
});

describe("preference validation", () => {
  it("valid preferences round-trip", () => {
    savePreferences(VALID_PREFS);
    expect(loadPreferences()).toEqual(VALID_PREFS);
  });

  it.each([
    ["language", "xx"],
    ["fontSize", "huge"],
    ["interaction", "voice"],
    ["cameraFacing", "sideways"],
    ["mirrorMode", "sometimes"],
  ])("rejects out-of-enum %s", (field, badValue) => {
    seed("preferences", { ...VALID_PREFS, [field]: badValue });
    expect(loadPreferences()).toBeNull(); // safe default for the app
  });

  it("Batch A: legacy preferences without mirrorMode load with mirrorMode='auto'", () => {
    // Pre-Batch-A stored payloads have no mirrorMode field; the migration
    // must not discard otherwise-valid preferences.
    const { mirrorMode: _omit, ...legacy } = VALID_PREFS;
    seed("preferences", legacy);
    expect(loadPreferences()).toEqual(VALID_PREFS);
  });

  it("Batch A: all mirrorMode values round-trip", () => {
    for (const mode of ["auto", "mirrored", "unmirrored"] as const) {
      savePreferences({ ...VALID_PREFS, mirrorMode: mode });
      expect(loadPreferences()?.mirrorMode).toBe(mode);
    }
  });

  it("rejects malformed or obsolete preference payloads", () => {
    // Old-format: renamed/missing fields must not load as "valid".
    seed("preferences", { lang: "en", font: "default", mode: "auto", cam: "environment" });
    expect(loadPreferences()).toBeNull();
    storage.setItem("spatial-ar-logic-lab:v1:preferences", "{not json");
    expect(loadPreferences()).toBeNull();
    seed("preferences", null);
    expect(loadPreferences()).toBeNull();
  });

  it("missing key → null (first launch)", () => {
    expect(loadPreferences()).toBeNull();
  });
});

describe("tutorial flag", () => {
  it("round-trips boolean; malformed values fall back to false", () => {
    expect(loadTutorialSeen()).toBe(false);
    storage.setItem("spatial-ar-logic-lab:v1:tutorial-seen", "true");
    expect(loadTutorialSeen()).toBe(true);
    storage.setItem("spatial-ar-logic-lab:v1:tutorial-seen", '"yes"');
    expect(loadTutorialSeen()).toBe(false);
  });
});

describe("lesson history", () => {
  it("appends exactly one record per completed session", () => {
    appendLessonRecord({ ...VALID_RECORD });
    expect(loadLessonHistory()).toHaveLength(1);
    // A duplicate dispatch of the same completed event appends nothing new
    // only via the flow guard; the persistence layer itself appends once
    // per call — the record count is the flow's contract. Here: second
    // completed session (retry) → second record.
    appendLessonRecord({ ...VALID_RECORD, completedAt: VALID_RECORD.completedAt + 1000 });
    expect(loadLessonHistory()).toHaveLength(2);
  });

  it("drops old-format records missing the new fields (D021 Task E)", () => {
    seed("lesson-history", [
      { completedAt: 1700000000000, durationMs: null, testsCompleted: 2 }, // old format
      VALID_RECORD,
    ]);
    const history = loadLessonHistory();
    expect(history).toHaveLength(1);
    expect(history[0].objectives).toBe(3);
  });

  it("rejects malformed records and non-array payloads", () => {
    seed("lesson-history", "not-an-array");
    expect(loadLessonHistory()).toEqual([]);
    seed("lesson-history", [{ completedAt: "nope" }]);
    expect(loadLessonHistory()).toEqual([]);
    storage.setItem("spatial-ar-logic-lab:v1:lesson-history", "{broken");
    expect(loadLessonHistory()).toEqual([]);
  });

  it("drops malformed entries individually without erasing valid ones", () => {
    seed("lesson-history", [
      "garbage",
      VALID_RECORD,
      { completedAt: "nope" },
      { ...VALID_RECORD, completedAt: VALID_RECORD.completedAt + 1 },
    ]);
    const history = loadLessonHistory();
    expect(history).toHaveLength(2);
    expect(history[0].objectives).toBe(3);
    expect(history[1].objectives).toBe(3);
  });

  it("bounds history at 50 records", () => {
    for (let i = 0; i < 55; i++) {
      appendLessonRecord({ ...VALID_RECORD, completedAt: VALID_RECORD.completedAt + i });
    }
    const history = loadLessonHistory();
    expect(history).toHaveLength(50);
    expect(history[0].completedAt).toBe(VALID_RECORD.completedAt + 5); // oldest trimmed
  });
});

describe("storage failure recovery", () => {
  class ThrowingStorage {
    getItem(): string | null {
      throw new Error("quota exceeded");
    }
    setItem(): void {
      throw new Error("quota exceeded");
    }
  }

  it("reads fall back to defaults when storage access throws", () => {
    vi.stubGlobal("window", { localStorage: new ThrowingStorage() });
    expect(loadPreferences()).toBeNull();
    expect(loadTutorialSeen()).toBe(false);
    expect(loadLessonHistory()).toEqual([]);
  });

  it("writes never throw when storage access throws", () => {
    vi.stubGlobal("window", { localStorage: new ThrowingStorage() });
    expect(() => savePreferences(VALID_PREFS)).not.toThrow();
    expect(() => appendLessonRecord(VALID_RECORD)).not.toThrow();
    vi.unstubAllGlobals();
  });
});

describe("privacy (SDD §10.2)", () => {
  it("never writes keys outside the namespaced set", () => {
    savePreferences(VALID_PREFS);
    appendLessonRecord(VALID_RECORD);
    const keys = [...storage.map.keys()];
    expect(keys.every((k) => k.startsWith("spatial-ar-logic-lab:v1:"))).toBe(true);
    expect(keys.some((k) => /chat|camera|landmark|key|secret/i.test(k))).toBe(false);
  });
});
