import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { users } from "@/db/schema";

type ClerkIdentity = {
  id: string;
  banned: boolean;
  locked: boolean;
  primary_email_address_id: string | null;
  email_addresses: { id: string; verification: { status: string } | null }[];
};

async function bootstrapSuperAdmin() {
  const [clerkUserId, ...extraArgs] = process.argv.slice(2);
  if (!clerkUserId || !/^user_[a-zA-Z0-9]+$/.test(clerkUserId) || extraArgs.length) {
    throw new Error("Usage: bun run auth:bootstrap-owner <Clerk user ID>");
  }

  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey?.startsWith("sk_test_")) {
    throw new Error("Use a Clerk development instance for this command.");
  }

  const response = await fetch(`https://api.clerk.com/v1/users/${clerkUserId}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!response?.ok) {
    throw new Error("Could not look up the user. Check the Clerk development key and user ID.");
  }

  const identity = (await response.json()) as ClerkIdentity;
  const primaryEmail = identity.email_addresses.find(
    (email) => email.id === identity.primary_email_address_id,
  );
  if (
    identity.id !== clerkUserId ||
    primaryEmail?.verification?.status !== "verified" ||
    identity.banned ||
    identity.locked
  ) {
    throw new Error("Choose a Clerk user with a verified primary email and an enabled account.");
  }

  const { db } = await import("@/db");
  try {
    const [owner] = await db
      .insert(users)
      .values({ clerkUserId, role: "SUPER_ADMIN", status: "ACTIVE" })
      .onConflictDoUpdate({
        target: users.clerkUserId,
        set: { role: "SUPER_ADMIN", status: "ACTIVE", updatedAt: new Date() },
        setWhere: and(eq(users.status, "PENDING"), isNull(users.role)),
      })
      .returning({ id: users.id })
      .catch(() => {
        throw new Error(
          "Could not initialize the Super Admin. Check Neon and whether an owner already exists.",
        );
      });

    if (owner) {
      console.log("Super Admin initialized.");
      return;
    }

    const [account] = await db
      .select({ role: users.role, status: users.status })
      .from(users)
      .where(eq(users.clerkUserId, clerkUserId))
      .limit(1)
      .catch(() => {
        throw new Error("Could not check the existing account in Neon.");
      });

    if (account?.role === "SUPER_ADMIN" && account.status === "ACTIVE") {
      console.log("This account is already the active Super Admin.");
      return;
    }

    throw new Error("Only a new identity or a pending account without a role can be initialized.");
  } finally {
    await db.$client.end();
  }
}

try {
  await bootstrapSuperAdmin();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Could not initialize the Super Admin.");
  process.exitCode = 1;
}
