import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import {
  attendance,
  barberProfiles,
  branches,
  expenses,
  haircutTransactions as sales,
  haircutTransactionItems as lines,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { worksAsBarber } from "./barbers";
import { getBranchContext } from "./branches";
import { openAttendance, requirePosOperator } from "./pos";
import { startOfDay } from "./transactions";

export type ReportFilters = {
  period?: string | string[];
  from?: string | string[];
  to?: string | string[];
};

export const periods = {
  today: "Today",
  yesterday: "Yesterday",
  week: "This week",
  "last-week": "Last week",
  month: "This month",
  "last-month": "Last month",
  year: "This year",
  custom: "Custom dates",
};

const dayMs = 86400000;
const dateKey = (value: Date) => value.toISOString().slice(0, 10);
const monday = (date: Date) => new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * dayMs);

function reportRange(filters: ReportFilters, now: Date) {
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
      start = new Date(Date.UTC(year, 0, 1));
      end = new Date(Date.UTC(year + 1, 0, 1));
      break;
    case "custom": {
      const from = typeof filters.from === "string" && startOfDay(filters.from);
      const to = typeof filters.to === "string" && startOfDay(filters.to);
      if (!from || !to || from > to) return;
      start = from;
      end = new Date(to.getTime() + dayMs);
      break;
    }
    default:
      return;
  }
  return { period, start, end, from: dateKey(start), to: dateKey(new Date(end.getTime() - dayMs)) };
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
  const [totals] = await db
    .select({
      customers: metrics.transactions,
      services: metrics.services,
      revenue: metrics.revenue,
    })
    .from(sales)
    .where(
      and(
        eq(sales.branchId, branchId),
        gte(sales.serviceTime, start),
        lt(sales.serviceTime, new Date(start.getTime() + dayMs)),
      ),
    );
  return totals;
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

function operatingResults(revenue: bigint, costs: bigint) {
  const profit = revenue - costs;
  // Round the signed percentage to hundredths without converting money to floats.
  const half = revenue / BigInt(2);
  const marginHundredths =
    revenue === BigInt(0)
      ? null
      : (profit * BigInt(10000) + (profit < BigInt(0) ? -half : half)) / revenue;
  return { costs, profit, marginHundredths };
}

export async function getSalesSummary(filters: ReportFilters = {}) {
  const [account, { selected, owner }] = await Promise.all([
    requireActiveUser(),
    getBranchContext(),
  ]);
  const now = new Date();
  const personal = account.role === "BARBER";
  const cashier = account.role === "CASHIER";
  const compare = owner || account.role === "MANAGER";
  if (!selected && !owner && !personal) return { unassigned: true } as const;
  const range = reportRange(cashier ? {} : filters, now);
  if (!range)
    return { error: "Choose a valid period or enter both dates in chronological order." } as const;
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
      ? db
          .select({
            costs: sql<bigint>`coalesce(sum(${expenses.amountPesewas}),0)`.mapWith(BigInt),
          })
          .from(expenses)
          .where(
            and(
              isNull(expenses.voidedAt),
              gte(expenses.expenseDate, range.from),
              lte(expenses.expenseDate, range.to),
              selected && eq(expenses.branchId, selected.id),
            ),
          )
      : undefined,
  ]);
  const totals = overview?.[0] ?? emptyTotals();
  for (const row of barbers ?? []) addTotals(totals, row);
  return {
    range,
    totals,
    active,
    barbers,
    operations: spending ? operatingResults(totals.revenue, spending[0].costs) : undefined,
    personal,
    cashier,
    branch: selected?.name ?? "All branches",
  };
}

export async function getMyPerformance(filters: ReportFilters = {}) {
  const account = await requireActiveUser();
  if (!account.canViewPerformance) redirect("/dashboard");
  const range = reportRange(filters, new Date());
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
  const { rows, popular, shifts } = await db.transaction(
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
          minutes:
            sql<number>`sum(floor(extract(epoch from (${attendance.departedAt}-${attendance.arrivedAt}))/60))`.mapWith(
              Number,
            ),
        })
        .from(attendance)
        .innerJoin(branches, eq(branches.id, attendance.branchId))
        .where(
          and(
            eq(attendance.userId, account.id),
            inArray(attendance.status, ["CLOCKED_IN", "APPROVED"]),
            isNotNull(attendance.departedAt),
            gte(attendance.arrivedAt, range.start),
            lt(attendance.arrivedAt, range.end),
          ),
        )
        .groupBy(branches.id, branches.name)
        .orderBy(asc(branches.name));
      return { rows, popular, shifts };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  const totals = emptyTotals();
  const daily = new Map<string, Totals>();
  const weekly = new Map<string, Totals>();
  const locations = new Map<string, Totals & { id: string; name: string; minutes: number }>();
  let minutes = 0;
  for (const shift of shifts) {
    minutes += shift.minutes;
    locations.set(shift.branchId, {
      ...emptyTotals(),
      id: shift.branchId,
      name: shift.branch,
      minutes: shift.minutes,
    });
  }
  for (const row of rows) {
    addTotals(totals, row);
    const branch = locations.get(row.branchId) ?? {
      ...emptyTotals(),
      id: row.branchId,
      name: row.branch,
      minutes: 0,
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
  return { range, totals, minutes, popular, locations: [...locations.values()], daily, weekly };
}
