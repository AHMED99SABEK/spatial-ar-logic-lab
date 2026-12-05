/**
 * Low-frequency global app store (Zustand). Contract: INTEGRATION_CONTRACTS.md.
 * Ownership: integration lead coordinates slices; owners submit theirs.
 * High-frequency data (per-frame hand landmarks, transforms) must NOT go
 * through this store — use refs/callbacks in the interaction layer.
 */

import { create } from "zustand";
import type { AppSettings, CameraStatus, TrackingStatus } from "../types/app";
import type { Bit, SocketId, SocketOccupancy } from "../types/circuit";
import {
  loadPreferences,
  loadTutorialSeen,
  savePreferences,
  saveTutorialSeen,
} from "../services/localPersistence";

export type LabMode = "build" | "test";

export type LessonPhase =
  | "place-and"
  | "place-xor"
  | "run-tests"
  | "complete";

/**
 * Batch D01/D02 — session camera/tracking intents. The ONE source of truth
 * for the HandInputBridge's split intents; it lives in the store so it
 * survives view navigation (setup → tutorial → workspace keeps the warm
 * camera alive; the manager's deferred-release lease reuses the live
 * bundle when the same intents re-arm on the next screen). These are
 * INTENTS, not statuses: statuses still come only from the manager.
 */
export interface SessionIntents {
  /** Camera ON/OFF — independent of tracking (modes 1/2/3 of D01). */
  cameraOn: boolean;
  /** Hand tracking ON/OFF — never silently turns the camera on. */
  trackingOn: boolean;
}

export function sessionModeOf(
  i: SessionIntents
): "off" | "camera-only" | "camera-and-tracking" {
  if (!i.cameraOn) return "off";
  return i.trackingOn ? "camera-and-tracking" : "camera-only";
}

interface AppState {
  settings: AppSettings;
  cameraStatus: CameraStatus;
  trackingStatus: TrackingStatus;
  /** Batch D01/D02: explicit camera/tracking intents (see SessionIntents). */
  sessionIntents: SessionIntents;
  setSessionIntents: (patch: Partial<SessionIntents>) => void;
  tutorialSeen: boolean;
  lessonPhase: LessonPhase;
  labMode: LabMode;
  sockets: SocketOccupancy;
  inputA: Bit;
  inputB: Bit;
  setSettings: (patch: Partial<AppSettings>) => void;
  setCameraStatus: (status: CameraStatus) => void;
  setTrackingStatus: (status: TrackingStatus) => void;
  setTutorialSeen: (seen: boolean) => void;
  setLessonPhase: (phase: LessonPhase) => void;
  setLabMode: (mode: LabMode) => void;
  setSocketGate: (socket: SocketId, gate: string | null) => void;
  setInputA: (value: Bit) => void;
  setInputB: (value: Bit) => void;
  /** D021 Task B: reset all session-scoped lesson state (fresh session).
   *  Preferences, tutorialSeen and persisted lesson history are untouched. */
  resetLessonSession: () => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  language: "en",
  fontSize: "default",
  interaction: "auto",
  cameraFacing: "environment",
  mirrorMode: "auto",
};

const DEFAULT_SOCKETS: SocketOccupancy = {
  gate_slot_1: null,
  gate_slot_2: null,
};

// SDD §10.2: hydrate persisted state at startup (validated, safe defaults).
const persistedPrefs = loadPreferences();
const persistedTutorialSeen = loadTutorialSeen();

export const useAppStore = create<AppState>((set) => ({
  settings: persistedPrefs ?? DEFAULT_SETTINGS,
  cameraStatus: "idle",
  trackingStatus: "unavailable",
  sessionIntents: { cameraOn: false, trackingOn: false },
  setSessionIntents: (patch) =>
    set((s) => ({ sessionIntents: { ...s.sessionIntents, ...patch } })),
  tutorialSeen: persistedTutorialSeen,
  lessonPhase: "place-and",
  labMode: "build",
  sockets: { ...DEFAULT_SOCKETS },
  inputA: 0,
  inputB: 0,
  setSettings: (patch) =>
    set((s) => {
      const settings = { ...s.settings, ...patch };
      savePreferences(settings); // SDD §10.2: preferences persist
      return { settings };
    }),
  setCameraStatus: (cameraStatus) => set({ cameraStatus }),
  setTrackingStatus: (trackingStatus) => set({ trackingStatus }),
  setTutorialSeen: (tutorialSeen) => {
    saveTutorialSeen(tutorialSeen); // SDD §10.2: tutorial flag persists
    set({ tutorialSeen });
  },
  setLessonPhase: (lessonPhase) => set({ lessonPhase }),
  setLabMode: (labMode) => set({ labMode }),
  setSocketGate: (socket, gate) =>
    set((s) => ({ sockets: { ...s.sockets, [socket]: gate } })),
  setInputA: (inputA) => set({ inputA }),
  setInputB: (inputB) => set({ inputB }),
  resetLessonSession: () =>
    set({
      lessonPhase: "place-and",
      labMode: "build",
      sockets: { ...DEFAULT_SOCKETS },
      inputA: 0,
      inputB: 0,
    }),
}));
