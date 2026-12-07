/**
 * Batch I2 — the Free Lab screen (owner: Member B: screen composition).
 *
 * Composes the scene slot, the parts palette, the selected-part inspector
 * and the connect panel around the one authoritative store. The scene
 * (Member A's FreeLabScene, passed in by AppShell) receives only
 * FreeLabSceneProps; `sceneHostsCamera` turns on the camera/hand toggles.
 */
import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import { ArrowLeft, Bot, Camera, CameraOff, Hand, MessageCircleQuestion, RotateCcw } from "lucide-react";
import type { FreeLabSceneProps } from "../contracts";
import { Dialog, DialogClose, DialogContent, DialogTrigger, Button, IconButton } from "../../components/ui";
import { useSessionIntents } from "../../components/lab/useSessionIntents";
import { useT } from "../../i18n";
import { useFreeLabStore } from "../state";
import { ConnectionsPanel } from "./ConnectionsPanel";
import { ExplanationCard } from "./ExplanationCard";
import { FreeLabTutorPanel } from "./FreeLabTutorPanel";
import { InspectorPanel } from "./InspectorPanel";
import { PalettePanel } from "./PalettePanel";
import { errorText } from "./text";
import { useFreeLabTutor } from "./useFreeLabTutor";

type Tab = "parts" | "selected" | "wires" | "tutor";

function usePrefersReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return Boolean(reduced);
}

export interface FreeLabViewProps {
  onExit: () => void;
  /** The scene implementation (Member A's FreeLabScene). */
  Scene: ComponentType<FreeLabSceneProps>;
  /** True once the scene hosts the camera backdrop and hand input. */
  sceneHostsCamera?: boolean;
}

export function FreeLabView({ onExit, Scene, sceneHostsCamera = false }: FreeLabViewProps) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("parts");
  // L2: the tutor session lives as long as the Free Lab screen (leaving
  // the lab cancels any pending request); the Tutor tab only shows it.
  const tutor = useFreeLabTutor();
  const [tabBeforeTutor, setTabBeforeTutor] = useState<Tab>("parts");
  const openTutor = useCallback(() => {
    if (tab !== "tutor") setTabBeforeTutor(tab);
    setTab("tutor");
  }, [tab]);
  const closeTutor = useCallback(() => setTab(tabBeforeTutor === "tutor" ? "parts" : tabBeforeTutor), [tabBeforeTutor]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const { intents, setCameraOn, setTrackingOn } = useSessionIntents(sceneHostsCamera);

  const circuit = useFreeLabStore((s) => s.model.circuit);
  const evaluation = useFreeLabStore((s) => s.model.evaluation);
  const selectedId = useFreeLabStore((s) => s.selectedId);
  const lastErrors = useFreeLabStore((s) => s.lastErrors);
  const store = useFreeLabStore.getState;

  // Intents read the store's latest state at call time (never a stale closure).
  const onSelect = useCallback((id: string | null) => {
    store().select(id);
    if (id) setTab("selected");
  }, [store]);
  const onMove = useCallback<FreeLabSceneProps["onMove"]>((id, p) => store().moveComponent(id, p), [store]);
  const onRotate = useCallback<FreeLabSceneProps["onRotate"]>((id, r) => store().rotateComponent(id, r), [store]);
  const onToggleSwitch = useCallback<FreeLabSceneProps["onToggleSwitch"]>((id) => store().toggleSwitch(id), [store]);
  // L1.1: the scene's gesture tray adds parts through the same store action
  // as the palette (auto-placement, capacity and validation in one place).
  const onAdd = useCallback<FreeLabSceneProps["onAdd"]>((type) => store().addComponent(type), [store]);
  // J3: Member A's pointing gesture (or any scene inspect) opens the local
  // explanation card for that part and its details panel.
  const onInspect = useCallback((id: string) => {
    store().select(id);
    store().inspect(id);
    setTab("selected");
  }, [store]);

  const interaction = useMemo(
    () => ({
      enabled: !dialogOpen,
      cameraEnabled: sceneHostsCamera && intents.cameraEnabled,
      trackingEnabled: sceneHostsCamera && intents.trackingEnabled,
      reducedMotion,
    }),
    [dialogOpen, sceneHostsCamera, intents.cameraEnabled, intents.trackingEnabled, reducedMotion]
  );

  const message = errorText(t, lastErrors);
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "parts", label: t("freeLab.tabs.parts") },
    { id: "selected", label: t("freeLab.tabs.selected") },
    { id: "wires", label: t("freeLab.tabs.wires") },
    { id: "tutor", label: t("freeLab.tabs.tutor") },
  ];
  const selectedLabel = circuit.components.find((c) => c.id === selectedId)?.label ?? null;

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-app" data-screen="free-lab">
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-2">
        <IconButton aria-label={t("nav.back")} onClick={onExit} variant="ghost">
          <ArrowLeft className="size-5" aria-hidden />
        </IconButton>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-subtitle font-semibold tracking-tight text-text-primary">{t("freeLab.title")}</h1>
          <p className="truncate text-caption text-text-secondary">{t("freeLab.subtitle")}</p>
        </div>
        {sceneHostsCamera && (
          <>
            <IconButton
              aria-label={intents.cameraEnabled ? t("workspace.cameraDisable") : t("workspace.cameraEnable")}
              aria-pressed={intents.cameraEnabled}
              onClick={() => setCameraOn(!intents.cameraEnabled)}
            >
              {intents.cameraEnabled ? <Camera className="size-5 text-primary" aria-hidden /> : <CameraOff className="size-5" aria-hidden />}
            </IconButton>
            <IconButton
              aria-label={intents.trackingEnabled ? t("workspace.handTrackingOff") : t("workspace.handTrackingOn")}
              aria-pressed={intents.trackingEnabled}
              onClick={() => setTrackingOn(!intents.trackingEnabled)}
            >
              <Hand className={`size-5 ${intents.trackingEnabled ? "text-primary" : ""}`} aria-hidden />
            </IconButton>
          </>
        )}
        <IconButton
          aria-label={tab === "tutor" ? t("freeLab.tutor.close") : t("freeLab.tutor.open")}
          aria-pressed={tab === "tutor"}
          data-tutor-toggle
          onClick={() => (tab === "tutor" ? closeTutor() : openTutor())}
        >
          <Bot className={`size-5 ${tab === "tutor" ? "text-primary" : ""}`} aria-hidden />
        </IconButton>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <IconButton aria-label={t("freeLab.reset")}>
              <RotateCcw className="size-5" aria-hidden />
            </IconButton>
          </DialogTrigger>
          <DialogContent title={t("freeLab.resetTitle")} closeLabel={t("freeLab.close")}>
            <p className="text-body text-text-secondary">{t("freeLab.resetBody")}</p>
            <div className="mt-4 flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="secondary">{t("freeLab.cancel")}</Button>
              </DialogClose>
              <DialogClose asChild>
                <Button variant="danger" data-action="reset" onClick={() => { store().reset(); setTab("parts"); }}>
                  {t("freeLab.resetConfirm")}
                </Button>
              </DialogClose>
            </div>
          </DialogContent>
        </Dialog>
      </header>

      <div className="flex min-h-0 flex-1 flex-col landscape:flex-row lg:flex-row">
        <section className="relative min-h-[38%] flex-1 landscape:min-h-0" aria-label={t("freeLab.boardAria")}>
          <Scene
            circuit={circuit}
            evaluation={evaluation}
            selectedComponentId={selectedId}
            interaction={interaction}
            onSelect={onSelect}
            onMove={onMove}
            onRotate={onRotate}
            onToggleSwitch={onToggleSwitch}
            onInspect={onInspect}
            onAdd={onAdd}
          />
        </section>

        <aside className="flex max-h-[55%] min-h-0 shrink-0 flex-col border-t border-border bg-surface
          landscape:max-h-none landscape:w-[22rem] landscape:border-l landscape:border-t-0
          lg:max-h-none lg:w-[24rem] lg:border-l lg:border-t-0">
          <div role="tablist" aria-label={t("freeLab.title")} className="flex shrink-0 gap-1 border-b border-border p-1.5">
            {tabs.map((x) => (
              <button
                key={x.id}
                role="tab"
                type="button"
                id={`free-lab-tab-${x.id}`}
                aria-selected={tab === x.id}
                aria-controls="free-lab-tabpanel"
                onClick={() => (x.id === "tutor" ? openTutor() : setTab(x.id))}
                className={`min-h-11 flex-1 rounded-md text-body font-semibold ${
                  tab === x.id ? "bg-primary-soft text-primary" : "text-text-secondary hover:bg-surface-raised"
                }`}
              >
                {x.label}
              </button>
            ))}
          </div>
          <p role="status" aria-live="polite" className={`shrink-0 px-3 text-caption text-warning ${message ? "pt-2" : ""}`}
            data-free-lab-error={lastErrors[0]?.code ?? ""}>
            {message}
          </p>
          <div id="free-lab-tabpanel" role="tabpanel" aria-labelledby={`free-lab-tab-${tab}`}
            className="min-h-0 flex-1 overflow-y-auto p-3">
            {tab === "parts" && <PalettePanel onSelectPart={() => setTab("selected")} />}
            {tab === "selected" && (
              <div className="flex flex-col gap-4">
                <ExplanationCard />
                <InspectorPanel
                  onWireFrom={() => {
                    if (selectedId) store().setConnectSource({ componentId: selectedId, portId: "out" });
                    setTab("wires");
                  }}
                />
                {selectedLabel && (
                  <button
                    type="button"
                    data-action="ask-tutor-selected"
                    disabled={tutor.busy}
                    onClick={() => {
                      openTutor();
                      tutor.ask("explain-selected", t("freeLab.tutor.askAboutPart", { label: selectedLabel }));
                    }}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-primary/40 bg-primary-soft px-3
                      text-body font-semibold text-primary hover:bg-primary-soft/70 disabled:opacity-50"
                  >
                    <MessageCircleQuestion className="size-4" aria-hidden />
                    {t("freeLab.tutor.askAboutPart", { label: selectedLabel })}
                  </button>
                )}
              </div>
            )}
            {tab === "wires" && <ConnectionsPanel />}
            {tab === "tutor" && <FreeLabTutorPanel session={tutor} onClose={closeTutor} />}
          </div>
        </aside>
      </div>
    </div>
  );
}
