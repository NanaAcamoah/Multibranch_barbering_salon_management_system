import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { attendanceMaxAccuracyMeters, getAttendancePage } from "@/server/services/attendance";
import { ClockInForm, CorrectionForm, ReviewCorrection } from "./attendance-forms";

const statusLabels = {
  CLOCKED_IN: "Clocked in",
  PENDING: "Awaiting review",
  APPROVED: "Correction approved",
  REJECTED: "Correction rejected",
};

const arrivalTime = new Intl.DateTimeFormat("en-GH", {
  timeZone: "Africa/Accra",
  hour: "numeric",
  minute: "2-digit",
});
const arrivalDate = new Intl.DateTimeFormat("en-GH", {
  timeZone: "Africa/Accra",
  dateStyle: "medium",
});

type SearchParams = Promise<{ day?: string | string[] }>;

async function AttendanceContent({ searchParams }: { searchParams: SearchParams }) {
  const [{ day: filter }, account] = await Promise.all([searchParams, requireActiveUser()]);
  const { today, day, rows, own, assignments, canReview, isOwner } = await getAttendancePage(
    typeof filter === "string" ? filter : undefined,
  );
  const todayEntry = own.find((entry) => entry.day === today && entry.status !== "REJECTED");
  const checkInBranches = assignments.filter((branch) => branch.active && branch.configured);
  const dailyArrivals = rows.filter(
    (entry) => entry.status === "CLOCKED_IN" || entry.status === "APPROVED",
  );
  const requests = rows.filter((entry) => entry.status === "PENDING");

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance" />
      {!isOwner && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section
            className="bg-card border-border space-y-4 rounded-lg border p-5"
            aria-labelledby="check-in-title"
          >
            <h2 id="check-in-title" className="font-semibold">
              Today’s arrival
            </h2>
            {todayEntry ? (
              <p role="status" className="text-sm">
                {statusLabels[todayEntry.status]} · {arrivalTime.format(todayEntry.arrivedAt)} ·{" "}
                {todayEntry.branch}
              </p>
            ) : checkInBranches.length ? (
              <ClockInForm
                options={checkInBranches}
                maxAccuracyMeters={attendanceMaxAccuracyMeters}
              />
            ) : (
              <p className="text-muted-foreground text-sm">
                Phone check-in is unavailable for your assigned branches.
              </p>
            )}
            {assignments.length > 0 && (
              <details className="border-border border-t pt-4">
                <summary className="w-fit cursor-pointer text-sm font-medium">
                  Request a missed check-in
                </summary>
                <CorrectionForm options={assignments} />
              </details>
            )}
          </section>
          <section
            className="bg-card border-border space-y-4 rounded-lg border p-5"
            aria-labelledby="attendance-history"
          >
            <h2 id="attendance-history" className="font-semibold">
              Recent attendance
            </h2>
            {own.length ? (
              <ul className="divide-border divide-y">
                {own.map((entry) => (
                  <li key={entry.id} className="space-y-1 py-3 text-sm">
                    <p>
                      {arrivalDate.format(entry.arrivedAt)} · {arrivalTime.format(entry.arrivedAt)}{" "}
                      · {entry.branch}
                    </p>
                    <p className="text-muted-foreground">{statusLabels[entry.status]}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">Your attendance will appear here.</p>
            )}
          </section>
        </div>
      )}
      {canReview && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section
            className="bg-card border-border space-y-4 rounded-lg border p-5"
            aria-labelledby="branch-attendance"
          >
            <h2 id="branch-attendance" className="font-semibold">
              Daily arrivals
            </h2>
            <form action="/attendance" className="flex flex-wrap items-end gap-3">
              <div className="grid gap-2">
                <Label htmlFor="attendance-day">Date (Ghana time)</Label>
                <Input
                  id="attendance-day"
                  name="day"
                  type="date"
                  defaultValue={day}
                  max={today}
                  required
                />
              </div>
              <Button type="submit" variant="outline">
                Show arrivals
              </Button>
            </form>
            {dailyArrivals.length ? (
              <ul className="divide-border divide-y">
                {dailyArrivals.map((entry) => (
                  <li key={entry.id} className="py-3 text-sm">
                    <p className="font-medium">{entry.worker}</p>
                    <p>
                      {entry.branch} · {arrivalTime.format(entry.arrivedAt)} ·{" "}
                      {statusLabels[entry.status]}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">No arrivals recorded for this date.</p>
            )}
          </section>
          <section
            className="bg-card border-border space-y-4 rounded-lg border p-5"
            aria-labelledby="attendance-requests"
          >
            <h2 id="attendance-requests" className="font-semibold">
              Pending corrections
            </h2>
            {requests.length ? (
              <ul className="divide-border divide-y">
                {requests.map((entry) => (
                  <li key={entry.id} className="space-y-2 py-3 text-sm">
                    <p className="font-medium">{entry.worker}</p>
                    <p>
                      {entry.branch} · {arrivalDate.format(entry.arrivedAt)} ·{" "}
                      {arrivalTime.format(entry.arrivedAt)}
                    </p>
                    <p className="text-muted-foreground wrap-break-word whitespace-pre-wrap">
                      {entry.reason}
                    </p>
                    {entry.userId !== account.id && <ReviewCorrection id={entry.id} />}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">No corrections waiting for review.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default function AttendancePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted-foreground text-sm">
          Loading attendance…
        </p>
      }
    >
      <AttendanceContent searchParams={searchParams} />
    </Suspense>
  );
}
