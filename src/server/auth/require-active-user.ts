import "server-only";
import { auth } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { users } from "@/db/schema";

export async function findAccountForClerkUser(userId: string) {
  const { db } = await import("@/db");
  const [account] = await db
    .select({ id: users.id, role: users.role, status: users.status })
    .from(users)
    .where(eq(users.clerkUserId, userId))
    .limit(1);

  return account;
}

export async function requireSignedInAccount() {
  const { userId } = await auth();
  if (!userId) redirect("/");

  return findAccountForClerkUser(userId);
}

export async function requireActiveUser() {
  const account = await requireSignedInAccount();
  if (account?.status !== "ACTIVE" || !account.role) redirect("/pending-approval");

  return { id: account.id, role: account.role };
}
