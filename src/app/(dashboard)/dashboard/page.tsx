import { UserButton } from "@clerk/nextjs";
import { Suspense } from "react";
import { requireActiveUser } from "@/server/auth/require-active-user";

const roleLabels = {
  SUPER_ADMIN: "Super Admin",
  MANAGER: "Branch Manager",
  BARBER: "Barber",
  CASHIER: "Cashier",
};

async function DashboardContent() {
  const { role } = await requireActiveUser();

  return (
    <main className="mx-auto max-w-4xl space-y-4 px-6 py-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">
          {role === "SUPER_ADMIN" ? "Super Admin dashboard" : "Dashboard"}
        </h1>
        <UserButton />
      </div>
      <p className="text-muted-foreground text-sm">Signed in as {roleLabels[role]}.</p>
    </main>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground p-6 text-sm">Loading dashboard…</p>}>
      <DashboardContent />
    </Suspense>
  );
}
