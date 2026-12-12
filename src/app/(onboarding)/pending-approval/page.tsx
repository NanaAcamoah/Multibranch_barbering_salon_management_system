import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireSignedInAccount } from "@/server/auth/require-active-user";

const statusMessages = {
  PENDING: "Contact the Super Admin for your Worker ID and activation code.",
  REJECTED: "Your account request was declined. Contact the Super Admin for help.",
  SUSPENDED: "Your account is suspended. Contact the Super Admin for help.",
  INACTIVE: "Your account is inactive. Contact the Super Admin for help.",
};

async function AccountStatus() {
  const account = await requireSignedInAccount();
  if (account?.status === "ACTIVE" && account.role) redirect("/dashboard");

  const message =
    account && account.status !== "ACTIVE"
      ? statusMessages[account.status]
      : "Your staff account setup is incomplete. Return to the staff portal to try again.";

  return (
    <main className="mx-auto max-w-lg space-y-4 px-6 py-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Staff account status</h1>
        <UserButton />
      </div>
      <p className="text-muted-foreground text-sm">{message}</p>
      {!account && (
        <Link href="/" className="text-primary text-sm underline underline-offset-4">
          Retry account setup
        </Link>
      )}
    </main>
  );
}

export default function PendingApprovalPage() {
  return (
    <Suspense
      fallback={<p className="text-muted-foreground p-6 text-sm">Checking account status…</p>}
    >
      <AccountStatus />
    </Suspense>
  );
}
