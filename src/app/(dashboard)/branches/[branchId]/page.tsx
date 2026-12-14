import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { attendanceRadiusMeters } from "@/server/services/attendance";
import { branchPinLabel, getBranch } from "@/server/services/branches";
import { lookupBranchAddress } from "../actions";
import { BranchForm } from "../branch-form";
import { BranchStatusAction } from "../branch-status-action";

type BranchRouteParams = Promise<{ branchId: string }>;

async function BranchEditor({ params }: { params: BranchRouteParams }) {
  const { branchId } = await params;
  const branch = await getBranch(branchId);
  if (!branch) notFound();

  const { id, name, code, location, contactNumber, description, status } = branch;
  const savedName = location === branchPinLabel ? "" : location.trim();
  const lookup =
    !savedName && branch.attendanceLatitude !== null && branch.attendanceLongitude !== null
      ? await lookupBranchAddress(branch.attendanceLatitude, branch.attendanceLongitude)
      : null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title={`Edit ${name}`} />
      <BranchForm
        branchId={id}
        attendanceRadiusMeters={attendanceRadiusMeters}
        canLookupAddress={Boolean(process.env.GEOAPIFY_API_KEY)}
        initialLookupError={lookup?.error}
        initialValues={{
          name,
          code,
          location: savedName || lookup?.address || "",
          contactNumber,
          description: description ?? "",
          attendanceLatitude: branch.attendanceLatitude?.toString() ?? "",
          attendanceLongitude: branch.attendanceLongitude?.toString() ?? "",
        }}
      />
      <section className="border-border space-y-3 border-t pt-5" aria-labelledby="branch-status">
        <h2 id="branch-status" className="font-semibold">
          Branch status
        </h2>
        <p className="text-muted-foreground text-sm">
          {status === "ACTIVE" ? "Active" : "Inactive"}
        </p>
        <BranchStatusAction branchId={id} branchName={name} active={status === "ACTIVE"} />
      </section>
    </div>
  );
}

export default function EditBranchPage({ params }: { params: BranchRouteParams }) {
  return (
    <Suspense fallback={<p className="text-muted-foreground p-6 text-sm">Loading branch…</p>}>
      <BranchEditor params={params} />
    </Suspense>
  );
}
