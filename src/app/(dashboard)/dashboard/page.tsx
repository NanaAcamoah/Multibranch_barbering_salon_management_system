import { Building2, CircleCheck, CirclePause } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { getBarberProfiles } from "@/server/services/barbers";
import { getBranchContext } from "@/server/services/branches";
import type { ReportFilters } from "@/server/services/reports";
import { BarberProfile } from "../barbers/barber-profile";
import { DashboardSales } from "./sales-report";

const formatCount = new Intl.NumberFormat("en-GH");

async function BranchSummary() {
  const { options, selected } = await getBranchContext();
  const branches = selected ? [selected] : options;
  const active = branches.filter((branch) => branch.status === "ACTIVE").length;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <StatCard
        label="Total branches"
        value={formatCount.format(branches.length)}
        icon={<Building2 className="size-5" />}
      />
      <StatCard
        label="Active branches"
        value={formatCount.format(active)}
        icon={<CircleCheck className="size-5" />}
      />
      <StatCard
        label="Inactive branches"
        value={formatCount.format(branches.length - active)}
        icon={<CirclePause className="size-5" />}
      />
    </div>
  );
}

type Props = { searchParams: Promise<ReportFilters> };

async function OwnProfile() {
  const [profile] = await getBarberProfiles(true);
  return profile ? <BarberProfile profile={profile} /> : null;
}

async function DashboardContent({ searchParams }: Props) {
  const { role, selected, owner } = await getBranchContext();

  return (
    <div className="space-y-8">
      <PageHeader title={owner ? "Super Admin dashboard" : "Dashboard"} />
      <Suspense
        fallback={
          <p role="status" className="text-muted-foreground text-sm">
            Loading sales…
          </p>
        }
      >
        <DashboardSales searchParams={searchParams} />
      </Suspense>

      {owner ? (
        <section className="space-y-4" aria-labelledby="branch-summary-heading">
          <h2 id="branch-summary-heading" className="text-lg font-semibold text-balance">
            Branch overview
          </h2>
          <Suspense
            fallback={
              <p role="status" className="text-muted-foreground text-sm">
                Loading branch totals…
              </p>
            }
          >
            <BranchSummary />
          </Suspense>
        </section>
      ) : (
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
