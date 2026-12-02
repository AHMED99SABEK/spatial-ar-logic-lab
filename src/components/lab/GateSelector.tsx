import { Check, CircuitBoard } from "lucide-react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { spawnGate } from "./lessonFlow";
import type { RefObject } from "react";

/**
 * Gate selector for the build phase. States derive from store socket
 * occupancy (no duplicated lesson state):
 *  - placed: the gate's required socket is filled → shown as done, disabled
 *  - available: ready to spawn (highlighted primary action)
 *  - locked: the other gate is still pending (muted AND disabled — SDD 3.4:
 *    the next objective becomes available only after the current one's
 *    success condition; D021 Task A)
 */
export function GateSelector({ canvasHostRef }: { canvasHostRef: RefObject<HTMLElement | null> }) {
  const t = useT();
  const sockets = useAppStore((s) => s.sockets);
  const andPlaced = sockets.gate_slot_1 !== null;
  const xorPlaced = sockets.gate_slot_2 !== null;

  const gates = [
    {
      gateType: "AND" as const,
      label: t("workspace.spawnAnd"),
      stateLabel: andPlaced
        ? t("workspace.gatePlaced")
        : andPlaced || !xorPlaced
          ? t("workspace.gateReady")
          : t("workspace.gateLocked"),
      placed: andPlaced,
      available: !andPlaced,
      expression: t("workspace.gateExpression.and"),
    },
    {
      gateType: "XOR" as const,
      label: t("workspace.spawnXor"),
      stateLabel: xorPlaced
        ? t("workspace.gatePlaced")
        : andPlaced
          ? t("workspace.gateReady")
          : t("workspace.gateLocked"),
      placed: xorPlaced,
      available: andPlaced && !xorPlaced,
      expression: t("workspace.gateExpression.xor"),
    },
  ];

  return (
    <div className="flex items-stretch gap-2" role="group" aria-label={t("workspace.inventory")}>
      {gates.map((g) => (
        <button
          key={g.gateType}
          onClick={() => !g.placed && g.available && spawnGate(canvasHostRef.current, g.gateType)}
          disabled={g.placed || !g.available}
          aria-disabled={g.placed || !g.available}
          className={`flex flex-1 flex-col items-start gap-1 rounded-md border p-2.5 text-left
            transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
            ${
              g.placed
                ? "border-success/40 bg-success-soft opacity-80"
                : g.available
                  ? "border-primary bg-primary-soft shadow-elevation-1 hover:brightness-[0.98] active:brightness-95"
                  : "border-border bg-surface-raised opacity-70"
            }`}
        >
          <span className="flex w-full items-center justify-between gap-2">
            <span
              className={`flex items-center gap-1.5 text-body font-semibold ${
                g.placed ? "text-success" : g.available ? "text-primary" : "text-text-primary"
              }`}
            >
              <CircuitBoard className="size-4" aria-hidden />
              {g.label}
            </span>
            {g.placed && <Check className="size-4 shrink-0 text-success" aria-hidden />}
          </span>
          <span className="font-mono text-caption text-text-secondary">{g.expression}</span>
          <span
            className={`text-[11px] ${
              g.placed ? "text-success" : g.available ? "text-primary" : "text-text-secondary"
            }`}
          >
            {g.stateLabel}
          </span>
        </button>
      ))}
    </div>
  );
}
