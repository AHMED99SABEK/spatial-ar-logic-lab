/**
 * GuidedLabScreen — development harness UI (Member 1 will replace with the
 * Figma-accurate HUD/bottom-sheet/objective-card UI).
 * It exercises Member 2's full scene API: spawn, drag, snap, placement
 * outcomes, inputs, evaluator output — plus (Day 4) hand input through the
 * HandInputBridge, with touch-only fallback when the camera is unavailable.
 */

import { useCallback, useRef, useState } from "react";
import { LabScene } from "../scene/LabScene";
import { HandInputBridge } from "../scene/HandInputBridge";
import { useAppStore } from "../store/useAppStore";
import type { InteractionFrame, PlacementOutcome } from "../types/interaction";

export function GuidedLabScreen() {
  const inputA = useAppStore((s) => s.inputA);
  const inputB = useAppStore((s) => s.inputB);
  const setInputA = useAppStore((s) => s.setInputA);
  const setInputB = useAppStore((s) => s.setInputB);
  const lessonPhase = useAppStore((s) => s.lessonPhase);
  const setLessonPhase = useAppStore((s) => s.setLessonPhase);
  const sockets = useAppStore((s) => s.sockets);
  const setLabMode = useAppStore((s) => s.setLabMode);
  const cameraStatus = useAppStore((s) => s.cameraStatus);
  const trackingStatus = useAppStore((s) => s.trackingStatus);

  const [log, setLog] = useState<string[]>([]);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handFrameEmitterRef = useRef<((frame: InteractionFrame) => void) | null>(null);
  const [handActive, setHandActive] = useState(false);
  // P0-2: re-render when the bridge publishes the live <video> element so
  // LabScene's VideoBackdrop adopts it (reactive, not status-driven).
  const [, setVideoTick] = useState(0);

  const pushLog = useCallback((line: string) => {
    setLog((l) => [...l.slice(-5), line]);
  }, []);

  // Guided test cases (SDD 8.4 objective 3): track which of the two
  // required combinations has been observed, in order. Reads the store
  // AFTER the toggle (zustand's set is synchronous, so getState() already
  // reflects the new value; component props are one render behind).
  const completedTests = useRef(0);
  const onTestCombination = useCallback(() => {
    if (useAppStore.getState().lessonPhase !== "run-tests") return;
    const { inputA, inputB } = useAppStore.getState();
    const isCaseOne = inputA === 1 && inputB === 1;
    const isCaseTwo = inputA === 0 && inputB === 1;
    if (completedTests.current === 0 && isCaseOne) {
      completedTests.current = 1;
      pushLog("test 1/2 done: A=1,B=1 → Y=0, LED OFF");
    } else if (completedTests.current === 1 && isCaseTwo) {
      completedTests.current = 2;
      pushLog("test 2/2 done: A=0,B=1 → Y=1, LED ON");
      setLessonPhase("complete");
    }
  }, [pushLog, setLessonPhase]);

  const onPlacementOutcome = useCallback(
    (outcome: PlacementOutcome) => {
      if (outcome.kind === "placed") {
        pushLog(`placed: ${outcome.gateType} → ${outcome.socketId}`);
        if (outcome.socketId === "gate_slot_1") setLessonPhase("place-xor");
        if (outcome.socketId === "gate_slot_2") {
          setLessonPhase("run-tests");
          setLabMode("test");
        }
      } else if (outcome.kind === "invalid") {
        pushLog(`invalid: ${outcome.gateType} on ${outcome.socketId} (${outcome.reason})`);
      } else {
        pushLog("cancelled (returned to staging)");
      }
    },
    [pushLog, setLabMode, setLessonPhase]
  );

  const spawn = useCallback((gateType: "AND" | "XOR" | "OR" | "NOT") => {
    const host = canvasHostRef.current?.querySelector("canvas");
    if (!host) return;
    host.dispatchEvent(
      new CustomEvent("scene-command", { detail: { type: "spawn-gate", gateType } })
    );
  }, []);

  const objectiveText =
    lessonPhase === "place-and"
      ? "1. Drag the AND gate into the highlighted socket"
      : lessonPhase === "place-xor"
        ? "2. Drag the XOR gate into the highlighted socket"
        : lessonPhase === "run-tests"
          ? "3. Set A=1,B=1 then A=0,B=1 and watch the LED"
          : "Lesson complete";

  return (
    <div className="relative h-full w-full bg-[#0B1220]">
      <HandInputBridge
        videoRef={videoRef}
        onFrame={(frame) => handFrameEmitterRef.current?.(frame)}
        cameraEnabled={handActive}
        trackingEnabled={handActive}
        onVideoElementChange={() => setVideoTick((n) => n + 1)}
      >
        <div ref={canvasHostRef} className="absolute inset-0">
          <LabScene
            onPlacementOutcome={onPlacementOutcome}
            handFrameEmitterRef={handFrameEmitterRef}
            videoElement={videoRef.current}
          />
        </div>
      </HandInputBridge>

      {/* Objective card placeholder */}
      <div className="pointer-events-none absolute inset-x-3 top-3 rounded-lg border border-[#27C5D9]/40 bg-[#151F30]/90 p-3 text-sm text-[#F1F5F9]">
        {objectiveText}
        <div className="mt-1 text-xs text-[#91A1B5]">
          slot1: {sockets.gate_slot_1 ?? "empty"} · slot2: {sockets.gate_slot_2 ?? "empty"}
          {handActive && ` · cam: ${cameraStatus} · hand: ${trackingStatus}`}
        </div>
      </div>

      {/* Build inventory / test controls placeholder (future bottom sheet) */}
      <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-2 rounded-lg bg-[#151F30]/95 p-3">
        <button className="btn" onClick={() => spawn("AND")}>Spawn AND</button>
        <button className="btn" onClick={() => spawn("XOR")}>Spawn XOR</button>
        <button className="btn" onClick={() => spawn("OR")}>Spawn OR</button>
        <button
          className="btn"
          onClick={() => setHandActive((on) => !on)}
        >
          Hand: {handActive ? "ON" : "off"}
        </button>
        <div className="ml-auto flex items-center gap-2 text-sm text-[#F1F5F9]">
          <button
            className="btn"
            onClick={() => {
              setInputA(inputA ? 0 : 1);
              onTestCombination();
            }}
          >
            A={inputA}
          </button>
          <button
            className="btn"
            onClick={() => {
              setInputB(inputB ? 0 : 1);
              onTestCombination();
            }}
          >
            B={inputB}
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-20 right-3 max-w-[220px] rounded bg-[#202D3D]/90 p-2 text-[11px] leading-snug text-[#91A1B5]">
        {log.map((line, i) => (
          <div key={i}>{line}</div>
        ))}
      </div>
    </div>
  );
}
