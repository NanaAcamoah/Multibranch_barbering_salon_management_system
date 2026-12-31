import { randomUUID } from "node:crypto";
import { Scissors, Users } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { Card, CardContent } from "@/components/ui/card";
import { getBranchContext } from "@/server/services/branches";
import { getBranchCatalogue } from "@/server/services/catalogue";
import { listAvailableBarbers } from "@/server/services/pos";
import { getPosTotals } from "@/server/services/reports";
import { formatPesewas } from "../dashboard/sales-report";
import { PosForm } from "./pos-form";

async function PointOfSale() {
  const { selected, role, options } = await getBranchContext();
  if (role === "BARBER") redirect("/dashboard");
  if (selected?.status !== "ACTIVE") {
    return (
      <p className="text-muted-foreground text-sm">
        {options.some((branch) => branch.status === "ACTIVE")
          ? "Choose an active branch above to record a sale."
          : "No active branch is available for your account."}
      </p>
    );
  }
  const [barbers, services, totals] = await Promise.all([
    listAvailableBarbers(selected.id),
    getBranchCatalogue(selected.id),
    getPosTotals(selected.id),
  ]);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-live="polite">
        <StatCard
          label="Customers today"
          value={totals.customers.toLocaleString("en-GH")}
          icon={<Users className="size-5" />}
        />
        <StatCard
          label="Services today"
          value={totals.services.toLocaleString("en-GH")}
          icon={<Scissors className="size-5" />}
        />
        <Card className="border-border min-w-0 justify-center border ring-0 sm:col-span-2">
          <CardContent>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 tabular-nums">
              <dl className="min-w-0 space-y-2">
                <dt className="text-muted-foreground">Sales today</dt>
                <dd className="text-3xl font-semibold tracking-tight wrap-anywhere">
                  {formatPesewas(totals.revenue)}
                </dd>
              </dl>
              <dl className="max-w-max min-w-0 flex-1 basis-56 space-y-1">
                <div className="flex flex-wrap justify-between gap-x-3">
                  <dt className="text-muted-foreground">Cash</dt>
                  <dd className="font-medium wrap-anywhere">{formatPesewas(totals.cash)}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-x-3">
                  <dt className="text-muted-foreground">Mobile Money</dt>
                  <dd className="font-medium wrap-anywhere">{formatPesewas(totals.mobileMoney)}</dd>
                </div>
                {totals.unrecorded > BigInt(0) && (
                  <div className="flex flex-wrap justify-between gap-x-3">
                    <dt className="text-muted-foreground">Not recorded</dt>
                    <dd className="font-medium wrap-anywhere">
                      {formatPesewas(totals.unrecorded)}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </CardContent>
        </Card>
      </div>
      <PosForm
        key={selected.id}
        nextId={randomUUID()}
        branch={selected}
        barbers={barbers}
        services={services}
      />
    </>
  );
}

export default function PosPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Point of sale" />
      <Suspense
        fallback={
          <p role="status" className="text-muted-foreground text-sm">
            Loading barbers and services…
          </p>
        }
      >
        <PointOfSale />
      </Suspense>
    </div>
  );
}
