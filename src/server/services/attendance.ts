import "server-only";
import { notifyChange } from "./realtime";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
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
  branchMemberships,
  branches,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { getBranchContext } from "./branches";

const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export const attendanceRadiusMeters = 5;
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

type CheckOut =
  | { kind: "clock-out"; latitude: number; longitude: number }
  | { kind: "request"; time: string; reason: string };

const attendanceFields = {
  id: attendance.id,
  day: attendance.day,
  arrivedAt: attendance.arrivedAt,
  departedAt: attendance.departedAt,
  requestedDepartureAt: attendance.requestedDepartureAt,
  departureReviewedAt: attendance.departureReviewedAt,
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
      departureRequestId: attendance.departureRequestId,
      departureReason: attendance.departureReason,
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
        or(
          eq(attendance.day, day),
          eq(attendance.status, "PENDING"),
          and(isNotNull(attendance.requestedDepartureAt), isNull(attendance.departureReviewedAt)),
        ),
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

function distanceError(distance: number, shop: string) {
  // Allow for floating-point error at the inclusive boundary.
  if (distance <= attendanceRadiusMeters + 1e-7) return;
  const metres = Math.round(distance);
  const estimate =
    metres === attendanceRadiusMeters
      ? `just over ${attendanceRadiusMeters}`
      : `about ${metres.toLocaleString("en-GH")}`;
  return `Your device places you ${estimate} metres from ${shop}. Move within ${attendanceRadiusMeters} metres and try again.`;
}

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
        const error = distanceError(nearest, "the nearest active shop");
        if (error) return error;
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
      const [record] = await tx
        .insert(attendance)
        .values({ userId: id, branchId, day, arrivedAt, status, reason })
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
        newValues: { arrivedAt, status },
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

export async function submitDeparture(id: string, input: CheckOut) {
  const account = await requireActiveUser();
  if (account.role === "SUPER_ADMIN" || !uuidPattern.test(id)) {
    return "You cannot clock out for this attendance record.";
  }
  const { db } = await import("@/db");
  return db
    .transaction(async (tx) => {
      // Serialize live clock-out, correction submissions and reviews on the same arrival.
      const [entry] = await tx
        .select({
          branchId: attendance.branchId,
          day: attendance.day,
          arrivedAt: attendance.arrivedAt,
          departedAt: attendance.departedAt,
          requestedDepartureAt: attendance.requestedDepartureAt,
          departureReviewedAt: attendance.departureReviewedAt,
        })
        .from(attendance)
        .where(
          and(
            eq(attendance.id, id),
            eq(attendance.userId, account.id),
            or(eq(attendance.status, "CLOCKED_IN"), eq(attendance.status, "APPROVED")),
          ),
        )
        .for("update");
      if (!entry) return "A confirmed clock-in is required before you can clock out.";
      if (entry.departedAt) return "You have already clocked out.";
      if (entry.requestedDepartureAt && !entry.departureReviewedAt)
        return "Your clock-out request is already awaiting review.";

      const now = new Date();
      const audit = {
        actorId: account.id,
        entityType: "ATTENDANCE",
        entityId: id,
        branchId: entry.branchId,
      };
      if (input.kind === "request") {
        const requestedDepartureAt = parseAttendanceTime(`${entry.day}T${input.time}`);
        if (
          !requestedDepartureAt ||
          requestedDepartureAt < entry.arrivedAt ||
          requestedDepartureAt > now
        )
          return "Enter a departure time after clock-in that has already passed.";
        const departureReason = input.reason.trim();
        if (!departureReason || departureReason.length > 500)
          return "Enter a reason of up to 500 characters.";
        const departureRequestId = crypto.randomUUID();
        await tx
          .update(attendance)
          .set({
            departureRequestId,
            requestedDepartureAt,
            departureReason,
            departureReviewedAt: null,
            departureReviewedBy: null,
          })
          .where(eq(attendance.id, id));
        await tx.insert(auditLogs).values({
          ...audit,
          action: "ATTENDANCE_CLOCK_OUT_REQUESTED",
          newValues: { departureRequestId, requestedDepartureAt },
        });
        return { branchId: entry.branchId, userId: account.id };
      }

      if (entry.day !== now.toISOString().slice(0, 10))
        return "Request a missed clock-out for this date in Recent attendance.";
      const { latitude, longitude } = input;
      if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180))
        return "Couldn’t determine your location. Move closer to the shop entrance and try again.";
      const [shop] = await tx
        .select({
          name: branches.name,
          latitude: branches.attendanceLatitude,
          longitude: branches.attendanceLongitude,
        })
        .from(branches)
        .where(and(eq(branches.id, entry.branchId), eq(branches.status, "ACTIVE")))
        .for("share");
      if (!shop || shop.latitude === null || shop.longitude === null)
        return "Your clock-in branch is unavailable for location checks. Request a missed clock-out.";
      const distance = distanceMeters(latitude, longitude, shop.latitude, shop.longitude);
      const error = distanceError(distance, shop.name);
      if (error) return error;
      await tx.update(attendance).set({ departedAt: now }).where(eq(attendance.id, id));
      await tx.insert(auditLogs).values({
        ...audit,
        action: "ATTENDANCE_CLOCKED_OUT",
        newValues: { departedAt: now },
      });
      return { branchId: entry.branchId, userId: account.id };
    })
    .then(attendanceSaved)
    .catch(() => {
      console.error("Could not record departure.");
      return "Could not save your departure. Try again.";
    });
}

export async function reviewAttendance(
  id: string,
  decision: "APPROVED" | "REJECTED",
  departureRequestId?: string,
) {
  const account = await requireActiveUser();
  if (
    !uuidPattern.test(id) ||
    (departureRequestId !== undefined && !uuidPattern.test(departureRequestId)) ||
    (account.role !== "SUPER_ADMIN" && account.role !== "MANAGER")
  ) {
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
          requestedDepartureAt: attendance.requestedDepartureAt,
        })
        .from(attendance)
        .where(
          and(
            eq(attendance.id, id),
            departureRequestId
              ? and(
                  eq(attendance.departureRequestId, departureRequestId),
                  isNotNull(attendance.requestedDepartureAt),
                  isNull(attendance.departureReviewedAt),
                  isNull(attendance.departedAt),
                )
              : eq(attendance.status, "PENDING"),
          ),
        )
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

      const reviewedAt = new Date();
      await tx
        .update(attendance)
        .set(
          departureRequestId
            ? {
                departureReviewedAt: reviewedAt,
                departureReviewedBy: account.id,
                departedAt: decision === "APPROVED" ? record.requestedDepartureAt : null,
              }
            : { status: decision, reviewedAt, reviewedBy: account.id },
        )
        .where(eq(attendance.id, id));
      await tx.insert(auditLogs).values({
        actorId: account.id,
        entityType: "ATTENDANCE",
        entityId: id,
        branchId: record.branchId,
        action: departureRequestId
          ? "ATTENDANCE_CLOCK_OUT_REVIEWED"
          : "ATTENDANCE_CORRECTION_REVIEWED",
        previousValues: { status: "PENDING" },
        newValues: departureRequestId
          ? { departureRequestId, status: decision }
          : { status: decision },
      });
      if (!departureRequestId && decision === "APPROVED") {
        await recordLateness(tx, record, account.id);
      }
      return {
        branchId: record.branchId,
        userId: record.userId,
        confirmedArrival: !departureRequestId && decision === "APPROVED",
      };
    })
    .then(attendanceSaved)
    .catch(() => {
      console.error("Could not review attendance.");
      return "Could not review this request. Try again.";
    });
}
