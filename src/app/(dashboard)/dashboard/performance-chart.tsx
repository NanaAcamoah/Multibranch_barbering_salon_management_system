"use client";

import dynamic from "next/dynamic";

// Keep Recharts out of the normal dashboard's initial client bundle.
const Graph = dynamic(() => import("./performance-graph"), {
  loading: () => (
    <p
      className="text-muted-foreground flex h-64 items-center justify-center text-sm"
      role="status"
    >
      Loading chart…
    </p>
  ),
});

export function PerformanceChart({
  mode,
  rows,
}: {
  mode: "branches" | "hourly" | "trend";
  rows: { name: string; revenue: bigint; profit: bigint; costs: bigint }[];
}) {
  const data = rows.map(({ name, revenue, costs, profit }) => ({
    name,
    revenue: Number(revenue) / 100,
    costs: Number(costs) / 100,
    profit: Number(profit) / 100,
  }));
  if (!data.some((row) => row.revenue || row.costs)) {
    return (
      <p className="text-muted-foreground py-6 text-sm">
        {mode === "hourly"
          ? "No approved sales in this period."
          : "No sales or expenses in this period."}
      </p>
    );
  }
  return <Graph mode={mode} data={data} />;
}
