import "server-only";
import { and, asc, desc, eq, exists, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { redirect } from "next/navigation";
import { barberProfiles, branchMemberships, branches, users, workerProfiles } from "@/db/schema";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { getBranchContext } from "./branches";
import { getWorkerPictureUrl } from "./worker-pictures";

// Retained profiles alone do not qualify a former barber to provide services.
export const worksAsBarber = or(
  eq(users.role, "BARBER"),
  and(eq(users.role, "MANAGER"), eq(workerProfiles.managerBarber, true)),
);

const profileFields = {
  id: barberProfiles.userId,
  fullName: workerProfiles.fullName,
  workerNumber: workerProfiles.workerNumber,
  workerInitials: workerProfiles.workerInitials,
  phoneNumber: workerProfiles.phoneNumber,
  status: users.status,
  employmentStartDate: barberProfiles.employmentStartDate,
};

type Assignment = {
  id: string;
  name: string;
  code: string;
  startedAt: Date;
  endedAt: Date | null;
  status: "ACTIVE" | "INACTIVE";
};

export async function getBarberProfiles(own = false) {
  const account = await requireActiveUser();
  const owner = account.role === "SUPER_ADMIN";
  if (account.role !== "MANAGER" && (own ? account.role !== "BARBER" : !owner))
    redirect("/dashboard");
  const { selected } = await getBranchContext();
  if (!owner && !own && !selected) return [];

  const { db } = await import("@/db");
  const branchId = own ? undefined : selected?.id;
  const now = new Date();
  const profiles = await db
    .select({ ...profileFields, pictureKey: workerProfiles.pictureKey })
    .from(barberProfiles)
    .innerJoin(workerProfiles, eq(workerProfiles.userId, barberProfiles.userId))
    .innerJoin(users, eq(users.id, barberProfiles.userId))
    .where(
      and(
        worksAsBarber,
        owner ? ne(users.status, "INACTIVE") : eq(users.status, "ACTIVE"),
        own ? eq(users.id, account.id) : undefined,
        branchId
          ? exists(
              db
                .select({ id: branchMemberships.id })
                .from(branchMemberships)
                .where(
                  and(
                    eq(branchMemberships.userId, users.id),
                    eq(branchMemberships.branchId, branchId),
                    isNull(branchMemberships.endedAt),
                    lte(branchMemberships.startedAt, now),
                  ),
                ),
            )
          : undefined,
      ),
    )
    .orderBy(asc(workerProfiles.fullName), asc(workerProfiles.workerNumber));

  if (!profiles.length) return [];
  const history = await db
    .select({
      userId: branchMemberships.userId,
      id: branchMemberships.id,
      name: branches.name,
      code: branches.code,
      status: branches.status,
      startedAt: branchMemberships.startedAt,
      endedAt: branchMemberships.endedAt,
    })
    .from(branchMemberships)
    .innerJoin(branches, eq(branches.id, branchMemberships.branchId))
    .where(
      and(
        inArray(
          branchMemberships.userId,
          profiles.map(({ id }) => id),
        ),
        !own && account.role === "MANAGER" && selected
          ? eq(branchMemberships.branchId, selected.id)
          : undefined,
      ),
    )
    .orderBy(desc(branchMemberships.startedAt));

  const assignments = new Map<string, Assignment[]>();
  for (const { userId, ...assignment } of history) {
    const rows = assignments.get(userId) ?? [];
    rows.push(assignment);
    assignments.set(userId, rows);
  }
  return Promise.all(
    profiles.map(async ({ pictureKey, ...profile }) => ({
      ...profile,
      pictureUrl: pictureKey ? await getWorkerPictureUrl(pictureKey) : undefined,
      assignments: assignments.get(profile.id) ?? [],
    })),
  );
}
