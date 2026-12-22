import { Suspense } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireActiveUser } from "@/server/auth/require-active-user";
import {
  attendanceRadiusMeters,
  staffStartTime,
  getAttendancePage,
  latenessRatePesewas,
} from "@/server/services/attendance";
import { money } from "../transactions/transaction-display";
import {
  ClockForm,
  CorrectionForm,
  DepartureCorrection,
  ReviewCorrection,
} from "./attendance-forms";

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
  hour12: true,
});
const arrivalDate = new Intl.DateTimeFormat("en-GH", {
  timeZone: "Africa/Accra",
  dateStyle: "medium",
});

type SearchParams = Promise<{ day?: string | string[] }>;
type Entry = Awaited<ReturnType<typeof getAttendancePage>>["own"][number];

function pendingDeparture(entry: Entry) {
  return entry.requestedDepartureAt !== null && entry.departureReviewedAt === null;
}

function canClockOut(entry: Entry) {
  return (
    (entry.status === "CLOCKED_IN" || entry.status === "APPROVED") &&
    !entry.departedAt &&
    !pendingDeparture(entry)
  );
}

function AttendanceTimes({ entry, today }: { entry: Entry; today: string }) {
  const arrival = arrivalTime.format(entry.arrivedAt);
  if (entry.status === "PENDING" || entry.status === "REJECTED") {
    return (
      <p>
        Check-in at {arrival} · {statusLabels[entry.status]}
      </p>
    );
  }
  const minutes = entry.departedAt
    ? Math.floor((entry.departedAt.getTime() - entry.arrivedAt.getTime()) / 60_000)
    : null;
  return (
    <>
      <p>
        Clocked in at {arrival}
        {entry.status === "APPROVED" && " · Correction approved"}
      </p>
      {entry.deduction?.voidedAt ? (
        <p className="text-muted-foreground">
          Late arrival · Original deduction voided.{" "}
          <Link className="underline" href={`/deductions?from=${entry.day}&to=${entry.day}`}>
            View deductions
          </Link>
        </p>
      ) : entry.deduction?.startTime && entry.deduction.ratePesewas !== null ? (
        <p className="text-negative tabular-nums">
          Late arrival · Shift starts at{" "}
          {arrivalTime.format(entry.deduction.startTime).toLowerCase()} ·{" "}
          {entry.deduction.minutesLate} min × {money(entry.deduction.ratePesewas)} ·{" "}
          <strong>−{money(entry.deduction.amountPesewas)}</strong>
        </p>
      ) : null}
      {entry.departedAt && minutes !== null ? (
        <p>
          Clocked out at {arrivalTime.format(entry.departedAt)} · {Math.floor(minutes / 60)}h{" "}
          {minutes % 60}m worked
        </p>
      ) : (
        <p className="text-muted-foreground">
          {entry.requestedDepartureAt
            ? `Clock-out at ${arrivalTime.format(entry.requestedDepartureAt)} · ${pendingDeparture(entry) ? "Awaiting review" : "Correction rejected"}`
            : entry.day === today
              ? "In progress"
              : "No clock-out recorded"}
        </p>
      )}
    </>
  );
}

async function AttendanceContent({ searchParams }: { searchParams: SearchParams }) {
  const [{ day: filter }, account] = await Promise.all([searchParams, requireActiveUser()]);
  const { today, day, rows, own, assignments, canReview, isOwner } = await getAttendancePage(
    typeof filter === "string" ? filter : undefined,
  );
  const shiftStart = arrivalTime.format(new Date(`${today}T${staffStartTime}:00Z`)).toLowerCase();
  const todayEntry = own.find((entry) => entry.day === today && entry.status !== "REJECTED");
  const dailyArrivals = rows.filter(
    (entry) => entry.day === day && (entry.status === "CLOCKED_IN" || entry.status === "APPROVED"),
  );
  const requests = rows.filter((entry) => entry.status === "PENDING" || pendingDeparture(entry));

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
              Today’s attendance
            </h2>
            <p className="text-muted-foreground text-sm">
              Your shift starts at {shiftStart}. Each full minute late automatically adds a{" "}
              {money(latenessRatePesewas)} deduction.
            </p>
            {todayEntry ? (
              <>
                <div role="status" className="space-y-1 text-sm">
                  <p className="font-medium">{todayEntry.branch}</p>
                  <AttendanceTimes entry={todayEntry} today={today} />
                </div>
                {canClockOut(todayEntry) && (
                  <>
                    <ClockForm
                      key={todayEntry.id}
                      attendanceRadiusMeters={attendanceRadiusMeters}
                      arrival={{ id: todayEntry.id, branch: todayEntry.branch }}
                    />
                    <DepartureCorrection
                      id={todayEntry.id}
                      date={arrivalDate.format(todayEntry.arrivedAt)}
                      branch={todayEntry.branch}
                    />
                  </>
                )}
              </>
            ) : (
              <ClockForm key="clock-in" attendanceRadiusMeters={attendanceRadiusMeters} />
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
                    <p className="font-medium">
                      {arrivalDate.format(entry.arrivedAt)} · {entry.branch}
                    </p>
                    <AttendanceTimes entry={entry} today={today} />
                    {entry.day !== today && canClockOut(entry) && (
                      <DepartureCorrection
                        id={entry.id}
                        date={arrivalDate.format(entry.arrivedAt)}
                        branch={entry.branch}
                      />
                    )}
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
              Daily attendance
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
                Show attendance
              </Button>
            </form>
            {dailyArrivals.length ? (
              <ul className="divide-border divide-y">
                {dailyArrivals.map((entry) => (
                  <li key={entry.id} className="space-y-1 py-3 text-sm">
                    <p className="font-medium">
                      {entry.worker} · {entry.branch}
                    </p>
                    <AttendanceTimes entry={entry} today={today} />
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
                  <li key={entry.departureRequestId ?? entry.id} className="space-y-2 py-3 text-sm">
                    <p className="font-medium">{entry.worker}</p>
                    <p>
                      {entry.branch} · {arrivalDate.format(entry.arrivedAt)}
                    </p>
                    <p>
                      {entry.requestedDepartureAt
                        ? `Clocked in at ${arrivalTime.format(entry.arrivedAt)} · Requested clock-out at ${arrivalTime.format(entry.requestedDepartureAt)}`
                        : `Requested check-in at ${arrivalTime.format(entry.arrivedAt)}`}
                    </p>
                    <p className="text-muted-foreground wrap-break-word whitespace-pre-wrap">
                      {entry.requestedDepartureAt ? entry.departureReason : entry.reason}
                    </p>
                    {entry.userId !== account.id && (
                      <ReviewCorrection
                        id={entry.id}
                        departureRequestId={entry.departureRequestId ?? undefined}
                      />
                    )}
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
