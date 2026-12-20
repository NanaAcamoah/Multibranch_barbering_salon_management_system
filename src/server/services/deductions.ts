import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { auditLogs, barberDeductions as deductions, users, workerProfiles } from "@/db/schema";
import { requireActiveUser, requireSuperAdmin } from "@/server/auth/require-active-user";
import { notifyChange } from "./realtime";
import { startOfDay } from "./transactions";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const pageSize = 20;
const eligible = and(
  eq(users.status, "ACTIVE"),
  inArray(users.role, ["BARBER", "MANAGER", "CASHIER"]),
);
const workerFields = {
  id: workerProfiles.userId,
  name: workerProfiles.fullName,
  number: workerProfiles.workerNumber,
  initials: workerProfiles.workerInitials,
};

export async function listDeductionWorkers() {
  await requireSuperAdmin();
  const { db } = await import("@/db");
  return db
    .select(workerFields)
    .from(workerProfiles)
    .innerJoin(users, eq(users.id, workerProfiles.userId))
    .where(eligible)
    .orderBy(asc(workerProfiles.fullName), asc(workerProfiles.workerNumber));
}

export type DeductionFilters = { worker?: string; from?: string; to?: string; page?: string };

export async function listDeductions(filters: DeductionFilters = {}) {
  const account = await requireActiveUser();
  const owner = account.role === "SUPER_ADMIN";
  const workerId = owner ? filters.worker : account.id;
  const { from, to } = filters;
  const invalidDates = Boolean(
    (from && !startOfDay(from)) || (to && !startOfDay(to)) || (from && to && from > to),
  );
  const page = Math.max(1, Math.min(1000000, Math.trunc(Number(filters.page)) || 1));
  const { db } = await import("@/db");
  const [rows, workers] = await Promise.all([
    db
      .select({
        id: deductions.id,
        worker: workerFields,
        effectiveDate: deductions.effectiveDate,
        reason: deductions.reason,
        amountPesewas: deductions.amountPesewas,
        minutesLate: deductions.minutesLate,
        ratePesewas: deductions.ratePesewas,
        total: sql<bigint>`sum(${deductions.amountPesewas}) over ()`.mapWith(BigInt),
      })
      .from(deductions)
      .innerJoin(workerProfiles, eq(workerProfiles.userId, deductions.workerId))
      .where(
        and(
          workerId
            ? uuid.test(workerId)
              ? eq(deductions.workerId, workerId)
              : sql`false`
            : undefined,
          invalidDates ? sql`false` : undefined,
          from && !invalidDates ? gte(deductions.effectiveDate, from) : undefined,
          to && !invalidDates ? lte(deductions.effectiveDate, to) : undefined,
        ),
      )
      .orderBy(desc(deductions.effectiveDate), desc(deductions.createdAt), desc(deductions.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize),
    owner
      ? db
          .selectDistinct(workerFields)
          .from(deductions)
          .innerJoin(workerProfiles, eq(workerProfiles.userId, deductions.workerId))
          .orderBy(asc(workerProfiles.fullName), asc(workerProfiles.workerNumber))
      : [],
  ]);
  return {
    owner,
    workers,
    invalidDates,
    page,
    hasNext: rows.length > pageSize,
    rows: rows.slice(0, pageSize),
    total: rows[0]?.total,
  };
}

export async function recordManualDeduction(
  id: string,
  workerId: string,
  amountPesewas: number,
  reason: string,
) {
  const { id: actorId } = await requireSuperAdmin();
  if (
    typeof id !== "string" ||
    !uuid.test(id) ||
    !uuid.test(workerId) ||
    !Number.isInteger(amountPesewas) ||
    amountPesewas <= 0 ||
    amountPesewas > 2147483647 ||
    !reason.trim() ||
    reason.trim().length > 500
  )
    return "Check the staff member, amount and reason and try again.";
  const { db } = await import("@/db");
  const error = await db
    .transaction(async (tx) => {
      const [actor] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(eq(users.id, actorId), eq(users.role, "SUPER_ADMIN"), eq(users.status, "ACTIVE")),
        )
        .for("share");
      if (!actor) return "You can no longer record deductions.";
      const [worker] = await tx
        .select({ id: users.id })
        .from(users)
        .innerJoin(workerProfiles, eq(workerProfiles.userId, users.id))
        .where(and(eq(users.id, workerId), eligible))
        .for("share");
      if (!worker) return "Choose an active staff member and try again.";
      const values = {
        workerId: worker.id,
        amountPesewas,
        reason: reason.trim(),
        recordedBy: actor.id,
        effectiveDate: new Date().toISOString().slice(0, 10),
      };
      const [created] = await tx
        .insert(deductions)
        .values({ id, ...values })
        .onConflictDoNothing({ target: deductions.id })
        .returning({ id: deductions.id });
      if (!created) return "This form was already submitted. Check the deduction history.";
      await tx.insert(auditLogs).values({
        actorId,
        entityType: "BARBER_DEDUCTION",
        entityId: id,
        action: "MANUAL_DEDUCTION_CREATED",
        newValues: values,
      });
    })
    .catch(() => "Could not save the deduction. Check the history before retrying.");
  if (!error) notifyChange({ accountIds: [workerId] });
  return error;
}
