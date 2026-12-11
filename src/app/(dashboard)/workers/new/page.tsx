import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { listBranches } from "@/server/services/branches";
import { WorkerForm } from "../worker-form";

async function NewWorkerContent() {
  const branches = await listBranches();
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Enroll worker" />
      <WorkerForm
        id={randomUUID()}
        branches={branches.filter(({ status }) => status === "ACTIVE")}
      />
    </div>
  );
}

export default function NewWorkerPage() {
  return (
    <Suspense
      fallback={<p className="text-muted-foreground p-6 text-sm">Loading enrollment form…</p>}
    >
      <NewWorkerContent />
    </Suspense>
  );
}
