import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { listWorkers } from "@/server/services/workers";
import { StaffDirectoryActions, WorkerActions } from "./worker-actions";
import { WorkerAvatar } from "./worker-avatar";
import { formatWorkerId } from "./worker-id";
import { isWorkerRole, workerRoleLabels } from "./worker-roles";

async function WorkerDirectory({ searchParams }: PageProps<"/workers">) {
  const { role, status } = await searchParams;
  const pending = status === "pending";
  const filter = role === "MANAGER" || role === "CASHIER" ? role : undefined;
  const workers = await listWorkers(filter, pending);

  return (
    <div className="space-y-6">
      <PageHeader title="Staff" actions={<StaffDirectoryActions role={filter} />} />
      {pending && (
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-semibold">Pending activations</h2>
          <Link href="/workers" className="text-primary text-sm underline underline-offset-4">
            Show all staff
          </Link>
        </div>
      )}
      {workers.length ? (
        <div className="bg-card border-border rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Name</TableHead>
                <TableHead scope="col">Staff ID</TableHead>
                <TableHead scope="col">Role</TableHead>
                <TableHead scope="col" className="text-right">
                  Quick actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {workers.map(
                ({
                  id,
                  fullName,
                  workerInitials,
                  workerNumber,
                  role,
                  managerBarber,
                  pictureUrl,
                }) => (
                  <TableRow key={id}>
                    <TableHead scope="row">
                      <div className="flex items-center gap-3">
                        <WorkerAvatar src={pictureUrl} />
                        <Link
                          href={`/workers/${id}`}
                          className="text-primary underline-offset-4 hover:underline focus-visible:underline"
                        >
                          {fullName}
                        </Link>
                      </div>
                    </TableHead>
                    <TableCell className="tabular-nums">
                      {formatWorkerId(workerInitials, workerNumber)}
                    </TableCell>
                    <TableCell>
                      {isWorkerRole(role) ? workerRoleLabels[role] : "—"}
                      {role === "MANAGER" && managerBarber && " · Barber"}
                    </TableCell>
                    <TableCell>
                      <WorkerActions id={id} name={fullName} />
                    </TableCell>
                  </TableRow>
                ),
              )}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p role="status" className="text-muted-foreground text-sm">
          {pending
            ? "No pending activations."
            : filter === "MANAGER"
              ? "No branch managers to show."
              : filter === "CASHIER"
                ? "No cashiers to show."
                : "No staff enrolled yet."}
        </p>
      )}
    </div>
  );
}

export default function WorkersPage(props: PageProps<"/workers">) {
  return (
    <Suspense fallback={<p className="text-muted-foreground p-6 text-sm">Loading staff…</p>}>
      <WorkerDirectory {...props} />
    </Suspense>
  );
}
