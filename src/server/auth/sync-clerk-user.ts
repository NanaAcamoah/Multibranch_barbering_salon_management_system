import "server-only";
import { users } from "@/db/schema";

const workerExternalIdPrefix = "direct-worker:";

export function workerClerkExternalId(workerId: string) {
  return workerExternalIdPrefix + workerId;
}

export async function syncClerkUser(clerkUserId: string, externalId: string | null) {
  if (externalId?.startsWith(workerExternalIdPrefix)) return;

  const { db } = await import("@/db");

  await db.insert(users).values({ clerkUserId }).onConflictDoNothing({ target: users.clerkUserId });
}
