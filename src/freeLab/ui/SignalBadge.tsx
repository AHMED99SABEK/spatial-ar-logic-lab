import { CircleHelp } from "lucide-react";
import type { Signal } from "../contracts";
import { Badge } from "../../components/ui";
import { useT } from "../../i18n";
import { signalText } from "./text";

/** HIGH / LOW / Unresolved, never colour alone: the text always says which. */
export function SignalBadge({ signal }: { signal: Signal }) {
  const t = useT();
  const tone = signal === 1 ? "success" : signal === 0 ? "neutral" : "warning";
  return (
    <Badge tone={tone} data-signal={signal === null ? "unresolved" : signal}>
      {signal === null && <CircleHelp className="size-3.5" aria-hidden />}
      {signalText(t, signal)}
    </Badge>
  );
}
