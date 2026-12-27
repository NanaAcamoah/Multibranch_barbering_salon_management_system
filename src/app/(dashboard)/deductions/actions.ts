"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSuperAdmin } from "@/server/auth/require-active-user";
import { changeDeduction } from "@/server/services/deductions";

export type DeductionAction =
  | { kind: "create"; id: string }
  | { kind: "correct"; originalId: string; id: string }
  | { kind: "void"; originalId: string };

export type DeductionState = { error?: string; fieldErrors?: Record<string, string> };

export async function saveDeduction(
  action: DeductionAction,
  data: FormData,
): Promise<DeductionState> {
  await requireSuperAdmin();
  if (
    !action ||
    !["create", "correct", "void"].includes(action.kind) ||
    (action.kind !== "void" && typeof action.id !== "string") ||
    (action.kind !== "create" && typeof action.originalId !== "string") ||
    !(data instanceof FormData)
  )
    return { error: "Reload the form and try again." };
  function text(key: string) {
    const value = data.get(key);
    return typeof value === "string" ? value.trim() : "";
  }
  const workerId = text("workerId");
  const reason = text("reason");
  const changeReason = text("changeReason");
  const amount = text("amount");
  const [whole, fraction = ""] = amount.split(".");
  const amountPesewas = Number(whole + fraction.padEnd(2, "0"));
  const fieldErrors: Record<string, string> = {};
  if (action.kind === "create" && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(workerId))
    fieldErrors.workerId = "Choose a staff member.";
  if (
    action.kind !== "void" &&
    (!/^\d+(?:\.\d{1,2})?$/.test(amount) || amountPesewas <= 0 || amountPesewas > 2147483647)
  )
    fieldErrors.amount =
      "Enter a positive GHS amount up to 21,474,836.47 with at most two decimal places.";
  if (action.kind !== "void" && (!reason || reason.length > 500))
    fieldErrors.reason = "Enter a reason of up to 500 characters.";
  if (action.kind !== "create" && (!changeReason || changeReason.length > 500))
    fieldErrors.changeReason = "Explain the change in up to 500 characters.";
  if (Object.keys(fieldErrors).length) return { fieldErrors };
  const result = await changeDeduction(
    action.kind === "void"
      ? { ...action, changeReason }
      : action.kind === "correct"
        ? { ...action, amountPesewas, reason, changeReason }
        : { ...action, workerId, amountPesewas, reason },
  );
  if ("error" in result) return result;
  revalidatePath("/deductions");
  revalidatePath("/dashboard");
  revalidatePath("/earnings");
  if (action.kind !== "create") revalidatePath("/attendance");
  const saved = action.kind === "create" ? "1" : action.kind;
  redirect("/deductions?saved=" + saved + "&worker=" + result.workerId);
}
