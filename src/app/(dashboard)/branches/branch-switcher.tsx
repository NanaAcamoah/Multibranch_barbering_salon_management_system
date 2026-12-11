"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useTransition } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type BranchOption = { id: string; name: string; code: string; status: "ACTIVE" | "INACTIVE" };

export function BranchSwitcher({
  branches,
  selectedId,
  children,
}: {
  branches: BranchOption[];
  selectedId?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function selectBranch(id: string) {
    const destination = id === "all" ? "/branches" : `/branches?branch=${encodeURIComponent(id)}`;
    startTransition(() => router.replace(destination, { scroll: false }));
  }

  return (
    <div className="space-y-4" aria-busy={pending}>
      <div className="grid gap-2">
        <Label htmlFor="branch-switcher">Branch</Label>
        <Select value={selectedId ?? "all"} onValueChange={selectBranch} disabled={pending}>
          <SelectTrigger id="branch-switcher" className="w-full sm:max-w-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Branches</SelectItem>
            {branches.map(({ id, name, code, status }) => (
              <SelectItem key={id} value={id}>
                {name} ({code}){status === "INACTIVE" ? " · Inactive" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div hidden={pending}>{children}</div>
      {pending && (
        <p role="status" className="text-muted-foreground text-sm">
          Loading branches…
        </p>
      )}
    </div>
  );
}
