import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { requireSuperAdmin } from "@/server/auth/require-active-user";
import { attendanceRadiusMeters } from "@/server/services/attendance";
import { BranchForm } from "../branch-form";

async function NewBranchContent() {
  await requireSuperAdmin();

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Add branch" />
      <BranchForm
        attendanceRadiusMeters={attendanceRadiusMeters}
        canLookupAddress={Boolean(process.env.GEOAPIFY_API_KEY)}
      />
    </div>
  );
}

export default function NewBranchPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground p-6 text-sm">Loading branch form…</p>}>
      <NewBranchContent />
    </Suspense>
  );
}
