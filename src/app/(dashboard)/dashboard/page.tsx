import Link from "next/link";
import { ArrowLeft, ChartNoAxesCombined, ShoppingCart, Users } from "lucide-react";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { getBarberProfiles } from "@/server/services/barbers";
import { getBranchContext } from "@/server/services/branches";
import { countMissingCompensation } from "@/server/services/payroll";
import type { ReportFilters } from "@/server/services/reports";
import { BarberProfile } from "../barbers/barber-profile";
import { PeriodEarnings } from "../workers/period-earnings";
import { DashboardPayroll } from "../payroll/periods";
import { DashboardSales } from "./sales-report";
import { WorkforceOverview, WorkforceReport } from "./workforce-report";

type Props = { searchParams: Promise<ReportFilters> };

async function CompensationNotice() {
  const missing = await countMissingCompensation();
  return missing ? (
    <p className="bg-status-warning-bg text-status-warning-fg rounded-lg p-4 text-sm">
      Compensation setup required for {missing} staff {missing === 1 ? "member" : "members"} across
      all branches.{" "}
      <Link href="/payroll" className="font-medium underline underline-offset-4">
        Open payroll
      </Link>
    </p>
  ) : null;
}

async function OwnProfile() {
  const [profile] = await getBarberProfiles(true);
  return profile ? <BarberProfile profile={profile} /> : null;
}

async function DashboardContent({ searchParams }: Props) {
  const [{ role, selected, owner }, { canViewPerformance }, filters] = await Promise.all([
    getBranchContext(),
    requireActiveUser(),
    searchParams,
  ]);
  const workforce = owner && filters.view === "workforce";
  const detailed = workforce || (owner && filters.view === "performance");
  const params = new URLSearchParams();
  if (owner && !detailed) params.set("view", "performance");
  if (typeof filters.period === "string" && filters.period !== "last-year") {
    params.set("period", filters.period);
    if (filters.period === "custom" && typeof filters.from === "string") {
      params.set("from", filters.from);
      params.set("to", typeof filters.to === "string" && filters.to ? filters.to : filters.from);
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title={
          workforce
            ? "Workforce performance"
            : detailed
              ? "Business performance"
              : owner
                ? "Super Admin dashboard"
                : "Dashboard"
        }
        actions={
          owner ? (
            <div className="flex flex-wrap gap-2">
              <Button
                asChild
                variant={detailed ? "outline" : "default"}
                className="min-h-11 sm:min-h-9"
              >
                <Link prefetch={false} href={params.size ? "/dashboard?" + params : "/dashboard"}>
                  {detailed ? (
                    <>
                      <ArrowLeft aria-hidden="true" />
                      Back to dashboard
                    </>
                  ) : (
                    <>
                      <ChartNoAxesCombined aria-hidden="true" />
                      Business performance
                    </>
                  )}
                </Link>
              </Button>
              {!detailed && (
                <Button asChild variant="outline" className="min-h-11 sm:min-h-9">
                  <Link
                    prefetch={false}
                    href={
                      "/dashboard?" +
                      new URLSearchParams({ ...Object.fromEntries(params), view: "workforce" })
                    }
                  >
                    <Users aria-hidden="true" />
                    Workforce performance
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {selected && role !== "BARBER" && (
                <Button asChild className="min-h-11 sm:min-h-9">
                  <Link href="/pos" prefetch={false}>
                    <ShoppingCart aria-hidden="true" />
                    Record sale
                  </Link>
                </Button>
              )}
              {canViewPerformance && (
                <Button asChild variant="outline" className="min-h-11 sm:min-h-9">
                  <Link
                    href={params.size ? "/performance?" + params : "/performance"}
                    prefetch={false}
                  >
                    <ChartNoAxesCombined aria-hidden="true" />
                    My performance
                  </Link>
                </Button>
              )}
            </div>
          )
        }
      />
      {owner && !detailed ? (
        <Suspense fallback={null}>
          <CompensationNotice />
        </Suspense>
      ) : null}
      <Suspense
        fallback={
          <p role="status" className="text-muted-foreground text-sm">
            {detailed ? "Loading performance…" : "Loading sales…"}
          </p>
        }
      >
        {workforce ? (
          <WorkforceReport filters={filters} />
        ) : (
          <DashboardSales searchParams={searchParams} />
        )}
      </Suspense>

      {owner && !detailed ? (
        <Suspense fallback={<p role="status">Loading business overview…</p>}>
          <WorkforceOverview />
        </Suspense>
      ) : null}
      {owner && !detailed && (
        <Suspense fallback={null}>
          <DashboardPayroll />
        </Suspense>
      )}
      {!owner && (
        <div className="max-w-2xl space-y-4">
          <Suspense fallback={null}>
            <PeriodEarnings />
          </Suspense>
          {canViewPerformance ? (
            <Suspense
              fallback={
                <p role="status" className="text-muted-foreground text-sm">
                  Loading profile…
                </p>
              }
            >
              <OwnProfile />
            </Suspense>
          ) : null}
          {!selected && (
            <p className="text-muted-foreground text-sm">
              Contact the Super Admin for a branch assignment. You can still clock in at any active
              shop.
            </p>
          )}
          <Link
            href="/attendance"
            className="text-primary text-sm font-medium underline underline-offset-4"
          >
            Open attendance
          </Link>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage({ searchParams }: Props) {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted-foreground p-6 text-sm">
          Loading dashboard…
        </p>
      }
    >
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}
