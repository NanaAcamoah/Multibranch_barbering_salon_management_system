"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { syncCurrentUser } from "./sync-current-user";

export function SyncStaffAccount() {
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const synchronize = useCallback(() => {
    startTransition(async () => {
      const synchronized = await syncCurrentUser().catch(() => false);
      setFailed(!synchronized);
    });
  }, [startTransition]);

  useEffect(synchronize, [synchronize]);

  if (!failed) return null;

  return (
    <div className="mt-4 space-y-2">
      <p role="status" className="text-muted-foreground text-sm">
        We couldn’t set up your staff account. Try again.
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={synchronize}
        className="border-input hover:bg-muted focus-visible:outline-ring min-h-11 rounded-md border px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
      >
        {pending ? "Retrying…" : "Retry account setup"}
      </button>
    </div>
  );
}
