import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { getBranchContext } from "@/server/services/branches";
import { getBranchCatalogue } from "@/server/services/catalogue";
import { listAvailableBarbers } from "@/server/services/pos";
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
  const [barbers, services] = await Promise.all([
    listAvailableBarbers(selected.id),
    getBranchCatalogue(selected.id),
  ]);
  return (
    <PosForm
      key={selected.id}
      nextId={randomUUID()}
      branch={selected}
      barbers={barbers}
      services={services}
    />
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
