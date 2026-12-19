import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";

export function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: ReactNode;
}) {
  return (
    <Card className="border-border min-w-0 border ring-0">
      <CardContent className="flex items-start justify-between gap-3">
        <dl className="min-w-0 space-y-2">
          <dt className="text-muted-foreground text-sm">{label}</dt>
          <dd className="text-3xl font-semibold tracking-tight wrap-anywhere tabular-nums">
            {value}
          </dd>
        </dl>
        <span aria-hidden="true" className="bg-accent text-accent-foreground rounded-lg p-2">
          {icon}
        </span>
      </CardContent>
    </Card>
  );
}
