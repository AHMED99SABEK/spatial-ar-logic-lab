/**
 * Low-frequency global app store (Zustand). Contract: INTEGRATION_CONTRACTS.md.
 * Ownership: integration lead coordinates slices; owners submit theirs.
 * High-frequency data (per-frame hand landmarks, transforms) must NOT go
 * through this store — use refs/callbacks in the interaction layer.
 */

import { create } from "zustand";
import type { AppSettings, CameraStatus, TrackingStatus } from "../types/app";
import type { Bit, SocketId, SocketOccupancy } from "../types/circuit";

export type LabMode = "build" | "test";

export type LessonPhase =
  | "place-and"
  | "place-xor"
  | "run-tests"
  | "complete";

interface AppState {
  settings: AppSettings;
  cameraStatus: CameraStatus;
  trackingStatus: TrackingStatus;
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
}

const DEFAULT_SETTINGS: AppSettings = {
  language: "en",
  fontSize: "default",
  interaction: "auto",
  cameraFacing: "environment",
};

const DEFAULT_SOCKETS: SocketOccupancy = {
  gate_slot_1: null,
  gate_slot_2: null,
};

export const useAppStore = create<AppState>((set) => ({
  settings: DEFAULT_SETTINGS,
  cameraStatus: "idle",
  trackingStatus: "unavailable",
  tutorialSeen: false,
  lessonPhase: "place-and",
  labMode: "build",
  sockets: { ...DEFAULT_SOCKETS },
  inputA: 0,
  inputB: 0,
  setSettings: (patch) =>
    set((s) => ({ settings: { ...s.settings, ...patch } })),
  setCameraStatus: (cameraStatus) => set({ cameraStatus }),
  setTrackingStatus: (trackingStatus) => set({ trackingStatus }),
  setTutorialSeen: (tutorialSeen) => set({ tutorialSeen }),
  setLessonPhase: (lessonPhase) => set({ lessonPhase }),
  setLabMode: (labMode) => set({ labMode }),
  setSocketGate: (socket, gate) =>
    set((s) => ({ sockets: { ...s.sockets, [socket]: gate } })),
  setInputA: (inputA) => set({ inputA }),
  setInputB: (inputB) => set({ inputB }),
}));
