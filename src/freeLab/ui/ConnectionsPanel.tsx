import { useId, useState } from "react";
import { X } from "lucide-react";
import { portKey, type InputPortRef } from "../contracts";
import { Button, IconButton } from "../../components/ui";
import { useT } from "../../i18n";
import { connectionRows, destinationOptions, sourceOptions, useFreeLabStore } from "../state";
import { SignalBadge } from "./SignalBadge";
import { portName } from "./text";

/**
 * Connect panel: pick a source output, then a destination input, then
 * confirm. The engine validates; the 3D scene draws the wire automatically.
 */
export function ConnectionsPanel() {
  const t = useT();
  const ids = useId();
  const model = useFreeLabStore((s) => s.model);
  const source = useFreeLabStore((s) => s.connectSource);
  const setSource = useFreeLabStore((s) => s.setConnectSource);
  const connect = useFreeLabStore((s) => s.connect);
  const disconnect = useFreeLabStore((s) => s.disconnect);
  const [destKey, setDestKey] = useState("");

  const sources = sourceOptions(model.circuit);
  const dests = destinationOptions(model.circuit, source?.componentId);
  const dest = dests.find((d) => portKey(d.ref) === destKey && !d.taken);
  const rows = connectionRows(model.circuit, model.evaluation);
  const sourceKey = source ? portKey(source) : "";

  const submit = () => {
    if (!source || !dest) return;
    const r = connect(source, dest.ref as InputPortRef);
    if (r.accepted) setDestKey("");
  };

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby={`${ids}-h`} className="flex flex-col gap-2">
        <h2 id={`${ids}-h`} className="text-body font-semibold text-text-primary">{t("freeLab.connect.heading")}</h2>
        <label className="flex flex-col gap-1 text-caption text-text-secondary" htmlFor={`${ids}-src`}>
          {t("freeLab.connect.source")}
          <select
            id={`${ids}-src`}
            data-field="source"
            value={sourceKey}
            onChange={(e) => {
              const o = sources.find((s) => portKey(s.ref) === e.target.value);
              setSource(o ? o.ref : null);
              setDestKey("");
            }}
            className="min-h-11 rounded-md border border-border-strong/70 bg-surface px-3 text-body text-text-primary"
          >
            <option value="">{t("freeLab.connect.choose")}</option>
            {sources.map((o) => (
              <option key={portKey(o.ref)} value={portKey(o.ref)}>
                {o.componentLabel} · {portName(t, o.portId)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-caption text-text-secondary" htmlFor={`${ids}-dst`}>
          {t("freeLab.connect.destination")}
          <select
            id={`${ids}-dst`}
            data-field="destination"
            value={destKey}
            disabled={!source}
            onChange={(e) => setDestKey(e.target.value)}
            className="min-h-11 rounded-md border border-border-strong/70 bg-surface px-3 text-body text-text-primary
              disabled:opacity-50"
          >
            <option value="">{t("freeLab.connect.choose")}</option>
            {dests.map((o) => (
              <option key={portKey(o.ref)} value={portKey(o.ref)} disabled={o.taken}>
                {o.componentLabel} · {portName(t, o.portId)}
                {o.taken ? ` (${t("freeLab.connect.taken")})` : ""}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <Button onClick={submit} disabled={!source || !dest} data-action="connect">
            {t("freeLab.connect.add")}
          </Button>
          {source && (
            <Button
              variant="ghost"
              onClick={() => {
                setSource(null);
                setDestKey("");
              }}
            >
              {t("freeLab.connect.cancel")}
            </Button>
          )}
        </div>
      </section>

      <section aria-labelledby={`${ids}-list`}>
        <h2 id={`${ids}-list`} className="text-body font-semibold text-text-primary">{t("freeLab.connect.existing")}</h2>
        {rows.length === 0 ? (
          <p className="mt-1 text-caption text-text-secondary">{t("freeLab.connect.none")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1.5">
            {rows.map((r) => (
              <li key={r.id} data-connection={r.id}
                className="flex min-h-11 items-center gap-2 rounded-md border border-border bg-surface pl-3">
                <span className="min-w-0 flex-1 truncate text-body text-text-primary">
                  {r.fromLabel} → {r.toLabel} · {portName(t, r.toPort)}
                </span>
                <SignalBadge signal={r.signal} />
                <IconButton
                  variant="ghost"
                  aria-label={t("freeLab.connect.remove", { from: r.fromLabel, to: r.toLabel })}
                  onClick={() => disconnect(r.id)}
                >
                  <X className="size-4" aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
