import { ChevronDown, ChevronUp, FlaskConical, Lock, Wrench } from "lucide-react";
import { useId, useState } from "react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import type { RefObject } from "react";
import { GateTile } from "./GateTile";

/**
 * Compact collapsible component tray (Batch 3A §7 + §8), replacing the
 * generic BottomSheet in the workspace.
 *
 * Collapsed: one slim bar — mode icon + label, the mode switch, and the two
 * gate tiles (≈120–140px total) so spawning never needs an expand step.
 * Expanded: mode-specific content (input exploration / test bench / truth
 * table) plus gate explanations. All state and callbacks stay in the
 * parent (WorkspaceView) — the tray is pure layout, exactly like the sheet
 * it replaces: snapping it or switching modes never resets circuit state
 * or lesson progress.
 *
 * Layout: lives in the workspace's bottom dock (flow element, full dock
 * width) on phones, stacked with the tutor button above it. The workspace
 * positions the dock; on ≥lg screens the dock pins to the bottom-left and
 * the tray caps its width so the scene keeps the viewport (Batch 3A §3).
 */
export function ComponentTray({
  canvasHostRef,
  children,
  expandedContent,
  onExpandedChange,
}: {
  canvasHostRef: RefObject<HTMLElement | null>;
  /** Always-visible primary controls (test-mode input row lives here);
   *  shown between the collapsed bar and the expanded content. */
  children?: React.ReactNode;
  /** Content shown only when the tray is expanded (build: input
   *  exploration + explanations; test: truth table). */
  expandedContent: React.ReactNode;
  /** Notifies the workspace when the tray expands/collapses so dependent
   *  floating UI (the tutor) can keep clear of it. */
  onExpandedChange?: (expanded: boolean) => void;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const titleId = useId();
  const labMode = useAppStore((s) => s.labMode);
  const lessonPhase = useAppStore((s) => s.lessonPhase);
  const setLabMode = useAppStore((s) => s.setLabMode);
  const sockets = useAppStore((s) => s.sockets);
  const andPlaced = sockets.gate_slot_1 !== null;
  const xorPlaced = sockets.gate_slot_2 !== null;
  // Test mode unlocks only when the engine reached run-tests (phase is the
  // engine's mirror in the store; this is presentation, not progression).
  const testUnlocked = lessonPhase === "run-tests" || lessonPhase === "complete";
  const inTest = labMode === "test";
  const modeLabel = inTest ? t("workspace.testMode") : t("workspace.buildMode");

  const toggle = () =>
    setExpanded((e) => {
      const next = !e;
      onExpandedChange?.(next);
      return next;
    });

  return (
    <section
      aria-labelledby={titleId}
      className={`hud-tray pointer-events-auto flex w-full flex-col overflow-hidden
        shadow-elevation-2 backdrop-blur-md transition-[max-height] duration-[220ms] ease-out
        ${expanded ? "max-h-[min(45svh,20rem)]" : "max-h-[12.5rem]"}`}
    >
      {/* Collapsed bar — always visible: mode header + mode switch + gate tiles */}
      <div className="flex shrink-0 flex-col">
        <div className="flex items-center gap-1.5 px-2 pt-1.5 lg:px-3 lg:pt-2.5">
          {/* Mode icon + label double as the expand toggle (whole row is the
              44px target), matching the old sheet's single-header interaction. */}
          <button
            onClick={toggle}
            aria-expanded={expanded}
            aria-controls="tray-body"
            aria-label={expanded ? t("workspace.hud.trayCollapse") : t("workspace.hud.trayExpand")}
            className="flex min-h-11 flex-1 items-center gap-2 rounded-md px-1.5 text-left
              transition-colors hover:bg-overlay-surface active:scale-[0.99]
              focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          >
            {inTest ? (
              <FlaskConical className="size-4 shrink-0 text-accent" aria-hidden />
            ) : (
              <Wrench className="size-4 shrink-0 text-primary" aria-hidden />
            )}
            <span id={titleId} className="min-w-0 flex-1 truncate text-caption font-semibold text-overlay-text">
              {modeLabel}
            </span>
            {expanded ? (
              <ChevronDown className="size-4 shrink-0 text-overlay-text-secondary" aria-hidden />
            ) : (
              <ChevronUp className="size-4 shrink-0 text-overlay-text-secondary" aria-hidden />
            )}
          </button>
          <ModeSwitch
            current={inTest ? "test" : "build"}
            testUnlocked={testUnlocked}
            onPickBuild={() => setLabMode("build")}
            onPickTest={() => testUnlocked && setLabMode("test")}
          />
        </div>
        {/* Gate tiles — visible even collapsed: the tray never hides the
            spawn controls; placed/available/locked reads at a glance. */}
        <div className="flex items-stretch gap-1.5 px-2 pb-2 pt-1 lg:px-3">
          <GateTile gateType="AND" placed={andPlaced} available={!andPlaced} canvasHostRef={canvasHostRef} />
          <GateTile
            gateType="XOR"
            placed={xorPlaced}
            available={andPlaced && !xorPlaced}
            canvasHostRef={canvasHostRef}
          />
        </div>
      </div>

      {/* Always-visible mode controls (e.g. the Test input row) — shown even
          when collapsed so learners can toggle A/B and watch the circuit
          respond without expanding anything. */}
      {children && <div className="shrink-0 px-2 pb-1.5 lg:px-3">{children}</div>}

      {/* Expanded-only secondary content (truth table, explanations) —
          scrollable, height-capped at 45svh so the expanded tray keeps the
          board visible on short screens. */}
      <div
        id="tray-body"
        className={`min-h-0 flex-1 overflow-y-auto px-2 pb-2 lg:px-3 ${expanded ? "" : "hidden"}`}
      >
        {expandedContent}
      </div>
    </section>
  );
}

function ModeSwitch({
  current,
  testUnlocked,
  onPickBuild,
  onPickTest,
}: {
  current: "build" | "test";
  testUnlocked: boolean;
  onPickBuild: () => void;
  onPickTest: () => void;
}) {
  const t = useT();
  const buildLabel = t("workspace.buildMode");
  const testLabel = t("workspace.testMode");
  const [showLockHint, setShowLockHint] = useState(false);

  // The locked Test segment stays FOCUSABLE and CLICKABLE (aria-disabled,
  // not native disabled) so it can explain WHY it is locked instead of
  // silently swallowing taps — native `disabled` also kills its tooltip and
  // focus outline, which read as a broken control.
  const pickTest = () => {
    if (testUnlocked) {
      onPickTest();
    } else {
      setShowLockHint(true);
      window.setTimeout(() => setShowLockHint((s) => !s ? s : false), 4000);
    }
  };

  const seg = (active: boolean, disabled: boolean) =>
    `flex min-h-9 items-center gap-1.5 rounded-sm px-2.5 text-technical font-semibold uppercase
     tracking-wider transition-colors
     focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
     active:scale-95
     ${
       active
         ? "bg-primary text-on-primary hover:bg-primary-strong"
         : disabled
           ? "text-overlay-text-secondary/60"
           : "text-overlay-text-secondary hover:text-overlay-text"
     }`;

  return (
    <div className="relative flex flex-col items-end gap-1">
      {showLockHint && !testUnlocked && (
        <p
          role="status"
          className="absolute bottom-full right-0 z-20 mb-1.5 w-52 rounded-md border border-warning/40
            bg-warning-soft/95 px-2.5 py-1.5 text-[11px] font-medium normal-case tracking-normal
            text-warning shadow-elevation-1 backdrop-blur-sm"
        >
          {t("workspace.hud.testLockedHint")}
        </p>
      )}
      <div
        role="group"
        aria-label={`${t("workspace.buildMode")} / ${t("workspace.testMode")}`}
        className="flex items-center rounded-md border border-overlay-border bg-overlay-surface p-0.5"
      >
        <button
          onClick={onPickBuild}
          aria-pressed={current === "build"}
          aria-label={t("workspace.hud.modeSwitchTo", { mode: buildLabel })}
          className={seg(current === "build", false)}
        >
          <Wrench className="size-3.5" aria-hidden />
          {buildLabel}
        </button>
        <button
          onClick={pickTest}
          aria-disabled={!testUnlocked}
          aria-pressed={current === "test"}
          aria-label={
            testUnlocked
              ? t("workspace.hud.modeSwitchTo", { mode: testLabel })
              : t("workspace.hud.testLockedHint")
          }
          title={!testUnlocked ? t("workspace.hud.testLockedHint") : undefined}
          className={seg(current === "test", !testUnlocked)}
        >
          <FlaskConical className="size-3.5" aria-hidden />
          {testLabel}
          {!testUnlocked && <Lock className="size-3" aria-hidden />}
        </button>
      </div>
    </div>
  );
}
