import "server-only";
import { and, eq, gt, isNull, lte, or } from "drizzle-orm";
import { after } from "next/server";
import Pusher from "pusher";
import { attendance, branches, branchMemberships } from "@/db/schema";
import type { requireActiveUser } from "@/server/auth/require-active-user";

const accountChannel = (id: string) => "private-account-" + id;
const branchChannel = (id: string) => "private-branch-" + id;
const ownerChannel = "private-owner";

export function liveChannels(
  account: Pick<Awaited<ReturnType<typeof requireActiveUser>>, "id" | "role">,
  options: { id: string }[],
) {
  const channels = [accountChannel(account.id)];
  if (account.role === "SUPER_ADMIN") channels.push(ownerChannel);
  if (account.role === "MANAGER" || account.role === "CASHIER") {
    for (const option of options) channels.push(branchChannel(option.id));
  }
  return channels;
}

export function liveConfigured() {
  return Boolean(
    process.env.PUSHER_APP_ID &&
    process.env.PUSHER_APP_SECRET &&
    process.env.NEXT_PUBLIC_PUSHER_APP_KEY &&
    process.env.NEXT_PUBLIC_PUSHER_APP_CLUSTER,
  );
}

export function pusherServer() {
  const appId = process.env.PUSHER_APP_ID;
  const secret = process.env.PUSHER_APP_SECRET;
  const key = process.env.NEXT_PUBLIC_PUSHER_APP_KEY;
  const cluster = process.env.NEXT_PUBLIC_PUSHER_APP_CLUSTER;
  if (!appId || !secret || !key || !cluster) return;
  return new Pusher({ appId, secret, key, cluster, useTLS: true, timeout: 4000 });
}

type Change = {
  branchIds?: string[];
  accountIds?: string[];
  workerId?: string;
  catalogue?: boolean;
  membershipBranch?: string;
};

async function recipients(change: Change) {
  const channels = new Set([ownerChannel]);
  for (const id of change.branchIds ?? []) channels.add(branchChannel(id));
  for (const id of change.accountIds ?? []) channels.add(accountChannel(id));
  if (change.catalogue || change.workerId || change.membershipBranch) {
    const { db } = await import("@/db");
    if (change.catalogue) {
      const active = await db
        .select({ id: branches.id })
        .from(branches)
        .where(eq(branches.status, "ACTIVE"));
      for (const branch of active) channels.add(branchChannel(branch.id));
    }
    if (change.workerId) {
      const id = change.workerId;
      channels.add(accountChannel(id));
      // A visiting provider may be working outside their assigned branches.
      const now = new Date();
      const [assignments, visits] = await Promise.all([
        db
          .select({ id: branchMemberships.branchId })
          .from(branchMemberships)
          .where(
            and(
              eq(branchMemberships.userId, id),
              isNull(branchMemberships.endedAt),
              lte(branchMemberships.startedAt, now),
            ),
          ),
        db
          .select({ id: attendance.branchId })
          .from(attendance)
          .where(
            and(
              eq(attendance.userId, id),
              eq(attendance.day, now.toISOString().slice(0, 10)),
              or(isNull(attendance.departedAt), gt(attendance.departedAt, now)),
            ),
          ),
      ]);
      for (const branch of [...assignments, ...visits]) channels.add(branchChannel(branch.id));
    }
    if (change.membershipBranch) {
      const members = await db
        .select({ id: branchMemberships.userId })
        .from(branchMemberships)
        .where(
          and(
            eq(branchMemberships.branchId, change.membershipBranch),
            isNull(branchMemberships.endedAt),
            lte(branchMemberships.startedAt, new Date()),
          ),
        );
      for (const member of members) channels.add(accountChannel(member.id));
    }
  }
  return [...channels];
}

// Schedule only after the transaction resolves. Delivery cannot change the write result.
export function notifyChange(change: Change) {
  if (!liveConfigured()) return;
  try {
    after(async () => {
      try {
        const server = pusherServer();
        if (!server) return;
        const channels = await recipients(change);
        for (let offset = 0; offset < channels.length; offset += 100) {
          await server.trigger(channels.slice(offset, offset + 100), "changed", {});
        }
      } catch {
        console.warn("Live update unavailable. Screens will resync automatically.");
      }
    });
  } catch {
    console.warn("Could not schedule a live update.");
  }
}
