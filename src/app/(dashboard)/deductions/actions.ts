"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSuperAdmin } from "@/server/auth/require-active-user";
import { recordManualDeduction } from "@/server/services/deductions";

export type DeductionState = { error?: string; fieldErrors?: Record<string, string> };

export async function saveDeduction(id: string, data: FormData): Promise<DeductionState> {
  await requireSuperAdmin();
  if (!(data instanceof FormData)) return { error: "Reload the form and try again." };
  function text(key: string) {
    const value = data.get(key);
    return typeof value === "string" ? value.trim() : "";
  }
  const workerId = text("workerId");
  const reason = text("reason");
  const amount = text("amount");
  const [whole, fraction = ""] = amount.split(".");
  const amountPesewas = Number(whole + fraction.padEnd(2, "0"));
  const fieldErrors: Record<string, string> = {};
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(workerId))
    fieldErrors.workerId = "Choose a staff member.";
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || amountPesewas <= 0 || amountPesewas > 2147483647)
    fieldErrors.amount =
      "Enter a positive GHS amount up to 21,474,836.47 with at most two decimal places.";
  if (!reason || reason.length > 500)
    fieldErrors.reason = "Enter a reason of up to 500 characters.";
  if (Object.keys(fieldErrors).length) return { fieldErrors };
  const error = await recordManualDeduction(id, workerId, amountPesewas, reason);
  if (error) return { error };
  revalidatePath("/deductions");
  redirect("/deductions?saved=1&worker=" + workerId);
}
