import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { listBranches } from "@/server/services/branches";
import { getWorker } from "@/server/services/workers";
import { WorkerAvatar } from "../worker-avatar";
import { WorkerAccessCode } from "../worker-access-code";
import { formatWorkerId } from "../worker-id";
import { PeriodEarnings } from "../period-earnings";
import { payLabel, decimalText } from "../compensation";
import { isWorkerRole, workerRoleLabels } from "../worker-roles";

async function WorkerDetails({ params, searchParams }: PageProps<"/workers/[workerId]">) {
  const [{ workerId }, { enrolled, photo }] = await Promise.all([params, searchParams]);
  const [worker, branches] = await Promise.all([getWorker(workerId), listBranches()]);
  if (!worker) notFound();

  const assignedBranches = branches.filter(({ id }) => worker.branchIds.includes(id));
  const workerIdLabel = formatWorkerId(worker.workerInitials, worker.workerNumber);
  const photoUploaded = photo === "uploaded" && Boolean(worker.pictureUrl);
  return (
    <div className="max-w-2xl space-y-6">
      {(enrolled === "1" || photoUploaded) && (
        <div
          className="bg-status-success-bg text-status-success-fg flex items-start gap-3 rounded-lg p-4"
          role="status"
        >
          <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-medium">
              {enrolled === "1" ? "Staff member enrolled" : "Profile photo updated"}
            </p>
            {enrolled === "1" && (
              <p className="text-sm">
                Staff ID {workerIdLabel}. Generate an activation code below so they can set a
                password.
              </p>
            )}
            {photoUploaded && <p className="text-sm">Photo uploaded and saved.</p>}
          </div>
        </div>
      )}
      <div className="flex items-center gap-4">
        <WorkerAvatar src={worker.pictureUrl} size={64} />
        <PageHeader title={worker.fullName} />
      </div>
      <dl className="bg-card border-border grid gap-4 rounded-lg border p-5 text-sm sm:grid-cols-2 sm:p-6">
        <div>
          <dt className="text-muted-foreground">Staff ID</dt>
          <dd className="font-medium tabular-nums">{workerIdLabel}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Phone number</dt>
          <dd className="font-medium">{worker.phoneNumber}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Role</dt>
          <dd className="font-medium">
            {isWorkerRole(worker.role) ? workerRoleLabels[worker.role] : "—"}
            {worker.role === "MANAGER" && worker.managerBarber && " · Barber"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Account status</dt>
          <dd className="font-medium capitalize">
            {worker.status === "PENDING" ? "Awaiting sign-in setup" : worker.status.toLowerCase()}
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-muted-foreground">Compensation</dt>
          {worker.compensation.current ? (
            <dd className="font-medium">
              {payLabel(worker.compensation.current)} · From{" "}
              {worker.compensation.current.effectiveDate} ·{" "}
              {decimalText(worker.compensation.current.recoveryBps)}% maximum recovery
            </dd>
          ) : null}
          {worker.compensation.scheduled ? (
            <dd>
              Scheduled for {worker.compensation.scheduled.effectiveDate} ·{" "}
              {payLabel(worker.compensation.scheduled)}
            </dd>
          ) : null}
          {worker.status === "INACTIVE" ? (
            <dd>Inactive</dd>
          ) : !worker.compensation.current && !worker.compensation.scheduled ? (
            <dd>
              <Link
                className="text-primary underline"
                href={"/workers/" + worker.id + "/edit#compensation"}
              >
                Setup required
              </Link>
            </dd>
          ) : null}
        </div>
        <div>
          <dt className="text-muted-foreground">Guarantor name</dt>
          <dd className="font-medium wrap-anywhere">{worker.guarantorName ?? "Not provided"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Guarantor phone number</dt>
          <dd className="font-medium wrap-anywhere">
            {worker.guarantorPhoneNumber ?? "Not provided"}
          </dd>
        </div>
        {worker.bank && worker.bank !== "unavailable" ? (
          <>
            <div>
              <dt className="text-muted-foreground">Bank name</dt>
              <dd className="font-medium wrap-anywhere">{worker.bank.bankName}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Bank branch</dt>
              <dd className="font-medium wrap-anywhere">
                {worker.bank.bankBranch ?? "Not provided"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Account holder</dt>
              <dd className="font-medium wrap-anywhere">{worker.bank.accountHolder}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Account number</dt>
              <dd className="font-medium tabular-nums">
                <span aria-hidden="true">•••• </span>
                <span className="sr-only">Ending in </span>
                {worker.bank.lastFour}
              </dd>
            </div>
          </>
        ) : (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Bank details</dt>
            <dd className="font-medium">
              {worker.bank === "unavailable" ? "Temporarily unavailable" : "Not provided"}
            </dd>
          </div>
        )}
        <div className="sm:col-span-2">
          <dt className="text-muted-foreground">Branch assignments</dt>
          <dd className="font-medium">
            {assignedBranches.length ? (
              <ul>
                {assignedBranches.map(({ id, name, code, status }) => (
                  <li key={id}>
                    {name} ({code}){status === "INACTIVE" ? " · Inactive" : ""}
                  </li>
                ))}
              </ul>
            ) : (
              "No current branch assignments"
            )}
          </dd>
        </div>
      </dl>
      <Suspense fallback={null}>
        <PeriodEarnings workerId={worker.id} />
      </Suspense>
      <Button variant="outline" asChild className="min-h-11">
        <Link href={"/payroll?view=periods&worker=" + worker.id}>View payroll history</Link>
      </Button>
      <Button variant="outline" asChild className="min-h-11">
        <Link href={"/payroll?view=payments&worker=" + worker.id}>View payments</Link>
      </Button>
      {worker.status === "ACTIVE" && (
        <Button asChild variant="outline" className="min-h-11">
          <Link href={"/deductions?new=1&worker=" + workerId}>Add deduction</Link>
        </Button>
      )}
      {(worker.status === "PENDING" || worker.status === "ACTIVE") && (
        <WorkerAccessCode
          workerId={workerId}
          workerLabel={workerIdLabel}
          hasPassword={worker.status === "ACTIVE"}
        />
      )}
      {enrolled === "1" && (
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="outline">
            <Link href="/workers">View staff</Link>
          </Button>
          <Button asChild>
            <Link href="/workers/new">Enroll another staff member</Link>
          </Button>
        </div>
      )}
    </div>
  );
}

export default function WorkerPage(props: PageProps<"/workers/[workerId]">) {
  return (
    <Suspense
      fallback={<p className="text-muted-foreground p-6 text-sm">Loading staff profile…</p>}
    >
      <WorkerDetails {...props} />
    </Suspense>
  );
}
