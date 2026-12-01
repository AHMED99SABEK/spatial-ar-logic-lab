/**
 * App shell — integration lead.
 * Member 2's LabScene renders here once feature/spatial-scene merges.
 * Until then this placeholder keeps main buildable and demonstrates the
 * deterministic circuit contract end-to-end.
 */

import { useAppStore } from "./store/useAppStore";
import { evaluateCircuit } from "./types/circuit";

export function App() {
  const inputA = useAppStore((s) => s.inputA);
  const inputB = useAppStore((s) => s.inputB);
  const setInputA = useAppStore((s) => s.setInputA);
  const setInputB = useAppStore((s) => s.setInputB);
  // Member 2's LabScene lives on feature/spatial-scene; it is imported and
  // rendered here once that branch merges at an integration checkpoint.
  const sceneStatus = "not-merged" as const;

  const { andOutput, finalOutput } = evaluateCircuit({ a: inputA, b: inputB });

  const LabScenePlaceholder = (
    <p className="text-xs text-[#91A1B5]">
      Merge feature/spatial-scene to render the interactive circuit scene.
    </p>
  );

  return (
    <div className="flex h-[100dvh] w-full flex-col items-center justify-center gap-4 bg-[#0B1220] text-[#F1F5F9]">
      <h1 className="text-lg font-semibold">Spatial AR Logic Lab</h1>
      <p className="text-sm text-[#91A1B5]">
        Integration baseline — 3D scene: {sceneStatus}
      </p>
      {LabScenePlaceholder}
      <div className="flex items-center gap-3">
        <button className="btn" onClick={() => setInputA(inputA ? 0 : 1)}>A={inputA}</button>
        <button className="btn" onClick={() => setInputB(inputB ? 0 : 1)}>B={inputB}</button>
      </div>
      <div className="text-sm">
        AND = {andOutput} · Y = {finalOutput} · LED {finalOutput ? "ON" : "OFF"}
      </div>
    </div>
  );
}
