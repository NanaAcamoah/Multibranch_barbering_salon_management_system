import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  auditLogs,
  barberDeductions as deductions,
  payrollNotifications,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireActiveUser, requireSuperAdmin } from "@/server/auth/require-active-user";
import { notifyChange } from "./realtime";
import { startOfDay } from "./transactions";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const pageSize = 20;
const replacement = alias(deductions, "replacement");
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

export async function listDeductions(filters: DeductionFilters = {}, editId?: string) {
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
        voidedAt: deductions.voidedAt,
        voidReason: deductions.voidReason,
        replacesId: deductions.replacesId,
        replacementAmount: replacement.amountPesewas,
        total:
          sql<bigint>`sum(case when ${deductions.voidedAt} is null then ${deductions.amountPesewas} else 0 end) over ()`.mapWith(
            BigInt,
          ),
      })
      .from(deductions)
      .innerJoin(workerProfiles, eq(workerProfiles.userId, deductions.workerId))
      .leftJoin(
        replacement,
        and(
          eq(replacement.replacesId, deductions.id),
          eq(replacement.workerId, deductions.workerId),
        ),
      )
      .where(
        and(
          editId !== undefined
            ? owner && uuid.test(editId)
              ? and(eq(deductions.id, editId), isNull(deductions.voidedAt))
              : sql`false`
            : undefined,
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
    owner && editId === undefined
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

type Entry = { id: string; amountPesewas: number; reason: string };
type Change =
  | ({ kind: "create"; workerId: string } & Entry)
  | ({ kind: "correct"; originalId: string; changeReason: string } & Entry)
  | { kind: "void"; originalId: string; changeReason: string };

export async function changeDeduction(change: Change) {
  const { id: actorId } = await requireSuperAdmin();
  const denied = { error: "This deduction is unavailable. Check the deduction history." };
  if (
    change.kind !== "create" &&
    (!uuid.test(change.originalId) ||
      !change.changeReason.trim() ||
      change.changeReason.trim().length > 500)
  )
    return denied;
  if (
    change.kind !== "void" &&
    (!uuid.test(change.id) ||
      !Number.isInteger(change.amountPesewas) ||
      change.amountPesewas <= 0 ||
      change.amountPesewas > 2147483647 ||
      !change.reason.trim() ||
      change.reason.trim().length > 500)
  )
    return { error: "Check the amount and reason and try again." };

  const { db } = await import("@/db");
  const result = await db
    .transaction(async (tx) => {
      const [actor] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(eq(users.id, actorId), eq(users.role, "SUPER_ADMIN"), eq(users.status, "ACTIVE")),
        )
        .for("share");
      if (!actor) return denied;
      const audit = { actorId, entityType: "BARBER_DEDUCTION" };
      let workerId: string;
      let effectiveDate: string;
      if (change.kind === "create") {
        if (!uuid.test(change.workerId)) return denied;
        workerId = change.workerId;
        effectiveDate = new Date().toISOString().slice(0, 10);
      } else {
        const [original] = await tx
          .select({
            id: deductions.id,
            workerId: deductions.workerId,
            effectiveDate: deductions.effectiveDate,
            amountPesewas: deductions.amountPesewas,
            reason: deductions.reason,
            attendanceId: deductions.attendanceId,
          })
          .from(deductions)
          .where(and(eq(deductions.id, change.originalId), isNull(deductions.voidedAt)))
          .for("update");
        if (!original) return denied;
        if (
          change.kind === "correct" &&
          change.amountPesewas === original.amountPesewas &&
          change.reason.trim() === original.reason
        )
          return { error: "Change the deduction amount or reason." };
        workerId = original.workerId;
        effectiveDate = original.effectiveDate;
        const voided = {
          voidedAt: new Date(),
          voidedBy: actor.id,
          voidReason: change.changeReason.trim(),
        };
        await tx.update(deductions).set(voided).where(eq(deductions.id, original.id));
        await tx.insert(auditLogs).values({
          ...audit,
          entityId: original.id,
          action: "DEDUCTION_VOIDED",
          previousValues: original,
          newValues: {
            ...voided,
            replacementId: change.kind === "correct" ? change.id : undefined,
          },
        });
        if (change.kind === "void") {
          await tx.insert(payrollNotifications).values({
            recipientId: workerId,
            event: "void:" + original.id,
            message: "A deduction for " + effectiveDate + " was voided.",
            href: "/deductions",
          });
          return { workerId };
        }
      }
      const [worker] = await tx
        .select({ id: users.id })
        .from(users)
        .innerJoin(workerProfiles, eq(workerProfiles.userId, users.id))
        .where(and(eq(users.id, workerId), eligible))
        .for("share");
      if (!worker) {
        if (change.kind === "correct") tx.rollback();
        return { error: "Choose an active staff member and try again." };
      }
      const values = {
        workerId: worker.id,
        amountPesewas: change.amountPesewas,
        reason: change.reason.trim(),
        recordedBy: actor.id,
        effectiveDate,
        replacesId: change.kind === "correct" ? change.originalId : null,
      };
      await tx.insert(deductions).values({ id: change.id, ...values });
      await tx.insert(payrollNotifications).values({
        recipientId: worker.id,
        event: "deduction:" + change.id,
        message:
          (change.kind === "correct" ? "Deduction corrected for " : "Deduction recorded for ") +
          effectiveDate +
          ".",
        href: "/deductions",
      });
      await tx.insert(auditLogs).values({
        ...audit,
        entityId: change.id,
        action: change.kind === "correct" ? "DEDUCTION_CORRECTED" : "MANUAL_DEDUCTION_CREATED",
        newValues: values,
      });
      return { workerId: worker.id };
    })
    .catch(() => ({ error: "Could not save the deduction. Check the history before retrying." }));
  if ("workerId" in result) notifyChange({ accountIds: [result.workerId] });
  return result;
}
