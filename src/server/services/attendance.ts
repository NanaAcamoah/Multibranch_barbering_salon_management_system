import "server-only";
import { and, asc, desc, eq, exists, gt, isNull, lte, or } from "drizzle-orm";
import { attendance, auditLogs, branchMemberships, branches, workerProfiles } from "@/db/schema";
import { requireActiveUser } from "@/server/auth/require-active-user";

const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export const attendanceRadiusMeters = 100;
export const attendanceMaxAccuracyMeters = 100;

type CheckIn =
  | { kind: "clock-in"; branchId: string; latitude: number; longitude: number; accuracy: number }
  | { kind: "request"; branchId: string; arrivedAt: string; reason: string };

export async function getAttendancePage(dayFilter?: string) {
  const account = await requireActiveUser();
  const { db } = await import("@/db");
  const today = new Date().toISOString().slice(0, 10);
  const day =
    dayFilter && parseArrival(dayFilter + "T00:00") && dayFilter <= today ? dayFilter : today;
  const { role, id } = account;
  const now = new Date();

  if (role === "SUPER_ADMIN") {
    const rows = await listBranchAttendance(day);
    return { today, day, rows, own: [], assignments: [], canReview: true, isOwner: true };
  }

  const [own, assignments, rows] = await Promise.all([
    db
      .select({
        id: attendance.id,
        day: attendance.day,
        arrivedAt: attendance.arrivedAt,
        status: attendance.status,
        branch: branches.name,
      })
      .from(attendance)
      .innerJoin(branches, eq(branches.id, attendance.branchId))
      .where(eq(attendance.userId, id))
      .orderBy(desc(attendance.day), desc(attendance.createdAt))
      .limit(30),
    db
      .select({
        id: branches.id,
        name: branches.name,
        status: branches.status,
        endedAt: branchMemberships.endedAt,
        startedAt: branchMemberships.startedAt,
        latitude: branches.attendanceLatitude,
      })
      .from(branchMemberships)
      .innerJoin(branches, eq(branches.id, branchMemberships.branchId))
      .where(eq(branchMemberships.userId, id))
      .orderBy(asc(branches.name)),
    role === "MANAGER" ? listBranchAttendance(day, id) : [],
  ]);

  const options = new Map<
    string,
    { id: string; name: string; active: boolean; configured: boolean }
  >();
  for (const branch of assignments) {
    const active = branch.status === "ACTIVE" && !branch.endedAt && branch.startedAt <= now;
    const previous = options.get(branch.id);
    if (previous?.active) continue;
    options.set(branch.id, {
      id: branch.id,
      name: branch.name,
      active,
      configured: branch.latitude !== null,
    });
  }

  return {
    today,
    day,
    rows,
    own,
    assignments: Array.from(options.values()),
    canReview: role === "MANAGER",
    isOwner: false,
  };
}

async function listBranchAttendance(day: string, managerId?: string) {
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
      id: attendance.id,
      userId: attendance.userId,
      worker: workerProfiles.fullName,
      branch: branches.name,
      arrivedAt: attendance.arrivedAt,
      status: attendance.status,
      reason: attendance.reason,
    })
    .from(attendance)
    .innerJoin(workerProfiles, eq(workerProfiles.userId, attendance.userId))
    .innerJoin(branches, eq(branches.id, attendance.branchId))
    .where(and(or(eq(attendance.day, day), eq(attendance.status, "PENDING")), managerScope))
    .orderBy(asc(branches.name), asc(attendance.arrivedAt));
}

function parseArrival(value: string) {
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

export async function submitAttendance(input: CheckIn) {
  const { id, role } = await requireActiveUser();
  if (role === "SUPER_ADMIN") return "Only assigned staff can clock in or request a correction.";
  if (!uuidPattern.test(input.branchId)) return "Choose a branch.";
  const now = new Date();
  const arrivedAt = input.kind === "request" ? parseArrival(input.arrivedAt) : now;
  const reason = input.kind === "request" ? input.reason.trim() : null;
  if (!arrivedAt || arrivedAt > now)
    return "Enter an arrival date and time that has already passed.";
  if (reason !== null && (!reason || reason.length > 500))
    return "Enter a reason of up to 500 characters.";

  const { db } = await import("@/db");
  return db
    .transaction(async (tx) => {
      const [branch] = await tx
        .select({
          status: branches.status,
          latitude: branches.attendanceLatitude,
          longitude: branches.attendanceLongitude,
        })
        .from(branches)
        .where(eq(branches.id, input.branchId))
        .for("share");
      const [assignment] = await tx
        .select({ id: branchMemberships.id })
        .from(branchMemberships)
        .where(
          and(
            eq(branchMemberships.userId, id),
            eq(branchMemberships.branchId, input.branchId),
            lte(branchMemberships.startedAt, arrivedAt),
            input.kind === "clock-in"
              ? isNull(branchMemberships.endedAt)
              : or(isNull(branchMemberships.endedAt), gt(branchMemberships.endedAt, arrivedAt)),
          ),
        )
        .limit(1)
        .for("share");
      if (!branch || !assignment)
        return "You were not assigned to this branch at the arrival time.";

      if (input.kind === "clock-in") {
        if (branch.status !== "ACTIVE") return "This branch is inactive.";
        if (branch.latitude === null || branch.longitude === null)
          return "This branch’s check-in location has not been set.";
        const { latitude, longitude, accuracy } = input;
        if (!(
          Math.abs(latitude) <= 90 &&
          Math.abs(longitude) <= 180 &&
          accuracy >= 0 &&
          accuracy <= attendanceMaxAccuracyMeters
        )) {
          return "Your location is too imprecise. Try again near the entrance, or request a correction.";
        }
        if (
          distanceMeters(latitude, longitude, branch.latitude, branch.longitude) >
          attendanceRadiusMeters
        ) {
          return `You appear to be outside the ${attendanceRadiusMeters}-metre check-in area. Move closer to the shop entrance and try again.`;
        }
      }

      const status = input.kind === "clock-in" ? "CLOCKED_IN" : "PENDING";
      const day = arrivedAt.toISOString().slice(0, 10);
      const [record] = await tx
        .insert(attendance)
        .values({ userId: id, branchId: input.branchId, day, arrivedAt, status, reason })
        .onConflictDoNothing()
        .returning({ id: attendance.id });
      if (!record) return "An arrival or pending correction already exists for this day.";

      await tx.insert(auditLogs).values({
        actorId: id,
        entityType: "ATTENDANCE",
        entityId: record.id,
        branchId: input.branchId,
        action:
          input.kind === "clock-in" ? "ATTENDANCE_CLOCKED_IN" : "ATTENDANCE_CORRECTION_REQUESTED",
        newValues: { arrivedAt, status },
      });
    })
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

      await tx
        .update(attendance)
        .set({ status: decision, reviewedAt: new Date(), reviewedBy: account.id })
        .where(eq(attendance.id, id));
      await tx.insert(auditLogs).values({
        actorId: account.id,
        entityType: "ATTENDANCE",
        entityId: id,
        branchId: record.branchId,
        action: "ATTENDANCE_CORRECTION_REVIEWED",
        previousValues: { status: "PENDING" },
        newValues: { status: decision },
      });
    })
    .catch(() => {
      console.error("Could not review attendance.");
      return "Could not review this request. Try again.";
    });
}
