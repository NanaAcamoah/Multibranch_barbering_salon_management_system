"use server";

import { auth } from "@clerk/nextjs/server";
import { redirect, RedirectType } from "next/navigation";
import { findAccountForClerkUser } from "@/server/auth/require-active-user";
import { syncClerkUser } from "@/server/auth/sync-clerk-user";

export async function syncCurrentUser() {
  let destination: "/dashboard" | "/pending-approval";

  try {
    const { userId } = await auth();
    if (!userId) return true;

    await syncClerkUser(userId);
    const account = await findAccountForClerkUser(userId);
    if (!account) return true;

    destination = account.status === "ACTIVE" && account.role ? "/dashboard" : "/pending-approval";
  } catch {
    console.error("Could not synchronize the signed-in Clerk user.");
    return true;
  }

  redirect(destination, RedirectType.replace);
}
