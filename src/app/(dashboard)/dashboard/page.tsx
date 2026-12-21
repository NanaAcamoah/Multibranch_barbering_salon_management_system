import Link from "next/link";
import { Suspense } from "react";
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
