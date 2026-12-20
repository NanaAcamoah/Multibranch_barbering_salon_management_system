"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { generateWorkerAccessCode } from "./actions";

export function WorkerAccessCode({
  workerId,
  workerLabel,
  hasPassword,
}: {
  workerId: string;
  workerLabel: string;
  hasPassword: boolean;
}) {
  const [state, action, pending] = useActionState(
    generateWorkerAccessCode.bind(null, workerId),
    {},
  );
  return (
    <section
      aria-labelledby="worker-access-heading"
      className="bg-card border-border space-y-3 rounded-lg border p-5 text-sm sm:p-6"
    >
      <h2 id="worker-access-heading" className="font-semibold">
        Staff sign-in
      </h2>
      <p className="text-muted-foreground">
        Confirm the staff member’s identity before sharing the code privately. Each new code
        replaces the previous one.
      </p>
      <form action={action}>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending
            ? "Generating…"
            : hasPassword
              ? "Generate reset code"
              : "Generate activation code"}
        </Button>
      </form>
      {state.error && (
        <p role="alert" className="text-destructive">
          {state.error}
        </p>
      )}
      {state.code && !pending && (
        <div role="status" className="space-y-1">
          <p>
            This code is for Staff ID {workerLabel}. It expires in 24 hours and can be used once.
          </p>
          <code className="bg-muted block rounded-md p-3 break-all select-all">{state.code}</code>
        </div>
      )}
    </section>
  );
}
