/**
 * Batch L1.1 — gesture-accessible parts tray (view).
 *
 * A small handle in the top-left corner of the Free Lab camera workspace and,
 * when open, a 3 × 3 grid of the nine part types. Every rectangle comes from
 * `trayLayout`, the same geometry the hand hit-test uses, so what the learner
 * sees is exactly what the fingertip and pinch hit. Hand input is handled by
 * FreeLabScene through `stepTray`; the buttons here also work with a mouse,
 * touch or keyboard. Shown only while hand tracking is on (the Parts tab
 * remains the touch/mouse way to add parts).
 */
import { Plus, X } from "lucide-react";
import type { FreeLabComponentType } from "../contracts/types";
import { useT } from "../../i18n";
import type { TrayLayout } from "./gestureTray";

export interface TrayFlash {
  readonly type: FreeLabComponentType;
  readonly kind: "added" | "rejected";
}

export interface GestureTrayProps {
  readonly layout: TrayLayout;
  readonly open: boolean;
  readonly hover: FreeLabComponentType | null;
  /** 0..1 handle dwell progress. */
  readonly handleProgress: number;
  readonly full: boolean;
  readonly flash: TrayFlash | null;
  /** Live status sentence (added / rejected), for screen readers and sighted users. */
  readonly status: string | null;
  readonly onToggle: () => void;
  readonly onPick: (type: FreeLabComponentType) => void;
}

const px = (r: { x: number; y: number; w: number; h: number }) => ({ left: r.x, top: r.y, width: r.w, height: r.h });

export function GestureTray({ layout, open, hover, handleProgress, full, flash, status, onToggle, onPick }: GestureTrayProps) {
  const t = useT();
  const deg = Math.round(handleProgress * 360);
  return (
    <div className="pointer-events-none absolute inset-0 z-[5]" data-gesture-tray={open ? "open" : "closed"}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={open ? t("freeLab.tray.closeAria") : t("freeLab.tray.openAria")}
        data-tray-handle
        className="pointer-events-auto absolute flex items-center justify-center gap-1.5 rounded-full border border-border-strong/70
          bg-surface/90 text-caption font-semibold text-text-primary shadow-sm backdrop-blur-sm hover:bg-surface-raised"
        style={{
          ...px(layout.handle),
          // Dwell ring: the border fills clockwise while the learner points here.
          boxShadow: deg > 0 ? "0 0 0 3px var(--color-primary, #0e7c86)" : undefined,
          backgroundImage: deg > 0 ? `conic-gradient(rgba(14,124,134,0.28) ${deg}deg, transparent ${deg}deg)` : undefined,
        }}
      >
        {open ? <X className="size-4" aria-hidden /> : <Plus className="size-4 text-primary" aria-hidden />}
        {t("freeLab.tray.handle")}
      </button>

      {open && (
        <>
          <div
            role="group"
            aria-label={t("freeLab.tray.groupAria")}
            className="pointer-events-auto absolute rounded-xl border border-border-strong/60 bg-surface/88 shadow-md backdrop-blur-sm"
            style={px(layout.panel)}
          />
          {layout.cells.map((cell) => {
            const hovered = hover === cell.type;
            const flashed = flash?.type === cell.type ? flash.kind : null;
            return (
              <button
                key={cell.type}
                type="button"
                disabled={full}
                data-tray-cell={cell.type}
                data-hover={hovered ? "true" : undefined}
                aria-label={t("freeLab.tray.addAria", { name: t(`freeLab.types.${cell.type}`) })}
                onClick={() => onPick(cell.type)}
                className={`pointer-events-auto absolute flex flex-col items-center justify-center rounded-lg border text-[11px]
                  font-bold leading-tight tracking-tight disabled:cursor-not-allowed disabled:opacity-45 ${
                    flashed === "rejected"
                      ? "border-warning bg-warning-soft text-text-primary"
                      : hovered
                        ? "border-primary bg-primary-soft text-primary ring-2 ring-primary"
                        : "border-border bg-surface text-text-primary hover:bg-surface-raised"
                  }`}
                style={px(cell.rect)}
              >
                {cell.type === "SWITCH" ? t("freeLab.tray.switchShort") : cell.type}
              </button>
            );
          })}
          <p
            className="pointer-events-none absolute rounded-md bg-surface/85 px-2 py-1 text-[11px] leading-snug text-text-secondary"
            style={{ left: layout.panel.x, top: layout.panel.y + layout.panel.h + 4, width: layout.panel.w }}
          >
            {full ? t("freeLab.tray.full") : t("freeLab.tray.hint")}
          </p>
        </>
      )}
      <p
        role="status"
        aria-live="polite"
        data-tray-status={flash?.kind ?? ""}
        className={status ? "pointer-events-none absolute max-w-[60%] truncate rounded-full bg-surface/90 px-3 py-1.5 text-caption font-semibold text-text-primary shadow-sm" : "sr-only"}
        style={status ? { left: layout.handle.x + layout.handle.w + 8, top: layout.handle.y + 8 } : undefined}
      >
        {status ?? ""}
      </p>
    </div>
  );
}
