import { Suspense } from "react";
import Link from "next/link";
import { AppNavigationLink } from "@/components/layout/app-navigation-link";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireActiveUser } from "@/server/auth/require-active-user";
import {
  attendanceRadiusMeters,
  staffStartTime,
  getAttendancePage,
  timeOffPage,
  latenessRatePesewas,
} from "@/server/services/attendance";
import { money } from "../transactions/transaction-display";
import { ClockForm, CorrectionForm, ReviewCorrection, TimeOffForm } from "./attendance-forms";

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

type SearchParams = Promise<{
  day?: string | string[];
  view?: string | string[];
  edit?: string | string[];
  saved?: string | string[];
}>;

function AttendanceHeader({
  view,
  owner,
}: {
  view: "day" | "history" | "pending";
  owner: boolean;
}) {
  return (
    <>
      <PageHeader title="Attendance" />
      <nav className="flex flex-wrap gap-2" aria-label="Attendance views">
        {(["day", "history", "pending"] as const).map((tab) =>
          tab === "pending" && !owner ? null : (
            <Button
              asChild
              variant={view === tab ? "default" : "outline"}
              key={tab}
              className="min-h-11"
            >
              <Link
                aria-current={view === tab ? "page" : undefined}
                href={
                  tab === "day"
                    ? "/attendance"
                    : tab === "history"
                      ? "/attendance?view=leave"
                      : "/attendance?view=pending"
                }
              >
                {tab === "day"
                  ? "Attendance"
                  : tab === "history"
                    ? "Leave & Off Days"
                    : "Pending Requests"}
              </Link>
            </Button>
          ),
        )}
      </nav>
    </>
  );
}

async function LeaveContent({
  owner,
  pending,
  edit,
  saved,
}: {
  owner: boolean;
  pending: boolean;
  edit?: string | string[];
  saved: boolean;
}) {
  const view = pending ? "pending" : "history";
  const today = new Date().toISOString().slice(0, 10);
  const { rows, staff, ownBalance } = await timeOffPage(view, today);
  const back = pending ? "/attendance?view=pending" : "/attendance?view=leave";
  const canEdit = (row: (typeof rows)[number]) =>
    owner && row.kind === "LEAVE" && row.status !== "REJECTED" && row.end >= today;
  if (edit !== undefined) {
    const row = rows.find((r) => r.id === edit && canEdit(r));
    if (!row)
      return (
        <div className="space-y-4">
          <PageHeader title="Leave unavailable" />
          <p>This leave cannot be edited.</p>
          <Button asChild>
            <Link href={back}>Back to time off</Link>
          </Button>
        </div>
      );
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <PageHeader title="Edit leave" />
        <section className="bg-card border-border space-y-4 rounded-lg border p-5">
          <h2 className="font-semibold wrap-anywhere">{row.worker}</h2>
          <p className="text-muted-foreground text-sm">
            {row.status === "PENDING"
              ? "This request will stay pending until you approve it."
              : "This leave will stay approved."}{" "}
            Saving changes will notify the staff member.
            {row.start < today &&
              " This leave has started. You can change the end date and reason."}
          </p>
          <TimeOffForm
            key={row.version}
            owner={owner}
            today={today}
            back={back}
            original={{
              id: row.id,
              start: row.start,
              end: row.end,
              reason: row.reason,
              version: row.version,
            }}
          />
        </section>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <AttendanceHeader owner={owner} view={view} />
      {owner && saved && (
        <p role="status" className="text-sm">
          Leave updated. The staff member has been notified.
        </p>
      )}
      <div className={pending ? "max-w-3xl" : "grid items-start gap-6 lg:grid-cols-2"}>
        {!pending && (
          <section className="bg-card border-border space-y-4 rounded-lg border p-5">
            <h2 className="font-semibold">
              {owner ? "Record approved time off" : "Request time off"}
            </h2>
            <p className="text-muted-foreground text-sm">
              Leave includes weekends and skips approved off days. Fixed salaries continue. Off days
              earn no extra pay. Approved days require no clock-in and remove the worker from POS
              barber selection.
            </p>
            {owner && !staff.length ? (
              <p className="text-sm">No active staff.</p>
            ) : (
              <TimeOffForm owner={owner} today={today} staff={staff} ownBalance={ownBalance} />
            )}
          </section>
        )}
        <section className="bg-card border-border space-y-3 rounded-lg border p-5">
          <h2 className="font-semibold">{pending ? "Pending time off" : "Request history"}</h2>
          {rows.length ? (
            <ul className="divide-border divide-y">
              {rows.map((r) => (
                <li key={r.id} className="space-y-2 py-4 text-sm wrap-anywhere">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>
                      {owner ? r.worker + " · " : ""}
                      {r.kind === "LEAVE" ? "Leave" : "Off day"}
                    </strong>
                    <span
                      className={
                        "rounded-md px-2 py-1 text-xs font-medium " +
                        (r.status === "APPROVED"
                          ? "bg-status-success-bg text-status-success-fg"
                          : r.status === "REJECTED"
                            ? "bg-status-danger-bg text-status-danger-fg"
                            : "bg-status-warning-bg text-status-warning-fg")
                      }
                    >
                      {r.status === "APPROVED"
                        ? "Approved"
                        : r.status === "REJECTED"
                          ? "Rejected"
                          : "Pending"}
                    </span>
                  </div>
                  <p>
                    {arrivalDate.format(new Date(r.start))}
                    {r.start !== r.end ? " – " + arrivalDate.format(new Date(r.end)) : ""}
                  </p>
                  {r.balances.map(({ year, used, limit, remaining }) => (
                    <div
                      key={year}
                      className="bg-muted flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-3 py-2 tabular-nums"
                    >
                      <span>
                        {year} leave · {used} of {limit} days used
                      </span>
                      <strong>
                        {remaining} {remaining === 1 ? "day" : "days"} remaining
                      </strong>
                    </div>
                  ))}
                  <p className="text-muted-foreground whitespace-pre-wrap">{r.reason}</p>
                  {canEdit(r) && (
                    <Button asChild variant="outline" className="min-h-11">
                      <AppNavigationLink
                        href={back + "&edit=" + r.id}
                        aria-label={"Edit leave for " + r.worker + " starting " + r.start}
                      >
                        Edit leave
                      </AppNavigationLink>
                    </Button>
                  )}
                  {pending && (
                    <TimeOffForm
                      key={r.version}
                      requestId={r.id}
                      version={r.version}
                      owner={owner}
                      today={today}
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              {pending ? "No requests waiting for approval." : "No time off recorded yet."}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
type Entry = Awaited<ReturnType<typeof getAttendancePage>>["own"][number];

function AttendanceTimes({ entry, today }: { entry: Entry; today: string }) {
  const arrival = arrivalTime.format(entry.arrivedAt);
  if (entry.status === "PENDING" || entry.status === "REJECTED") {
    return (
      <p>
        Check-in at {arrival} · {statusLabels[entry.status]}
      </p>
    );
  }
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
      {entry.day < today && <p className="text-muted-foreground">Day complete</p>}
    </>
  );
}

async function AttendanceContent({ searchParams }: { searchParams: SearchParams }) {
  const [{ day: filter, view, edit, saved }, account] = await Promise.all([
    searchParams,
    requireActiveUser(),
  ]);
  const owner = account.role === "SUPER_ADMIN";
  if (view === "leave" || (view === "pending" && owner))
    return (
      <LeaveContent
        owner={owner}
        pending={view === "pending"}
        edit={edit}
        saved={saved === "edit"}
      />
    );
  const { today, day, rows, own, assignments, canReview, isOwner } = await getAttendancePage(
    typeof filter === "string" ? filter : undefined,
  );
  const shiftStart = arrivalTime.format(new Date(`${today}T${staffStartTime}:00Z`)).toLowerCase();
  const { rows: away } = await timeOffPage("day", owner ? day : today);
  const awayToday = away.find((r) => r.kind === "OFF") ?? away[0];
  const todayEntry = own.find((entry) => entry.day === today && entry.status !== "REJECTED");
  const dailyArrivals = rows.filter(
    (entry) => entry.day === day && (entry.status === "CLOCKED_IN" || entry.status === "APPROVED"),
  );
  const requests = rows.filter((entry) => entry.status === "PENDING");

  return (
    <div className="space-y-6">
      <AttendanceHeader view="day" owner={isOwner} />
      {!isOwner && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section
            className="bg-card border-border space-y-4 rounded-lg border p-5"
            aria-labelledby="check-in-title"
          >
            <h2 id="check-in-title" className="font-semibold">
              Today’s attendance
            </h2>
            {awayToday ? (
              <p role="status" className="bg-accent text-accent-foreground rounded-lg p-3 text-sm">
                {awayToday.kind === "OFF" ? "Off day" : "On leave"} · No clock-in or lateness
                deduction today.
              </p>
            ) : (
              <>
                <p className="text-muted-foreground text-sm">
                  Your shift starts at {shiftStart}. Each full minute late automatically adds a{" "}
                  {money(latenessRatePesewas)} deduction.
                </p>
                {todayEntry ? (
                  <div
                    role="status"
                    className="bg-accent text-accent-foreground space-y-1 rounded-lg p-3 text-sm"
                  >
                    <p className="font-medium">{todayEntry.branch}</p>
                    <AttendanceTimes entry={todayEntry} today={today} />
                    {todayEntry.status !== "PENDING" && (
                      <p>Attendance closes automatically at midnight Ghana time.</p>
                    )}
                  </div>
                ) : (
                  <ClockForm key={today} attendanceRadiusMeters={attendanceRadiusMeters} />
                )}
              </>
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
            {isOwner && away.length > 0 && (
              <ul className="bg-accent text-accent-foreground space-y-1 rounded-lg p-3 text-sm">
                {away
                  .filter(
                    (r) =>
                      r.kind === "OFF" ||
                      !away.some((o) => o.workerId === r.workerId && o.kind === "OFF"),
                  )
                  .map((r) => (
                    <li key={r.id}>
                      {r.worker} · {r.kind === "OFF" ? "Off day" : "On leave"}
                    </li>
                  ))}
              </ul>
            )}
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
                  <li key={entry.id} className="space-y-2 py-3 text-sm">
                    <p className="font-medium">{entry.worker}</p>
                    <p>
                      {entry.branch} · {arrivalDate.format(entry.arrivedAt)}
                    </p>
                    <p>Requested check-in at {arrivalTime.format(entry.arrivedAt)}</p>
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
