"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { redirect, RedirectType } from "next/navigation";
import { findAccountForClerkUser } from "@/server/auth/require-active-user";
import { syncClerkUser } from "@/server/auth/sync-clerk-user";

export async function syncCurrentUser() {
  let destination: "/dashboard" | "/pending-approval";

  try {
    const { userId } = await auth();
    if (!userId) return true;

    let account = await findAccountForClerkUser(userId);
    if (!account) {
      const identity = await currentUser();
      if (identity?.id !== userId) return true;
      await syncClerkUser(userId, identity.externalId);
      account = await findAccountForClerkUser(userId);
    }
    destination = account?.status === "ACTIVE" && account.role ? "/dashboard" : "/pending-approval";
  } catch {
    console.error("Could not synchronize the signed-in Clerk user.");
    return true;
  }

  redirect(destination, RedirectType.replace);
}
