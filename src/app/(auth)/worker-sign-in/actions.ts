"use server";

import { auth } from "@clerk/nextjs/server";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { normalizeWorkerId } from "@/app/(dashboard)/workers/worker-id";
import {
  getWorkerSignInIdentifier,
  redeemWorkerAccessCode,
  verifyWorkerAccessCode,
} from "@/server/services/worker-access";
import { normalizeWorkerAccessCode } from "./access-code";

const accessCodeError =
  "This worker ID and code could not be verified. Check them or ask the Super Admin for a fresh code.";

export async function resolveWorkerSignIn(value: string) {
  const workerId = normalizeWorkerId(value);
  if (!workerId || (await auth()).userId) return;
  return getWorkerSignInIdentifier(workerId);
}

export async function checkWorkerAccessCode(formData: FormData) {
  if ((await auth()).userId) return { error: "Sign out before using a worker access code." };

  const workerId = normalizeWorkerId(formData.get("workerId"));
  const code = normalizeWorkerAccessCode(formData.get("accessCode"));
  if (!workerId) return { error: "Enter a worker ID in the format EHS-IT-01." };
  if (!code)
    return { error: "Enter the full activation or reset code provided by the Super Admin." };

  try {
    const verified = await verifyWorkerAccessCode(workerId, code);
    return verified ? { verified: true } : { error: accessCodeError };
  } catch {
    console.error("Could not verify a worker access code.");
    return { error: "Could not check the code. Try again." };
  }
}

export async function setWorkerPassword(formData: FormData) {
  if ((await auth()).userId) return { error: "Sign out before using a worker access code." };

  const workerId = normalizeWorkerId(formData.get("workerId"));
  const code = normalizeWorkerAccessCode(formData.get("accessCode"));
  const password = formData.get("password");
  if (!workerId) return { error: "Enter a worker ID in the format EHS-IT-01." };
  if (!code) {
    return { error: "Enter the full activation or reset code provided by the Super Admin." };
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 64) {
    return { error: "Use a password with 8 to 64 characters." };
  }
  if (password !== formData.get("confirmPassword")) return { error: "The passwords must match." };

  try {
    const saved = await redeemWorkerAccessCode(workerId, code, password);
    if (!saved) return { error: accessCodeError, verifyAgain: true };
    return { saved: true };
  } catch (error) {
    const code = isClerkAPIResponseError(error) ? error.errors[0]?.code : undefined;
    if (code === "form_password_pwned") {
      return { error: "That password appeared in a data breach. Choose a different password." };
    }
    if (code === "form_password_size_in_bytes_exceeded") {
      return { error: "That password is too large. Use fewer characters or simpler characters." };
    }
    console.error("Could not set a worker password.", code ?? "unexpected_error");
    return {
      error: "Could not save the password. Try again or ask the Super Admin for help.",
    };
  }
}
