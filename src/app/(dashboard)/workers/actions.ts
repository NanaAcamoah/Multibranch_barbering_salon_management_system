"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSuperAdmin } from "@/server/auth/require-active-user";
import { issueWorkerAccessCode } from "@/server/services/worker-access";
import {
  deactivateWorker,
  deleteWorker,
  editWorker,
  enrollWorker,
  updateWorkerBranches,
} from "@/server/services/workers";
import { getProfilePictureError } from "./profile-picture";
import { isWorkerRole } from "./worker-roles";
import { readAgreement } from "./compensation";

export type WorkerFormState = {
  error?: string;
  fieldErrors?: Partial<
    Record<
      | "fullName"
      | "phoneNumber"
      | "guarantorName"
      | "guarantorPhoneNumber"
      | "bankName"
      | "bankBranch"
      | "accountHolder"
      | "accountNumber"
      | "profilePicture"
      | "role"
      | "employmentStartDate"
      | "compensation"
      | "branchIds",
      string
    >
  >;
};

function readText(data: FormData, field: string) {
  const entry = data.get(field);
  return typeof entry === "string" ? entry.trim() : "";
}

function isValidPhoneNumber(value: string) {
  return /^\+?[\d ().-]{7,32}$/.test(value) && value.replace(/\D/g, "").length >= 7;
}

function readBranchIds(data: FormData) {
  return [...new Set(data.getAll("branchIds").filter((entry) => typeof entry === "string"))];
}

export async function saveWorker(
  id: string,
  mode: "enroll" | "edit",
  data: FormData,
): Promise<WorkerFormState> {
  await requireSuperAdmin();
  if (mode !== "enroll" && mode !== "edit") return { error: "Choose a valid staff action." };
  const fullName = readText(data, "fullName");
  const phoneNumber = readText(data, "phoneNumber");
  const guarantorName = readText(data, "guarantorName") || null;
  const guarantorPhoneNumber = readText(data, "guarantorPhoneNumber") || null;
  const bankAction = readText(data, "bankAction");
  const version = readText(data, "bankVersion");
  const bankName = readText(data, "bankName");
  const bankBranch = readText(data, "bankBranch") || null;
  const accountHolder = readText(data, "accountHolder");
  const accountNumber = readText(data, "accountNumber");
  const bank =
    bankName || bankBranch || accountHolder || accountNumber || bankAction === "replace"
      ? { bankName, bankBranch, accountHolder, accountNumber }
      : undefined;
  const file = data.get("profilePicture");
  const profilePicture = file instanceof File && file.size ? file : undefined;
  const role = readText(data, "role");
  const managerBarber = role === "MANAGER" && data.get("managerBarber") === "on";
  const employmentStartDate =
    role === "BARBER" || managerBarber ? readText(data, "employmentStartDate") || null : null;
  const branchIds = readBranchIds(data);
  const fieldErrors: NonNullable<WorkerFormState["fieldErrors"]> = {};
  const compensation = readAgreement(data, role === "BARBER" || managerBarber);
  if (typeof compensation === "string") fieldErrors.compensation = compensation;

  if (!fullName || fullName.length > 120)
    fieldErrors.fullName = "Enter a name up to 120 characters.";
  if (!isValidPhoneNumber(phoneNumber)) {
    fieldErrors.phoneNumber = "Enter a valid phone number.";
  }
  if (guarantorName || guarantorPhoneNumber) {
    if (!guarantorName || guarantorName.length > 120) {
      fieldErrors.guarantorName = "Enter the guarantor’s full name, up to 120 characters.";
    }
    if (
      !guarantorPhoneNumber ||
      guarantorPhoneNumber.length > 32 ||
      !isValidPhoneNumber(guarantorPhoneNumber)
    ) {
      fieldErrors.guarantorPhoneNumber = "Enter a valid phone number for the guarantor.";
    }
  }
  if (
    bankAction &&
    (mode !== "edit" ||
      (bankAction !== "replace" && bankAction !== "remove") ||
      (bankAction === "remove" && bank))
  ) {
    return { error: "Check the bank details and try again." };
  }
  if (bank) {
    if (!bankName || bankName.length > 120)
      fieldErrors.bankName = "Enter a bank name up to 120 characters.";
    if (bankBranch && bankBranch.length > 120)
      fieldErrors.bankBranch = "Enter a bank branch up to 120 characters.";
    if (!accountHolder || accountHolder.length > 120)
      fieldErrors.accountHolder = "Enter the account holder’s name, up to 120 characters.";
    if (!/^\d{5,32}$/.test(accountNumber))
      fieldErrors.accountNumber = "Enter 5 to 32 digits without spaces.";
  }
  if (!isWorkerRole(role)) fieldErrors.role = "Choose a role.";
  if (employmentStartDate) {
    const date = new Date(employmentStartDate + "T00:00:00Z");
    if (
      !/^[0-9]{4}-\d{2}-\d{2}$/.test(employmentStartDate) ||
      employmentStartDate.startsWith("0000") ||
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== employmentStartDate
    ) {
      fieldErrors.employmentStartDate = "Enter a valid start date.";
    }
  }
  const pictureError = profilePicture ? getProfilePictureError(profilePicture) : undefined;
  if (pictureError) fieldErrors.profilePicture = pictureError;
  if (mode === "enroll" && !branchIds.length)
    fieldErrors.branchIds = "Choose at least one active branch.";
  if (mode === "enroll" && role === "CASHIER" && branchIds.length > 1) {
    fieldErrors.branchIds = "Choose one branch for a cashier.";
  }
  if (Object.keys(fieldErrors).length || !isWorkerRole(role) || typeof compensation === "string") {
    return { fieldErrors };
  }

  const values = {
    compensation,
    id,
    fullName,
    phoneNumber,
    guarantorName,
    guarantorPhoneNumber,
    role,
    managerBarber,
    employmentStartDate,
  };
  const result =
    mode === "enroll"
      ? await enrollWorker({ ...values, profilePicture, branchIds, bank })
      : await editWorker({
          ...values,
          profilePicture,
          bankChange:
            bankAction === "remove"
              ? { action: "remove", version }
              : bank
                ? bankAction === "replace"
                  ? { action: "replace", version, details: bank }
                  : { action: "add", details: bank }
                : undefined,
        });
  if (typeof result === "object")
    return { fieldErrors: { compensation: result.compensationError } };
  if (result === "bank-unavailable") {
    return {
      error: "Bank details changed or are unavailable. Reload the profile before editing them.",
    };
  }
  if (result === "invalid-branches") {
    return { fieldErrors: { branchIds: "Choose branches that are still active." } };
  }
  if (result === "save-failed") return { error: "Could not save the staff profile. Try again." };
  if (result === "invalid-name")
    return {
      fieldErrors: { fullName: "Enter a name with at least one letter for the Staff ID." },
    };
  if (result === "worker-id-limit")
    return {
      error: "All 90 Staff IDs for these initials are taken. Include a middle name if available.",
    };
  if (result === "not-found") return { error: "This staff member could not be found." };
  if (result === "cashier-branches") {
    return {
      fieldErrors: {
        role: "Keep at most one branch assignment before changing the role to Cashier.",
      },
    };
  }
  if (result === "invalid-picture") {
    return {
      fieldErrors: { profilePicture: "This file is not a valid JPEG, PNG, or WebP picture." },
    };
  }
  if (result === "upload-failed") {
    return {
      fieldErrors: {
        profilePicture:
          mode === "enroll"
            ? "The photo could not be uploaded. Try again or skip the photo to enroll this staff member."
            : "The photo could not be uploaded. Try again or discard the new photo to save your other changes.",
      },
    };
  }

  revalidatePath("/workers");
  revalidatePath("/payroll");
  revalidatePath("/earnings");
  revalidatePath("/barbers");
  revalidatePath("/dashboard");
  revalidatePath(`/workers/${id}`);
  const confirmation = new URLSearchParams();
  if (mode === "enroll") confirmation.set("enrolled", "1");
  if (profilePicture) confirmation.set("photo", "uploaded");
  const query = confirmation.toString();
  redirect(query ? `/workers/${id}?${query}` : `/workers/${id}`);
}

export async function deactivateStaffMember(id: string): Promise<WorkerFormState> {
  const result = await deactivateWorker(id);
  if (result === "not-found") {
    return { error: "This staff member is no longer available. Refresh the staff list." };
  }
  if (result !== "deactivated")
    return { error: "Could not deactivate this staff member. Try again." };
  revalidatePath("/payroll");
  revalidatePath("/earnings");
  revalidatePath("/workers");
  revalidatePath("/barbers");
  revalidatePath(`/workers/${id}`);
  revalidatePath(`/workers/${id}/edit`);
  revalidatePath("/dashboard");
  revalidatePath("/pos");
  revalidatePath("/deductions");
  return {};
}

export async function removeWorker(id: string): Promise<WorkerFormState> {
  const result = await deleteWorker(id);
  if (result === "related-records") {
    return {
      error:
        "Linked records prevent deletion. Close this dialog and choose Deactivate to block access and keep the history.",
    };
  }
  if (result !== "deleted") return { error: "Could not delete this staff member. Try again." };
  revalidatePath("/workers");
  revalidatePath("/barbers");
  revalidatePath(`/workers/${id}`);
  revalidatePath(`/workers/${id}/edit`);
  return {};
}

export async function generateWorkerAccessCode(
  id: string,
): Promise<{ code?: string; error?: string }> {
  const code = await issueWorkerAccessCode(id);
  return code ? { code } : { error: "Could not issue a code for this staff member." };
}

export async function saveWorkerBranches(
  id: string,
  expectedIds: string[],
  _state: WorkerFormState,
  data: FormData,
): Promise<WorkerFormState> {
  const result = await updateWorkerBranches(id, expectedIds, readBranchIds(data));
  switch (result) {
    case "saved":
      revalidatePath("/barbers");
      revalidatePath(`/workers/${id}`);
      revalidatePath(`/workers/${id}/edit`);
      return {};
    case "invalid-branches":
      return {
        fieldErrors: { branchIds: "Choose active branches and assign a cashier to one at a time." },
      };
    case "assignments-changed":
      return { error: "Assignments changed. Refresh the page before trying again." };
    case "not-found":
      return { error: "This staff member could not be found." };
    default:
      return { error: "Could not save branch assignments. Try again." };
  }
}
