import "server-only";
import { createHash } from "node:crypto";
import { notifyChange } from "./realtime";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  lt,
  ne,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import {
  attendance,
  auditLogs,
  barberDeductions,
  payrollNotifications,
  compensationAgreements,
  payrollDefaults,
  haircutTransactions,
  timeOffRequests as absences,
  branchMemberships,
  branches,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { getBranchContext } from "./branches";
import {
  dailyLeavePay,
  decimalText,
  field,
  initialSettings,
  levelNames,
  unpaidLocumLeaveFrom,
  validDay,
  type LeaveRates,
} from "@/app/(dashboard)/workers/compensation";

const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
type TimeOff = typeof absences.$inferSelect;
type TimeRange = Pick<TimeOff, "kind" | "start" | "end">;
const annualLeaveLimit = 21;

function days(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
}

function leaveDays(start: string, end: string, off: TimeRange[]) {
  let count = days(start, end);
  for (const d of off)
    if (d.start <= end && d.end >= start)
      count -= days(d.start > start ? d.start : start, d.end < end ? d.end : end);
  return count;
}

// Leave ranges cannot overlap each other, but can span approved off days.
function leaveByYear(leave: TimeRange[], off: TimeRange[], firstYear = 1, lastYear = 9999) {
  const used: Record<number, number> = {};
  for (const { start, end } of leave) {
    const first = Math.max(firstYear, Number(start.slice(0, 4)));
    const last = Math.min(lastYear, Number(end.slice(0, 4)));
    for (let year = first; year <= last; year++) {
      const prefix = String(year).padStart(4, "0");
      const from = start.startsWith(prefix) ? start : prefix + "-01-01";
      const to = end.startsWith(prefix) ? end : prefix + "-12-31";
      const count = leaveDays(from, to, off);
      if (count) used[year] = (used[year] ?? 0) + count;
    }
  }
  return used;
}

function timeOffVersion(row: Pick<TimeOff, "id" | "status" | "start" | "end" | "reason">) {
  return createHash("sha256")
    .update(JSON.stringify([row.id, row.status, row.start, row.end, row.reason]))
    .digest("hex");
}

export async function timeOffPage(view: "history" | "pending" | "day", day: string) {
  const account = await requireActiveUser();
  const owner = account.role === "SUPER_ADMIN";
  const { db } = await import("@/db");
  const [rows, staff] = await Promise.all([
    db
      .select({
        id: absences.id,
        kind: absences.kind,
        start: absences.start,
        end: absences.end,
        status: absences.status,
        reason: absences.reason,
        worker: workerProfiles.fullName,
        workerId: absences.workerId,
      })
      .from(absences)
      .innerJoin(workerProfiles, eq(workerProfiles.userId, absences.workerId))
      .where(
        and(
          owner ? undefined : eq(absences.workerId, account.id),
          view === "day"
            ? and(eq(absences.status, "APPROVED"), lte(absences.start, day), gte(absences.end, day))
            : view === "pending"
              ? eq(absences.status, "PENDING")
              : undefined,
        ),
      )
      .orderBy(desc(absences.requestedAt)),
    owner && view === "history"
      ? db
          .select({
            id: users.id,
            name: workerProfiles.fullName,
            initials: workerProfiles.workerInitials,
            number: workerProfiles.workerNumber,
          })
          .from(workerProfiles)
          .innerJoin(users, eq(users.id, workerProfiles.userId))
          .where(eq(users.status, "ACTIVE"))
          .orderBy(asc(workerProfiles.fullName))
      : [],
  ]);
  const approved = new Map<string, TimeRange[]>();
  if (view === "history") {
    for (const row of rows) {
      if (row.status !== "APPROVED") continue;
      const ranges = approved.get(row.workerId) ?? [];
      ranges.push(row);
      approved.set(row.workerId, ranges);
    }
  }
  const usage = new Map<string, Record<number, number>>();
  for (const [workerId, ranges] of approved) {
    usage.set(
      workerId,
      leaveByYear(
        ranges.filter((r) => r.kind === "LEAVE"),
        ranges.filter((r) => r.kind === "OFF"),
      ),
    );
  }
  function balance(workerId: string) {
    return { limit: annualLeaveLimit, used: usage.get(workerId) ?? {} };
  }
  function historyBalances(row: (typeof rows)[number]) {
    if (view !== "history" || row.kind !== "LEAVE" || row.status !== "APPROVED") return [];
    const { limit, used } = balance(row.workerId);
    return Object.entries(used)
      .filter(([year]) => year >= row.start.slice(0, 4) && year <= row.end.slice(0, 4))
      .map(([year, count]) => ({
        year,
        used: count,
        limit,
        remaining: Math.max(0, limit - count),
      }));
  }
  return {
    rows: rows.map((row) => ({
      ...row,
      balances: historyBalances(row),
      version: owner && view !== "day" ? timeOffVersion(row) : "",
    })),
    staff: staff.map((worker) => ({ ...worker, balance: balance(worker.id) })),
    ownBalance: !owner && view === "history" ? balance(account.id) : undefined,
  };
}

async function leaveEstimate(
  tx: Transaction,
  workerId: string,
  request: TimeRange,
  rates: LeaveRates,
  off: TimeRange[],
) {
  const { start, end, kind } = request;
  const span = days(start, end);
  if (kind === "OFF")
    return (
      span +
      " off day" +
      (span === 1 ? "" : "s") +
      " · No leave pay or lateness deduction. Fixed salary continues."
    );
  const terms = await tx
    .select({
      level: compensationAgreements.level,
      locumLeave: compensationAgreements.locumLeave,
      salary: compensationAgreements.salaryPesewas,
      effective: compensationAgreements.effectiveAt,
    })
    .from(compensationAgreements)
    .where(
      and(
        eq(compensationAgreements.workerId, workerId),
        isNull(compensationAgreements.cancelledAt),
        isNull(compensationAgreements.endedAt),
        lt(compensationAgreements.effectiveAt, new Date(Date.parse(end) + 86400000)),
      ),
    )
    .orderBy(desc(compensationAgreements.effectiveAt));
  const boundaries = [
    ...new Set([
      start,
      ...(start < unpaidLocumLeaveFrom &&
      unpaidLocumLeaveFrom <= end &&
      terms.some((t) => t.locumLeave)
        ? [unpaidLocumLeaveFrom]
        : []),
      ...terms.map((t) => t.effective.toISOString().slice(0, 10)).filter((d) => d > start),
    ]),
  ].sort();
  let amount = BigInt(0),
    count = 0;
  const lines = [];
  for (const [i, from] of boundaries.entries()) {
    const to = boundaries[i + 1]
      ? new Date(Date.parse(boundaries[i + 1]) - 86400000).toISOString().slice(0, 10)
      : end;
    const n = leaveDays(from, to, off);
    if (!n) continue;
    count += n;
    const term = terms.find((t) => t.effective.toISOString().slice(0, 10) <= from);
    if (!term || (!term.level && term.salary === null)) return;
    const rate = dailyLeavePay(term.level, rates, term.locumLeave, from);
    amount += BigInt(n) * BigInt(rate);
    lines.push(
      (term.level ? levelNames[term.level] : "Fixed salary") +
        " · " +
        n +
        " day" +
        (n === 1 ? "" : "s") +
        (rate
          ? " × GHS " + decimalText(rate)
          : term.salary === null
            ? " · Unpaid leave"
            : " · Salary continues without extra leave pay"),
    );
  }
  if (!count) return "";
  return (
    lines.join(" · ") +
    (span > count ? " · " + (span - count) + " off days excluded" : "") +
    " · Leave pay GHS " +
    (Number(amount) / 100).toLocaleString("en-GH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

type TimeOffResult = { error?: string; preview?: string; success?: string; workerId?: string };
export async function saveTimeOff(data: FormData): Promise<TimeOffResult> {
  const actor = await requireActiveUser();
  const owner = actor.role === "SUPER_ADMIN";
  const editing = data.has("editId");
  const requestId = field(data, editing ? "editId" : "requestId");
  const decision = field(data, "decision");
  const denied = {
    error: "This request changed or is unavailable. Refresh the page and try again.",
  };
  if (
    (editing || data.has("requestId")) &&
    (!owner ||
      !uuidPattern.test(requestId) ||
      (editing ? data.has("requestId") : !["APPROVED", "REJECTED"].includes(decision)))
  )
    return denied;
  const { db } = await import("@/db");
  const result = await db
    .transaction(async (tx): Promise<TimeOffResult> => {
      const [admin] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, "SUPER_ADMIN"), eq(users.status, "ACTIVE")))
        .for("share");
      if (!admin || (owner && admin.id !== actor.id)) return denied;
      const original = requestId
        ? (await tx.select().from(absences).where(eq(absences.id, requestId)).for("update"))[0]
        : undefined;
      if (
        requestId &&
        (!original ||
          field(data, "version") !== timeOffVersion(original) ||
          (editing
            ? original.kind !== "LEAVE" || original.status === "REJECTED"
            : original.status !== "PENDING"))
      )
        return denied;
      const workerId = original?.workerId ?? (owner ? field(data, "workerId") : actor.id);
      if (!uuidPattern.test(workerId)) return { error: "Choose a staff member." };
      const [worker] = await tx
        .select({ name: workerProfiles.fullName, status: users.status })
        .from(users)
        .innerJoin(workerProfiles, eq(workerProfiles.userId, users.id))
        .where(eq(users.id, workerId))
        .for("update", { of: users });
      const reject = !!original && !editing && decision === "REJECTED";
      if (!worker || (!reject && worker.status !== "ACTIVE"))
        return { error: "Choose an active staff member." };
      const reviewing = editing ? undefined : original;
      const start = reviewing?.start ?? field(data, "start"),
        end = reviewing?.end ?? field(data, "end");
      const kind = original?.kind ?? field(data, "kind");
      const reason = reviewing?.reason ?? field(data, "reason");
      const now = new Date();
      const today = now.toISOString().slice(0, 10);
      if (kind !== "OFF" && kind !== "LEAVE") return { error: "Choose Leave or Off day." };
      if (!validDay(start) || !validDay(end) || start > end || (!original && start < today))
        return { error: "Choose today or a future date and an end date on or after the start." };
      if (!reason || reason.length > 500)
        return { error: "Enter a reason of up to 500 characters." };
      if (editing && original) {
        if (
          original.end < today ||
          end < today ||
          (start !== original.start && (start < today || original.start < today))
        )
          return { error: "Past leave days cannot be changed." };
        if (start === original.start && end === original.end && reason === original.reason)
          return { error: "Change the dates or reason before reviewing." };
        if (original.status === "APPROVED" && original.start === today && start > today) {
          const { hasPaidLeave } = await import("./payroll");
          if (await hasPaidLeave(tx, workerId, today))
            return { error: "Today’s leave pay is included in a recorded payment." };
        }
      }
      const label =
        (kind === "LEAVE" ? "Leave" : "Off day") +
        " · " +
        start +
        (end === start ? "" : " to " + end);
      const [settings] = await tx.select().from(payrollDefaults);
      const { entryLeave, middleLeave, managerLeave } =
        original?.status === "APPROVED" ? original : (settings ?? initialSettings);
      const rates = { entryLeave, middleLeave, managerLeave };
      let preview = "";
      if (!reject) {
        const firstYear = start.slice(0, 4);
        const lastYear = end.slice(0, 4);
        const ranges = await tx
          .select({
            kind: absences.kind,
            start: absences.start,
            end: absences.end,
            status: absences.status,
          })
          .from(absences)
          .where(
            and(
              eq(absences.workerId, workerId),
              ne(absences.status, "REJECTED"),
              lte(absences.start, kind === "LEAVE" ? lastYear + "-12-31" : end),
              gte(absences.end, kind === "LEAVE" ? firstYear + "-01-01" : start),
              original ? ne(absences.id, original.id) : undefined,
            ),
          );
        const matches = ranges.filter((r) => r.start <= end && r.end >= start);
        if (matches.some((r) => kind !== "LEAVE" || r.kind !== "OFF" || r.status !== "APPROVED"))
          return { error: "A pending or approved request already covers these dates." };
        const balances = [];
        if (kind === "LEAVE") {
          const approved = ranges.filter((r) => r.status === "APPROVED");
          const used = leaveByYear(
            approved.filter((r) => r.kind === "LEAVE"),
            approved.filter((r) => r.kind === "OFF"),
            Number(firstYear),
            Number(lastYear),
          );
          const requested = leaveByYear([{ start, end, kind }], matches, Number(firstYear));
          for (const [year, count] of Object.entries(requested)) {
            const available = Math.max(0, annualLeaveLimit - (used[Number(year)] ?? 0));
            if (count > available)
              return {
                error: `${year} has ${available} leave day${available === 1 ? "" : "s"} available for this request. You selected ${count}. The yearly limit is ${annualLeaveLimit} days.`,
              };
            balances.push(
              `${year} leave · ${count} requested · ${available - count} of ${annualLeaveLimit} remaining after ${original?.status === "APPROVED" ? "changes" : "approval"}`,
            );
          }
        }
        const [arrival] = await tx
          .select({ id: attendance.id })
          .from(attendance)
          .where(
            and(
              eq(attendance.userId, workerId),
              ne(attendance.status, "REJECTED"),
              gte(attendance.day, start),
              lte(attendance.day, end),
            ),
          )
          .limit(1);
        if (arrival)
          return { error: "These dates include an arrival or pending attendance correction." };
        const [sale] = await tx
          .select({ id: haircutTransactions.id })
          .from(haircutTransactions)
          .where(
            and(
              eq(haircutTransactions.barberId, workerId),
              eq(haircutTransactions.status, "APPROVED"),
              gte(haircutTransactions.serviceTime, new Date(start)),
              lt(haircutTransactions.serviceTime, new Date(Date.parse(end) + 86400000)),
            ),
          )
          .limit(1);
        if (sale) return { error: "This worker has already provided services on these dates." };
        const estimate = await leaveEstimate(tx, workerId, { start, end, kind }, rates, matches);
        if (estimate === undefined)
          return {
            error:
              "A pay level or fixed salary must be set up for the leave dates. Contact the Super Admin.",
          };
        if (!estimate) return { error: "All selected days are already approved off days." };
        preview = [worker.name, label, estimate, ...balances].join(" · ");
        if (field(data, "preview") !== preview) return { preview };
      }
      const status =
        editing && original
          ? original.status
          : reject
            ? ("REJECTED" as const)
            : owner
              ? ("APPROVED" as const)
              : ("PENDING" as const);
      const review = {
        status,
        reviewedAt: owner ? now : null,
        reviewedBy: owner ? actor.id : null,
        ...rates,
      };
      const [saved] = original
        ? await tx
            .update(absences)
            .set(editing ? { start, end, reason } : review)
            .where(eq(absences.id, original.id))
            .returning({ id: absences.id })
        : await tx
            .insert(absences)
            .values({ ...review, workerId, kind, start, end, reason, requestedBy: actor.id })
            .returning({ id: absences.id });
      const [audit] = await tx
        .insert(auditLogs)
        .values({
          actorId: actor.id,
          entityType: "TIME_OFF",
          entityId: saved.id,
          action: editing ? "TIME_OFF_EDITED" : "TIME_OFF_" + status,
          previousValues:
            editing && original
              ? {
                  start: original.start,
                  end: original.end,
                  reason: original.reason,
                  status: original.status,
                }
              : undefined,
          newValues: { workerId, kind, start, end, status, preview, ...(editing && { reason }) },
        })
        .returning({ id: auditLogs.id });
      await tx.insert(payrollNotifications).values({
        recipientId: owner ? workerId : admin.id,
        event: "time-off:" + saved.id + ":" + (editing ? audit.id : status),
        message: editing
          ? label +
            (status === "PENDING" ? " updated. Awaiting approval." : " updated. Still approved.")
          : owner
            ? label + (reject ? " rejected." : " approved.")
            : worker.name + " requested " + label + ".",
        href: owner ? "/attendance?view=leave" : "/attendance?view=pending",
      });
      return {
        workerId,
        success: editing
          ? "Leave updated."
          : reject
            ? "Request rejected."
            : owner
              ? "Time off approved."
              : "Request sent to the Super Admin.",
      };
    })
    .catch((): TimeOffResult => ({
      error: "Could not save time off. Check the request history and try again.",
    }));
  if (result.workerId) notifyChange({ workerId: result.workerId });
  return result;
}
export const attendanceRadiusMeters = 10;
export const staffStartTime = "08:00";
export const latenessRatePesewas = 50;

type Transaction = Parameters<Parameters<(typeof import("@/db"))["db"]["transaction"]>[0]>[0];
type Arrival = Pick<
  typeof attendance.$inferSelect,
  "id" | "branchId" | "userId" | "arrivedAt" | "day"
>;

async function recordLateness(tx: Transaction, arrival: Arrival, actorId: string) {
  // Ghana uses UTC year-round. Use the arrival day even when approval comes later.
  const startTime = new Date(arrival.day + "T" + staffStartTime + ":00Z");
  const minutesLate = Math.floor((arrival.arrivedAt.getTime() - startTime.getTime()) / 60_000);
  if (minutesLate < 1) return;

  const [worker] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, arrival.userId), inArray(users.role, ["BARBER", "MANAGER", "CASHIER"])))
    .for("share");
  if (!worker) return;

  const values = {
    workerId: worker.id,
    attendanceId: arrival.id,
    effectiveDate: arrival.day,
    reason: "Late arrival",
    startTime,
    minutesLate,
    ratePesewas: latenessRatePesewas,
    amountPesewas: minutesLate * latenessRatePesewas,
  };
  const [deduction] = await tx
    .insert(barberDeductions)
    .values(values)
    .returning({ id: barberDeductions.id });
  await tx.insert(payrollNotifications).values({
    recipientId: worker.id,
    event: "deduction:" + deduction.id,
    message: "Late arrival deduction for " + arrival.day + ".",
    href: "/deductions",
  });
  await tx.insert(auditLogs).values({
    actorId,
    entityType: "BARBER_DEDUCTION",
    entityId: deduction.id,
    branchId: arrival.branchId,
    action: "AUTOMATIC_LATENESS_DEDUCTION",
    newValues: { ...values, arrivedAt: arrival.arrivedAt },
  });
}

type CheckIn =
  | { kind: "clock-in"; latitude: number; longitude: number }
  | { kind: "request"; branchId: string; arrivedAt: string; reason: string };

// Ghana uses UTC year-round. Store the exclusive end even for a retroactive approval.
function attendanceEnd(day: string) {
  return new Date(Date.parse(day + "T00:00:00Z") + 86_400_000);
}

const attendanceFields = {
  id: attendance.id,
  day: attendance.day,
  arrivedAt: attendance.arrivedAt,
  status: attendance.status,
  branch: branches.name,
};

const deductionFields = {
  // Drizzle uses the first selected column to detect a missing left-joined row.
  amountPesewas: barberDeductions.amountPesewas,
  startTime: barberDeductions.startTime,
  minutesLate: barberDeductions.minutesLate,
  ratePesewas: barberDeductions.ratePesewas,
  voidedAt: barberDeductions.voidedAt,
};

export async function getAttendancePage(dayFilter?: string) {
  const account = await requireActiveUser();
  const { db } = await import("@/db");
  const today = new Date().toISOString().slice(0, 10);
  const day =
    dayFilter && parseAttendanceTime(dayFilter + "T00:00") && dayFilter <= today
      ? dayFilter
      : today;
  const { role, id } = account;
  const now = new Date();

  if (role === "SUPER_ADMIN") {
    const rows = await listBranchAttendance(day);
    return { today, day, rows, own: [], assignments: [], canReview: true, isOwner: true };
  }

  const [own, assignments, rows] = await Promise.all([
    db
      .select({ ...attendanceFields, deduction: deductionFields })
      .from(attendance)
      .innerJoin(branches, eq(branches.id, attendance.branchId))
      .leftJoin(
        barberDeductions,
        and(eq(barberDeductions.attendanceId, attendance.id), eq(barberDeductions.workerId, id)),
      )
      .where(eq(attendance.userId, id))
      .orderBy(desc(attendance.day), desc(attendance.createdAt))
      .limit(30),
    db
      .selectDistinct({ id: branches.id, name: branches.name })
      .from(branchMemberships)
      .innerJoin(branches, eq(branches.id, branchMemberships.branchId))
      .where(and(eq(branchMemberships.userId, id), lte(branchMemberships.startedAt, now)))
      .orderBy(asc(branches.name)),
    role === "MANAGER" ? listBranchAttendance(day, id) : [],
  ]);

  return {
    today,
    day,
    rows,
    own,
    assignments,
    canReview: role === "MANAGER",
    isOwner: false,
  };
}

async function listBranchAttendance(day: string, managerId?: string) {
  const { selected } = await getBranchContext();
  if (managerId && !selected) return [];
  const { db } = await import("@/db");
  const managerScope = managerId
    ? exists(
        db
          .select({ id: branchMemberships.id })
          .from(branchMemberships)
          .where(
            and(
              eq(branchMemberships.userId, managerId),
              eq(branchMemberships.branchId, attendance.branchId),
              isNull(branchMemberships.endedAt),
              lte(branchMemberships.startedAt, new Date()),
            ),
          ),
      )
    : undefined;

  return db
    .select({
      ...attendanceFields,
      deduction: deductionFields,
      userId: attendance.userId,
      worker: workerProfiles.fullName,
      reason: attendance.reason,
    })
    .from(attendance)
    .innerJoin(workerProfiles, eq(workerProfiles.userId, attendance.userId))
    .innerJoin(branches, eq(branches.id, attendance.branchId))
    .leftJoin(
      barberDeductions,
      managerId ? sql`false` : eq(barberDeductions.attendanceId, attendance.id),
    )
    .where(
      and(
        or(eq(attendance.day, day), eq(attendance.status, "PENDING")),
        managerScope,
        selected ? eq(attendance.branchId, selected.id) : undefined,
      ),
    )
    .orderBy(asc(branches.name), asc(attendance.arrivedAt));
}

function parseAttendanceTime(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return;
  // Ghana uses UTC year-round.
  const date = new Date(value + ":00Z");
  if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 16) === value) return date;
}

function distanceMeters(
  latitude: number,
  longitude: number,
  targetLatitude: number,
  targetLongitude: number,
) {
  const radians = Math.PI / 180;
  const a =
    Math.sin(((latitude - targetLatitude) * radians) / 2) ** 2 +
    Math.cos(latitude * radians) *
      Math.cos(targetLatitude * radians) *
      Math.sin(((longitude - targetLongitude) * radians) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(a, 1)));
}

export const outsideShopError = "Please move closer to the shop and try again.";

function attendanceSaved(
  result: string | { branchId: string; userId: string; confirmedArrival?: boolean },
) {
  if (typeof result === "string") return result;
  // A confirmed arrival also removes the barber from other assigned branches' POS lists.
  notifyChange({
    branchIds: [result.branchId],
    accountIds: [result.userId],
    workerId: result.confirmedArrival ? result.userId : undefined,
  });
}

export async function submitAttendance(input: CheckIn) {
  const { id, role } = await requireActiveUser();
  if (role === "SUPER_ADMIN") return "Only staff can clock in or request a correction.";
  if (input.kind === "request" && !uuidPattern.test(input.branchId)) return "Choose a branch.";
  const now = new Date();
  const arrivedAt = input.kind === "request" ? parseAttendanceTime(input.arrivedAt) : now;
  const reason = input.kind === "request" ? input.reason.trim() : null;
  if (!arrivedAt || arrivedAt > now)
    return "Enter an arrival date and time that has already passed.";
  if (reason !== null && (!reason || reason.length > 500))
    return "Enter a reason of up to 500 characters.";

  const { db } = await import("@/db");
  return db
    .transaction(async (tx) => {
      let branchId: string | undefined;
      if (input.kind === "clock-in") {
        const { latitude, longitude } = input;
        if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) {
          return "Couldn’t determine your location. Move closer to the shop entrance and try again.";
        }
        // A visit never changes a worker’s assignments.
        const shops = await tx
          .select({
            id: branches.id,
            latitude: branches.attendanceLatitude,
            longitude: branches.attendanceLongitude,
          })
          .from(branches)
          .where(eq(branches.status, "ACTIVE"))
          .orderBy(asc(branches.id))
          .for("share");
        let nearest = Infinity;
        for (const shop of shops) {
          if (shop.latitude === null || shop.longitude === null) continue;
          const distance = distanceMeters(latitude, longitude, shop.latitude, shop.longitude);
          if (distance < nearest) {
            nearest = distance;
            branchId = shop.id;
          }
        }
        if (!branchId) return "No active shop has a saved location. Contact the Super Admin.";
        // Allow for floating-point error at the inclusive boundary.
        if (nearest > attendanceRadiusMeters + 1e-7) return outsideShopError;
      } else {
        branchId = input.branchId;
        const [assignment] = await tx
          .select({ id: branchMemberships.id })
          .from(branchMemberships)
          .where(
            and(
              eq(branchMemberships.userId, id),
              eq(branchMemberships.branchId, branchId),
              lte(branchMemberships.startedAt, arrivedAt),
              or(isNull(branchMemberships.endedAt), gt(branchMemberships.endedAt, arrivedAt)),
            ),
          )
          .limit(1)
          .for("share");
        if (!assignment) return "You were not assigned to this branch at the arrival time.";
      }

      const status = input.kind === "clock-in" ? "CLOCKED_IN" : "PENDING";
      const day = arrivedAt.toISOString().slice(0, 10);
      await tx.select({ id: users.id }).from(users).where(eq(users.id, id)).for("share");
      const [away] = await tx
        .select({ id: absences.id })
        .from(absences)
        .where(
          and(
            eq(absences.workerId, id),
            eq(absences.status, "APPROVED"),
            lte(absences.start, day),
            gte(absences.end, day),
          ),
        )
        .limit(1);
      if (away) return "You have approved leave or an off day on this date.";
      const departedAt = status === "CLOCKED_IN" ? attendanceEnd(day) : null;
      const [record] = await tx
        .insert(attendance)
        .values({ userId: id, branchId, day, arrivedAt, departedAt, status, reason })
        .onConflictDoNothing()
        .returning({ id: attendance.id });
      if (!record) return "An arrival or pending correction already exists for this day.";

      await tx.insert(auditLogs).values({
        actorId: id,
        entityType: "ATTENDANCE",
        entityId: record.id,
        branchId,
        action:
          input.kind === "clock-in" ? "ATTENDANCE_CLOCKED_IN" : "ATTENDANCE_CORRECTION_REQUESTED",
        newValues: { arrivedAt, departedAt, status },
      });
      if (status === "CLOCKED_IN") {
        await recordLateness(tx, { id: record.id, userId: id, branchId, day, arrivedAt }, id);
      }
      return { branchId, userId: id, confirmedArrival: status === "CLOCKED_IN" };
    })
    .then(attendanceSaved)
    .catch(() => {
      console.error("Could not record attendance.");
      return "Could not save your attendance. Try again.";
    });
}

export async function reviewAttendance(id: string, decision: "APPROVED" | "REJECTED") {
  const account = await requireActiveUser();
  if (!uuidPattern.test(id) || (account.role !== "SUPER_ADMIN" && account.role !== "MANAGER")) {
    return "You cannot review this request.";
  }
  const { db } = await import("@/db");
  return db
    .transaction(async (tx) => {
      const [record] = await tx
        .select({
          id: attendance.id,
          branchId: attendance.branchId,
          userId: attendance.userId,
          day: attendance.day,
          arrivedAt: attendance.arrivedAt,
        })
        .from(attendance)
        .where(and(eq(attendance.id, id), eq(attendance.status, "PENDING")))
        .for("update");
      if (!record) return "This request has already been reviewed or is unavailable.";
      if (record.userId === account.id) return "Another reviewer must review your correction.";
      if (account.role === "MANAGER") {
        const [assignment] = await tx
          .select({ id: branchMemberships.id })
          .from(branchMemberships)
          .where(
            and(
              eq(branchMemberships.userId, account.id),
              eq(branchMemberships.branchId, record.branchId),
              isNull(branchMemberships.endedAt),
              lte(branchMemberships.startedAt, new Date()),
            ),
          )
          .for("share");
        if (!assignment) return "You cannot review this branch’s requests.";
      }

      const departedAt = decision === "APPROVED" ? attendanceEnd(record.day) : null;
      await tx
        .update(attendance)
        .set({ status: decision, reviewedAt: new Date(), reviewedBy: account.id, departedAt })
        .where(eq(attendance.id, id));
      await tx.insert(auditLogs).values({
        actorId: account.id,
        entityType: "ATTENDANCE",
        entityId: id,
        branchId: record.branchId,
        action: "ATTENDANCE_CORRECTION_REVIEWED",
        previousValues: { status: "PENDING" },
        newValues: { workerId: record.userId, status: decision, departedAt },
      });
      if (decision === "APPROVED") {
        await recordLateness(tx, record, account.id);
      }
      return {
        branchId: record.branchId,
        userId: record.userId,
        confirmedArrival: decision === "APPROVED",
      };
    })
    .then(attendanceSaved)
    .catch(() => {
      console.error("Could not review attendance.");
      return "Could not review this request. Try again.";
    });
}
