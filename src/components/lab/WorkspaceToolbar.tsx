import { Home, Lock, Move, RotateCcw, Hand, Camera, CameraOff } from "lucide-react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { Dialog, DialogClose, DialogContent, DialogTrigger, Button, Tooltip } from "../ui";

/**
 * Compact floating top toolbar (Batch 3A §4): back/home, lab title, hand
 * tracking toggle, board reposition lock, and reset — one pill on the
 * left, status indicators in between, controls on the right. Replaces the
 * stacked three-row HUD.
 *
 * Batch 3A-8 corrections: every control is a real 44px target with hover,
 * pressed and focus-visible feedback (raw buttons here previously had
 * none, which read as non-responsive); the hand toggle reports ON only
 * while hand input is actually possible — after a terminal camera failure
 * it shows OFF so the control never lies about state. The exit and reset
 * confirmations keep their dialogs verbatim.
 *
 * Batch A (A02 req. 4): the Reposition/Lock control is the explicit,
 * styled + translated toggle for board movement — locked by default in
 * Build/Test; reposition is opt-in per session (never persisted).
 */

/** Shared affordances for the three HUD icon controls. */
const controlClass = `
  flex size-11 shrink-0 items-center justify-center rounded-md text-overlay-text
  transition-[background-color,transform,color] duration-150
  hover:bg-overlay-surface hover:text-overlay-text active:scale-95
  focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
`;

export function WorkspaceToolbar({
  onExit,
  onReset,
  cameraActive,
  onToggleCamera,
  handActive,
  onToggleHand,
  repositionMode,
  onToggleReposition,
  statusPills,
}: {
  onExit: () => void;
  onReset: () => void;
  cameraActive: boolean;
  onToggleCamera: () => void;
  handActive: boolean;
  onToggleHand: () => void;
  /** A02: current board reposition mode (locked by default). */
  repositionMode: boolean;
  onToggleReposition: () => void;
  statusPills: React.ReactNode;
}) {
  const t = useT();
  const cameraStatus = useAppStore((s) => s.cameraStatus);

  // Toggle labels describe the requested intent; status pills describe
  // actual hardware status, including failures and temporary hand loss.
  const terminalCamera =
    cameraStatus === "denied" ||
    cameraStatus === "unavailable" ||
    cameraStatus === "interrupted" ||
    cameraStatus === "busy";
  const cameraOn = cameraActive && !terminalCamera;
  const handOn = handActive && !terminalCamera;

  return (
    <div className="pointer-events-none absolute inset-x-2 top-2 z-10 flex items-center gap-2
      pt-[env(safe-area-inset-top)]">
      {/* Left cluster: back + title (one compact pill) */}
      <div className="hud-control pointer-events-auto flex h-11 min-w-0 max-w-[55%] items-center gap-1 pl-1
        pr-2.5 shadow-elevation-2">
        <Dialog>
          <DialogTrigger asChild>
            <button
              aria-label={t("workspace.backToHome")}
              className={`${controlClass} size-9`}
            >
              <Home className="size-5" aria-hidden />
            </button>
          </DialogTrigger>
          <DialogContent title={t("workspace.exitConfirmTitle")} closeLabel={t("workspace.cancel")}>
            <p>{t("workspace.exitConfirmBody")}</p>
            <div className="mt-4 flex gap-2">
              <DialogClose asChild>
                <Button variant="secondary" block>
                  {t("workspace.exitStay")}
                </Button>
              </DialogClose>
              <DialogClose asChild>
                <Button variant="danger" block onClick={onExit}>
                  {t("workspace.exitLeave")}
                </Button>
              </DialogClose>
            </div>
          </DialogContent>
        </Dialog>
        <span className="truncate text-technical font-semibold uppercase tracking-[0.1em] text-overlay-text">
          {t("labSelect.circuitLab.title")}
        </span>
      </div>

      {/* Center/right cluster: status indicators (read-only readouts, not
          controls). At <sm they move below the row (flex-wrap) rather than
          squeezing the controls; the controls cluster keeps ml-auto so it
          always stays at the right edge on the first row. */}
      <div className="ml-auto hidden min-w-0 items-center gap-1.5 sm:flex">{statusPills}</div>

      {/* Right cluster: hand tracking + reset */}
      <div className="pointer-events-auto ml-auto flex shrink-0 items-center gap-1.5">
        <Tooltip
          content={cameraActive ? t("workspace.cameraDisable") : t("workspace.cameraEnable")}
          align="end"
        >
          <button
            aria-label={cameraActive ? t("workspace.cameraDisable") : t("workspace.cameraEnable")}
            aria-pressed={cameraActive}
            onClick={onToggleCamera}
            className={`hud-control ${controlClass} shadow-elevation-2`}
          >
            {cameraOn ? (
              <Camera className="size-5 text-primary" aria-hidden />
            ) : (
              <CameraOff className="size-5 text-overlay-text-secondary" aria-hidden />
            )}
          </button>
        </Tooltip>
        <Tooltip
          content={handActive ? t("workspace.handTrackingOff") : t("workspace.handTrackingOn")}
          align="end"
        >
          <button
            aria-label={handActive ? t("workspace.handTrackingOff") : t("workspace.handTrackingOn")}
            aria-pressed={handActive}
            onClick={onToggleHand}
            className={`hud-control ${controlClass} shadow-elevation-2`}
          >
            <Hand
              className={`size-5 transition-colors ${handOn ? "text-primary" : "text-overlay-text-secondary"}`}
              aria-hidden
            />
          </button>
        </Tooltip>
        <Tooltip
          content={
            repositionMode ? t("workspace.repositionLock") : t("workspace.repositionUnlock")
          }
          align="end"
        >
          <button
            aria-label={
              repositionMode ? t("workspace.repositionLock") : t("workspace.repositionUnlock")
            }
            aria-pressed={repositionMode}
            onClick={onToggleReposition}
            className={`hud-control ${controlClass} shadow-elevation-2`}
          >
            {repositionMode ? (
              <Move className="size-5 text-primary" aria-hidden />
            ) : (
              <Lock className="size-5 text-overlay-text-secondary" aria-hidden />
            )}
          </button>
        </Tooltip>
        <Dialog>
          <DialogTrigger asChild>
            <button
              aria-label={t("workspace.reset")}
              className={`hud-control ${controlClass} shadow-elevation-2`}
            >
              <RotateCcw className="size-5" aria-hidden />
            </button>
          </DialogTrigger>
          <DialogContent title={t("workspace.resetConfirmTitle")} closeLabel={t("workspace.cancel")}>
            <p>{t("workspace.resetConfirmBody")}</p>
            <div className="mt-4 flex gap-2">
              <DialogClose asChild>
                <Button variant="secondary" block>
                  {t("workspace.cancel")}
                </Button>
              </DialogClose>
              <DialogClose asChild>
                <Button variant="danger" block onClick={onReset}>
                  {t("workspace.resetConfirm")}
                </Button>
              </DialogClose>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Status indicators on the second row at <sm (below the control row,
          above the objective panel). Read-only: pointer-events-none. */}
      <div className="pointer-events-none absolute inset-x-2 top-[calc(3.25rem+env(safe-area-inset-top))]
        z-10 flex items-center gap-1.5 sm:hidden">
        {statusPills}
      </div>
    </div>
  );
}
