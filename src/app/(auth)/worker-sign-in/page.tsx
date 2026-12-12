import { Show, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { Suspense } from "react";
import { WorkerSignInForm } from "./worker-sign-in-form";

export default function WorkerSignInPage() {
  return (
    <main className="bg-card text-card-foreground grid min-h-svh place-items-center px-6 py-10">
      <section aria-labelledby="worker-sign-in-title" className="w-full max-w-sm space-y-6">
        <Link href="/" className="text-primary text-sm underline underline-offset-4">
          Back to staff portal
        </Link>
        <h1 id="worker-sign-in-title" className="text-2xl font-semibold tracking-tight">
          Worker sign-in
        </h1>
        <Suspense fallback={<p className="text-muted-foreground text-sm">Loading sign-in…</p>}>
          <Show when="signed-out">
            <WorkerSignInForm />
          </Show>
          <Show when="signed-in">
            <div className="flex items-center gap-4">
              <UserButton />
              <p className="text-muted-foreground text-sm">
                Sign out to use a different worker account.
              </p>
            </div>
          </Show>
        </Suspense>
      </section>
    </main>
  );
}
