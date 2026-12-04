/**
 * Versioned localStorage persistence (SDD §10.2, D019/D021).
 * Member 4 (D021 Task E coordination). Persists exactly what the SDD
 * allows — UI preferences, tutorial-seen flag, and lesson history — under
 * namespaced, versioned keys. Malformed/old values fall back to defaults;
 * storage failures never break the app (in-memory fallback). Never stores
 * API keys, camera data, landmarks or chat history.
 */

const NS = "spatial-ar-logic-lab:v1";

export interface StoredPreferences {
  language: "en" | "ms";
  fontSize: "small" | "default" | "large";
  interaction: "hand" | "touch" | "auto";
  cameraFacing: "environment" | "user";
  /** Video mirroring override (Batch A A01); missing on old payloads → "auto". */
  mirrorMode: "auto" | "mirrored" | "unmirrored";
}

export interface LessonRecord {
  completedAt: number; // unix ms
  durationMs: number | null;
  /** SDD §10.2: completed objectives (0–3). Validated on load. */
  objectives: number;
  /** SDD §10.2: placement attempts. Validated on load. */
  placementAttempts: number;
  testsCompleted: number;
}

function read<T>(key: string, fallback: T, validate: (v: unknown) => v is T): T {
  try {
    const raw = window.localStorage.getItem(`${NS}:${key}`);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return validate(parsed) ? parsed : fallback;
  } catch {
    return fallback; // quota/private-mode/malformed: in-memory it is
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(`${NS}:${key}`, JSON.stringify(value));
  } catch {
    // Persistence failing must never break the app (SDD §10.2 rule).
  }
}

// ---------- Preferences ----------
// D021 Task E: full enum validation — presence alone let obsolete or
// malformed values (e.g. an old "lang" field or out-of-range font size)
// reach the app as a "valid" preference.
const PREFERENCE_LANGUAGES = new Set(["en", "ms"]);
const PREFERENCE_FONT_SIZES = new Set(["small", "default", "large"]);
const PREFERENCE_INTERACTIONS = new Set(["hand", "touch", "auto"]);
const PREFERENCE_CAMERA_FACINGS = new Set(["environment", "user"]);
const PREFERENCE_MIRROR_MODES = new Set(["auto", "mirrored", "unmirrored"]);

const isPrefs = (v: unknown): v is StoredPreferences =>
  typeof v === "object" && v !== null &&
  typeof (v as StoredPreferences).language === "string" &&
  PREFERENCE_LANGUAGES.has((v as StoredPreferences).language) &&
  typeof (v as StoredPreferences).fontSize === "string" &&
  PREFERENCE_FONT_SIZES.has((v as StoredPreferences).fontSize) &&
  typeof (v as StoredPreferences).interaction === "string" &&
  PREFERENCE_INTERACTIONS.has((v as StoredPreferences).interaction) &&
  typeof (v as StoredPreferences).cameraFacing === "string" &&
  PREFERENCE_CAMERA_FACINGS.has((v as StoredPreferences).cameraFacing) &&
  typeof (v as StoredPreferences).mirrorMode === "string" &&
  PREFERENCE_MIRROR_MODES.has((v as StoredPreferences).mirrorMode);

export function loadPreferences(): StoredPreferences | null {
  // mirrorMode is optional on legacy payloads: an otherwise-valid stored
  // preference without it reads back with the "auto" default.
  const legacy = read<Partial<StoredPreferences> | null>("preferences", null, (v): v is Partial<StoredPreferences> | null =>
    v === null || (typeof v === "object" && v !== null && typeof (v as StoredPreferences).cameraFacing === "string")
  );
  if (legacy === null) return null;
  if (isPrefs(legacy)) return legacy;
  if (
    typeof legacy.language === "string" && PREFERENCE_LANGUAGES.has(legacy.language) &&
    typeof legacy.fontSize === "string" && PREFERENCE_FONT_SIZES.has(legacy.fontSize) &&
    typeof legacy.interaction === "string" && PREFERENCE_INTERACTIONS.has(legacy.interaction) &&
    typeof legacy.cameraFacing === "string" && PREFERENCE_CAMERA_FACINGS.has(legacy.cameraFacing) &&
    (legacy.mirrorMode === undefined ||
      (typeof legacy.mirrorMode === "string" && PREFERENCE_MIRROR_MODES.has(legacy.mirrorMode)))
  ) {
    return { ...legacy, mirrorMode: legacy.mirrorMode ?? "auto" } as StoredPreferences;
  }
  return null;
}

export function savePreferences(p: StoredPreferences): void {
  write("preferences", p);
}

// ---------- Tutorial ----------
export function loadTutorialSeen(): boolean {
  return read<boolean>("tutorial-seen", false, (v): v is boolean => typeof v === "boolean");
}

export function saveTutorialSeen(seen: boolean): void {
  write("tutorial-seen", seen);
}

// ---------- Lesson history ----------
// D021 Task E: validate every field, not just completedAt — malformed or
// old-format records (missing objectives/placementAttempts) are dropped
// individually so one bad entry never erases the whole history.
const isRecord = (v: unknown): v is LessonRecord => {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.completedAt === "number" && Number.isFinite(r.completedAt) &&
    (r.durationMs === null || (typeof r.durationMs === "number" && Number.isFinite(r.durationMs))) &&
    typeof r.objectives === "number" && Number.isFinite(r.objectives) &&
    typeof r.placementAttempts === "number" && Number.isFinite(r.placementAttempts) &&
    typeof r.testsCompleted === "number" && Number.isFinite(r.testsCompleted)
  );
};

export function loadLessonHistory(): LessonRecord[] {
  try {
    const raw = window.localStorage.getItem(`${NS}:lesson-history`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return []; // non-array payload → default
    return parsed.filter(isRecord);
  } catch {
    return []; // quota/private-mode/malformed: in-memory it is
  }
}

export function appendLessonRecord(record: LessonRecord): void {
  const history = loadLessonHistory();
  history.push(record);
  write("lesson-history", history.slice(-50)); // bounded, basic history
}
