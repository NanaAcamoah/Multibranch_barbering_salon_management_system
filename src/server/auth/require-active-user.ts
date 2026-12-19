import "server-only";
import { auth } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
import { users, workerProfiles } from "@/db/schema";

export async function findAccountForClerkUser(userId: string) {
  const { db } = await import("@/db");
  const [account] = await db
    .select({
      id: users.id,
      role: users.role,
      status: users.status,
      pictureKey: workerProfiles.pictureKey,
      managerBarber: workerProfiles.managerBarber,
    })
    .from(users)
    .leftJoin(workerProfiles, eq(workerProfiles.userId, users.id))
    .where(eq(users.clerkUserId, userId))
    .limit(1);

  return account;
}

export async function requireSignedInAccount() {
  const { userId } = await auth();
  if (!userId) redirect("/");

  return findAccountForClerkUser(userId);
}

export const requireActiveUser = cache(async function requireActiveUser() {
  const account = await requireSignedInAccount();
  if (account?.status !== "ACTIVE" || !account.role) redirect("/pending-approval");

  const canViewPerformance =
    account.role === "BARBER" || (account.role === "MANAGER" && account.managerBarber === true);
  return { id: account.id, role: account.role, pictureKey: account.pictureKey, canViewPerformance };
});

export async function requireSuperAdmin() {
  const account = await requireActiveUser();
  if (account.role !== "SUPER_ADMIN") redirect("/dashboard");

  return account;
}
