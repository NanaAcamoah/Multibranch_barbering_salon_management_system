import "server-only";
import { users } from "@/db/schema";

export async function syncClerkUser(clerkUserId: string) {
  const { db } = await import("@/db");

  await db.insert(users).values({ clerkUserId }).onConflictDoNothing({ target: users.clerkUserId });
}
