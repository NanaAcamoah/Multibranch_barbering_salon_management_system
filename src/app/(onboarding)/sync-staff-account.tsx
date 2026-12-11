"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { syncCurrentUser } from "./sync-current-user";

export function SyncStaffAccount() {
  const [failed, synchronize, pending] = useActionState<boolean>(syncCurrentUser, false);
  const [showStatus, setShowStatus] = useState(false);

  useEffect(() => {
    startTransition(synchronize);
    const timer = window.setTimeout(() => setShowStatus(true), 400);
    return () => window.clearTimeout(timer);
  }, [synchronize]);

  if (!failed) {
    if (!showStatus) return null;

    return (
      <p role="status" className="text-muted-foreground mt-2 text-center text-sm">
        Checking your staff account…
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-2">
      <p role="status" className="text-muted-foreground text-sm">
        We couldn’t set up your staff account. Try again.
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(synchronize)}
        className="border-input hover:bg-muted focus-visible:outline-ring min-h-11 rounded-md border px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
      >
        {pending ? "Retrying…" : "Retry account setup"}
      </button>
    </div>
  );
}
