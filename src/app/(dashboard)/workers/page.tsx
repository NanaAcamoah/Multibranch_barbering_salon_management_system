import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { listWorkers } from "@/server/services/workers";
import { WorkerActions } from "./worker-actions";
import { WorkerAvatar } from "./worker-avatar";
import { formatWorkerId } from "./worker-id";
import { isWorkerRole, workerRoleLabels } from "./worker-roles";

async function WorkerDirectory() {
  const workers = await listWorkers();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff"
        actions={
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link href="/barbers">Barbers only</Link>
            </Button>
            <Button asChild>
              <Link href="/workers/new">Enroll staff</Link>
            </Button>
          </div>
        }
      />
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
        <p className="text-muted-foreground text-sm">No staff enrolled yet.</p>
      )}
    </div>
  );
}

export default function WorkersPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground p-6 text-sm">Loading staff…</p>}>
      <WorkerDirectory />
    </Suspense>
  );
}
