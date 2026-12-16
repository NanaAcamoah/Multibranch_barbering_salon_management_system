import "server-only";
import { clerkClient } from "@clerk/nextjs/server";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, inArray, ne, sql } from "drizzle-orm";
import {
  workerAccessCodeAlphabet,
  workerAccessCodeLength,
} from "@/app/(auth)/worker-sign-in/access-code";
import { auditLogs, users, workerProfiles } from "@/db/schema";
import { requireSuperAdmin } from "@/server/auth/require-active-user";
import { workerClerkExternalId } from "@/server/auth/sync-clerk-user";

function hashCode(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

function matchWorkerId(workerId: string) {
  if (workerId.startsWith("EG-")) return eq(workerProfiles.legacyWorkerId, workerId);
  const [, initials, number] = workerId.split("-");
  return and(
    eq(workerProfiles.workerNumber, Number(number)),
    eq(workerProfiles.workerInitials, initials),
  );
}

export async function getWorkerSignInIdentifier(workerId: string) {
  const { db } = await import("@/db");
  const [profile] = await db
    .select({ legacyWorkerId: workerProfiles.legacyWorkerId })
    .from(workerProfiles)
    .where(matchWorkerId(workerId));
  if (!profile) return;
  return (profile.legacyWorkerId ?? workerId).toLowerCase();
}

function matchAccessCode(workerId: string, code: string) {
  return and(
    matchWorkerId(workerId),
    eq(workerProfiles.accessCodeHash, hashCode(code)),
    gt(workerProfiles.accessCodeExpiresAt, sql`clock_timestamp()`),
  );
}

function findWorkerForAccessCode(
  db: Pick<(typeof import("@/db"))["db"], "select">,
  codeMatch: ReturnType<typeof matchAccessCode>,
) {
  return db
    .select({
      id: users.id,
      clerkUserId: users.clerkUserId,
      legacyWorkerId: workerProfiles.legacyWorkerId,
    })
    .from(users)
    .innerJoin(workerProfiles, eq(workerProfiles.userId, users.id))
    .where(
      and(
        codeMatch,
        ne(users.role, "SUPER_ADMIN"),
        sql`((${users.status} = 'ACTIVE' AND ${users.clerkUserId} IS NOT NULL)
          OR (${users.status} = 'PENDING' AND ${users.clerkUserId} IS NULL))`,
      ),
    );
}

export async function verifyWorkerAccessCode(workerId: string, code: string) {
  const { db } = await import("@/db");
  const [worker] = await findWorkerForAccessCode(db, matchAccessCode(workerId, code));
  return Boolean(worker);
}

export async function issueWorkerAccessCode(workerId: string) {
  const { id: actorId } = await requireSuperAdmin();
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(workerId)) return;

  const { db } = await import("@/db");
  const code = Array.from(
    randomBytes(workerAccessCodeLength),
    (byte) => workerAccessCodeAlphabet[byte % workerAccessCodeAlphabet.length],
  ).join("");

  return db
    .transaction(async (tx) => {
      const [worker] = await tx
        .select({ clerkUserId: users.clerkUserId, status: users.status })
        .from(users)
        .innerJoin(workerProfiles, eq(workerProfiles.userId, users.id))
        .where(
          and(
            eq(users.id, workerId),
            ne(users.role, "SUPER_ADMIN"),
            inArray(users.status, ["PENDING", "ACTIVE"]),
          ),
        )
        .for("update", { of: users });

      if (!worker || (worker.status === "ACTIVE") !== Boolean(worker.clerkUserId)) return;

      await tx
        .update(workerProfiles)
        .set({
          accessCodeHash: hashCode(code),
          accessCodeExpiresAt: sql`clock_timestamp() + interval '24 hours'`,
        })
        .where(eq(workerProfiles.userId, workerId));
      await tx.insert(auditLogs).values({
        actorId,
        action: worker.clerkUserId
          ? "WORKER_PASSWORD_RESET_CODE_ISSUED"
          : "WORKER_ACTIVATION_CODE_ISSUED",
        entityType: "WORKER",
        entityId: workerId,
      });

      return `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
    })
    .catch(() => {
      console.error("Could not issue a worker access code.");
    });
}

export async function redeemWorkerAccessCode(workerId: string, code: string, password: string) {
  const { db } = await import("@/db");
  const codeMatch = matchAccessCode(workerId, code);

  return db.transaction(async (tx) => {
    const [worker] = await findWorkerForAccessCode(tx, codeMatch).for("update", { of: users });
    if (!worker) return false;

    // Recheck after acquiring the same account lock used by code issuance and worker deletion.
    const [consumed] = await tx
      .update(workerProfiles)
      .set({ accessCodeHash: null, accessCodeExpiresAt: null })
      .where(and(eq(workerProfiles.userId, worker.id), codeMatch))
      .returning({ id: workerProfiles.userId });
    if (!consumed) return false;

    const clerk = await clerkClient();
    if (worker.clerkUserId) {
      await clerk.users.updateUser(worker.clerkUserId, { password, signOutOfOtherSessions: true });
      return true;
    }

    const externalId = workerClerkExternalId(worker.id);
    // Recover accounts created before a failed database commit by the app-assigned external ID.
    const {
      data: [existing],
    } = await clerk.users.getUserList({ externalId: [externalId] });
    const identity = existing
      ? await clerk.users.updateUser(existing.id, { password, signOutOfOtherSessions: true })
      : await clerk.users.createUser({
          externalId,
          username: (worker.legacyWorkerId ?? workerId).toLowerCase(),
          password,
        });

    await tx
      .update(users)
      .set({ clerkUserId: identity.id, status: "ACTIVE", updatedAt: sql`clock_timestamp()` })
      .where(eq(users.id, worker.id));
    return true;
  });
}
