"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSuperAdmin, requireActiveUser } from "@/server/auth/require-active-user";
import {
  changeCommissionRates,
  approvePayroll,
  awardBonus,
  issueAdvance,
  listPayrollNotifications,
  readPayrollNotification,
  recordPayments,
  correctPayment,
  respondToPayment,
  resolveDispute,
  CompensationError,
  saveOpeningBalance,
  savePayrollDefaults,
} from "@/server/services/payroll";

export async function notificationPage(page: number, read?: string) {
  await requireActiveUser();
  if (typeof read === "string") {
    await readPayrollNotification(read);
    revalidatePath("/", "layout");
  }
  return listPayrollNotifications(page);
}

export async function recordPayrollEntry(kind: "bonus" | "advance", data: FormData) {
  await requireSuperAdmin();
  if (!(data instanceof FormData) || (kind !== "bonus" && kind !== "advance"))
    return { error: "Reload payroll." };
  try {
    if (kind === "bonus") await awardBonus(data);
    else await issueAdvance(data);
  } catch (error) {
    return {
      error:
        error instanceof CompensationError
          ? error.message
          : "Could not save this entry. Check the latest history and retry.",
    };
  }
  revalidatePath("/dashboard");
  revalidatePath("/payroll");
  revalidatePath("/earnings");
  revalidatePath("/workers", "layout");
  redirect(
    "/payroll?view=" +
      (kind === "bonus" ? "bonuses" : "advances") +
      "&saved=" +
      data.get("submissionId"),
  );
}

export async function savePayment(data: FormData) {
  if (!(data instanceof FormData)) return { error: "Reload payment history." };
  const action = data.get("action");
  if (action === "RECEIVED" || action === "DISPUTED") await requireActiveUser();
  else await requireSuperAdmin();
  const id = String(data.get("id") ?? "");
  const reason = String(data.get("reason") ?? "");
  try {
    if (action === "RECORD") await recordPayments(data);
    else if (action === "RECEIVED" || action === "DISPUTED")
      await respondToPayment(id, action, reason);
    else if (action === "CONFIRMED") await resolveDispute(id, reason);
    else if (action === "VOIDED" || action === "REPLACED")
      await correctPayment(id, reason, action === "REPLACED" ? data : undefined);
    else return { error: "Choose a payment action." };
  } catch (error) {
    return {
      error:
        error instanceof CompensationError
          ? error.message
          : "Payment could not be saved. Check the latest history and try again.",
    };
  }
  revalidatePath("/payroll");
  revalidatePath("/dashboard");
  revalidatePath("/earnings");
  revalidatePath("/workers", "layout");
  return { error: "" };
}

export async function confirmPayday(workerId: string, payday: string, version: string) {
  await requireSuperAdmin();
  try {
    await approvePayroll(workerId, payday, version);
  } catch (error) {
    return {
      error:
        error instanceof CompensationError
          ? error.message
          : "Could not approve payroll. Reload and check the latest amounts.",
    };
  }
  revalidatePath("/payroll");
  revalidatePath("/dashboard");
  revalidatePath("/earnings");
  revalidatePath("/workers/" + workerId);
  return { error: "" };
}

export async function recordOpening(workerId: string, data: FormData) {
  await requireSuperAdmin();
  if (typeof workerId !== "string" || !(data instanceof FormData))
    return { error: "Reload the staff profile and try again." };
  try {
    await saveOpeningBalance(workerId, data);
  } catch (error) {
    return {
      error:
        error instanceof CompensationError
          ? error.message
          : "Could not save the opening balance. Check the profile and try again.",
    };
  }
  revalidatePath("/dashboard");
  revalidatePath("/earnings");
  revalidatePath("/payroll");
  revalidatePath("/workers/" + workerId);
  return { error: "" };
}

export async function savePayroll(kind: "defaults" | "rates", data: FormData) {
  await requireSuperAdmin();
  if (!(data instanceof FormData) || (kind !== "defaults" && kind !== "rates"))
    return { error: "Reload Payroll and try again." };
  try {
    const error =
      kind === "defaults" ? await savePayrollDefaults(data) : await changeCommissionRates(data);
    if (error) return { error };
  } catch (error) {
    return {
      error:
        error instanceof CompensationError
          ? error.message
          : "Could not save payroll changes. Check the latest settings before trying again.",
    };
  }
  revalidatePath("/payroll");
  revalidatePath("/dashboard");
  if (kind === "rates") revalidatePath("/earnings");
  revalidatePath("/workers", "layout");
  redirect(kind === "defaults" ? "/payroll?view=settings&saved=defaults" : "/payroll?saved=rates");
}
