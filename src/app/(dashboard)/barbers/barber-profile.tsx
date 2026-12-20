import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { getBarberProfiles } from "@/server/services/barbers";
import { WorkerAvatar } from "../workers/worker-avatar";
import { formatWorkerId } from "../workers/worker-id";

const date = new Intl.DateTimeFormat("en-GH", { dateStyle: "medium", timeZone: "Africa/Accra" });

export function BarberProfile({
  profile,
  canEdit = false,
}: {
  profile: Awaited<ReturnType<typeof getBarberProfiles>>[number];
  canEdit?: boolean;
}) {
  const current = profile.assignments.filter((assignment) => !assignment.endedAt);
  return (
    <section className="bg-card border-border space-y-4 rounded-lg border p-5 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <WorkerAvatar src={profile.pictureUrl} size={64} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold wrap-anywhere">{profile.fullName}</h2>
          <p className="text-muted-foreground wrap-anywhere tabular-nums" translate="no">
            {formatWorkerId(profile.workerInitials, profile.workerNumber)}
          </p>
        </div>
        {canEdit && (
          <Button asChild variant="outline">
            <Link href={`/workers/${profile.id}/edit`} aria-label={`Edit ${profile.fullName}`}>
              Edit staff member
            </Link>
          </Button>
        )}
      </div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Phone number</dt>
          <dd className="wrap-anywhere">{profile.phoneNumber}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Account status</dt>
          <dd className="capitalize">
            {profile.status === "PENDING" ? "Awaiting activation" : profile.status.toLowerCase()}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Employment start date</dt>
          <dd>
            {profile.employmentStartDate
              ? date.format(new Date(profile.employmentStartDate))
              : "Not provided"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Current assignments</dt>
          <dd className="wrap-anywhere">
            {current
              .map(
                ({ name, code, status }) =>
                  `${name} (${code})${status === "INACTIVE" ? " · Inactive" : ""}`,
              )
              .join(", ") || "None"}
          </dd>
        </div>
      </dl>
      {profile.assignments.length > 0 && (
        <details className="border-border border-t pt-3">
          <summary className="cursor-pointer font-medium">Assignment history</summary>
          <ul className="mt-2 space-y-2">
            {profile.assignments.map(({ id, name, code, startedAt, endedAt }) => (
              <li className="wrap-anywhere" key={id}>
                {name} ({code}) · {date.format(startedAt)} –{" "}
                {endedAt ? date.format(endedAt) : "Present"}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
