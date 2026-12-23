import Link from "next/link";
import { ArrowLeft, ChartNoAxesCombined } from "lucide-react";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { getBarberProfiles } from "@/server/services/barbers";
import { getBranchContext } from "@/server/services/branches";
import type { ReportFilters } from "@/server/services/reports";
import { BarberProfile } from "../barbers/barber-profile";
import { DashboardSales } from "./sales-report";

type Props = { searchParams: Promise<ReportFilters> };

async function OwnProfile() {
  const [profile] = await getBarberProfiles(true);
  return profile ? <BarberProfile profile={profile} /> : null;
}

async function DashboardContent({ searchParams }: Props) {
  const { role, selected, owner } = await getBranchContext();
  const filters = await searchParams;
  const detailed = owner && filters.view === "performance";
  const params = new URLSearchParams();
  if (!detailed) params.set("view", "performance");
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
        title={detailed ? "Business performance" : owner ? "Super Admin dashboard" : "Dashboard"}
        actions={
          owner && (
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
          )
        }
      />
      <Suspense
        fallback={
          <p role="status" className="text-muted-foreground text-sm">
            {detailed ? "Loading performance…" : "Loading sales…"}
          </p>
        }
      >
        <DashboardSales searchParams={searchParams} />
      </Suspense>

      {!owner && (
        <div className="max-w-2xl space-y-4">
          {role === "BARBER" || role === "MANAGER" ? (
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
