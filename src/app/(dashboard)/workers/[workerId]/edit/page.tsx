import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { listBranches } from "@/server/services/branches";
import { getWorker } from "@/server/services/workers";
import { getPayrollSettings } from "@/server/services/payroll";
import { WorkerBranchesForm, WorkerForm } from "../../worker-form";
import { isWorkerRole } from "../../worker-roles";

async function EditWorkerContent({ params }: PageProps<"/workers/[workerId]/edit">) {
  const { workerId } = await params;
  const [worker, branches, payroll] = await Promise.all([
    getWorker(workerId),
    listBranches(),
    getPayrollSettings(),
  ]);
  if (!worker || !isWorkerRole(worker.role)) notFound();

  const currentIds = [...worker.branchIds].sort();
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Edit staff member" />
      <WorkerForm
        key={
          worker.compensation.scheduled?.version ?? worker.compensation.current?.version ?? "new"
        }
        payroll={{
          ...payroll,
          saved: worker.compensation.scheduled ?? worker.compensation.current,
        }}
        branches={branches.filter((b) => currentIds.includes(b.id))}
        id={worker.id}
        initial={{
          fullName: worker.fullName,
          employmentStartDate: worker.employmentStartDate,
          phoneNumber: worker.phoneNumber,
          guarantorName: worker.guarantorName,
          guarantorPhoneNumber: worker.guarantorPhoneNumber,
          bank:
            worker.bank && worker.bank !== "unavailable"
              ? {
                  bankName: worker.bank.bankName,
                  lastFour: worker.bank.lastFour,
                  version: worker.bank.version,
                }
              : worker.bank,
          role: worker.role,
          managerBarber: worker.managerBarber,
          pictureUrl: worker.pictureUrl,
        }}
      />
      <WorkerBranchesForm
        key={currentIds.join(",")}
        id={worker.id}
        branches={branches.filter(
          ({ id, status }) => status === "ACTIVE" || currentIds.includes(id),
        )}
        initialIds={currentIds}
      />
    </div>
  );
}

export default function EditWorkerPage(props: PageProps<"/workers/[workerId]/edit">) {
  return (
    <Suspense
      fallback={<p className="text-muted-foreground p-6 text-sm">Loading staff profile…</p>}
    >
      <EditWorkerContent {...props} />
    </Suspense>
  );
}
