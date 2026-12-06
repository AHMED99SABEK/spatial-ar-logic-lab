/**
 * Batch I2 — TEMPORARY 2D stand-in for Member A's FreeLabScene.
 *
 * Isolated adapter, used only until K0 integration replaces it with
 * `src/freeLab/scene/FreeLabScene.tsx`. It implements the same
 * FreeLabSceneProps, so the screen and state are exercised through the real
 * contract. It is a flat top view: no 3D, no camera, no hand input, no
 * evaluation (signals come from props). Click/tap selects; dragging is not
 * offered here — the inspector's move buttons cover movement.
 */
import { useMemo } from "react";
import {
  BOARD_SIZE_FOR_PREVIEW,
  PREVIEW_PORT_ANCHORS,
} from "./previewGeometry";
import {
  footprintRect,
  localToBoard,
  type FreeLabComponent,
  type FreeLabSceneProps,
  type PortId,
} from "../contracts";
import { useT } from "../../i18n";

const PAD = 0.06;

function anchor(c: FreeLabComponent, portId: PortId) {
  const local = PREVIEW_PORT_ANCHORS[c.type]?.[portId] ?? { x: 0, z: 0 };
  return localToBoard(c.position, c.rotation, local);
}

function signalColor(signal: 0 | 1 | null | undefined): string {
  if (signal === 1) return "var(--color-success)";
  if (signal === 0) return "var(--color-text-secondary)";
  return "var(--color-warning)";
}

export function TemporarySceneAdapter(props: FreeLabSceneProps) {
  const t = useT();
  const { circuit, evaluation, selectedComponentId, interaction, onSelect, onToggleSwitch } = props;
  const byId = useMemo(() => new Map(circuit.components.map((c) => [c.id, c] as const)), [circuit.components]);
  const w = BOARD_SIZE_FOR_PREVIEW.width;
  const h = BOARD_SIZE_FOR_PREVIEW.depth;

  return (
    <div className="relative flex h-full w-full items-center justify-center p-3" data-testid="free-lab-preview">
      <svg
        viewBox={`${-w / 2 - PAD} ${-h / 2 - PAD} ${w + PAD * 2} ${h + PAD * 2}`}
        className="h-full max-h-full w-full max-w-full"
        role="group"
        aria-label={t("freeLab.boardAria")}
        onClick={() => interaction.enabled && onSelect(null)}
      >
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.04} fill="var(--color-surface-raised)"
          stroke="var(--color-border-strong)" strokeWidth={0.008} />

        {circuit.connections.map((conn) => {
          const a = byId.get(conn.from.componentId);
          const b = byId.get(conn.to.componentId);
          if (!a || !b) return null;
          const p = anchor(a, conn.from.portId);
          const q = anchor(b, conn.to.portId);
          const signal = Object.prototype.hasOwnProperty.call(evaluation.connections, conn.id)
            ? evaluation.connections[conn.id]
            : null;
          return (
            <line key={conn.id} x1={p.x} y1={p.z} x2={q.x} y2={q.z} stroke={signalColor(signal)}
              strokeWidth={0.02} strokeLinecap="round" strokeDasharray={signal === null ? "0.04 0.03" : undefined}
              data-wire={conn.id} data-signal={signal ?? "unresolved"} />
          );
        })}

        {circuit.components.map((c) => {
          const r = footprintRect(c.type, c.position, c.rotation);
          const selected = c.id === selectedComponentId;
          const isLed = c.type === "LED";
          const ledSignal = isLed && Object.prototype.hasOwnProperty.call(evaluation.leds, c.id) ? evaluation.leds[c.id] : null;
          return (
            <g
              key={c.id}
              data-component={c.id}
              role="button"
              tabIndex={interaction.enabled ? 0 : -1}
              aria-label={c.label}
              aria-pressed={selected}
              onClick={(e) => {
                e.stopPropagation();
                if (!interaction.enabled) return;
                if (c.type === "SWITCH" && selected) onToggleSwitch(c.id);
                else onSelect(c.id);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(c.id);
                }
              }}
              className="cursor-pointer"
            >
              {isLed ? (
                <circle cx={c.position.x} cy={c.position.z} r={0.068}
                  fill={ledSignal === 1 ? "var(--color-danger)" : "var(--color-surface)"}
                  stroke={selected ? "var(--color-primary)" : "var(--color-border-strong)"}
                  strokeWidth={selected ? 0.02 : 0.008} />
              ) : (
                <rect x={r.minX} y={r.minZ} width={r.maxX - r.minX} height={r.maxZ - r.minZ} rx={0.02}
                  fill={c.type === "SWITCH" ? "var(--color-surface)" : "var(--color-text-primary)"}
                  stroke={selected ? "var(--color-primary)" : "var(--color-border-strong)"}
                  strokeWidth={selected ? 0.02 : 0.008} />
              )}
              <text x={c.position.x} y={isLed || c.type === "SWITCH" ? r.minZ - 0.03 : c.position.z + 0.02} textAnchor="middle"
                fontSize={0.07} fontWeight={600}
                fill={c.type === "SWITCH" || isLed ? "var(--color-text-primary)" : "var(--color-surface)"}>
                {c.label}
              </text>
              {c.type === "SWITCH" && (
                <text x={c.position.x} y={c.position.z + 0.025} textAnchor="middle" fontSize={0.07} fontWeight={700}
                  fill="var(--color-text-primary)">{c.value}</text>
              )}
              {isLed && ledSignal === null && (
                <text x={c.position.x} y={c.position.z + 0.025} textAnchor="middle" fontSize={0.07}
                  fontWeight={700} fill="var(--color-warning)">?</text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="pointer-events-none absolute inset-x-3 bottom-2 text-center text-caption text-text-secondary">
        {t("freeLab.scenePending")}
      </p>
    </div>
  );
}
