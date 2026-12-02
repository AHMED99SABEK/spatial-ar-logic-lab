import { ShieldCheck } from "lucide-react";
import { useT } from "../../i18n";
import { DashboardView } from "./DashboardView";

/**
 * Admin Dashboard — the administrator variant of the Main Dashboard.
 * Wraps the shared DashboardView shell and prepends an admin scope card.
 *
 * The admin actions reflect what a demo admin can REALly do in this
 * build: open the labs and the workspace (both exist). Member/user
 * management, analytics, and content tools have no backend — they are
 * listed as explicitly "not available" rather than faked (D013).
 */
export function AdminDashboardView(props: Parameters<typeof DashboardView>[0]) {
  const t = useT();
  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden">
      {/* Admin scope banner */}
      <div
        className="flex items-center gap-3 border-b px-6 py-2.5 lg:px-8"
        style={{ background: "#EEEBFF", borderColor: "var(--welcome-border-light)" }}
        role="note"
      >
        <ShieldCheck className="size-4 shrink-0" style={{ color: "var(--welcome-brand)" }} aria-hidden />
        <p className="text-[14px] font-semibold" style={{ color: "var(--welcome-brand)" }}>
          {t("dash.adminScope")}
        </p>
      </div>
      <div className="min-h-0 flex-1">
        <DashboardView
          {...props}
          userName={`${props.userName} · ${t("dash.roleAdmin")}`}
        />
      </div>
    </div>
  );
}
