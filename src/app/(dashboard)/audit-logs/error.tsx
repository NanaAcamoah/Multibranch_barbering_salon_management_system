"use client";

import { Button } from "@/components/ui/button";

export default function AuditLogsError({ retry }: { retry: () => void }) {
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight" role="alert">
        Couldn’t load audit logs
      </h1>
      <Button onClick={retry}>Try again</Button>
    </div>
  );
}
