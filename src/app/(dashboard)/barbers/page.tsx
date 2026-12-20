import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { getBarberProfiles } from "@/server/services/barbers";
import { getBranchContext } from "@/server/services/branches";
import { BarberProfile } from "./barber-profile";

async function BarberDirectory() {
  const [profiles, { owner, selected }] = await Promise.all([
    getBarberProfiles(),
    getBranchContext(),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff"
        actions={
          owner && (
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="outline">
                <Link href="/workers">All staff</Link>
              </Button>
              <Button asChild>
                <Link href="/workers/new">Enroll staff</Link>
              </Button>
            </div>
          )
        }
      />
      {profiles.length ? (
        <ul className="grid items-start gap-4 lg:grid-cols-2">
          {profiles.map((profile) => (
            <li key={profile.id}>
              <BarberProfile profile={profile} canEdit={owner} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">
          {selected
            ? "No barbers to show at this branch."
            : owner
              ? "Choose the Barber role during enrollment to create a profile."
              : "Contact the Super Admin for a branch assignment."}
        </p>
      )}
    </div>
  );
}

export default function BarbersPage() {
  return (
    <Suspense
      fallback={
        <p className="text-muted-foreground text-sm" role="status">
          Loading staff…
        </p>
      }
    >
      <BarberDirectory />
    </Suspense>
  );
}
