"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

const config = {
  revenue: { label: "Revenue", color: "var(--chart-4)" },
  costs: { label: "Expenses", color: "var(--chart-3)" },
  profit: { label: "Profit or loss", color: "var(--chart-2)" },
} satisfies ChartConfig;

const money = new Intl.NumberFormat("en-GH", {
  style: "currency",
  currency: "GHS",
  currencyDisplay: "code",
});
const axis = new Intl.NumberFormat("en-GH", { notation: "compact", maximumFractionDigits: 1 });
const dashes = { revenue: undefined, costs: "3 4", profit: "9 4" };

export default function PerformanceGraph({
  mode,
  data,
}: {
  mode: "branches" | "hourly" | "trend";
  data: { name: string; revenue: number; costs: number; profit: number }[];
}) {
  const branches = mode === "branches";
  const keys = (["revenue", "costs", "profit"] as const).filter(
    (key) => key === "revenue" || (mode !== "hourly" && (!branches || key === "profit")),
  );
  const tooltip = (
    <ChartTooltip
      content={
        <ChartTooltipContent
          formatter={(value, name) => {
            const key = name as keyof typeof config;
            return (
              <div className="flex w-full items-center justify-between gap-3">
                <span>{config[key].label}</span>
                <strong className="tabular-nums">{money.format(Number(value))}</strong>
              </div>
            );
          }}
        />
      }
    />
  );
  return (
    <div className="space-y-3">
      <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {keys.map((key) => (
          <li key={key} className="flex items-center gap-1.5">
            <svg aria-hidden="true" width="22" height="10">
              <line
                x1="0"
                y1="5"
                x2="22"
                y2="5"
                stroke={config[key].color}
                strokeWidth="3"
                strokeDasharray={branches ? undefined : dashes[key]}
              />
            </svg>
            {config[key].label}
          </li>
        ))}
      </ul>
      <div className="max-h-96 overflow-auto">
        <ChartContainer
          config={config}
          className="aspect-auto w-full"
          style={{ height: branches ? Math.max(135, data.length * 58 + 36) : 255 }}
        >
          {branches ? (
            <BarChart
              accessibilityLayer
              layout="vertical"
              data={data}
              margin={{ right: 22, left: 4 }}
            >
              <CartesianGrid horizontal={false} />
              <XAxis type="number" tickFormatter={axis.format} tickLine={false} axisLine={false} />
              <YAxis
                type="category"
                dataKey="name"
                width={92}
                interval={0}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value: string) =>
                  value.length > 14 ? value.slice(0, 13) + "…" : value
                }
              />
              <ReferenceLine x={0} stroke="var(--muted-foreground)" />
              {tooltip}
              {keys.map((key) => (
                <Bar
                  key={key}
                  dataKey={key}
                  fill={"var(--color-" + key + ")"}
                  maxBarSize={16}
                  radius={3}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          ) : (
            <LineChart accessibilityLayer data={data} margin={{ top: 12, right: 24, bottom: 4 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="name"
                minTickGap={14}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
              />
              <YAxis width={54} tickFormatter={axis.format} tickLine={false} axisLine={false} />
              <ReferenceLine y={0} stroke="var(--muted-foreground)" />
              {tooltip}
              {keys.map((key) => (
                <Line
                  type="linear"
                  key={key}
                  dataKey={key}
                  stroke={"var(--color-" + key + ")"}
                  strokeWidth={2.5}
                  strokeDasharray={dashes[key]}
                  dot={data.length <= 12 ? { r: 3 } : false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          )}
        </ChartContainer>
      </div>
    </div>
  );
}
