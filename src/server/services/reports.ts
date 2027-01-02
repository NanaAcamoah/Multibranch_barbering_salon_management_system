import "server-only";
import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { formatWorkerId } from "@/app/(dashboard)/workers/worker-id";
import { isWorkerRole } from "@/app/(dashboard)/workers/worker-roles";
import {
  attendance,
  timeOffRequests,
  barberProfiles,
  branchMemberships,
  branches,
  compensationAgreements,
  expenses,
  haircutTransactions as sales,
  haircutTransactionItems as lines,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireActiveUser, requireSuperAdmin } from "@/server/auth/require-active-user";
import { worksAsBarber } from "./barbers";
import { getBranchContext } from "./branches";
import { openAttendance, requirePosOperator } from "./pos";
import { startOfDay } from "./transactions";
import { staffStartTime } from "./attendance";
import {
  commissionForSale,
  emptyPayrollCosts,
  listCommissions,
  listPayrollDeductions,
  payrollCosts,
} from "./payroll";

export type ReportFilters = {
  worker?: string | string[];
  role?: string | string[];
  sort?: string | string[];
  page?: string | string[];
  branchPage?: string | string[];
  dayPage?: string | string[];
  weekPage?: string | string[];
  view?: string | string[];
  period?: string | string[];
  from?: string | string[];
  to?: string | string[];
  compare?: string | string[];
  compareFrom?: string | string[];
  compareTo?: string | string[];
};

export const periods = {
  today: "Today",
  yesterday: "Yesterday",
  week: "This week",
  "last-week": "Last week",
  month: "This month",
  "last-month": "Last month",
  year: "This year",
  "last-year": "Last year",
  custom: "Custom dates",
};

const dayMs = 86400000;
const dateKey = (value: Date) => value.toISOString().slice(0, 10);
const monday = (date: Date) => new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * dayMs);

export function reportRange(filters: ReportFilters, now: Date, owner = false) {
  // Ghana uses UTC year-round. Include the entire final day, up to the next midnight.
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  let start = today;
  let end = new Date(today.getTime() + dayMs);
  const period = filters.period ?? "today";
  switch (period) {
    case "today":
      break;
    case "yesterday":
      start = new Date(today.getTime() - dayMs);
      end = today;
      break;
    case "week":
    case "last-week":
      start = monday(today);
      if (period === "last-week") start = new Date(start.getTime() - 7 * dayMs);
      end = new Date(start.getTime() + 7 * dayMs);
      break;
    case "month":
    case "last-month": {
      const index = period === "month" ? month : month - 1;
      start = new Date(Date.UTC(year, index, 1));
      end = new Date(Date.UTC(year, index + 1, 1));
      break;
    }
    case "year":
    case "last-year": {
      if (!owner && period === "last-year") return;
      const index = period === "year" ? year : year - 1;
      start = new Date(Date.UTC(index, 0, 1));
      end = new Date(Date.UTC(index + 1, 0, 1));
      break;
    }
    case "custom": {
      const from = typeof filters.from === "string" && startOfDay(filters.from);
      const to =
        owner && !filters.to ? from : typeof filters.to === "string" && startOfDay(filters.to);
      if (!from || !to || from > to) return;
      start = from;
      end = new Date(to.getTime() + dayMs);
      break;
    }
    default:
      return;
  }
  if (owner && period !== "custom" && end > now) end = new Date(today.getTime() + dayMs);
  return { period, start, end, from: dateKey(start), to: dateKey(new Date(end.getTime() - dayMs)) };
}

type Range = NonNullable<ReturnType<typeof reportRange>>;

function comparisonRange(filters: ReportFilters, range: Range, now: Date) {
  if (filters.compare === "custom")
    return reportRange(
      { period: "custom", from: filters.compareFrom, to: filters.compareTo },
      now,
      true,
    );
  if (filters.compare !== "previous") return;
  const { start, end, period } = range;
  const previous = new Date(start);
  let until = new Date(start);
  if (period === "year" || period === "last-year") {
    previous.setUTCFullYear(start.getUTCFullYear() - 1);
    if (period === "year") {
      const lastDay = new Date(Date.UTC(previous.getUTCFullYear(), now.getUTCMonth() + 1, 0));
      until = new Date(
        Date.UTC(
          previous.getUTCFullYear(),
          now.getUTCMonth(),
          Math.min(now.getUTCDate(), lastDay.getUTCDate()) + 1,
        ),
      );
    }
  } else if (period === "month" || period === "last-month") {
    previous.setUTCMonth(start.getUTCMonth() - 1);
    if (period === "month" && end.getUTCDate() !== 1)
      until = new Date(Math.min(start.getTime(), previous.getTime() + now.getUTCDate() * dayMs));
  } else {
    const offset = period === "week" ? 7 * dayMs : end.getTime() - start.getTime();
    previous.setTime(start.getTime() - offset);
    until = new Date(end.getTime() - offset);
  }
  if (previous.getUTCFullYear() < 1) return;
  return reportRange(
    { period: "custom", from: dateKey(previous), to: dateKey(new Date(until.getTime() - dayMs)) },
    now,
    true,
  );
}

// Keep one outer row per transaction. Joining item rows here would repeat the sale amount.
const metrics = {
  transactions: sql<number>`count(*) filter (where ${sales.status}='APPROVED')`.mapWith(Number),
  voids: sql<number>`count(*) filter (where ${sales.status}='VOIDED')`.mapWith(Number),
  revenue:
    sql<bigint>`coalesce(sum(${sales.totalPesewas}) filter (where ${sales.status}='APPROVED'),0)`.mapWith(
      BigInt,
    ),
  services:
    sql<number>`coalesce(sum((select sum(${lines.quantity}) from ${lines} where ${lines.transactionId}=${sales.id})) filter (where ${sales.status}='APPROVED'),0)`.mapWith(
      Number,
    ),
};

export async function getPosTotals(branchId: string) {
  const { now } = await requirePosOperator(branchId);
  const { db } = await import("@/db");
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const byMethod = (method: NonNullable<typeof sales.$inferSelect.paymentMethod>) =>
    sql<bigint>`coalesce(sum(${sales.totalPesewas}) filter (where ${sales.paymentMethod} = ${method}), 0)`.mapWith(
      BigInt,
    );
  const [totals] = await db
    .select({
      customers: metrics.transactions,
      services: metrics.services,
      revenue: metrics.revenue,
      cash: byMethod("CASH"),
      mobileMoney: byMethod("MOBILE_MONEY"),
    })
    .from(sales)
    .where(
      and(
        eq(sales.branchId, branchId),
        eq(sales.status, "APPROVED"),
        gte(sales.serviceTime, start),
        lt(sales.serviceTime, new Date(start.getTime() + dayMs)),
      ),
    );
  return { ...totals, unrecorded: totals.revenue - totals.cash - totals.mobileMoney };
}

function emptyTotals() {
  return { transactions: 0, voids: 0, revenue: BigInt(0), services: 0 };
}
type Totals = ReturnType<typeof emptyTotals>;
function addTotals(total: Totals, row: Totals) {
  total.transactions += row.transactions;
  total.voids += row.voids;
  total.revenue += row.revenue;
  total.services += row.services;
}

async function activeBarbers(branchId: string | undefined, now: Date) {
  const { db } = await import("@/db");
  return db
    .select({ id: barberProfiles.userId, name: workerProfiles.fullName, branch: branches.name })
    .from(attendance)
    .innerJoin(branches, eq(branches.id, attendance.branchId))
    .innerJoin(barberProfiles, eq(barberProfiles.userId, attendance.userId))
    .innerJoin(workerProfiles, eq(workerProfiles.userId, attendance.userId))
    .innerJoin(users, eq(users.id, attendance.userId))
    .where(
      and(
        openAttendance(branchId, now),
        eq(branches.status, "ACTIVE"),
        eq(users.status, "ACTIVE"),
        worksAsBarber,
      ),
    )
    .orderBy(asc(branches.name), asc(workerProfiles.fullName));
}

export function percentageHundredths(amount: bigint, base: bigint) {
  // Round the signed percentage to hundredths without converting money to floats.
  if (base <= 0) return null;
  const half = base / BigInt(2);
  return (amount * BigInt(10000) + (amount < 0 ? -half : half)) / base;
}

function operatingResults(revenue: bigint, costs: bigint) {
  const profit = revenue - costs;
  return { costs, profit, marginHundredths: percentageHundredths(profit, revenue) };
}

function payrollImpact(costs: ReturnType<typeof emptyPayrollCosts>) {
  return costs.recovered - costs.salary - costs.commission - costs.bonuses - costs.leavePay;
}

function afterPayroll(
  revenue: bigint,
  operatingProfit: bigint,
  payroll: Awaited<ReturnType<typeof payrollCosts>>,
  branchId?: string,
) {
  const costs = branchId ? (payroll.byBranch.get(branchId) ?? emptyPayrollCosts()) : payroll.total;
  const profit = operatingProfit + payrollImpact(costs);
  return { ...costs, profit, marginHundredths: percentageHundredths(profit, revenue) };
}

const costs = sql<bigint>`coalesce(sum(${expenses.amountPesewas}),0)`.mapWith(BigInt);

function expenseScope(range: Range, branchId?: string) {
  return and(
    isNull(expenses.voidedAt),
    gte(expenses.expenseDate, range.from),
    lte(expenses.expenseDate, range.to),
    branchId ? eq(expenses.branchId, branchId) : undefined,
  );
}

type Activity = { customers: number; revenue: bigint; costs: bigint };

function activitySeries(range: Range, activity: Map<string, Activity>, now: Date) {
  const days = (range.end.getTime() - range.start.getTime()) / dayMs;
  const hourly = days === 1;
  const unit = hourly
    ? "Hourly"
    : days <= 31
      ? "Daily"
      : days <= 120
        ? "Weekly"
        : days <= 1096
          ? "Monthly"
          : "Yearly";
  const trend = new Map<string, Activity>();
  const heat = new Map<string, number>();
  function keyFor(day: string) {
    if (unit === "Weekly") {
      const week = dateKey(monday(new Date(day + "T00:00:00Z")));
      return week < range.from ? range.from : week;
    }
    if (unit === "Monthly") return day.slice(0, 7);
    if (unit === "Yearly") return day.slice(0, 4);
    return day;
  }
  const empty = () => ({ customers: 0, revenue: BigInt(0), costs: BigInt(0) });
  if (hourly) {
    const lastHour = range.from === dateKey(now) ? now.getUTCHours() : 23;
    for (let hour = 0; hour <= lastHour; hour++) {
      const key = String(hour).padStart(2, "0");
      trend.set(key, empty());
      heat.set(key, 0);
    }
  } else {
    // Bound the number of cells for multi-year custom ranges.
    if (days > 366) {
      for (let weekday = 0; weekday < 7; weekday++) heat.set(String(weekday), 0);
    }
    const date = new Date(range.start);
    while (date < range.end) {
      const day = dateKey(date);
      trend.set(keyFor(day), empty());
      if (days <= 366) heat.set(day, 0);
      if (unit === "Yearly") date.setUTCFullYear(date.getUTCFullYear() + 1, 0, 1);
      else date.setUTCDate(date.getUTCDate() + 1);
    }
  }
  for (const [day, entry] of activity) {
    const bucket = trend.get(keyFor(day));
    if (!bucket) continue;
    bucket.customers += entry.customers;
    bucket.revenue += entry.revenue;
    bucket.costs += entry.costs;
    const key = days > 366 ? String((new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7) : day;
    heat.set(key, (heat.get(key) ?? 0) + entry.customers);
  }
  return {
    unit,
    hourly,
    byWeekday: days > 366,
    heat: Array.from(heat, ([key, customers]) => ({ key, customers })),
    trend: Array.from(trend, ([key, entry]) => ({
      key,
      ...entry,
      profit: entry.revenue - entry.costs,
    })),
  };
}

async function businessPerformance(
  range: Range,
  previous: Range | undefined,
  options: { id: string; name: string }[],
  now: Date,
  branchId?: string,
) {
  const { db } = await import("@/db");
  const hourly = range.from === range.to;
  const bucket = hourly
    ? sql<string>`to_char(${sales.serviceTime} at time zone 'Africa/Accra','HH24')`
    : sql<string>`to_char(${sales.serviceTime} at time zone 'Africa/Accra','YYYY-MM-DD')`;
  const scope = (dates: Range) =>
    and(
      gte(sales.serviceTime, dates.start),
      lt(sales.serviceTime, dates.end),
      branchId ? eq(sales.branchId, branchId) : undefined,
    );
  // All breakdowns and comparisons must reflect the same snapshot during live updates.
  const { rows, spending, payroll, comparison } = await db.transaction(
    async (tx) => {
      const rows = await tx
        .select({
          ...metrics,
          bucket,
          branchId: sales.branchId,
          id: sales.barberId,
          name: workerProfiles.fullName,
        })
        .from(sales)
        .innerJoin(workerProfiles, eq(workerProfiles.userId, sales.barberId))
        .where(scope(range))
        .groupBy(bucket, sales.branchId, sales.barberId, workerProfiles.fullName);
      const spending = await tx
        .select({ costs, day: expenses.expenseDate, branchId: expenses.branchId })
        .from(expenses)
        .where(expenseScope(range, branchId))
        .groupBy(expenses.expenseDate, expenses.branchId);
      const payroll = await payrollCosts(tx, range, now);
      if (!previous) return { rows, spending, payroll };
      const [totals] = await tx.select(metrics).from(sales).where(scope(previous));
      const [prior] = await tx
        .select({ costs })
        .from(expenses)
        .where(expenseScope(previous, branchId));
      const operations = operatingResults(totals.revenue, prior.costs);
      const priorPayroll = await payrollCosts(tx, previous, now);
      return {
        rows,
        spending,
        payroll,
        comparison: {
          range: previous,
          totals,
          operations,
          payroll: afterPayroll(totals.revenue, operations.profit, priorPayroll, branchId),
          unallocatedImpact: branchId ? undefined : payrollImpact(priorPayroll.unallocated),
        },
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  const totals = emptyTotals();
  const staff = new Map<string, Totals & { id: string; name: string }>();
  const locations = new Map(
    options
      .filter((item) => !branchId || item.id === branchId)
      .map(({ id, name }) => [id, { id, name, ...emptyTotals(), costs: BigInt(0) }]),
  );
  const activity = new Map<string, Activity>();
  function point(key: string) {
    let entry = activity.get(key);
    if (!entry) {
      entry = { customers: 0, revenue: BigInt(0), costs: BigInt(0) };
      activity.set(key, entry);
    }
    return entry;
  }
  let expensesTotal = BigInt(0);
  for (const row of spending) {
    expensesTotal += row.costs;
    const branch = locations.get(row.branchId);
    if (branch) branch.costs += row.costs;
    // Expenses only have a date. Never attribute them to a particular hour.
    if (!hourly) point(row.day).costs += row.costs;
  }
  for (const row of rows) {
    addTotals(totals, row);
    const barber = staff.get(row.id) ?? { id: row.id, name: row.name, ...emptyTotals() };
    addTotals(barber, row);
    staff.set(row.id, barber);
    const branch = locations.get(row.branchId);
    if (branch) addTotals(branch, row);
    const entry = point(row.bucket);
    entry.customers += row.transactions;
    entry.revenue += row.revenue;
  }
  const byRevenue = (a: Totals & { name: string }, b: Totals & { name: string }) =>
    a.revenue === b.revenue ? a.name.localeCompare(b.name) : a.revenue > b.revenue ? -1 : 1;
  const operations = operatingResults(totals.revenue, expensesTotal);
  return {
    totals,
    operations,
    barbers: [...staff.values()].sort(byRevenue),
    performance: {
      comparison,
      payroll: afterPayroll(totals.revenue, operations.profit, payroll, branchId),
      unallocated: branchId
        ? undefined
        : { ...payroll.unallocated, profit: payrollImpact(payroll.unallocated) },
      ...activitySeries(range, activity, now),
      locations: branchId
        ? []
        : [...locations.values()].sort(byRevenue).map((item) => {
            const operations = operatingResults(item.revenue, item.costs);
            return {
              ...item,
              ...operations,
              payroll: afterPayroll(item.revenue, operations.profit, payroll, item.id),
            };
          }),
    },
  };
}

export async function getSalesSummary(filters: ReportFilters = {}) {
  const [account, { selected, owner, options }] = await Promise.all([
    requireActiveUser(),
    getBranchContext(),
  ]);
  const now = new Date();
  const personal = account.role === "BARBER";
  const cashier = account.role === "CASHIER";
  const compare = owner || account.role === "MANAGER";
  const detailed = owner && filters.view === "performance";
  if (!selected && !owner && !personal) return { unassigned: true } as const;
  const range = reportRange(cashier ? {} : filters, now, detailed);
  if (!range)
    return {
      detailed,
      error: "Choose a valid period or enter dates in chronological order.",
    } as const;
  if (detailed) {
    const previous = comparisonRange(filters, range, now);
    if (filters.compare !== undefined && !previous)
      return { detailed, error: "Choose a valid comparison day or date range." } as const;
    const results = await businessPerformance(range, previous, options, now, selected?.id);
    return {
      ...results,
      active: undefined,
      range,
      personal,
      cashier,
      branch: selected?.name ?? "All branches",
    };
  }
  const { db } = await import("@/db");
  const scope = and(
    gte(sales.serviceTime, range.start),
    lt(sales.serviceTime, range.end),
    selected && eq(sales.branchId, selected.id),
    personal ? eq(sales.barberId, account.id) : undefined,
  );
  const [barbers, overview, active, spending] = await Promise.all([
    compare
      ? db
          .select({ ...metrics, id: sales.barberId, name: workerProfiles.fullName })
          .from(sales)
          .innerJoin(workerProfiles, eq(workerProfiles.userId, sales.barberId))
          .where(scope)
          .groupBy(sales.barberId, workerProfiles.fullName)
          .orderBy(desc(metrics.revenue), asc(workerProfiles.fullName))
      : undefined,
    compare ? undefined : db.select(metrics).from(sales).where(scope),
    personal ? undefined : activeBarbers(selected?.id, now),
    compare
      ? db.select({ costs }).from(expenses).where(expenseScope(range, selected?.id))
      : undefined,
  ]);
  const totals = overview?.[0] ?? emptyTotals();
  for (const row of barbers ?? []) addTotals(totals, row);
  return {
    range,
    performance: undefined,
    totals,
    active,
    barbers,
    operations: spending ? operatingResults(totals.revenue, spending[0].costs) : undefined,
    personal,
    cashier,
    branch: selected?.name ?? "All branches",
  };
}

// Use the same day and lateness rules for personal and owner reports.
const lateArrival = sql`${attendance.arrivedAt} at time zone 'Africa/Accra'
  >= ${attendance.day} + ${staffStartTime}::time + interval '1 minute'`;

export async function getWorkforceSummary(filters?: ReportFilters) {
  const account = await requireSuperAdmin();
  const { selected, options } = await getBranchContext();
  const now = new Date();
  const today = dateKey(now);
  const range = reportRange(filters ?? {}, now, true);
  if (!range || range.from > today)
    return { error: "Choose a valid reporting period starting today or earlier." } as const;
  if (range.to > today) {
    range.to = today;
    range.end = new Date(Date.parse(today) + dayMs);
  }

  const { db } = await import("@/db");
  const branch = selected?.id;
  const t = timeOffRequests;
  const m = branchMemberships;
  const data = await db.transaction(
    async (tx) => {
      const staff = await tx
        .select({
          id: users.id,
          role: users.role,
          status: users.status,
          name: workerProfiles.fullName,
          initials: workerProfiles.workerInitials,
          number: workerProfiles.workerNumber,
        })
        .from(workerProfiles)
        .innerJoin(users, eq(workerProfiles.userId, users.id))
        .where(inArray(users.role, ["MANAGER", "BARBER", "CASHIER"]))
        .orderBy(asc(workerProfiles.fullName), asc(users.id));

      // Include current assignments for distribution and historical ones for attendance.
      const assignments = await tx
        .select({
          id: m.userId,
          branch: m.branchId,
          start: m.startedAt,
          end: m.endedAt,
        })
        .from(m)
        .where(
          and(
            branch ? eq(m.branchId, branch) : undefined,
            lte(m.startedAt, now),
            or(isNull(m.endedAt), gt(m.endedAt, range.start)),
          ),
        );
      // A visit elsewhere also accounts for the day at the worker's assigned branches.
      const arrivals = await tx
        .select({
          id: attendance.userId,
          branch: attendance.branchId,
          day: attendance.day,
          status: attendance.status,
          late: sql<boolean>`(${lateArrival})`,
        })
        .from(attendance)
        .where(
          and(
            inArray(attendance.status, ["CLOCKED_IN", "APPROVED", "PENDING"]),
            gte(attendance.day, range.from),
            lte(attendance.day, range.to),
          ),
        );
      const away = await tx
        .select({ id: t.workerId, kind: t.kind, start: t.start, end: t.end })
        .from(t)
        .where(and(eq(t.status, "APPROVED"), lte(t.start, range.to), gte(t.end, range.from)));
      let corrections = 0,
        timeOff = 0;
      if (!filters) {
        const [requests] = await tx
          .select({ total: count() })
          .from(attendance)
          .where(
            and(
              eq(attendance.status, "PENDING"),
              branch ? eq(attendance.branchId, branch) : undefined,
            ),
          );
        const [leave] = await tx.select({ total: count() }).from(t).where(eq(t.status, "PENDING"));
        corrections = requests.total;
        timeOff = leave.total;
      }
      const { match, fields } = commissionForSale(tx, account);
      const performance = filters
        ? await tx
            .select({
              id: sales.barberId,
              services: metrics.services,
              revenue: metrics.revenue,
              commission: sql<bigint>`coalesce(sum(${fields.amountPesewas}),0)`.mapWith(BigInt),
            })
            .from(sales)
            .leftJoin(compensationAgreements, match)
            .where(
              and(
                eq(sales.status, "APPROVED"),
                gte(sales.serviceTime, range.start),
                lt(sales.serviceTime, range.end),
                branch ? eq(sales.branchId, branch) : undefined,
              ),
            )
            .groupBy(sales.barberId)
        : [];
      return { staff, assignments, arrivals, away, performance, corrections, timeOff };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  const assignments = Map.groupBy(data.assignments, (r) => r.id);
  const arrivals = Map.groupBy(data.arrivals, (r) => r.id);
  const away = Map.groupBy(data.away, (r) => r.id);
  const performance = new Map(data.performance.map((r) => [r.id, r]));
  const distribution = new Map(
    (selected ? [selected] : options).map((b) => [
      b.id,
      {
        name: b.name,
        code: b.code,
        MANAGER: 0,
        BARBER: 0,
        CASHIER: 0,
        total: 0,
      },
    ]),
  );
  const workers = data.staff.map((w) => ({
    id: w.id,
    label: w.name + " · " + formatWorkerId(w.initials, w.number),
  }));
  const overview = {
    branches: options.length,
    total: data.staff.length,
    active: 0,
    inactive: 0,
    activations: 0,
    corrections: data.corrections,
    timeOff: data.timeOff,
  };
  const totals = {
    present: 0,
    late: 0,
    leave: 0,
    off: 0,
    waiting: 0,
    pending: 0,
    missing: 0,
    services: 0,
    revenue: BigInt(0),
    commission: BigInt(0),
  };
  const rows = [];
  for (const person of data.staff) {
    const { id, role, status } = person;
    if (!isWorkerRole(role)) continue;
    if (status === "ACTIVE") overview.active++;
    else if (status === "PENDING") overview.activations++;
    else overview.inactive++;
    if (
      (filters?.role && filters.role !== "all" && role !== filters.role) ||
      (filters?.worker && filters.worker !== "all" && id !== filters.worker)
    )
      continue;

    const memberships = assignments.get(id) ?? [];
    const current = memberships.filter((a) => !a.end || a.end > now);
    if (status === "ACTIVE")
      for (const a of current) {
        const location = distribution.get(a.branch);
        if (location) {
          location[role]++;
          location.total++;
        }
      }
    const visits = arrivals.get(id) ?? [];
    const local = visits.filter((v) => !branch || v.branch === branch);
    const salesRow = performance.get(id);
    const assigned = new Set<number>();
    for (const a of memberships) {
      const first = Math.max(range.start.getTime(), Date.parse(dateKey(a.start)));
      const end = Math.min(range.end.getTime(), a.end?.getTime() ?? Infinity);
      for (let day = first; day < end; day += dayMs) assigned.add(day);
    }
    const leave = new Set<number>(),
      off = new Set<number>();
    for (const absence of away.get(id) ?? []) {
      const first = Math.max(range.start.getTime(), Date.parse(absence.start));
      const last = Math.min(Date.parse(range.to), Date.parse(absence.end));
      for (let day = first; day <= last; day += dayMs) {
        if (!branch || assigned.has(day)) (absence.kind === "OFF" ? off : leave).add(day);
      }
    }
    for (const day of off) leave.delete(day);
    if (!assigned.size && !local.length && !salesRow && !leave.size && !off.size) continue;
    const confirmed = local.filter((v) => v.status !== "PENDING");
    for (const v of visits) assigned.delete(Date.parse(v.day));
    for (const day of leave) assigned.delete(day);
    for (const day of off) assigned.delete(day);
    // Today stays open until Ghana midnight. Only active staff can still clock in.
    const todayAssigned = assigned.delete(Date.parse(today));
    const waiting = todayAssigned && status === "ACTIVE" && current.length > 0;
    const row = {
      id,
      name: person.name,
      staffId: formatWorkerId(person.initials, person.number),
      role,
      present: confirmed.length,
      late: confirmed.filter((v) => v.late).length,
      pending: local.length - confirmed.length,
      leave: leave.size,
      off: off.size,
      missing: status === "PENDING" ? 0 : assigned.size,
      services: salesRow?.services ?? 0,
      revenue: salesRow?.revenue ?? BigInt(0),
      commission: salesRow?.commission ?? BigInt(0),
    };
    rows.push(row);
    totals.present += row.present;
    totals.late += row.late;
    totals.leave += row.leave;
    totals.off += row.off;
    totals.pending += row.pending;
    totals.missing += row.missing;
    if (waiting) totals.waiting++;
    totals.services += row.services;
    totals.revenue += row.revenue;
    totals.commission += row.commission;
  }
  const sort = filters?.sort;
  if (sort === "revenue" || sort === "services" || sort === "late" || sort === "present")
    rows.sort((a, b) => (a[sort] === b[sort] ? 0 : a[sort] > b[sort] ? -1 : 1));
  const pages = Math.ceil(rows.length / 20) || 1;
  const page = Math.min(pages, Math.max(1, Math.floor(Number(filters?.page)) || 1));
  return {
    range,
    branch: selected?.name ?? "All branches",
    selectedBranch: branch,
    workers,
    overview,
    totals,
    distribution: [...distribution.values()],
    rows: rows.slice((page - 1) * 20, page * 20),
    page,
    pages,
    total: rows.length,
  };
}

export async function getMyPerformance(filters: ReportFilters = {}) {
  const account = await requireActiveUser();
  if (!account.canViewPerformance) redirect("/dashboard");
  const now = new Date();
  const range = reportRange(filters, now);
  if (!range)
    return { error: "Choose a valid period or enter both dates in chronological order." } as const;
  const { db } = await import("@/db");
  const scope = and(
    eq(sales.barberId, account.id),
    gte(sales.serviceTime, range.start),
    lt(sales.serviceTime, range.end),
  );
  const day = sql<string>`to_char(${sales.serviceTime} at time zone 'Africa/Accra','YYYY-MM-DD')`;
  const quantity = sql<number>`sum(${lines.quantity})`.mapWith(Number);
  const { rows, popular, shifts, commissions, absences, charges } = await db.transaction(
    async (tx) => {
      const rows = await tx
        .select({ ...metrics, day, branchId: branches.id, branch: branches.name })
        .from(sales)
        .innerJoin(branches, eq(branches.id, sales.branchId))
        .where(scope)
        .groupBy(day, branches.id, branches.name)
        .orderBy(desc(day), asc(branches.name));
      const popular = await tx
        .select({
          id: lines.serviceId,
          name: sql<string>`(array_agg(${lines.serviceName} order by ${sales.serviceTime} desc,${sales.id} desc))[1]`,
          quantity,
        })
        .from(sales)
        .innerJoin(lines, eq(lines.transactionId, sales.id))
        .where(and(scope, eq(sales.status, "APPROVED")))
        .groupBy(lines.serviceId)
        .orderBy(desc(quantity), asc(lines.serviceId))
        .limit(5);
      const shifts = await tx
        .select({
          branchId: branches.id,
          branch: branches.name,
          present: sql<number>`count(*)`.mapWith(Number),
          late: sql<number>`count(*) filter (where ${lateArrival})`.mapWith(Number),
        })
        .from(attendance)
        .innerJoin(branches, eq(branches.id, attendance.branchId))
        .where(
          and(
            eq(attendance.userId, account.id),
            inArray(attendance.status, ["CLOCKED_IN", "APPROVED"]),
            gte(attendance.arrivedAt, range.start),
            lt(attendance.arrivedAt, range.end),
          ),
        )
        .groupBy(branches.id, branches.name)
        .orderBy(asc(branches.name));
      const commissions = await listCommissions(
        { workerId: account.id, start: range.start, end: range.end },
        tx,
      );
      const through = range.to < dateKey(now) ? range.to : dateKey(now);
      const charges =
        range.from > through
          ? []
          : await listPayrollDeductions({ workerId: account.id, start: range.from, through }, tx);
      const t = timeOffRequests;
      const absences = await tx
        .select({ kind: t.kind, start: t.start, end: t.end })
        .from(t)
        .where(
          and(
            eq(t.workerId, account.id),
            eq(t.status, "APPROVED"),
            lte(t.start, through),
            gte(t.end, range.from),
          ),
        );
      return { rows, popular, shifts, commissions, absences, charges };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  const totals = emptyTotals();
  const daily = new Map<string, Totals>();
  const weekly = new Map<string, Totals>();
  const locations = new Map<string, Totals & { id: string; name: string; present: number }>();
  // An approved off day takes precedence when a leave period spans it.
  const off = new Set<number>();
  const leave = new Set<number>();
  for (const absence of absences) {
    const first = Math.max(range.start.getTime(), Date.parse(absence.start));
    const last = Math.min(range.end.getTime() - dayMs, now.getTime(), Date.parse(absence.end));
    const dates = absence.kind === "OFF" ? off : leave;
    for (let date = first; date <= last; date += dayMs) dates.add(date);
  }
  for (const date of off) leave.delete(date);
  const attendanceSummary = {
    present: 0,
    late: 0,
    leave: leave.size,
    off: off.size,
    latePesewas: charges.reduce(
      (sum, charge) => (charge.kind === "LATE" ? sum + charge.amount : sum),
      BigInt(0),
    ),
  };
  for (const shift of shifts) {
    attendanceSummary.present += shift.present;
    attendanceSummary.late += shift.late;
    locations.set(shift.branchId, {
      ...emptyTotals(),
      id: shift.branchId,
      name: shift.branch,
      present: shift.present,
    });
  }
  for (const row of rows) {
    addTotals(totals, row);
    const branch = locations.get(row.branchId) ?? {
      ...emptyTotals(),
      id: row.branchId,
      name: row.branch,
      present: 0,
    };
    addTotals(branch, row);
    locations.set(row.branchId, branch);
    const week = dateKey(monday(new Date(row.day + "T00:00:00Z")));
    const dayTotals = daily.get(row.day) ?? emptyTotals();
    const weekTotals = weekly.get(week) ?? emptyTotals();
    addTotals(dayTotals, row);
    addTotals(weekTotals, row);
    daily.set(row.day, dayTotals);
    weekly.set(week, weekTotals);
  }
  return {
    range,
    totals,
    attendanceSummary,
    popular,
    locations: [...locations.values()],
    daily,
    weekly,
    commissions,
  };
}
