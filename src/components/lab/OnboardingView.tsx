import { ArrowLeft, Camera, Hand, MousePointerClick, ShieldCheck } from "lucide-react";
import { useCallback, useState } from "react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import type { CameraStatus } from "../../types/app";
import { Button, Card, IconButton, Badge } from "../ui";

/**
 * Combined onboarding: camera permission + gesture tutorial + fallback
 * guidance. Camera state comes from the shared store (Member 3's
 * CameraService will call setCameraStatus); this screen never touches
 * MediaPipe itself. Denied/unavailable states still allow entering the lab —
 * the lesson stays completable with touch (hard rule 3).
 */
export function OnboardingView({ onDone }: { onDone: () => void }) {
  const t = useT();
  const cameraStatus = useAppStore((s) => s.cameraStatus);
  const setTutorialSeen = useAppStore((s) => s.setTutorialSeen);
  const [requestState, setRequestState] = useState<"idle" | "requesting">("idle");

  const requestCamera = useCallback(async () => {
    setRequestState("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: useAppStore.getState().settings.cameraFacing },
      });
      // Stop the probe stream — the workspace requests its own via Member 3's
      // CameraService; this step only confirms permission.
      stream.getTracks().forEach((track) => track.stop());
      useAppStore.getState().setCameraStatus("active");
    } catch (err) {
      const name = (err as DOMException)?.name;
      if (name === "NotAllowedError" || name === "SecurityError") {
        useAppStore.getState().setCameraStatus("denied");
      } else {
        useAppStore.getState().setCameraStatus("unavailable");
      }
    } finally {
      setRequestState("idle");
    }
  }, []);

  const enterLab = useCallback(() => {
    setTutorialSeen(true);
    onDone();
  }, [onDone, setTutorialSeen]);

  const cameraBadgeTone =
    cameraStatus === "active" ? "success" : cameraStatus === "denied" ? "danger" : "neutral";

  const cameraFeedback: Partial<Record<CameraStatus, string>> = {
    denied: t("onboarding.cameraDenied"),
    unavailable: t("onboarding.cameraUnavailable"),
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 px-3 pt-3">
        <IconButton aria-label={t("nav.back")} onClick={enterLab}>
          <ArrowLeft className="size-5" aria-hidden />
        </IconButton>
        <h1 className="text-title font-semibold text-text-primary">{t("onboarding.heading")}</h1>
      </header>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pt-4">
        <Card raised className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-body-lg font-semibold text-text-primary">
              {t("onboarding.cameraTitle")}
            </h2>
            {cameraStatus !== "idle" && (
              <Badge tone={cameraBadgeTone}>{t(`workspace.camera.${cameraStatus}`)}</Badge>
            )}
          </div>
          <p className="mt-2 text-body text-text-secondary">{t("onboarding.cameraBody")}</p>
          {cameraStatus === "active" ? (
            <div className="mt-3 flex items-center gap-2 text-body text-success">
              <ShieldCheck className="size-5" aria-hidden />
              <span>{t("workspace.camera.active")}</span>
            </div>
          ) : (
            <Button className="mt-3" icon={<Camera className="size-4" aria-hidden />} onClick={requestCamera} loading={requestState === "requesting"}>
              {t("onboarding.grantCamera")}
            </Button>
          )}
          {cameraFeedback[cameraStatus] && (
            <p role="status" className="mt-3 rounded-md bg-warning-soft px-3 py-2 text-caption text-warning">
              {cameraFeedback[cameraStatus]}
            </p>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="text-body-lg font-semibold text-text-primary">
            {t("onboarding.gesturesTitle")}
          </h2>
          <ul className="mt-2 flex flex-col gap-2">
            {(["gesturePinch", "gestureDrag", "gestureRelease"] as const).map((key) => (
              <li key={key} className="flex items-start gap-2 text-body text-text-secondary">
                <Hand className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>{t(`onboarding.${key}`)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2">
            <MousePointerClick className="size-5 text-primary" aria-hidden />
            <h2 className="text-body-lg font-semibold text-text-primary">
              {t("onboarding.fallbackTitle")}
            </h2>
          </div>
          <p className="mt-2 text-body text-text-secondary">{t("onboarding.fallbackBody")}</p>
        </Card>
      </div>

      <div className="flex flex-col gap-2 px-4 pb-4 pt-3">
        <Button size="lg" block onClick={enterLab}>
          {t("onboarding.startLab")}
        </Button>
        <Button variant="ghost" block onClick={enterLab}>
          {t("onboarding.skipTutorial")}
        </Button>
      </div>
    </div>
  );
}
