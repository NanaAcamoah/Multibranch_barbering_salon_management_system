import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { notifyChange } from "./realtime";
import { and, asc, DrizzleQueryError, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { workerInitials } from "@/app/(dashboard)/workers/worker-id";
import type { Agreement } from "@/app/(dashboard)/workers/compensation";
import { CompensationError, getWorkerCompensation, saveCompensation } from "./payroll";
import {
  auditLogs,
  barberProfiles,
  branchMemberships,
  branches,
  compensationAgreements,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireSuperAdmin } from "@/server/auth/require-active-user";
import { deleteWorkerPicture, getWorkerPictureUrl, uploadWorkerPicture } from "./worker-pictures";

export type WorkerRole = Exclude<(typeof users.$inferSelect)["role"], "SUPER_ADMIN" | null>;

type BankDetails = {
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  bankBranch: string | null;
};

type BankChange =
  | { action: "add"; details: BankDetails }
  | { action: "replace"; details: BankDetails; version: string }
  | { action: "remove"; version: string };

function bankKey() {
  const value = process.env.STAFF_BANK_ENCRYPTION_KEY;
  if (!value) throw new Error("Missing staff bank key");
  const key = Buffer.from(value, "base64");
  if (key.length !== 32 || key.toString("base64") !== value)
    throw new Error("Invalid staff bank key");
  return key;
}

function encryptBankDetails(id: string, details: BankDetails) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", bankKey(), nonce);
  cipher.setAAD(Buffer.from(id.toLowerCase()));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(details), "utf8"), cipher.final()]);
  return "v1:" + Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64");
}

function bankSummary(id: string, stored: string | null) {
  if (stored === null) return null;
  if (!stored.startsWith("v1:")) return "unavailable" as const;
  try {
    const bytes = Buffer.from(stored.slice(3), "base64");
    const nonce = bytes.subarray(0, 12);
    const decipher = createDecipheriv("aes-256-gcm", bankKey(), nonce);
    decipher.setAAD(Buffer.from(id.toLowerCase()));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const decoded = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    const { bankName, bankBranch, accountHolder, accountNumber }: BankDetails = JSON.parse(
      decoded.toString("utf8"),
    );
    // Each save gets a fresh nonce, so a stale form cannot remove a newer account.
    return {
      bankName,
      bankBranch,
      accountHolder,
      lastFour: accountNumber.slice(-4),
      version: nonce.toString("base64url"),
    };
  } catch {
    // Keep unrelated profile edits available if the key or record needs recovery.
    return "unavailable" as const;
  }
}

const workerFields = {
  id: workerProfiles.userId,
  workerNumber: workerProfiles.workerNumber,
  workerInitials: workerProfiles.workerInitials,
  managerBarber: workerProfiles.managerBarber,
  fullName: workerProfiles.fullName,
  phoneNumber: workerProfiles.phoneNumber,
  pictureKey: workerProfiles.pictureKey,
  role: users.role,
  status: users.status,
};

const workerDetailFields = {
  ...workerFields,
  employmentStartDate: barberProfiles.employmentStartDate,
  guarantorName: workerProfiles.guarantorName,
  guarantorPhoneNumber: workerProfiles.guarantorPhoneNumber,
  bankDetailsEncrypted: workerProfiles.bankDetailsEncrypted,
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listWorkers(role?: "MANAGER" | "CASHIER", pending = false) {
  await requireSuperAdmin();
  const { db } = await import("@/db");
  const workers = await db
    .select(workerFields)
    .from(workerProfiles)
    .innerJoin(users, eq(users.id, workerProfiles.userId))
    .where(
      and(
        pending ? eq(users.status, "PENDING") : ne(users.status, "INACTIVE"),
        role ? eq(users.role, role) : undefined,
      ),
    )
    .orderBy(asc(workerProfiles.enrolledAt), asc(workerProfiles.userId));
  return Promise.all(
    workers.map(async ({ pictureKey, ...worker }) => ({
      ...worker,
      pictureUrl: pictureKey ? await getWorkerPictureUrl(pictureKey) : undefined,
    })),
  );
}

export async function getWorker(id: string) {
  await requireSuperAdmin();
  if (!uuidPattern.test(id)) return;

  const { db } = await import("@/db");
  const [worker] = await db
    .select(workerDetailFields)
    .from(workerProfiles)
    .innerJoin(users, eq(users.id, workerProfiles.userId))
    .leftJoin(barberProfiles, eq(barberProfiles.userId, users.id))
    .where(and(eq(workerProfiles.userId, id), ne(users.status, "INACTIVE")));
  if (!worker) return;

  const memberships = await db
    .select({ branchId: branchMemberships.branchId })
    .from(branchMemberships)
    .where(and(eq(branchMemberships.userId, id), isNull(branchMemberships.endedAt)));
  const { pictureKey, bankDetailsEncrypted, ...details } = worker;
  const [pictureUrl, compensation] = await Promise.all([
    pictureKey ? getWorkerPictureUrl(pictureKey) : undefined,
    getWorkerCompensation(id),
  ]);
  return {
    ...details,
    compensation,
    bank: bankSummary(id, bankDetailsEncrypted),
    pictureUrl,
    branchIds: memberships.map(({ branchId }) => branchId),
  };
}

export async function enrollWorker(values: {
  compensation?: Agreement;
  bank?: BankDetails;
  id: string;
  managerBarber: boolean;
  employmentStartDate: string | null;
  fullName: string;
  phoneNumber: string;
  guarantorName: string | null;
  guarantorPhoneNumber: string | null;
  profilePicture?: File;
  role: WorkerRole;
  branchIds: string[];
}) {
  const { id: actorId } = await requireSuperAdmin();
  const { id, fullName, phoneNumber, role, branchIds, profilePicture } = values;
  const managerBarber = role === "MANAGER" && values.managerBarber === true;
  const initials = workerInitials(fullName);
  if (!initials) return "invalid-name";
  if (!uuidPattern.test(id)) return "save-failed";
  if (
    !branchIds.length ||
    branchIds.some((branchId) => !uuidPattern.test(branchId)) ||
    (role === "CASHIER" && branchIds.length !== 1)
  )
    return "invalid-branches";

  const { db } = await import("@/db");
  let pictureKey: string | undefined;
  try {
    const [alreadyEnrolled] = await db
      .select({ id: workerProfiles.userId })
      .from(workerProfiles)
      .where(and(eq(workerProfiles.userId, id), eq(workerProfiles.enrolledBy, actorId)));
    if (alreadyEnrolled) return alreadyEnrolled.id;

    const bankDetailsEncrypted = values.bank ? encryptBankDetails(id, values.bank) : null;
    const upload = profilePicture ? await uploadWorkerPicture(profilePicture) : undefined;
    if (upload?.error) return upload.error;
    pictureKey = upload?.key;

    const result = await db.transaction(async (tx) => {
      if (!(await hasActiveBranches(tx, branchIds))) return "invalid-branches";

      // Serialize allocation on the single owner's row, including concurrent enrollment retries.
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, actorId))
        .for("no key update");
      // A deleted local profile can still have a Clerk username.
      const {
        rows: [available],
      } = await tx.execute<{ suffix: number }>(sql`
        select n as suffix from generate_series(10, 99) as n
        where not exists (
          select 1 from ${workerProfiles}
          where ${workerProfiles.workerInitials} = ${initials} and ${workerProfiles.workerNumber} = n
        ) and not exists (
          select 1 from ${auditLogs} where ${auditLogs.action} = 'WORKER_DELETED'
          and ${auditLogs.previousValues}->>'workerInitials' = ${initials}
          and ${auditLogs.previousValues}->>'workerNumber' = n::text
        )
        order by random() limit 1
      `);
      if (!available) {
        const [existing] = await tx
          .select({ id: workerProfiles.userId })
          .from(workerProfiles)
          .where(and(eq(workerProfiles.userId, id), eq(workerProfiles.enrolledBy, actorId)));
        return existing ? "already-enrolled" : "worker-id-limit";
      }
      const [account] = await tx
        .insert(users)
        .values({ id, role })
        .onConflictDoNothing({ target: users.id })
        .returning({ id: users.id });
      if (!account) {
        const [existing] = await tx
          .select({ id: workerProfiles.userId })
          .from(workerProfiles)
          .where(and(eq(workerProfiles.userId, id), eq(workerProfiles.enrolledBy, actorId)));
        return existing ? "already-enrolled" : "save-failed";
      }

      const [{ workerNumber }] = await tx
        .insert(workerProfiles)
        .values({
          userId: id,
          workerNumber: available.suffix,
          workerInitials: initials,
          managerBarber,
          fullName,
          phoneNumber,
          guarantorName: values.guarantorName,
          guarantorPhoneNumber: values.guarantorPhoneNumber,
          bankDetailsEncrypted,
          pictureKey,
          enrolledBy: actorId,
        })
        .returning({ workerNumber: workerProfiles.workerNumber });
      if (role === "BARBER" || managerBarber) {
        await tx
          .insert(barberProfiles)
          .values({ userId: id, employmentStartDate: values.employmentStartDate });
      }
      await tx
        .insert(branchMemberships)
        .values(branchIds.map((branchId) => ({ userId: id, branchId, startedBy: actorId })));
      if (values.compensation)
        await saveCompensation(tx, actorId, {
          id,
          agreement: values.compensation,
          provider: role === "BARBER" || managerBarber,
        });
      await tx.insert(auditLogs).values({
        actorId,
        action: "WORKER_DIRECTLY_ENROLLED",
        entityType: "WORKER",
        entityId: id,
        newValues: {
          workerInitials: initials,
          workerNumber,
          role,
          managerBarber,
          branchIds,
          ...(values.bank ? { bankChange: "add" } : {}),
        },
      });
      return "enrolled";
    });
    if (result === "enrolled") notifyChange({ branchIds });
    if (pictureKey && result !== "enrolled") await deleteWorkerPicture(pictureKey);
    return result === "enrolled" || result === "already-enrolled" ? id : result;
  } catch (error) {
    try {
      const [saved] = await db
        .select({ pictureKey: workerProfiles.pictureKey })
        .from(workerProfiles)
        .where(and(eq(workerProfiles.userId, id), eq(workerProfiles.enrolledBy, actorId)));
      if (pictureKey && saved?.pictureKey !== pictureKey) await deleteWorkerPicture(pictureKey);
      if (saved) return id;
    } catch {
      console.error("Could not verify whether the worker's profile picture was saved.");
    }
    if (error instanceof CompensationError) return { compensationError: error.message };
    console.error("Could not enroll the worker.");
    return "save-failed";
  }
}

type Transaction = Parameters<Parameters<(typeof import("@/db"))["db"]["transaction"]>[0]>[0];

async function lockWorker(tx: Transaction, id: string) {
  const [worker] = await tx
    .select(workerDetailFields)
    .from(users)
    .innerJoin(workerProfiles, eq(workerProfiles.userId, users.id))
    .leftJoin(barberProfiles, eq(barberProfiles.userId, users.id))
    .where(and(eq(users.id, id), ne(users.status, "INACTIVE"), ne(users.role, "SUPER_ADMIN")))
    .for("update", { of: users });
  return worker;
}

async function assignmentChangeTime(tx: Transaction) {
  const {
    rows: [{ changedAt }],
  } = await tx.execute<{ changedAt: string }>(sql`select clock_timestamp()::text as "changedAt"`);
  return sql`${changedAt}::timestamptz`;
}

export async function editWorker(values: {
  compensation?: Agreement;
  bankChange?: BankChange;
  id: string;
  managerBarber: boolean;
  employmentStartDate: string | null;
  fullName: string;
  phoneNumber: string;
  guarantorName: string | null;
  guarantorPhoneNumber: string | null;
  role: WorkerRole;
  profilePicture?: File;
}) {
  const { id: actorId } = await requireSuperAdmin();
  const { id, fullName, phoneNumber, role, profilePicture } = values;
  const managerBarber = role === "MANAGER" && values.managerBarber === true;
  const worksAsBarber = role === "BARBER" || managerBarber;
  if (!uuidPattern.test(id)) return "not-found";

  const { db } = await import("@/db");
  const upload = profilePicture ? await uploadWorkerPicture(profilePicture) : undefined;
  if (upload?.error) return upload.error;
  const pictureKey = upload?.key;

  try {
    const result = await db.transaction(async (tx) => {
      const worker = await lockWorker(tx, id);
      if (!worker) return { status: "not-found" } as const;
      const { bankChange } = values;
      if (bankChange) {
        const saved = bankSummary(id, worker.bankDetailsEncrypted);
        if (
          saved === "unavailable" ||
          (bankChange.action === "add" ? saved !== null : saved?.version !== bankChange.version)
        ) {
          return { status: "bank-unavailable" } as const;
        }
      }
      if (role === "CASHIER" && worker.role !== "CASHIER") {
        const assigned = await tx
          .select({ id: branchMemberships.id })
          .from(branchMemberships)
          .where(and(eq(branchMemberships.userId, id), isNull(branchMemberships.endedAt)))
          .limit(2);
        if (assigned.length > 1) return { status: "cashier-branches" } as const;
      }
      if (values.compensation)
        await saveCompensation(tx, actorId, {
          id,
          agreement: values.compensation,
          provider: worksAsBarber,
        });
      const guarantorChanged =
        worker.guarantorName !== values.guarantorName ||
        worker.guarantorPhoneNumber !== values.guarantorPhoneNumber;
      const startDateChanged =
        worksAsBarber && worker.employmentStartDate !== values.employmentStartDate;
      if (
        worker.fullName === fullName &&
        worker.phoneNumber === phoneNumber &&
        !bankChange &&
        !guarantorChanged &&
        !startDateChanged &&
        worker.role === role &&
        worker.managerBarber === managerBarber &&
        !pictureKey
      ) {
        return { status: "saved" } as const;
      }

      await tx
        .update(workerProfiles)
        .set({
          managerBarber,
          fullName,
          phoneNumber,
          guarantorName: values.guarantorName,
          guarantorPhoneNumber: values.guarantorPhoneNumber,
          ...(bankChange
            ? {
                bankDetailsEncrypted:
                  bankChange.action === "remove"
                    ? null
                    : encryptBankDetails(id, bankChange.details),
              }
            : {}),
          ...(pictureKey ? { pictureKey } : {}),
        })
        .where(eq(workerProfiles.userId, id));
      await tx.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, id));
      if (
        worksAsBarber &&
        (worker.role !== role || worker.managerBarber !== managerBarber || startDateChanged)
      ) {
        const employmentStartDate = values.employmentStartDate;
        await tx
          .insert(barberProfiles)
          .values({ userId: id, employmentStartDate })
          .onConflictDoUpdate({ target: barberProfiles.userId, set: { employmentStartDate } });
      }
      await tx.insert(auditLogs).values({
        actorId,
        action: "WORKER_UPDATED",
        entityType: "WORKER",
        entityId: id,
        previousValues: { role: worker.role, managerBarber: worker.managerBarber },
        newValues: {
          role,
          managerBarber,
          nameChanged: worker.fullName !== fullName,
          phoneChanged: worker.phoneNumber !== phoneNumber,
          guarantorChanged,
          ...(bankChange ? { bankChange: bankChange.action } : {}),
          startDateChanged,
          pictureChanged: Boolean(pictureKey),
        },
      });
      return {
        status: "saved",
        replacedPictureKey: pictureKey ? worker.pictureKey : undefined,
      } as const;
    });
    if (result.status === "saved") {
      if ("replacedPictureKey" in result) notifyChange({ workerId: id });
      else if (values.compensation) notifyChange({ accountIds: [id] });
      if (result.replacedPictureKey) await deleteWorkerPicture(result.replacedPictureKey);
    } else if (pictureKey) {
      await deleteWorkerPicture(pictureKey);
    }
    return result.status;
  } catch (error) {
    if (pictureKey) {
      try {
        const [current] = await db
          .select({ pictureKey: workerProfiles.pictureKey })
          .from(workerProfiles)
          .where(eq(workerProfiles.userId, id));
        if (current?.pictureKey === pictureKey) return "saved";
        await deleteWorkerPicture(pictureKey);
      } catch {
        console.error("Could not verify whether the replacement worker picture was saved.");
      }
    }
    if (error instanceof CompensationError) return { compensationError: error.message };
    console.error("Could not update the worker.");
    return "save-failed";
  }
}

export async function deactivateWorker(id: string) {
  const { id: actorId } = await requireSuperAdmin();
  if (typeof id !== "string" || !uuidPattern.test(id) || id === actorId) return "not-found";

  const { db } = await import("@/db");
  return db
    .transaction(async (tx) => {
      const [actor] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(eq(users.id, actorId), eq(users.role, "SUPER_ADMIN"), eq(users.status, "ACTIVE")),
        )
        .for("share");
      if (!actor) return "save-failed";
      const worker = await lockWorker(tx, id);
      if (!worker) return "not-found";

      const timestamp = await assignmentChangeTime(tx);
      await tx
        .update(compensationAgreements)
        .set({ endedAt: timestamp })
        .where(
          and(
            eq(compensationAgreements.workerId, id),
            isNull(compensationAgreements.endedAt),
            isNull(compensationAgreements.cancelledAt),
          ),
        );
      await tx
        .update(users)
        .set({ status: "INACTIVE", updatedAt: timestamp })
        .where(eq(users.id, id));
      await tx
        .update(workerProfiles)
        .set({ accessCodeHash: null, accessCodeExpiresAt: null })
        .where(eq(workerProfiles.userId, id));
      const ended = await tx
        .update(branchMemberships)
        .set({ endedAt: timestamp, endedBy: actor.id })
        .where(and(eq(branchMemberships.userId, id), isNull(branchMemberships.endedAt)))
        .returning({ branchId: branchMemberships.branchId });
      const branchIds = ended.map((row) => row.branchId);
      await tx.insert(auditLogs).values({
        actorId: actor.id,
        action: "WORKER_DEACTIVATED",
        entityType: "WORKER",
        entityId: id,
        previousValues: { status: worker.status, branchIds },
        newValues: { status: "INACTIVE", branchIds: [] },
      });
      return { branchIds };
    })
    .then((result) => {
      if (typeof result === "string") return result;
      notifyChange({ workerId: id, branchIds: result.branchIds });
      return "deactivated" as const;
    })
    .catch(() => {
      console.error("Could not deactivate the worker.");
      return "save-failed";
    });
}

export async function deleteWorker(id: string) {
  const { id: actorId } = await requireSuperAdmin();
  if (!uuidPattern.test(id)) return "delete-failed";

  const { db } = await import("@/db");
  return db
    .transaction(async (tx) => {
      const worker = await lockWorker(tx, id);
      if (!worker) return "deleted";

      await tx.delete(branchMemberships).where(eq(branchMemberships.userId, id));
      await tx.delete(workerProfiles).where(eq(workerProfiles.userId, id));
      await tx.delete(users).where(eq(users.id, id));
      await tx.insert(auditLogs).values({
        actorId,
        action: "WORKER_DELETED",
        entityType: "WORKER",
        entityId: id,
        previousValues: {
          status: worker.status,
          workerInitials: worker.workerInitials,
          workerNumber: worker.workerNumber,
        },
      });
      return "removed" as const;
    })
    .then((result) => {
      if (result === "removed") notifyChange({ accountIds: [id] });
      return "deleted" as const;
    })
    .catch((error: unknown) => {
      const cause = error instanceof DrizzleQueryError ? error.cause : error;
      if (
        typeof cause === "object" &&
        cause !== null &&
        "code" in cause &&
        cause.code === "23503"
      ) {
        return "related-records";
      }
      console.error("Could not remove the worker.");
      return "delete-failed";
    });
}

async function hasActiveBranches(tx: Transaction, ids: string[]) {
  if (!ids.length) return true;
  const active = await tx
    .select({ id: branches.id })
    .from(branches)
    .where(and(inArray(branches.id, ids), eq(branches.status, "ACTIVE")))
    .orderBy(asc(branches.id))
    .for("share");
  return active.length === ids.length;
}

export async function updateWorkerBranches(id: string, expectedIds: string[], branchIds: string[]) {
  const { id: actorId } = await requireSuperAdmin();
  if (!uuidPattern.test(id)) return "not-found";
  if (branchIds.some((branchId) => !uuidPattern.test(branchId))) return "invalid-branches";

  const { db } = await import("@/db");
  return db
    .transaction(async (tx) => {
      const worker = await lockWorker(tx, id);
      if (!worker) return "not-found";
      if (worker.role === "CASHIER" && branchIds.length > 1) return "invalid-branches";

      const current = await tx
        .select({ id: branchMemberships.id, branchId: branchMemberships.branchId })
        .from(branchMemberships)
        .where(and(eq(branchMemberships.userId, id), isNull(branchMemberships.endedAt)));
      const currentIds = new Set(current.map(({ branchId }) => branchId));
      if (
        currentIds.size !== expectedIds.length ||
        expectedIds.some((branchId) => !currentIds.has(branchId))
      ) {
        return "assignments-changed";
      }

      const selected = new Set(branchIds);
      const removed = current.filter(({ branchId }) => !selected.has(branchId));
      const added = branchIds.filter((branchId) => !currentIds.has(branchId));
      if (!(await hasActiveBranches(tx, added))) return "invalid-branches";
      if (!removed.length && !added.length) return "saved";

      const timestamp = await assignmentChangeTime(tx);

      if (removed.length) {
        await tx
          .update(branchMemberships)
          .set({ endedAt: timestamp, endedBy: actorId })
          .where(
            inArray(
              branchMemberships.id,
              removed.map(({ id: membershipId }) => membershipId),
            ),
          );
      }
      if (added.length) {
        await tx.insert(branchMemberships).values(
          added.map((branchId) => ({
            userId: id,
            branchId,
            startedBy: actorId,
            startedAt: timestamp,
          })),
        );
      }
      await tx.insert(auditLogs).values({
        actorId,
        action: "WORKER_BRANCH_ASSIGNMENTS_UPDATED",
        entityType: "WORKER",
        entityId: id,
        previousValues: { branchIds: [...currentIds] },
        newValues: { branchIds },
      });
      return { changed: [...added, ...removed.map((row) => row.branchId)] };
    })
    .then((result) => {
      if (typeof result === "string") return result;
      notifyChange({ branchIds: result.changed, accountIds: [id] });
      return "saved" as const;
    })
    .catch(() => {
      console.error("Could not save the worker's branch assignments.");
      return "save-failed";
    });
}
