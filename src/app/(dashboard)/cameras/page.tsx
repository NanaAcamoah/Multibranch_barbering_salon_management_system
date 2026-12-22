import { Cctv } from "lucide-react";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { requireSuperAdmin } from "@/server/auth/require-active-user";

async function LiveCameras() {
  await requireSuperAdmin();

  return (
    <div className="space-y-6">
      <PageHeader title="Live Cameras" />
      <div className="bg-card border-border flex flex-col items-center gap-4 rounded-lg border px-4 py-16 text-center">
        <Cctv aria-hidden="true" className="text-muted-foreground size-10" />
        <p className="text-card-foreground text-lg font-semibold">Coming up soon</p>
      </div>
    </div>
  );
}

export default function CamerasPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground text-sm">Loading page…</p>}>
      <LiveCameras />
    </Suspense>
  );
}
