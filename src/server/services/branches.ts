import "server-only";
import { asc, DrizzleQueryError, eq } from "drizzle-orm";
import { auditLogs, branches } from "@/db/schema";
import { requireSuperAdmin } from "@/server/auth/require-active-user";

type BranchDetails = Pick<
  typeof branches.$inferInsert,
  | "name"
  | "code"
  | "location"
  | "contactNumber"
  | "description"
  | "attendanceLatitude"
  | "attendanceLongitude"
>;

type BranchChange =
  | { type: "create"; values: BranchDetails }
  | { type: "edit"; id: string; values: BranchDetails }
  | { type: "status"; id: string; values: { status: typeof branches.$inferSelect.status } };

const branchFields = {
  id: branches.id,
  name: branches.name,
  code: branches.code,
  location: branches.location,
  attendanceLatitude: branches.attendanceLatitude,
  attendanceLongitude: branches.attendanceLongitude,
  contactNumber: branches.contactNumber,
  description: branches.description,
  status: branches.status,
};

const branchIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const branchPinLabel = "Pinned on map";

export async function listBranches() {
  await requireSuperAdmin();
  const { db } = await import("@/db");
  return db
    .select({
      id: branches.id,
      name: branches.name,
      code: branches.code,
      location: branches.location,
      attendanceLatitude: branches.attendanceLatitude,
      attendanceLongitude: branches.attendanceLongitude,
      status: branches.status,
    })
    .from(branches)
    .orderBy(asc(branches.name), asc(branches.code));
}

export async function getBranch(id: string) {
  await requireSuperAdmin();
  if (!branchIdPattern.test(id)) return undefined;

  const { db } = await import("@/db");
  const [branch] = await db.select(branchFields).from(branches).where(eq(branches.id, id)).limit(1);
  return branch;
}

export async function saveBranch(change: BranchChange) {
  const { id: actorId } = await requireSuperAdmin();
  if (change.type !== "create" && !branchIdPattern.test(change.id)) return false;

  const { db } = await import("@/db");
  return db
    .transaction(async (tx) => {
      if (change.type === "create") {
        const [{ id, ...details }] = await tx
          .insert(branches)
          .values(change.values)
          .returning(branchFields);
        await tx.insert(auditLogs).values({
          actorId,
          action: "BRANCH_CREATED",
          entityType: "BRANCH",
          entityId: id,
          branchId: id,
          newValues: details,
        });
        return true;
      }

      const [current] = await tx
        .select(branchFields)
        .from(branches)
        .where(eq(branches.id, change.id))
        .for("update");
      if (!current) return false;

      const { id, ...previousValues } = current;
      const unchanged = Object.entries(change.values).every(
        ([key, value]) => previousValues[key as keyof typeof previousValues] === value,
      );
      if (unchanged) return true;

      const [{ id: branchId, ...newValues }] = await tx
        .update(branches)
        .set({ ...change.values, updatedAt: new Date() })
        .where(eq(branches.id, id))
        .returning(branchFields);

      const action =
        change.type === "edit"
          ? "BRANCH_UPDATED"
          : change.values.status === "ACTIVE"
            ? "BRANCH_ACTIVATED"
            : "BRANCH_DEACTIVATED";
      await tx.insert(auditLogs).values({
        actorId,
        action,
        entityType: "BRANCH",
        entityId: branchId,
        branchId,
        previousValues,
        newValues,
      });
      return true;
    })
    .catch((error: unknown) => {
      const cause = error instanceof DrizzleQueryError ? error.cause : error;
      if (
        typeof cause === "object" &&
        cause !== null &&
        "constraint" in cause &&
        cause.constraint === "branches_code_unique"
      ) {
        return "duplicate-code" as const;
      }

      console.error("Could not save the branch change.");
      return "save-failed" as const;
    });
}
