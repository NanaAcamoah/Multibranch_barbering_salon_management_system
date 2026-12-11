"use client";

import { Button } from "@/components/ui/button";

export default function BranchesError({ retry }: { retry: () => void }) {
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Couldn’t load branches</h1>
      <Button onClick={retry}>Try again</Button>
    </div>
  );
}
