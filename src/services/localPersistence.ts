/**
 * Versioned localStorage persistence (SDD §10.2, D019).
 * Member 1. Persists exactly what the SDD allows — UI preferences,
 * tutorial-seen flag, and basic lesson history — under namespaced,
 * versioned keys. Malformed/old values fall back to defaults; storage
 * failures never break the app (in-memory fallback).
 */

const NS = "spatial-ar-logic-lab:v1";

export interface StoredPreferences {
  language: "en" | "ms";
  fontSize: "small" | "default" | "large";
  interaction: "hand" | "touch" | "auto";
  cameraFacing: "environment" | "user";
}

export interface LessonRecord {
  completedAt: number; // unix ms
  durationMs: number | null;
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
const isPrefs = (v: unknown): v is StoredPreferences =>
  typeof v === "object" && v !== null &&
  "language" in v && "fontSize" in v && "interaction" in v && "cameraFacing" in v;

export function loadPreferences(): StoredPreferences | null {
  return read<StoredPreferences | null>("preferences", null, (v): v is StoredPreferences | null => v === null || isPrefs(v));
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
const isRecord = (v: unknown): v is LessonRecord =>
  typeof v === "object" && v !== null &&
  "completedAt" in v && typeof (v as LessonRecord).completedAt === "number";

const isHistory = (v: unknown): v is LessonRecord[] => Array.isArray(v) && v.every(isRecord);

export function loadLessonHistory(): LessonRecord[] {
  return read<LessonRecord[]>("lesson-history", [], isHistory);
}

export function appendLessonRecord(record: LessonRecord): void {
  const history = loadLessonHistory();
  history.push(record);
  write("lesson-history", history.slice(-50)); // bounded, basic history
}
