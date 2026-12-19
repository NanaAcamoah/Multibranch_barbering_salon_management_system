import "server-only";
import { and, asc, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import {
  auditLogs,
  branches,
  branchMemberships,
  expenseCategories,
  expenses,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireActiveUser, requireSuperAdmin } from "@/server/auth/require-active-user";
import { getBranchContext } from "./branches";
import { notifyChange } from "./realtime";
import { startOfDay } from "./transactions";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pageSize = 20;
const categoryFields = {
  id: expenseCategories.id,
  name: expenseCategories.name,
  active: expenseCategories.active,
  updatedAt: expenseCategories.updatedAt,
};

async function expenseAccess() {
  const account = await requireActiveUser();
  if (account.role !== "SUPER_ADMIN" && account.role !== "MANAGER") redirect("/dashboard");
  const { owner, selected } = await getBranchContext();
  return { account, owner, selected };
}

export type ExpenseFilters = { from?: string; to?: string; category?: string; page?: string };

export async function listExpenses(
  { from, to, category, page }: ExpenseFilters = {},
  editId?: string,
) {
  const { owner, selected } = await expenseAccess();
  if (!owner && !selected) return;
  const { db } = await import("@/db");
  const invalidDates = Boolean(
    (from && !startOfDay(from)) || (to && !startOfDay(to)) || (from && to && from > to),
  );
  const current = editId ? 1 : Math.max(1, Math.min(1000000, Math.trunc(Number(page)) || 1));
  const filter = editId
    ? uuid.test(editId)
      ? and(eq(expenses.id, editId), isNull(expenses.voidedAt))
      : sql`false`
    : and(
        invalidDates ? sql`false` : undefined,
        from && !invalidDates ? gte(expenses.expenseDate, from) : undefined,
        to && !invalidDates ? lte(expenses.expenseDate, to) : undefined,
        category
          ? uuid.test(category)
            ? eq(expenses.categoryId, category)
            : sql`false`
          : undefined,
      );
  const [categories, rows] = await Promise.all([
    db.select(categoryFields).from(expenseCategories).orderBy(asc(expenseCategories.name)),
    db
      .select({
        id: expenses.id,
        categoryId: expenses.categoryId,
        description: expenses.description,
        expenseDate: expenses.expenseDate,
        amountPesewas: expenses.amountPesewas,
        receiptReference: expenses.receiptReference,
        voidReason: expenses.voidReason,
        replacesId: expenses.replacesId,
        branch: branches.name,
        recorder: workerProfiles.fullName,
      })
      .from(expenses)
      .innerJoin(branches, eq(expenses.branchId, branches.id))
      .leftJoin(workerProfiles, eq(workerProfiles.userId, expenses.recordedBy))
      .where(and(selected && eq(expenses.branchId, selected.id), filter))
      .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt), desc(expenses.id))
      .limit(pageSize + 1)
      .offset((current - 1) * pageSize),
  ]);
  return {
    owner,
    selected,
    categories,
    invalidDates,
    page: current,
    rows: rows.slice(0, pageSize),
    hasNext: rows.length > pageSize,
  };
}

export async function saveExpenseCategory(
  id: string,
  version: string | null,
  name: string,
  active: boolean,
) {
  const { id: actorId } = await requireSuperAdmin();
  if (!uuid.test(id) || !name || name.length > 120)
    return { error: "Enter a category name up to 120 characters." };
  const { db } = await import("@/db");
  const result = await db
    .transaction(async (tx) => {
      const [actor] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(eq(users.id, actorId), eq(users.status, "ACTIVE"), eq(users.role, "SUPER_ADMIN")),
        )
        .for("share");
      if (!actor) return { error: "You can no longer manage expense categories." };
      let previousValues;
      if (version === null) {
        await tx.insert(expenseCategories).values({ id, name, active });
      } else {
        const [original] = await tx
          .select(categoryFields)
          .from(expenseCategories)
          .where(eq(expenseCategories.id, id))
          .for("update");
        if (!original || original.updatedAt.toISOString() !== version)
          return { error: "This category changed. Reload and try again." };
        previousValues = { name: original.name, active: original.active };
        await tx
          .update(expenseCategories)
          .set({ name, active, updatedAt: new Date() })
          .where(eq(expenseCategories.id, id));
      }
      await tx.insert(auditLogs).values({
        actorId,
        entityId: id,
        entityType: "EXPENSE_CATEGORY",
        action: version === null ? "EXPENSE_CATEGORY_CREATED" : "EXPENSE_CATEGORY_UPDATED",
        previousValues,
        newValues: { name, active },
      });
    })
    .catch(() => ({
      error: "Could not save the category. Check that the name is unique and try again.",
    }));
  if (!result) notifyChange({ catalogue: true });
  return result;
}

type Entry = Pick<
  typeof expenses.$inferInsert,
  "description" | "categoryId" | "expenseDate" | "amountPesewas" | "receiptReference"
>;
type Change =
  | { kind: "create"; id: string; entry: Entry }
  | { kind: "correct"; id: string; entry: Entry; originalId: string; reason: string }
  | { kind: "void"; originalId: string; reason: string };

export async function changeExpense(branchId: string, change: Change) {
  const { account, selected } = await expenseAccess();
  const denied = {
    error: "This expense or branch is unavailable. Refresh and check your branch selection.",
  };
  if (!selected || selected.id !== branchId || selected.status !== "ACTIVE") return denied;
  if (
    change.kind !== "create" &&
    (!uuid.test(change.originalId) || !change.reason.trim() || change.reason.length > 500)
  )
    return { error: "Enter a reason of up to 500 characters." };
  if (change.kind !== "void") {
    const { categoryId, expenseDate, amountPesewas, description, receiptReference } = change.entry;
    if (
      !uuid.test(change.id) ||
      !uuid.test(categoryId) ||
      !startOfDay(expenseDate) ||
      !Number.isInteger(amountPesewas) ||
      amountPesewas <= 0 ||
      amountPesewas > 2147483647 ||
      !description.trim() ||
      description.length > 500 ||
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
      if (account.role === "MANAGER") {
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
      if (change.kind !== "void") {
        const [category] = await tx
          .select({ id: expenseCategories.id })
          .from(expenseCategories)
          .where(
            and(
              eq(expenseCategories.id, change.entry.categoryId),
              eq(expenseCategories.active, true),
            ),
          )
          .for("share");
        if (!category) return { error: "Choose an active expense category." };
      }
      if (change.kind !== "create") {
        const [original] = await tx
          .select()
          .from(expenses)
          .where(
            and(
              eq(expenses.id, change.originalId),
              eq(expenses.branchId, branchId),
              isNull(expenses.voidedAt),
            ),
          )
          .for("update");
        if (!original) return denied;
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
            categoryId: original.categoryId,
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
