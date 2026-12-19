"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { changeExpense, saveExpenseCategory } from "@/server/services/expenses";
import { startOfDay } from "@/server/services/transactions";

export type ExpenseAction =
  | { kind: "category"; id: string; version: string | null }
  | { kind: "create"; id: string; branchId: string }
  | { kind: "correct"; id: string; branchId: string; originalId: string }
  | { kind: "void"; branchId: string; originalId: string };

export type ExpenseState = { error?: string; fieldErrors?: Record<string, string> };

export async function saveExpense(action: ExpenseAction, data: FormData): Promise<ExpenseState> {
  const { role } = await requireActiveUser();
  if (role !== "SUPER_ADMIN" && role !== "MANAGER") redirect("/dashboard");
  if (!action || !(data instanceof FormData)) return { error: "Reload and try again." };
  function text(key: string) {
    const value = data.get(key);
    return typeof value === "string" ? value.trim() : "";
  }
  const reason = text("reason");
  const fieldErrors: Record<string, string> = {};
  if ((action.kind === "correct" || action.kind === "void") && (!reason || reason.length > 500))
    fieldErrors.reason = "Enter a reason of up to 500 characters.";
  let result;
  if (action.kind === "category") {
    if (role !== "SUPER_ADMIN") redirect("/dashboard");
    const name = text("name");
    if (!name || name.length > 120)
      return { fieldErrors: { name: "Enter a name of up to 120 characters." } };
    result = await saveExpenseCategory(
      action.id,
      action.version,
      name,
      data.get("active") === "on",
    );
  } else if (action.kind === "void") {
    if (fieldErrors.reason) return { fieldErrors };
    result = await changeExpense(action.branchId, {
      kind: "void",
      originalId: action.originalId,
      reason,
    });
  } else if (action.kind === "create" || action.kind === "correct") {
    const categoryId = text("categoryId");
    const description = text("description");
    const expenseDate = text("expenseDate");
    const receiptReference = text("receiptReference") || null;
    const amount = text("amount");
    const [whole, fraction = ""] = amount.split(".");
    const amountPesewas = Number(whole + fraction.padEnd(2, "0"));
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || amountPesewas <= 0 || amountPesewas > 2147483647)
      fieldErrors.amount =
        "Enter a positive GHS amount up to 21,474,836.47 with at most two decimal places.";
    if (!categoryId) fieldErrors.categoryId = "Choose an active category.";
    if (!description || description.length > 500)
      fieldErrors.description = "Describe the expense in up to 500 characters.";
    if (!startOfDay(expenseDate)) fieldErrors.expenseDate = "Enter a valid expense date.";
    if (receiptReference && receiptReference.length > 120)
      fieldErrors.receiptReference = "Use 120 characters or fewer.";
    if (Object.keys(fieldErrors).length) return { fieldErrors };
    const entry = { categoryId, description, expenseDate, receiptReference, amountPesewas };
    result = await changeExpense(
      action.branchId,
      action.kind === "create"
        ? { kind: "create", id: action.id, entry }
        : { kind: "correct", id: action.id, entry, reason, originalId: action.originalId },
    );
  } else return { error: "Invalid expense action." };
  if (result) return result;
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  redirect("/expenses?saved=" + action.kind);
}
