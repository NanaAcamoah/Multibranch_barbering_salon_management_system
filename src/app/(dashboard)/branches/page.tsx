import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { branchPinLabel, listBranches } from "@/server/services/branches";
import { BranchStatusAction } from "./branch-status-action";
import { BranchSwitcher } from "./branch-switcher";

type BranchSearchParams = Promise<{ branch?: string | string[] }>;

async function BranchDirectory({ searchParams }: { searchParams: BranchSearchParams }) {
  const [branches, { branch }] = await Promise.all([listBranches(), searchParams]);
  const selected = branches.find(({ id }) => id === branch);
  const visibleBranches = selected ? [selected] : branches;
  const hasPinnedAddress = visibleBranches.some(
    (branch) => branch.attendanceLatitude !== null && branch.location !== branchPinLabel,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branches"
        actions={
          <Button asChild>
            <Link href="/branches/new">Add branch</Link>
          </Button>
        }
      />
      {branches.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No branches yet. Add your first branch to get started.
        </p>
      ) : (
        <BranchSwitcher branches={branches} selectedId={selected?.id}>
          <div className="bg-card border-border rounded-lg border">
            <Table className="sm:table-fixed [&_tr>*]:px-3 sm:[&_tr>*]:px-5">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Branch</TableHead>
                  <TableHead scope="col">Code</TableHead>
                  <TableHead scope="col">Location</TableHead>
                  <TableHead scope="col">Status</TableHead>
                  <TableHead scope="col" className="w-14 sm:w-20">
                    <span className="sr-only">Quick actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleBranches.map(
                  ({
                    id,
                    name,
                    code,
                    location,
                    status,
                    attendanceLatitude,
                    attendanceLongitude,
                  }) => (
                    <TableRow key={id}>
                      <TableHead scope="row" className="wrap-anywhere whitespace-normal">
                        {name}
                      </TableHead>
                      <TableCell className="wrap-anywhere whitespace-normal">{code}</TableCell>
                      <TableCell className="wrap-anywhere whitespace-normal">
                        {attendanceLatitude !== null && attendanceLongitude !== null ? (
                          <a
                            className="underline"
                            href={`https://www.openstreetmap.org/?mlat=${attendanceLatitude}&mlon=${attendanceLongitude}#map=19/${attendanceLatitude}/${attendanceLongitude}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {location}
                            <span className="sr-only"> (opens the shop pin in a new tab)</span>
                          </a>
                        ) : (
                          location
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="secondary"
                          className={
                            status === "ACTIVE"
                              ? "bg-status-success-bg text-status-success-fg"
                              : "bg-status-neutral-bg text-status-neutral-fg"
                          }
                        >
                          {status === "ACTIVE" ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right whitespace-normal">
                        <BranchStatusAction
                          key={status}
                          branchId={id}
                          branchName={name}
                          active={status === "ACTIVE"}
                          showMenu
                        />
                      </TableCell>
                    </TableRow>
                  ),
                )}
              </TableBody>
            </Table>
          </div>
          {hasPinnedAddress && (
            <p className="text-muted-foreground text-xs">
              Address lookup powered by{" "}
              <a className="underline" href="https://www.geoapify.com/">
                Geoapify
              </a>
              {" · "}
              <a className="underline" href="https://www.openstreetmap.org/copyright">
                © OpenStreetMap contributors
              </a>
            </p>
          )}
        </BranchSwitcher>
      )}
    </div>
  );
}

export default function BranchesPage({ searchParams }: { searchParams: BranchSearchParams }) {
  return (
    <Suspense fallback={<p className="text-muted-foreground p-6 text-sm">Loading branches…</p>}>
      <BranchDirectory searchParams={searchParams} />
    </Suspense>
  );
}
