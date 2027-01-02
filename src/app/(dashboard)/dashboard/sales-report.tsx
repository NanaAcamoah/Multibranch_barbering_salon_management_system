import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CircleOff,
  Percent,
  ReceiptText,
  Scale,
  Scissors,
  Users,
  Wallet,
} from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { StatCard } from "@/components/shared/stat-card";
import { PerformanceChart } from "./performance-chart";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  getSalesSummary,
  percentageHundredths,
  periods,
  type ReportFilters,
} from "@/server/services/reports";

type Summary = Extract<Awaited<ReturnType<typeof getSalesSummary>>, { totals: unknown }>;
type Totals = Summary["totals"];
type Performance = NonNullable<Summary["performance"]>;
type BusinessSummary = Extract<Summary, { performance: Performance }>;
const currency = new Intl.NumberFormat("en-GH", {
  style: "currency",
  currency: "GHS",
  currencyDisplay: "code",
});
function decimal(amount: bigint) {
  // Pass decimal text to Intl so even consolidated totals retain the last pesewa.
  const negative = amount < BigInt(0);
  const digits = String(negative ? -amount : amount).padStart(3, "0");
  return ((negative ? "-" : "") + digits.slice(0, -2) + "." + digits.slice(-2)) as `${number}`;
}
export function formatPesewas(amount: bigint) {
  return currency.format(decimal(amount));
}
const percentage = new Intl.NumberFormat("en-GH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const date = new Intl.DateTimeFormat("en-GH", {
  timeZone: "Africa/Accra",
  day: "numeric",
  month: "short",
  year: "numeric",
});
export function reportDate(value: string) {
  return date.format(new Date(value + "T00:00:00Z"));
}
export function interval(range: Summary["range"]) {
  return reportDate(range.from) + (range.from === range.to ? "" : " – " + reportDate(range.to));
}

function change(
  current: bigint | number | null,
  previous: bigint | number | null | undefined,
  kind: "money" | "count" | "margin",
  inverse = false,
) {
  if (previous === undefined) return;
  if (previous === null) return "Previously —";
  const prior =
    kind === "money"
      ? formatPesewas(BigInt(previous))
      : kind === "margin"
        ? percentage.format(decimal(BigInt(previous))) + "%"
        : previous.toLocaleString("en-GH");
  if (current === null) return "Previously " + prior;
  const difference = BigInt(current) - BigInt(previous);
  const sign = difference > 0 ? "+" : "";
  if (difference === BigInt(0)) return <>No change · vs {prior}</>;
  const percent = percentageHundredths(difference, BigInt(previous));
  let delta: string;
  if (kind === "margin") delta = percentage.format(decimal(difference)) + " percentage points";
  else if (percent !== null && percent !== BigInt(0))
    delta = percentage.format(decimal(percent)) + "%";
  else delta = kind === "money" ? formatPesewas(difference) : difference.toLocaleString("en-GH");
  const favorable = inverse ? difference < 0 : difference > 0;
  const Arrow = difference > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <>
      <span className={favorable ? "text-positive font-medium" : "text-negative font-medium"}>
        <Arrow aria-hidden="true" className="mr-0.5 inline size-4" />
        {sign}
        {delta}
      </span>{" "}
      · vs {prior}
    </>
  );
}

function compareParams(filters: ReportFilters) {
  const params = new URLSearchParams();
  if (filters.compare === "previous") params.set("compare", "previous");
  if (filters.compare === "custom") {
    params.set("compare", "custom");
    if (typeof filters.compareFrom === "string") params.set("compareFrom", filters.compareFrom);
    if (typeof filters.compareTo === "string") params.set("compareTo", filters.compareTo);
  }
  return params;
}

function periodParams(filters: ReportFilters, params = new URLSearchParams()) {
  if (typeof filters.period === "string") params.set("period", filters.period);
  if (filters.period === "custom") {
    if (typeof filters.from === "string") params.set("from", filters.from);
    if (typeof filters.to === "string") params.set("to", filters.to);
  }
  return params;
}

function ComparisonFilter({ filters }: { filters: ReportFilters }) {
  const params = periodParams(filters, new URLSearchParams({ view: "performance" }));
  if (typeof filters.sort === "string") params.set("sort", filters.sort);
  const enabled = filters.compare !== undefined;
  const periodFields = Array.from(params, ([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
  return (
    <div className="border-border flex flex-wrap items-center gap-2 border-t pt-3">
      <Form action="/dashboard" scroll={false}>
        {periodFields}
        {!enabled && <input type="hidden" name="compare" value="previous" />}
        <Button
          type="submit"
          variant="ghost"
          role="switch"
          aria-checked={enabled}
          className="min-h-11 gap-2 transition-colors sm:min-h-9"
        >
          Compare
          <span
            aria-hidden="true"
            className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 motion-safe:transition-colors ${enabled ? "bg-primary" : "bg-muted-foreground"}`}
          >
            <span
              className={`size-4 rounded-full motion-safe:transition-transform ${enabled ? "bg-primary-foreground translate-x-4" : "bg-background"}`}
            />
          </span>
          <span aria-hidden="true" className="w-6 text-left">
            {enabled ? "On" : "Off"}
          </span>
        </Button>
      </Form>
      {enabled && (
        <>
          <Button
            asChild
            variant={filters.compare === "previous" ? "secondary" : "outline"}
            className="min-h-11 sm:min-h-9"
          >
            <Link
              href={"/dashboard?" + params + "&compare=previous"}
              scroll={false}
              prefetch={false}
              aria-current={filters.compare === "previous" ? "page" : undefined}
            >
              Previous period
            </Link>
          </Button>
          <details
            open={filters.compare === "custom"}
            key={filters.compare?.toString() ?? "off"}
            className="min-w-0"
          >
            <summary className="text-primary cursor-pointer px-2 py-2 text-sm font-medium">
              Choose dates
            </summary>
            <Form
              action="/dashboard"
              scroll={false}
              className="mt-2 flex flex-wrap items-end gap-3"
            >
              {periodFields}
              <input type="hidden" name="compare" value="custom" />
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="compareFrom">Compare from</Label>
                <Input
                  id="compareFrom"
                  name="compareFrom"
                  type="date"
                  required
                  defaultValue={typeof filters.compareFrom === "string" ? filters.compareFrom : ""}
                />
              </div>
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="compareTo">To (optional)</Label>
                <Input
                  id="compareTo"
                  name="compareTo"
                  type="date"
                  defaultValue={typeof filters.compareTo === "string" ? filters.compareTo : ""}
                />
              </div>
              <Button type="submit">Compare dates</Button>
            </Form>
          </details>
        </>
      )}
    </div>
  );
}

export function PeriodFilter({
  path,
  filters,
  cashier = false,
  owner = false,
}: {
  path: "/dashboard" | "/performance" | "/earnings";
  filters: ReportFilters;
  cashier?: boolean;
  owner?: boolean;
}) {
  if (cashier) return null;
  const period = filters.period ?? "today";
  const workforce = owner && filters.view === "workforce";
  const comparison = compareParams(owner && !workforce ? filters : {});
  if (workforce) {
    comparison.set("view", "workforce");
    for (const key of ["role", "worker", "sort"] as const) {
      const value = filters[key];
      if (typeof value === "string" && value !== "all") comparison.set(key, value);
    }
  } else {
    if (owner) comparison.set("view", "performance");
    if (path === "/dashboard" && typeof filters.sort === "string")
      comparison.set("sort", filters.sort);
  }
  return (
    <div className="space-y-3">
      <nav aria-label="Reporting period" className="flex flex-wrap gap-2">
        {Object.entries(periods)
          .filter(([key]) => key !== "custom" && (owner || key !== "last-year"))
          .map(([key, label]) => (
            <Button
              key={key}
              asChild
              variant={period === key ? "default" : "outline"}
              className="min-h-11 sm:min-h-9"
            >
              <Link
                href={
                  key === "today" && !comparison.size
                    ? path
                    : path + "?period=" + key + (comparison.size ? "&" + comparison : "")
                }
                prefetch={false}
                scroll={false}
                aria-current={period === key ? "page" : undefined}
              >
                {label}
              </Link>
            </Button>
          ))}
      </nav>
      <details open={period === "custom"} key={[period, filters.from, filters.to].join("/")}>
        <summary className="text-primary w-fit cursor-pointer text-sm font-medium">
          {periods.custom}
        </summary>
        <Form action={path} scroll={false} className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="period" value="custom" />
          {Array.from(comparison, ([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="from">{owner ? "Date" : "From"}</Label>
            <Input
              id="from"
              name="from"
              type="date"
              required
              defaultValue={typeof filters.from === "string" ? filters.from : ""}
            />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="to">{owner ? "To (optional)" : "To"}</Label>
            <Input
              id="to"
              name="to"
              type="date"
              required={!owner}
              defaultValue={typeof filters.to === "string" ? filters.to : ""}
            />
          </div>
          <Button type="submit">Apply dates</Button>
        </Form>
      </details>
      {owner && !workforce && <ComparisonFilter filters={filters} />}
    </div>
  );
}

export function SalesTotals({
  totals,
  range,
  personal,
  branch,
  showTransactions = false,
  grossCommission,
}: {
  totals: Totals;
  range: Summary["range"];
  personal: boolean;
  branch: string;
  showTransactions?: boolean;
  grossCommission?: bigint;
}) {
  const approvedSales = totals.transactions.toLocaleString("en-GH");
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm wrap-anywhere">
        {branch} · {interval(range)} · Ghana time
      </p>
      <div
        className={
          grossCommission !== undefined
            ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.5fr_1.5fr_0.8fr]"
            : showTransactions
              ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1.5fr_0.8fr]"
              : "grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        }
      >
        {showTransactions && (
          <StatCard label="Sales" value={approvedSales} icon={<ReceiptText className="size-5" />} />
        )}
        <StatCard
          label="Customers served"
          value={approvedSales}
          icon={<Users className="size-5" />}
        />
        <StatCard
          label="Services"
          value={totals.services.toLocaleString("en-GH")}
          icon={<Scissors className="size-5" />}
        />
        <StatCard
          label={personal ? "Revenue generated" : "Gross revenue"}
          value={formatPesewas(totals.revenue)}
          icon={<Banknote className="size-5" />}
        />
        {grossCommission !== undefined ? (
          <StatCard
            label="Gross commission"
            value={formatPesewas(grossCommission)}
            icon={<Percent className="size-5" />}
          />
        ) : null}
        <StatCard
          label="Voids"
          value={totals.voids.toLocaleString("en-GH")}
          icon={<CircleOff className="size-5" />}
        />
      </div>
      <p className="text-muted-foreground text-sm">
        Each approved sale counts as one customer, even with multiple services.{" "}
        {grossCommission !== undefined
          ? "Gross commission uses the rate at the time of each eligible sale, before deductions."
          : personal
            ? "Revenue generated is the value of your services. Earnings and commissions are separate."
            : "Gross revenue is the recorded value of approved services."}{" "}
        Voids are excluded from totals.
      </p>
    </div>
  );
}

const pageKeys = {
  Barber: "page",
  Branch: "branchPage",
  Day: "dayPage",
  "Week of": "weekPage",
} as const;
const barberSorts = {
  revenue: "Highest revenue",
  transactions: "Most customers",
  services: "Most services",
  name: "Barber name",
};

type SalesTableProps = {
  label: keyof typeof pageKeys;
  rows: (Totals & { name: string; id: string; present?: number })[];
  showAttendance?: boolean;
  commissions?: Map<string, bigint>;
};

export function SalesTable({ filters, ...table }: SalesTableProps & { filters: ReportFilters }) {
  const { label, rows } = table;
  if (!rows.length)
    return <p className="text-muted-foreground text-sm">No activity for this period.</p>;
  const barber = label === "Barber";
  const key = pageKeys[label];
  const pages = Math.ceil(rows.length / 20);
  const requested = filters[key];
  const page =
    typeof requested === "string" && /^\d+$/.test(requested)
      ? Math.min(pages, Math.max(1, Number(requested)))
      : 1;
  const sort =
    filters.sort === "name" || filters.sort === "transactions" || filters.sort === "services"
      ? filters.sort
      : "revenue";
  // Sort the complete authorized result before paging. Totals and highlights use every row.
  const ordered = barber
    ? rows.toSorted((a, b) => {
        if (sort !== "name" && a[sort] !== b[sort]) return a[sort] > b[sort] ? -1 : 1;
        return a.name.localeCompare(b.name, "en-GH") || a.id.localeCompare(b.id);
      })
    : rows;
  const anchor = "sales-" + key;
  function href(next: number, order: string = sort) {
    const business = barber && filters.view === "performance";
    const params = periodParams(filters, business ? compareParams(filters) : undefined);
    if (business) params.set("view", "performance");
    if (barber) params.set("sort", order);
    else {
      for (const other of ["branchPage", "dayPage", "weekPage"] as const) {
        const value = filters[other];
        if (typeof value === "string") params.set(other, value);
      }
    }
    params.set(key, String(next));
    return (barber ? "/dashboard?" : "/performance?") + params + "#" + anchor;
  }
  return (
    <div id={anchor} className="scroll-mt-32 space-y-3">
      {barber && rows.length > 1 && (
        <nav aria-label="Sort sales by barber" className="flex flex-wrap gap-2">
          {Object.entries(barberSorts).map(([value, text]) => (
            <Button
              key={value}
              asChild
              variant={sort === value ? "secondary" : "outline"}
              className="min-h-11 sm:min-h-9"
            >
              <Link
                href={href(1, value)}
                prefetch={false}
                aria-current={sort === value ? "true" : undefined}
              >
                {text}
              </Link>
            </Button>
          ))}
        </nav>
      )}
      <SalesRows key={sort + page} {...table} rows={ordered.slice((page - 1) * 20, page * 20)} />
      {pages > 1 && (
        <nav
          aria-label={"Sales by " + label + " pages"}
          className="flex flex-wrap items-center gap-3 text-sm"
        >
          {page > 1 && (
            <Button variant="outline" asChild className="min-h-11 sm:min-h-9">
              <Link href={href(page - 1)} prefetch={false}>
                Previous
              </Link>
            </Button>
          )}
          Page {page} of {pages}
          {page < pages && (
            <Button variant="outline" asChild className="min-h-11 sm:min-h-9">
              <Link href={href(page + 1)} prefetch={false}>
                Next
              </Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}

function SalesRows({ label, rows, showAttendance = false, commissions }: SalesTableProps) {
  return (
    <div className="bg-card border-border max-h-96 overflow-auto rounded-lg border">
      <Table aria-label={"Sales by " + label} className="tabular-nums [&_tr>*]:px-3">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{label}</TableHead>
            {[
              "Customers",
              "Services",
              "Revenue",
              ...(commissions ? ["Gross commission"] : []),
              "Voids",
              ...(showAttendance ? ["Days present"] : []),
            ].map((text) => (
              <TableHead key={text} scope="col" className="text-right">
                {text}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableHead scope="row" className="min-w-32 wrap-anywhere whitespace-normal">
                {row.name}
              </TableHead>
              <TableCell className="text-right">
                {row.transactions.toLocaleString("en-GH")}
              </TableCell>
              <TableCell className="text-right">{row.services.toLocaleString("en-GH")}</TableCell>
              <TableCell className="text-right">{formatPesewas(row.revenue)}</TableCell>
              {commissions ? (
                <TableCell className="text-right">
                  {commissions.has(row.id) ? formatPesewas(commissions.get(row.id)!) : "—"}
                </TableCell>
              ) : null}
              <TableCell className="text-right">{row.voids}</TableCell>
              {showAttendance ? (
                <TableCell className="text-right">{row.present ?? 0}</TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const shortDate = new Intl.DateTimeFormat("en-GH", {
  day: "numeric",
  month: "short",
  timeZone: "Africa/Accra",
});
const monthYear = new Intl.DateTimeFormat("en-GH", {
  month: "short",
  year: "numeric",
  timeZone: "Africa/Accra",
});

function trendLabel(key: string) {
  if (key.length === 2) return key + ":00";
  if (key.length === 4) return key;
  if (key.length === 7) return monthYear.format(new Date(key + "-01T00:00:00Z"));
  return shortDate.format(new Date(key + "T00:00:00Z"));
}

function heatLabel(key: string) {
  return key.length === 1
    ? weekdays[Number(key)]
    : key.length === 2
      ? key + ":00"
      : reportDate(key);
}

function Highlights({
  performance,
  barbers,
  totals,
}: {
  performance: Performance;
  barbers: NonNullable<Summary["barbers"]>;
  totals: Totals;
}) {
  const { comparison, heat, locations, hourly, byWeekday } = performance;
  const peak = Math.max(...heat.map((item) => item.customers));
  const busiest = heat.filter((item) => item.customers === peak);
  const insights: string[] = [];
  if (comparison) {
    const delta = totals.revenue - comparison.totals.revenue;
    insights.push(
      delta === BigInt(0)
        ? "Revenue was unchanged."
        : "Revenue was " +
            formatPesewas(delta < 0 ? -delta : delta) +
            (delta > 0 ? " higher" : " lower") +
            " than in the comparison period.",
    );
  }
  if (peak > 0) {
    const unit = hourly ? "hour" : byWeekday ? "weekday" : "day";
    insights.push(
      busiest.length === 1
        ? "The busiest " +
            unit +
            " was " +
            heatLabel(busiest[0].key) +
            " (" +
            peak.toLocaleString("en-GH") +
            (peak === 1 ? " customer)." : " customers).")
        : busiest.length +
            " " +
            unit +
            "s tied at " +
            peak.toLocaleString("en-GH") +
            (peak === 1 ? " customer each." : " customers each."),
    );
    const most = Math.max(...barbers.map((item) => item.transactions));
    const leaders = barbers.filter((item) => item.transactions === most);
    if (barbers.length > 1) {
      insights.push(
        (leaders.length === 1
          ? leaders[0].name + " served the most customers"
          : leaders.length + " barbers tied for most customers") +
          " (" +
          most.toLocaleString("en-GH") +
          ").",
      );
    }
  } else insights.push("No approved sales in this period.");
  const trading = locations.filter((item) => item.transactions || item.costs > 0);
  if (trading.length > 1) {
    const best = trading.reduce((a, b) => (a.profit > b.profit ? a : b));
    const leaders = trading.filter((item) => item.profit === best.profit);
    if (best.profit > 0)
      insights.push(
        (leaders.length === 1
          ? best.name + " had the highest operational profit"
          : leaders.length + " branches tied for highest operational profit") +
          " (" +
          formatPesewas(best.profit) +
          ").",
      );
  }
  return (
    <section className="border-border bg-muted space-y-3 rounded-xl border p-4 text-sm">
      <h3 className="text-base font-semibold">Highlights</h3>
      <ul className="divide-border divide-y leading-relaxed wrap-anywhere">
        {insights.map((insight) => (
          <li key={insight} className="py-3 first:pt-0 last:pb-0">
            {insight}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ActivityMap({
  performance,
  filters,
}: {
  performance: Performance;
  filters: ReportFilters;
}) {
  const { heat, hourly, byWeekday } = performance;
  const params = compareParams(filters);
  params.set("view", "performance");
  params.set("period", "custom");
  if (typeof filters.sort === "string") params.set("sort", filters.sort);
  const dayLink = "/dashboard?" + params + "&from=";
  const peak = Math.max(...heat.map((item) => item.customers));
  const offset =
    hourly || byWeekday ? 0 : (new Date(heat[0].key + "T00:00:00Z").getUTCDay() + 6) % 7;
  return (
    <Card className="border-border min-w-0 border ring-0">
      <CardHeader>
        <CardTitle>
          <h3>Customer activity</h3>
        </CardTitle>
        <CardDescription>
          {hourly
            ? "Customers by hour in Ghana time."
            : byWeekday
              ? "Customers by weekday across the selected dates."
              : "Customers by day. Select a date for hourly results."}{" "}
          Stronger shading means more customers.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {peak ? (
          <div className="max-h-80 overflow-auto">
            <div
              className={
                hourly ? "grid grid-cols-4 gap-1 sm:grid-cols-6" : "grid min-w-80 grid-cols-7 gap-1"
              }
            >
              {!hourly &&
                !byWeekday &&
                weekdays.map((day) => (
                  <span
                    key={day}
                    aria-hidden="true"
                    className="bg-card text-muted-foreground sticky top-0 py-1 text-center text-xs font-medium"
                  >
                    {day}
                  </span>
                ))}
              {heat.map(({ key, customers }, i) => {
                const tone = !customers
                  ? "bg-muted text-muted-foreground"
                  : customers === peak
                    ? "bg-primary text-primary-foreground"
                    : customers > peak / 2
                      ? "bg-chart-1/30 text-foreground"
                      : "bg-chart-1/10 text-foreground";
                const className =
                  "flex min-h-12 flex-col items-center justify-center rounded-md text-xs tabular-nums " +
                  tone;
                const content = (
                  <>
                    <span>{byWeekday || hourly ? heatLabel(key) : trendLabel(key)}</span>
                    <strong className="text-sm">{customers.toLocaleString("en-GH")}</strong>
                  </>
                );
                if (hourly || byWeekday)
                  return (
                    <span key={key} className={className}>
                      {content}
                    </span>
                  );
                return (
                  <Link
                    key={key}
                    prefetch={false}
                    href={dayLink + key}
                    className={
                      className +
                      " hover:ring-ring focus-visible:ring-ring hover:ring-2 hover:ring-inset focus-visible:ring-2 focus-visible:ring-inset"
                    }
                    style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
                    aria-label={
                      reportDate(key) +
                      ", " +
                      customers +
                      (customers === 1 ? " customer" : " customers")
                    }
                  >
                    {content}
                  </Link>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground">No customers served during this period.</p>
        )}
      </CardContent>
    </Card>
  );
}

function FinancialTable({
  rows,
  label,
  hourly = false,
}: {
  rows: {
    id: string;
    name: string;
    customers: number;
    revenue: bigint;
    costs: bigint;
    profit: bigint;
  }[];
  label: string;
  hourly?: boolean;
}) {
  return (
    <div className="border-border bg-card max-h-80 overflow-auto rounded-lg border">
      <Table aria-label={"Performance by " + label} className="tabular-nums [&_tr>*]:px-3">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{label}</TableHead>
            {["Customers", "Revenue", ...(hourly ? [] : ["Expenses", "Profit or loss"])].map(
              (text) => (
                <TableHead key={text} scope="col" className="text-right">
                  {text}
                </TableHead>
              ),
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableHead scope="row" className="min-w-28 wrap-anywhere whitespace-normal">
                {row.name}
              </TableHead>
              <TableCell className="text-right">{row.customers.toLocaleString("en-GH")}</TableCell>
              <TableCell className="text-right">{formatPesewas(row.revenue)}</TableCell>
              {!hourly && (
                <>
                  <TableCell className="text-right">{formatPesewas(row.costs)}</TableCell>
                  <TableCell className={row.profit < 0 ? "text-negative text-right" : "text-right"}>
                    {formatPesewas(row.profit)}
                  </TableCell>
                </>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function PayrollSummary({ performance }: { performance: Performance }) {
  const { payroll, comparison, locations, unallocated } = performance;
  const components = [
    ["salary", "Salaries"],
    ["commission", "Commissions"],
    ["bonuses", "Bonuses"],
    ["leavePay", "Leave pay"],
    ["recovered", "Deductions recovered"],
  ] as const;
  const figures = [
    ...components.map(([key, label]) => ({
      label,
      value: formatPesewas(payroll[key]),
      delta: change(payroll[key], comparison?.payroll[key], "money", key !== "recovered"),
    })),
    {
      label: "Profit after payroll",
      value: formatPesewas(payroll.profit),
      delta: change(payroll.profit, comparison?.payroll.profit, "money"),
    },
    {
      label: "Margin after payroll",
      value:
        payroll.marginHundredths === null
          ? "—"
          : percentage.format(decimal(payroll.marginHundredths)) + "%",
      delta: change(payroll.marginHundredths, comparison?.payroll.marginHundredths, "margin"),
    },
  ];
  return (
    <Card className="border-border min-w-0 border ring-0">
      <CardHeader>
        <CardTitle>
          <h3>Payroll costs and profit</h3>
        </CardTitle>
        <CardDescription>
          Earned pay reduces operational profit. Recovered deductions add to it. Payments and
          advances are excluded.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 tabular-nums md:grid-cols-3 xl:grid-cols-6">
          {figures.map(({ label, value, delta }) => (
            <div key={label} className="min-w-0 space-y-1 wrap-anywhere">
              <dt className="text-muted-foreground text-sm">{label}</dt>
              <dd className="text-lg font-semibold tracking-tight">{value}</dd>
              {comparison && <dd className="text-muted-foreground text-xs">{delta}</dd>}
            </div>
          ))}
        </dl>
        {unallocated && (
          <>
            {(components.some(([key]) => unallocated[key] !== BigInt(0)) ||
              !!comparison?.unallocatedImpact) && (
              <p className="text-muted-foreground text-sm">
                Unallocated impact on profit{" "}
                <strong className="text-foreground">{formatPesewas(unallocated.profit)}</strong>
                {comparison && (
                  <> · {change(unallocated.profit, comparison.unallocatedImpact, "money")}</>
                )}
                . These amounts are included only in the business total.
              </p>
            )}
            <details>
              <summary className="text-primary w-fit cursor-pointer py-2 font-medium">
                Payroll by branch
              </summary>
              <div className="border-border max-h-80 overflow-auto rounded-lg border">
                <Table aria-label="Payroll by branch" className="tabular-nums [&_tr>*]:px-3">
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Branch</TableHead>
                      {components.map(([key, label]) => (
                        <TableHead scope="col" className="text-right" key={key}>
                          {label}
                        </TableHead>
                      ))}
                      <TableHead scope="col" className="text-right">
                        Profit after payroll
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[
                      ...locations,
                      { id: "unallocated", name: "Unallocated", payroll: unallocated },
                    ].map(({ id, name, payroll: costs }) => (
                      <TableRow key={id}>
                        <TableHead scope="row" className="min-w-28 wrap-anywhere whitespace-normal">
                          {name}
                        </TableHead>
                        {components.map(([key]) => (
                          <TableCell key={key} className="text-right">
                            {formatPesewas(costs[key])}
                          </TableCell>
                        ))}
                        <TableCell className="text-right">{formatPesewas(costs.profit)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function BusinessReport({
  summary,
  filters,
}: {
  summary: BusinessSummary;
  filters: ReportFilters;
}) {
  const { branch, range, performance, totals, operations, barbers } = summary;
  const { trend, unit, locations, hourly, comparison } = performance;
  const trendRows = trend.map((row) => ({ ...row, id: row.key, name: trendLabel(row.key) }));
  const financials = [
    {
      label: "Gross revenue",
      value: formatPesewas(totals.revenue),
      delta: change(totals.revenue, comparison?.totals.revenue, "money"),
    },
    {
      label: "Expenses",
      value: formatPesewas(operations.costs),
      delta: change(operations.costs, comparison?.operations.costs, "money", true),
    },
    {
      label: "Operational profit or loss",
      value: formatPesewas(operations.profit),
      delta: change(operations.profit, comparison?.operations.profit, "money"),
    },
    {
      label: "Margin",
      value:
        operations.marginHundredths === null
          ? "—"
          : percentage.format(decimal(operations.marginHundredths)) + "%",
      delta: change(operations.marginHundredths, comparison?.operations.marginHundredths, "margin"),
    },
  ];
  const activity = [
    {
      label: "Sales / customers served",
      value: totals.transactions,
      delta: change(totals.transactions, comparison?.totals.transactions, "count"),
    },
    {
      label: "Services",
      value: totals.services,
      delta: change(totals.services, comparison?.totals.services, "count"),
    },
    {
      label: "Voids",
      value: totals.voids,
      delta: change(totals.voids, comparison?.totals.voids, "count", true),
    },
  ];
  return (
    <>
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="wrap-anywhere">
          <strong className="text-foreground font-medium">{branch}</strong> · {interval(range)}
          {comparison && <> · Compared with {interval(comparison.range)}</>} · Ghana time
        </p>
        <Link
          className="text-primary underline underline-offset-4"
          href={"/expenses?from=" + range.from + "&to=" + range.to}
        >
          View expenses
        </Link>
      </div>
      <Card className="border-border min-w-0 border ring-0">
        <CardContent>
          <dl
            aria-label="Financial summary"
            className="grid grid-cols-2 gap-x-4 gap-y-3 tabular-nums lg:grid-cols-4"
          >
            {financials.map(({ label, value, delta }) => (
              <div key={label} className="min-w-0 space-y-1 wrap-anywhere">
                <dt className="text-muted-foreground text-sm">{label}</dt>
                <dd className="text-lg font-semibold tracking-tight sm:text-xl">{value}</dd>
                {comparison && <dd className="text-muted-foreground text-xs">{delta}</dd>}
              </div>
            ))}
          </dl>
        </CardContent>
        <CardHeader className="border-border border-t pt-4">
          <CardTitle>
            <h3>{unit} trend</h3>
          </CardTitle>
          <CardDescription>
            {hourly
              ? "Revenue in GHS. Expenses and profit are recorded by day."
              : "Revenue, expenses and operational profit in GHS."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PerformanceChart mode={hourly ? "hourly" : "trend"} rows={trendRows} />
          <details>
            <summary className="text-primary w-fit cursor-pointer py-2 font-medium">
              View figures
            </summary>
            <FinancialTable
              label={hourly ? "Hour" : unit === "Weekly" ? "Week starting" : "Period"}
              hourly={hourly}
              rows={trendRows}
            />
          </details>
          <dl
            aria-label="Activity summary"
            className="border-border flex flex-wrap gap-x-8 gap-y-2 border-t pt-3 tabular-nums"
          >
            {activity.map(({ label, value, delta }) => (
              <div key={label} className="flex flex-wrap items-baseline gap-x-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-semibold">{value.toLocaleString("en-GH")}</dd>
                {comparison && <dd className="text-muted-foreground text-xs">{delta}</dd>}
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <PayrollSummary performance={performance} />
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ActivityMap performance={performance} filters={filters} />
        <Highlights performance={performance} barbers={barbers} totals={totals} />
      </div>
      {locations.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-semibold">Branch performance</h3>
          <Card className="border-border border ring-0">
            <CardContent>
              <PerformanceChart
                mode="branches"
                rows={locations.map(({ name, revenue, costs, profit }) => ({
                  name,
                  revenue,
                  costs,
                  profit,
                }))}
              />
            </CardContent>
          </Card>
          <FinancialTable
            label="Branch"
            rows={locations.map((row) => ({ ...row, customers: row.transactions }))}
          />
        </section>
      )}
    </>
  );
}

export async function DashboardSales({ searchParams }: { searchParams: Promise<ReportFilters> }) {
  const filters = await searchParams;
  const summary = await getSalesSummary(filters);
  if ("unassigned" in summary) return null;
  if ("error" in summary)
    return (
      <>
        <PeriodFilter path="/dashboard" filters={filters} owner={summary.detailed} />
        <p role="alert" className="text-destructive text-sm">
          {summary.error}
        </p>
      </>
    );
  return (
    <section className="min-w-0 space-y-5">
      <h2 className="text-lg font-semibold">
        {summary.performance
          ? "Reporting period"
          : summary.personal
            ? "My sales"
            : "Sales overview"}
      </h2>
      <PeriodFilter
        path="/dashboard"
        filters={filters}
        cashier={summary.cashier}
        owner={!!summary.performance}
      />
      {summary.performance ? (
        <BusinessReport summary={summary} filters={filters} />
      ) : (
        <SalesTotals {...summary} showTransactions />
      )}
      {!summary.performance && summary.operations ? (
        <section className="space-y-3">
          <h3 className="font-semibold">Operating results</h3>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label="Operational expenses"
              value={formatPesewas(summary.operations.costs)}
              icon={<Wallet className="size-5" />}
            />
            <StatCard
              label="Operational profit or loss"
              value={formatPesewas(summary.operations.profit)}
              icon={<Scale className="size-5" />}
            />
            <StatCard
              label="Operational margin"
              value={
                summary.operations.marginHundredths === null
                  ? "—"
                  : percentage.format(decimal(summary.operations.marginHundredths)) + "%"
              }
              icon={<Percent className="size-5" />}
            />
          </div>
          <p className="text-muted-foreground text-sm">
            Estimated from approved sales less recorded expenses. Margin is unavailable when revenue
            is zero.{" "}
            <Link
              className="text-primary underline underline-offset-4"
              href={"/expenses?from=" + summary.range.from + "&to=" + summary.range.to}
            >
              View expenses
            </Link>
          </p>
        </section>
      ) : null}
      {summary.active ? (
        <section className="space-y-3">
          <h3 className="font-semibold">Active barbers now ({summary.active.length})</h3>
          {summary.active.length ? (
            <ul className="flex flex-wrap gap-2">
              {summary.active.map((person) => (
                <li key={person.id} className="bg-muted rounded-lg px-3 py-2 text-sm wrap-anywhere">
                  {person.name} · {person.branch}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              No barbers are clocked in here right now.
            </p>
          )}
        </section>
      ) : null}
      {summary.barbers ? (
        <section className="space-y-3">
          <h3 className="font-semibold">Sales by barber</h3>
          <SalesTable label="Barber" rows={summary.barbers} filters={filters} />
        </section>
      ) : null}
    </section>
  );
}
