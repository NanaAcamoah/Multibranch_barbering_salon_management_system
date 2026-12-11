"use server";

import { auth } from "@clerk/nextjs/server";
import { syncClerkUser } from "@/server/auth/sync-clerk-user";

export async function syncCurrentUser() {
  const { userId } = await auth();

  if (!userId) return false;

  try {
    await syncClerkUser(userId);
    return true;
  } catch {
    console.error("Could not synchronize the signed-in Clerk user.");
    return false;
  }
}
