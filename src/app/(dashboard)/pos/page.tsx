import { randomUUID } from "node:crypto";
import { Banknote, Scissors, Users } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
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
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr]" aria-live="polite">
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
        <StatCard
          label="Sales today"
          value={formatPesewas(totals.revenue)}
          icon={<Banknote className="size-5" />}
        />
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
