import { Building2, CircleCheck, CirclePause } from "lucide-react";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { listBranches } from "@/server/services/branches";

const formatCount = new Intl.NumberFormat("en-GH");

async function BranchSummary() {
  const branches = await listBranches();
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

async function DashboardContent() {
  const { role } = await requireActiveUser();
  const owner = role === "SUPER_ADMIN";

  return (
    <div className="space-y-8">
      <PageHeader title={owner ? "Super Admin dashboard" : "Dashboard"} />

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
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted-foreground p-6 text-sm">
          Loading dashboard…
        </p>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
