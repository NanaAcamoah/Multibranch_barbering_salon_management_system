import { Suspense } from "react";
import { AppNavigationLink } from "@/components/layout/app-navigation-link";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { getPayrollSettings, getPayrollStaff } from "@/server/services/payroll";
import { PayrollForm } from "../workers/payroll-form";
import { savePayroll } from "./actions";
import { PayrollPeriods, type PayrollFilters } from "./periods";
import { Payments } from "./payments";
import { PayrollEntries } from "./entries";
import { ExportPayroll, PayslipView } from "./payslip";
import { requireSuperAdmin } from "@/server/auth/require-active-user";

type Props = { searchParams: Promise<PayrollFilters> };
async function PayrollContent({ searchParams }: Props) {
  const filters = await searchParams;
  const { view, saved } = filters;
  if (view === "exports" || typeof filters.slip === "string") await requireSuperAdmin();
  if (typeof filters.slip === "string") return <PayslipView id={filters.slip} />;
  const periodsView = view === "periods";
  const settingsView = view === "settings";
  const activeView =
    typeof view === "string" &&
    ["settings", "payments", "periods", "bonuses", "advances", "exports"].includes(view)
      ? view
      : "staff";
  return (
    <div className={periodsView ? "max-w-5xl space-y-6" : "max-w-3xl space-y-6"}>
      <PageHeader title="Payroll" />
      <nav aria-label="Payroll" className="flex flex-wrap gap-2">
        {Object.entries({
          staff: "Staff compensation",
          periods: "Payroll periods",
          payments: "Payments",
          bonuses: "Bonuses",
          advances: "Advances",
          exports: "Exports",
          settings: "Payroll settings",
        }).map(([key, label]) => {
          const active = key === activeView;
          return (
            <Button key={key} variant={active ? "default" : "outline"} className="min-h-11" asChild>
              <AppNavigationLink
                href={key === "staff" ? "/payroll" : "/payroll?view=" + key}
                aria-current={active ? "page" : undefined}
              >
                {label}
              </AppNavigationLink>
            </Button>
          );
        })}
      </nav>
      {view === "exports" ? (
        <ExportPayroll today={new Date().toISOString().slice(0, 10)} />
      ) : view === "bonuses" || view === "advances" ? (
        <PayrollEntries kind={view === "bonuses" ? "bonus" : "advance"} saved={saved} />
      ) : view === "payments" ? (
        <Payments filters={filters} />
      ) : periodsView ? (
        <PayrollPeriods filters={filters} />
      ) : (
        <Settings settingsView={settingsView} saved={saved} />
      )}
    </div>
  );
}
async function Settings({
  settingsView,
  saved,
}: {
  settingsView: boolean;
  saved: PayrollFilters["saved"];
}) {
  const [{ settings, today }, workers] = await Promise.all([
    getPayrollSettings(),
    settingsView ? undefined : getPayrollStaff(),
  ]);
  const missing = workers?.filter((w) => !w.version).length;
  return (
    <>
      {saved === (settingsView ? "defaults" : "rates") ? (
        <p
          role="status"
          className="bg-status-success-bg text-status-success-fg rounded-md p-3 text-sm"
        >
          {settingsView ? "Payroll defaults saved." : "Commission rates saved."}
        </p>
      ) : null}
      {missing ? (
        <p className="bg-status-warning-bg text-status-warning-fg rounded-md p-3 text-sm">
          Setup required for {missing} staff {missing === 1 ? "member" : "members"}. Sales can still
          be recorded.
        </p>
      ) : null}
      <PayrollForm
        key={
          settingsView
            ? "settings-" + settings.version
            : workers?.map((w) => w.version).join(",") + "-" + settings.version
        }
        workers={workers}
        settings={settings}
        today={today}
        saveAction={savePayroll.bind(null, settingsView ? "defaults" : "rates")}
      />
    </>
  );
}

export default function PayrollPage(props: Props) {
  return (
    <Suspense fallback={<p className="text-muted-foreground p-6 text-sm">Loading payroll…</p>}>
      <PayrollContent {...props} />
    </Suspense>
  );
}
