import "server-only";
import { and, desc, eq, gte, ilike, isNull, lt, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { redirect } from "next/navigation";
import {
  auditLogs,
  branches,
  branchMemberships,
  expenses,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { getBranchContext } from "./branches";
import { notifyChange } from "./realtime";
import { startOfDay } from "./transactions";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pageSize = 20;
const replacement = alias(expenses, "replacement");

async function expenseAccess() {
  const account = await requireActiveUser();
  const canVoid = account.role === "SUPER_ADMIN" || account.role === "MANAGER";
  if (!canVoid && account.role !== "CASHIER") redirect("/dashboard");
  const { owner, selected } = await getBranchContext();
  const today = new Date().toISOString().slice(0, 10);
  return { account, owner, selected, canVoid, today };
}

function cashierCorrection(userId: string, today: string) {
  const start = new Date(today + "T00:00:00Z");
  return and(
    eq(expenses.recordedBy, userId),
    eq(expenses.expenseDate, today),
    gte(expenses.createdAt, start),
    lt(expenses.createdAt, new Date(start.getTime() + 86400000)),
  );
}

function searchPattern(search: string) {
  return "%" + search.replace(/[\\_%]/g, "\\$&") + "%";
}

export async function suggestExpenseTitles(branchId: string, search: string) {
  const { account, selected, today } = await expenseAccess();
  if (
    !selected ||
    selected.status !== "ACTIVE" ||
    selected.id !== branchId ||
    typeof search !== "string" ||
    !search.trim() ||
    search.length > 100
  )
    return [];
  const { db } = await import("@/db");
  const titles = await db
    .select({ title: sql<string>`min(${expenses.title})` })
    .from(expenses)
    .where(
      and(
        eq(expenses.branchId, selected.id),
        account.role === "CASHIER" ? eq(expenses.expenseDate, today) : undefined,
        isNull(expenses.voidedAt),
        ilike(expenses.title, searchPattern(search.trim())),
      ),
    )
    .groupBy(sql`lower(${expenses.title})`)
    .orderBy(desc(sql`max(${expenses.createdAt})`), sql`lower(${expenses.title})`)
    .limit(5);
  return titles.map(({ title }) => title);
}

export type ExpenseFilters = { from?: string; to?: string; search?: string; page?: string };

export async function listExpenses(
  { from, to, search, page }: ExpenseFilters = {},
  editId?: string,
) {
  const { account, owner, selected, canVoid, today } = await expenseAccess();
  if (!owner && !selected) return;
  const cashier = account.role === "CASHIER";
  const { db } = await import("@/db");
  const invalidDates =
    !cashier &&
    Boolean((from && !startOfDay(from)) || (to && !startOfDay(to)) || (from && to && from > to));
  const current = editId ? 1 : Math.max(1, Math.min(1000000, Math.trunc(Number(page)) || 1));
  const pattern = search?.trim() && searchPattern(search.trim().slice(0, 100));
  const ownToday = cashierCorrection(account.id, today);
  const filter = editId
    ? uuid.test(editId)
      ? and(eq(expenses.id, editId), isNull(expenses.voidedAt), cashier ? ownToday : undefined)
      : sql`false`
    : and(
        invalidDates ? sql`false` : undefined,
        !cashier && from && !invalidDates ? gte(expenses.expenseDate, from) : undefined,
        !cashier && to && !invalidDates ? lte(expenses.expenseDate, to) : undefined,
        pattern
          ? or(ilike(expenses.title, pattern), ilike(expenses.description, pattern))
          : undefined,
      );
  const scope = and(
    selected && eq(expenses.branchId, selected.id),
    cashier ? eq(expenses.expenseDate, today) : undefined,
    filter,
  );
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: expenses.id,
        title: expenses.title,
        description: expenses.description,
        expenseDate: expenses.expenseDate,
        amountPesewas: expenses.amountPesewas,
        receiptReference: expenses.receiptReference,
        voidReason: expenses.voidReason,
        replacesId: expenses.replacesId,
        corrected: sql<boolean>`${replacement.id} is not null`,
        canCorrect: cashier ? sql<boolean>`${ownToday}` : sql<boolean>`true`,
        branch: branches.name,
        recorder: workerProfiles.fullName,
      })
      .from(expenses)
      .innerJoin(branches, eq(expenses.branchId, branches.id))
      .leftJoin(workerProfiles, eq(workerProfiles.userId, expenses.recordedBy))
      .leftJoin(replacement, eq(replacement.replacesId, expenses.id))
      .where(scope)
      .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt), desc(expenses.id))
      .limit(pageSize + 1)
      .offset((current - 1) * pageSize),
    cashier || editId
      ? []
      : db
          .select({
            total: sql<bigint>`coalesce(sum(${expenses.amountPesewas}),0)`.mapWith(BigInt),
            count: sql<number>`count(*)`.mapWith(Number),
          })
          .from(expenses)
          .where(and(scope, isNull(expenses.voidedAt))),
  ]);
  return {
    owner,
    selected,
    canVoid,
    cashier,
    today,
    summary: totals[0],
    invalidDates,
    page: current,
    rows: rows.slice(0, pageSize),
    hasNext: rows.length > pageSize,
  };
}

type Entry = Pick<
  typeof expenses.$inferInsert,
  "description" | "title" | "amountPesewas" | "receiptReference"
>;
type Change =
  | { kind: "create"; id: string; entry: Entry }
  | { kind: "correct"; id: string; entry: Entry; originalId: string; reason: string }
  | { kind: "void"; originalId: string; reason: string };

export async function changeExpense(branchId: string, change: Change) {
  const { account, selected, canVoid } = await expenseAccess();
  const denied = {
    error: "This expense or branch is unavailable. Refresh and check your branch selection.",
  };
  if (!selected || selected.id !== branchId || selected.status !== "ACTIVE") return denied;
  if (change.kind === "void" && !canVoid) return denied;
  if (
    change.kind !== "create" &&
    (!uuid.test(change.originalId) || !change.reason.trim() || change.reason.length > 500)
  )
    return { error: "Enter a reason of up to 500 characters." };
  if (change.kind !== "void") {
    const { title, amountPesewas, description, receiptReference } = change.entry;
    if (
      !uuid.test(change.id) ||
      !title.trim() ||
      title.length > 100 ||
      !Number.isInteger(amountPesewas) ||
      amountPesewas <= 0 ||
      amountPesewas > 2147483647 ||
      (description?.length ?? 0) > 500 ||
      (receiptReference?.length ?? 0) > 120
    )
      return { error: "Check the expense details and try again." };
  }

  const { db } = await import("@/db");
  const result = await db
    .transaction(async (tx) => {
      const [actor] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(eq(users.id, account.id), eq(users.status, "ACTIVE"), eq(users.role, account.role)),
        )
        .for("share");
      if (!actor) return denied;
      const [branch] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, branchId), eq(branches.status, "ACTIVE")))
        .for("share");
      if (!branch) return denied;
      if (account.role !== "SUPER_ADMIN") {
        const [membership] = await tx
          .select({ id: branchMemberships.id })
          .from(branchMemberships)
          .where(
            and(
              eq(branchMemberships.userId, actor.id),
              eq(branchMemberships.branchId, branchId),
              isNull(branchMemberships.endedAt),
              lte(branchMemberships.startedAt, new Date()),
            ),
          )
          .for("share");
        if (!membership) return denied;
      }
      const audit = { actorId: actor.id, branchId, entityType: "EXPENSE" };
      const createdAt = new Date();
      const today = createdAt.toISOString().slice(0, 10);
      let expenseDate = today;
      if (change.kind !== "create") {
        const [original] = await tx
          .select()
          .from(expenses)
          .where(
            and(
              eq(expenses.id, change.originalId),
              canVoid ? undefined : cashierCorrection(account.id, today),
              eq(expenses.branchId, branchId),
              isNull(expenses.voidedAt),
            ),
          )
          .for("update");
        if (!original) return denied;
        expenseDate = original.expenseDate;
        if (
          change.kind === "correct" &&
          Object.entries(change.entry).every(
            ([key, value]) => original[key as keyof Entry] === value,
          )
        )
          return { error: "Change at least one expense detail." };
        const voided = {
          voidedAt: new Date(),
          voidedBy: actor.id,
          voidReason: change.reason.trim(),
        };
        await tx.update(expenses).set(voided).where(eq(expenses.id, original.id));
        await tx.insert(auditLogs).values({
          ...audit,
          action: "EXPENSE_VOIDED",
          entityId: original.id,
          previousValues: {
            amountPesewas: original.amountPesewas,
            expenseDate: original.expenseDate,
            title: original.title,
          },
          newValues: {
            ...voided,
            replacementId: change.kind === "correct" ? change.id : undefined,
          },
        });
      }
      if (change.kind !== "void") {
        const values = {
          ...change.entry,
          id: change.id,
          branchId,
          recordedBy: actor.id,
          createdAt,
          expenseDate,
          replacesId: change.kind === "correct" ? change.originalId : null,
        };
        await tx.insert(expenses).values(values);
        await tx
          .insert(auditLogs)
          .values({ ...audit, action: "EXPENSE_CREATED", entityId: change.id, newValues: values });
      }
    })
    .catch(() => ({
      error: "Could not save the expense. Check the expense history before retrying.",
    }));
  if (!result) notifyChange({ branchIds: [branchId] });
  return result;
}
