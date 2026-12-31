import "server-only";

import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  initialSettings,
  monthlySchedule,
  dailyLeavePay,
  levelValue,
  field,
  payLabel,
  readOpeningBalance,
  readRateChange,
  readSettings,
  validDay,
  type Agreement,
  type Frequency,
  type PaySettings,
} from "@/app/(dashboard)/workers/compensation";
import { formatWorkerId } from "@/app/(dashboard)/workers/worker-id";
import { readPayrollEntry, type AdvanceSchedule } from "@/app/(dashboard)/payroll/repayment";
import {
  auditLogs,
  barberDeductions,
  branches,
  compensationAgreements as agreements,
  branchMemberships,
  haircutTransactions as sales,
  payrollDefaults,
  timeOffRequests,
  payrollNotifications as notifications,
  payrollAdvances,
  payrollBonuses,
  payrollApprovals,
  payrollPeriods,
  payrollPayments,
  paymentAllocations,
  paymentEvents,
  type PayrollStatement,
  payrollOpeningBalances as openings,
  payrollRecoveries,
  salaryShares,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireActiveUser, requireSuperAdmin } from "@/server/auth/require-active-user";
import { notifyChange } from "./realtime";

type Database = (typeof import("@/db"))["db"];
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Reader = Database | Transaction;

// Match the latest agreement first. Filtering out salary-only terms in the
// lookup would incorrectly revive an older commission rate.
const terms = alias(agreements, "service_terms");
export function commissionForSale(
  db: Reader,
  account: Awaited<ReturnType<typeof requireActiveUser>>,
) {
  const effective = db
    .select({ version: terms.version })
    .from(terms)
    .where(
      and(
        eq(terms.workerId, sales.barberId),
        isNull(terms.cancelledAt),
        lte(terms.effectiveAt, sales.serviceTime),
      ),
    )
    .orderBy(desc(terms.effectiveAt))
    .limit(1);
  const match = and(
    eq(sales.status, "APPROVED"),
    account.role === "SUPER_ADMIN" ? undefined : eq(sales.barberId, account.id),
    eq(agreements.version, effective),
    isNotNull(agreements.commissionBps),
    or(isNull(agreements.endedAt), gt(agreements.endedAt, sales.serviceTime)),
  );
  // PostgreSQL numeric multiplication is exact. Round the positive sale once,
  // including half-pesewa ties, before summing across sales.
  const amount =
    sql<bigint>`round(${sales.totalPesewas}::numeric * ${agreements.commissionBps} * 0.0001)`.mapWith(
      BigInt,
    );
  return {
    match,
    fields: {
      agreementId: agreements.version,
      rateBps: agreements.commissionBps,
      amountPesewas: amount,
    },
  };
}

export async function listCommissions(
  {
    workerId,
    start,
    end,
    frequency,
  }: { workerId: string; start: Date; end: Date; frequency?: Frequency },
  tx?: Transaction,
) {
  const account = await requireActiveUser();
  if (account.role !== "SUPER_ADMIN" && account.id !== workerId)
    throw new CompensationError("You can only view your own commission.");
  if (!(start < end)) throw new CompensationError("Choose a valid commission period.");
  const db = tx ?? (await import("@/db")).db;
  const { match, fields } = commissionForSale(db, account);
  const rows = await db
    .select({
      branchId: sales.branchId,
      amountPesewas: sql<bigint>`sum(${fields.amountPesewas})`.mapWith(BigInt),
    })
    .from(sales)
    .innerJoin(agreements, match)
    .where(
      and(
        eq(sales.barberId, workerId),
        gte(sales.serviceTime, start),
        lt(sales.serviceTime, end),
        frequency && eq(agreements.commissionFrequency, frequency),
      ),
    )
    .groupBy(sales.branchId);
  const byBranch = new Map(rows.map((row) => [row.branchId, row.amountPesewas]));
  const totalPesewas = rows.reduce((sum, row) => sum + row.amountPesewas, BigInt(0));
  return { byBranch, totalPesewas };
}

export class CompensationError extends Error {}

const chargePriority = { PRIOR: 0, LATE: 1, MANUAL: 2, OVERPAYMENT: 3, ADVANCE: 4 };
type Charge = {
  schedule?: AdvanceSchedule;
  through?: string;
  id: string;
  sourceId: string;
  date: string;
  kind: keyof typeof chargePriority;
  amount: bigint;
  reason?: string;
};

// Replacements retain the worker and original effective date. Keep both IDs
// so a corrected charge can be matched to an earlier partial recovery.
function originalSource(rows: { id: string; replacesId: string | null }[]) {
  const parents = new Map(rows.map((row) => [row.id, row.replacesId]));
  return (id: string) => {
    const seen = new Set<string>();
    while (parents.get(id)) {
      if (seen.has(id)) throw new CompensationError("Check the correction history.");
      seen.add(id);
      id = parents.get(id)!;
    }
    return id;
  };
}

export async function listPayrollDeductions(
  { workerId, start, through }: { workerId: string; start: string; through: string },
  tx?: Transaction,
): Promise<Charge[]> {
  const account = await requireActiveUser();
  if (account.role !== "SUPER_ADMIN" && account.id !== workerId)
    throw new CompensationError("You can only view your own deductions.");
  if (!validDay(start) || !validDay(through) || start > through)
    throw new CompensationError("Choose a valid deduction period.");
  const db = tx ?? (await import("@/db")).db;
  return (await deductionSources(db, [workerId], start, through)).get(workerId) ?? [];
}

async function deductionSources(db: Reader, ids: string[], start: string, through: string) {
  const rows = await db
    .select({
      workerId: barberDeductions.workerId,
      id: barberDeductions.id,
      replacesId: barberDeductions.replacesId,
      attendanceId: barberDeductions.attendanceId,
      date: barberDeductions.effectiveDate,
      reason: barberDeductions.reason,
      amount: barberDeductions.amountPesewas,
      voidedAt: barberDeductions.voidedAt,
    })
    .from(barberDeductions)
    .where(
      and(
        inArray(barberDeductions.workerId, ids),
        gte(barberDeductions.effectiveDate, start),
        lte(barberDeductions.effectiveDate, through),
      ),
    )
    .orderBy(
      asc(barberDeductions.effectiveDate),
      asc(barberDeductions.createdAt),
      asc(barberDeductions.id),
    );
  const root = originalSource(rows);
  const late = new Set(rows.filter((r) => r.attendanceId).map((r) => r.id));
  const grouped = new Map<string, Charge[]>();
  for (const [workerId, entries] of Map.groupBy(rows, (r) => r.workerId)) {
    grouped.set(
      workerId,
      entries
        .filter((r) => !r.voidedAt)
        .map(({ id, date, amount, reason }) => {
          const sourceId = root(id);
          return {
            id,
            sourceId,
            date,
            reason,
            amount: BigInt(amount),
            kind: late.has(sourceId) ? "LATE" : "MANUAL",
          };
        }),
    );
  }
  return grouped;
}

const earningPriority = { Commission: 0, Salary: 1, Bonus: 2, "Leave pay": 3 };
type CommissionSource = { id: string; sourceId: string; date: string; amount: bigint };

export async function listCommissionSources(
  { workerId, start, end }: { workerId: string; start: Date; end: Date },
  tx?: Transaction,
) {
  const account = await requireActiveUser();
  if (account.role !== "SUPER_ADMIN" && account.id !== workerId)
    throw new CompensationError("You can only view your own commission.");
  if (!(start < end)) throw new CompensationError("Choose a valid commission period.");
  const db = tx ?? (await import("@/db")).db;
  return (await commissionSources(db, [workerId], start, end)).get(workerId) ?? [];
}

async function commissionSources(db: Reader, ids: string[], start: Date, end: Date) {
  const account = await requireActiveUser();
  const { match, fields } = commissionForSale(db, account);
  // Keep voided ancestors only for tracing a replacement back to the original
  // statement. The join supplies earnings exclusively for approved sales.
  const rows = await db
    .select({
      id: sales.id,
      workerId: sales.barberId,
      replacesId: sales.replacesId,
      serviceTime: sales.serviceTime,
      branchId: sales.branchId,
      referenceNumber: sales.referenceNumber,
      totalPesewas: sales.totalPesewas,
      agreementId: agreements.version,
      amount: fields.amountPesewas,
    })
    .from(sales)
    .leftJoin(agreements, match)
    .where(
      and(inArray(sales.barberId, ids), gte(sales.serviceTime, start), lt(sales.serviceTime, end)),
    )
    .orderBy(asc(sales.serviceTime), asc(sales.id));
  const root = originalSource(rows);
  const entries = rows.flatMap(({ id, serviceTime, amount, agreementId, ...sale }) =>
    agreementId
      ? [
          {
            id,
            workerId: sale.workerId,
            sourceId: root(id),
            agreementId,
            branchId: sale.branchId,
            referenceNumber: sale.referenceNumber,
            totalPesewas: sale.totalPesewas,
            date: serviceTime.toISOString().slice(0, 10),
            amount,
          },
        ]
      : [],
  );
  return Map.groupBy(entries, (row) => row.workerId);
}

type Settlement = {
  sourceId: string;
  kind: "COMMISSION" | "DEDUCTION";
  period: string;
  amount: bigint;
};

// Recognized amounts include signed adjustments already applied to the same
// source. A missing active row means a void, not a second unsettled charge.
export function reconcileEarnings(
  commissions: CommissionSource[],
  charges: Charge[],
  settled: Settlement[],
) {
  const recognized = new Map<string, Settlement>();
  for (const item of settled) {
    const key = item.kind + ":" + item.sourceId;
    const previous = recognized.get(key);
    recognized.set(key, { ...item, amount: (previous?.amount ?? BigInt(0)) + item.amount });
  }
  const active = new Map<string, CommissionSource>();
  for (const sale of commissions) active.set("COMMISSION:" + sale.sourceId, sale);
  for (const charge of charges) active.set("DEDUCTION:" + charge.sourceId, charge);
  const adjustments = [];
  for (const [key, item] of recognized) {
    const current = active.get(key);
    const difference = (current?.amount ?? BigInt(0)) - item.amount;
    // An increased deduction stays subject to the recovery cap. Only amounts
    // actually withheld in excess of a corrected charge are owed back.
    if (difference === BigInt(0) || (item.kind === "DEDUCTION" && difference > BigInt(0))) continue;
    adjustments.push({
      ...item,
      replacementId: current?.id ?? null,
      sourceDifference: difference,
      amount: item.kind === "COMMISSION" ? difference : -difference,
    });
  }
  const remaining = charges
    .map((charge) => ({
      ...charge,
      amount: charge.amount - (recognized.get("DEDUCTION:" + charge.sourceId)?.amount ?? BigInt(0)),
    }))
    .filter((c) => c.amount > BigInt(0));
  return {
    commissions: commissions.filter((sale) => !recognized.has("COMMISSION:" + sale.sourceId)),
    charges: remaining,
    adjustments,
  };
}

type Earning = {
  key: string;
  component: keyof typeof earningPriority;
  payday: string;
  gross: bigint;
  capacity: bigint;
};

// A percentage ceiling must never be exceeded, even by a single pesewa.
export function recoveryCapacity(gross: bigint, recoveryBps: number) {
  if (gross < BigInt(0) || !Number.isInteger(recoveryBps) || recoveryBps < 0 || recoveryBps > 10000)
    throw new CompensationError("Check the recovery limit.");
  return (gross * BigInt(recoveryBps)) / BigInt(10000);
}

// Round the cap once for the whole payday. Spend it in component order even
// when the commission and salary come from different calendar windows.
export function calculatePaydays(
  earnings: Omit<Earning, "capacity">[],
  charges: Charge[],
  rateOn: (payday: string) => number,
  reserved?: Map<string, bigint>,
) {
  const totals = new Map<string, bigint>();
  for (const { payday, gross } of earnings) {
    if (gross < BigInt(0)) throw new CompensationError("Check the earnings amount.");
    totals.set(payday, (totals.get(payday) ?? BigInt(0)) + gross);
  }
  const available = new Map<string, bigint>();
  for (const [date, total] of totals) {
    const room = recoveryCapacity(total, rateOn(date)) - (reserved?.get(date) ?? BigInt(0));
    available.set(date, room > BigInt(0) ? room : BigInt(0));
  }
  const ordered = [...earnings].sort(
    (a, b) => earningPriority[a.component] - earningPriority[b.component],
  );
  return calculateEarnings(
    ordered.map((earning) => {
      const room = available.get(earning.payday)!;
      const capacity = room < earning.gross ? room : earning.gross;
      available.set(earning.payday, room - capacity);
      return { ...earning, capacity };
    }),
    charges,
  );
}

// Cumulative principal due, including any shortfall from earlier paydays.
// Monthly dates clamp to the end of a short month without moving the anchor.
export function dueRepayments(schedule: AdvanceSchedule, through: string) {
  if (through < schedule.start) return BigInt(0);
  const principal = BigInt(schedule.amount);
  if (schedule.plan === "FULL") return principal;
  const start = new Date(schedule.start);
  const end = new Date(through);
  let count: number;
  if (schedule.frequency === "MONTHLY") {
    const last = new Date(end);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    const day = Math.min(start.getUTCDate(), last.getUTCDate());
    count =
      (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      end.getUTCMonth() -
      start.getUTCMonth() +
      Number(end.getUTCDate() >= day);
  } else {
    const days = (end.getTime() - start.getTime()) / dayMs;
    count = Math.floor(days / (schedule.frequency === "WEEKLY" ? 7 : 1)) + 1;
  }
  if (schedule.plan === "CUSTOM") {
    const amount = BigInt(count) * BigInt(schedule.custom!);
    return amount < principal ? amount : principal;
  }
  const parts = BigInt(schedule.instalments!);
  if (BigInt(count) >= parts) return principal;
  // Distribute indivisible pesewas across the first instalments.
  const extra = principal % parts;
  return (principal / parts) * BigInt(count) + (extra < BigInt(count) ? extra : BigInt(count));
}

// Replay one worker's eligible earnings and charges up to the reporting date.
// Carry only the remaining debt into the next payday across all schedules.
export function calculateEarnings(earnings: Earning[], charges: Charge[]) {
  const unique = new Set(charges.map((charge) => charge.sourceId));
  if (
    unique.size !== charges.length ||
    new Set(earnings.map((e) => e.key)).size !== earnings.length
  )
    throw new CompensationError("A payroll source was included twice.");
  if (
    charges.some((c) => !validDay(c.date) || c.amount < BigInt(0)) ||
    earnings.some((e) => !validDay(e.payday) || e.capacity < BigInt(0) || e.capacity > e.gross)
  )
    throw new CompensationError("Check the earnings and recovery amounts.");
  const ordered = charges
    .map((charge) => ({ ...charge }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const allocated = [...earnings].sort(
    (a, b) =>
      a.payday.localeCompare(b.payday) ||
      earningPriority[a.component] - earningPriority[b.component],
  );
  const recoveries: { key: string; sourceId: string; chargeId: string; amount: bigint }[] = [];
  let pending: Charge[] = [];
  let payday = "";
  let next = 0;
  let index = 0;
  function carryForward() {
    pending = pending.filter((c) => c.amount > BigInt(0));
    index = 0;
    for (const c of pending) {
      if (c.kind === "LATE" || c.kind === "MANUAL") c.kind = "PRIOR";
    }
  }
  const periods = allocated.map((earning) => {
    if (earning.payday !== payday) {
      carryForward();
      payday = earning.payday;
      while (next < ordered.length && ordered[next].date <= payday) pending.push(ordered[next++]);
      pending.sort(
        (a, b) => chargePriority[a.kind] - chargePriority[b.kind] || a.date.localeCompare(b.date),
      );
    }
    let recovered = BigInt(0);
    while (index < pending.length && recovered < earning.capacity) {
      const charge = pending[index];
      const room = earning.capacity - recovered;
      let due = charge.amount;
      if (charge.schedule) {
        const through = charge.through && charge.through < payday ? charge.through : payday;
        const reserved = BigInt(charge.schedule.amount) - charge.amount;
        due = dueRepayments(charge.schedule, through) - reserved;
      }
      const amount = room < due ? room : due;
      if (amount > BigInt(0)) {
        recoveries.push({
          key: earning.key,
          sourceId: charge.sourceId,
          chargeId: charge.id,
          amount,
        });
        recovered += amount;
        charge.amount -= amount;
      }
      if (!charge.amount || amount === due) index++;
    }
    return { ...earning, recovered, net: earning.gross - recovered };
  });
  carryForward();
  const remaining = pending.concat(ordered.slice(next)).filter((c) => c.amount > BigInt(0));
  return {
    periods,
    recoveries,
    remaining,
    outstanding: remaining.reduce((sum, c) => sum + c.amount, BigInt(0)),
    net: periods.reduce((sum, p) => sum + p.net, BigInt(0)),
  };
}

// Ghana business days currently run from midnight UTC to midnight UTC.
const dayMs = 86_400_000;
function midnight(date: Date) {
  return Math.floor(date.getTime() / dayMs) * dayMs;
}

export function payPeriodFor(
  date: Date,
  frequency: Frequency,
  settings: Pick<PaySettings, "weeklyPayday" | "monthlyPayday">,
) {
  const start = new Date(midnight(date));
  if (frequency === "WEEKLY") start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  if (frequency === "MONTHLY") start.setUTCDate(1);
  const end = new Date(start);
  if (frequency === "MONTHLY") end.setUTCMonth(end.getUTCMonth() + 1);
  else end.setUTCDate(end.getUTCDate() + (frequency === "WEEKLY" ? 7 : 1));
  const days = (end.getTime() - start.getTime()) / dayMs;
  const last = new Date(end.getTime() - dayMs);
  const payday = new Date(last);
  // Use the first scheduled payday on or after the final earning day.
  if (frequency === "WEEKLY") payday.setUTCDate(last.getUTCDate() + (settings.weeklyPayday % 7));
  if (frequency === "MONTHLY" && settings.monthlyPayday && settings.monthlyPayday < days) {
    payday.setTime(end.getTime());
    payday.setUTCMonth(payday.getUTCMonth() + 1, 0);
    payday.setUTCDate(Math.min(settings.monthlyPayday, payday.getUTCDate()));
  }
  return { frequency, start, end, last, days, payday };
}

type PayPeriod = ReturnType<typeof payPeriodFor>;
type SalaryRevision = Pick<
  typeof agreements.$inferSelect,
  "version" | "effectiveAt" | "endedAt" | "salaryPesewas" | "salaryFrequency"
>;
type SalaryDay = { day: number; version: string; amount: bigint };

// Read non-cancelled revisions newest first. A change during the day replaces
// that day's salary once, while sale commissions still use the exact instant.
export function salaryAccruedThrough(period: PayPeriod, through: Date, history: SalaryRevision[]) {
  const days: SalaryDay[] = [];
  const divisor = BigInt(period.days);
  let numerator = BigInt(0);
  let accrued = BigInt(0);
  const stop = Math.min(through.getTime() + 1, period.end.getTime());
  for (let day = period.start.getTime(); day < stop; day += dayMs) {
    const cutoff = Math.min(day + dayMs, stop);
    const terms = history.find((row) => row.effectiveAt.getTime() < cutoff);
    if (
      !terms ||
      terms.salaryPesewas === null ||
      terms.salaryFrequency !== period.frequency ||
      (terms.endedAt && midnight(terms.endedAt) < day)
    )
      continue;
    // Round the running total once. Daily differences sum to the exact period total.
    numerator += BigInt(terms.salaryPesewas);
    const total = (numerator + divisor / BigInt(2)) / divisor;
    days.push({ day, version: terms.version, amount: total - accrued });
    accrued = total;
  }
  return { accrued, days };
}

type Branch = { id: string; code: string; name: string };
type Assignment = Branch & { startedAt: Date; endedAt: Date | null };
type Share = Branch & { agreementId: string; shareBps: number };

// Use exact remainders even when the weights are consolidated commission amounts.
function splitByWeight(amount: bigint, weights: (Branch & { weight: bigint | number })[]) {
  const divisor = weights.reduce((sum, w) => sum + BigInt(w.weight), BigInt(0));
  const sign = BigInt(amount < 0 ? -1 : 1);
  let left = amount * sign;
  const parts = weights.map(({ id, name, code, weight }) => {
    const scaled = amount * sign * BigInt(weight);
    left -= scaled / divisor;
    return { id, name, code, amount: scaled / divisor, remainder: scaled % divisor };
  });
  parts.sort((a, b) => {
    if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1;
    return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
  });
  return parts.map(({ id, name, code, amount }, index) => ({
    id,
    name,
    code,
    amount: sign * (amount + BigInt(index < Number(left) ? 1 : 0)),
  }));
}

export function salaryByBranch(days: SalaryDay[], assignments: Assignment[], shares: Share[]) {
  const groups = new Map<string, { weights: (Branch & { weight: number })[]; amount: bigint }>();
  let unallocated = BigInt(0);
  for (const { day, version, amount } of days) {
    const custom = shares.filter((s) => s.agreementId === version);
    const weights = custom.length
      ? custom.map((s) => ({ ...s, weight: s.shareBps }))
      : assignments
          .filter((a) => midnight(a.startedAt) <= day && (!a.endedAt || midnight(a.endedAt) > day))
          .map((a) => ({ ...a, weight: 1 }));
    if (!weights.length) {
      unallocated += amount;
      continue;
    }
    // Allocate together for every day with the same split.
    weights.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    const key = weights.map((w) => w.id + ":" + w.weight).join(",");
    const group = groups.get(key) ?? { weights, amount: BigInt(0) };
    group.amount += amount;
    groups.set(key, group);
  }
  const totals = new Map<string, Branch & { amount: bigint }>();
  for (const { weights, amount } of groups.values()) {
    for (const part of splitByWeight(amount, weights)) {
      const { id, name, code } = part;
      const prior = totals.get(id)?.amount ?? BigInt(0);
      totals.set(id, { id, name, code, amount: prior + part.amount });
    }
  }
  return { branches: Array.from(totals.values()), unallocated };
}

async function salaryAllocations(tx: Transaction, ids: string[], through: Date) {
  const branch = { id: branches.id, name: branches.name, code: branches.code };
  const [assignments, shares] = await Promise.all([
    tx
      .select({
        ...branch,
        workerId: branchMemberships.userId,
        startedAt: branchMemberships.startedAt,
        endedAt: branchMemberships.endedAt,
      })
      .from(branchMemberships)
      .innerJoin(branches, eq(branches.id, branchMemberships.branchId))
      .where(
        and(inArray(branchMemberships.userId, ids), lte(branchMemberships.startedAt, through)),
      ),
    tx
      .select({
        ...branch,
        workerId: agreements.workerId,
        agreementId: salaryShares.agreementId,
        shareBps: salaryShares.shareBps,
      })
      .from(salaryShares)
      .innerJoin(branches, eq(branches.id, salaryShares.branchId))
      .innerJoin(agreements, eq(agreements.version, salaryShares.agreementId))
      .where(
        and(
          inArray(agreements.workerId, ids),
          isNull(agreements.cancelledAt),
          lte(agreements.effectiveAt, through),
        ),
      ),
  ]);
  return {
    assignments: Map.groupBy(assignments, (r) => r.workerId),
    shares: Map.groupBy(shares, (r) => r.workerId),
  };
}

function eligibleAssignments(assignments: Assignment[], through: Date, endedAt: Date | null) {
  return assignments
    .filter((a) => a.startedAt <= through)
    .map((a) => ({
      ...a,
      // Deactivation closes assignments but the final day still earns salary.
      endedAt: endedAt && a.endedAt?.getTime() === endedAt.getTime() ? null : a.endedAt,
    }));
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function earningKey(component: string, period: PayPeriod) {
  return [component, period.frequency, dateKey(period.start)].join(":");
}

// Use the same per-sale rounding and payday allocations as payroll. Opening
// balances belong to earlier work even when their due date falls this month.
export function monthlyEarnings(
  asOf: Date,
  sales: { date: string; amount: bigint }[],
  targets: ReturnType<typeof calculatePaydays>,
  charges: Pick<Charge, "id" | "kind">[],
  balances: { id: string }[],
) {
  const today = dateKey(asOf);
  const monday = dateKey(payPeriodFor(asOf, "WEEKLY", monthlySchedule).start);
  const period = payPeriodFor(asOf, "MONTHLY", monthlySchedule);
  const start = dateKey(period.start);
  const payday = dateKey(period.last);
  let dailyCommission = BigInt(0);
  let weeklyCommission = BigInt(0);
  let commission = BigInt(0);
  for (const sale of sales) {
    if (sale.date > today) continue;
    if (sale.date === today) dailyCommission += sale.amount;
    if (sale.date >= monday) weeklyCommission += sale.amount;
    if (sale.date >= start) commission += sale.amount;
  }
  // Earlier schedules can pay for work from another month. Keep gross and
  // recoveries together on the same payday, independent of the sales figures.
  const opening = new Set(balances.map((row) => row.id));
  const included = new Set<string>();
  let gross = BigInt(0);
  let salary = BigInt(0);
  for (const item of targets.periods) {
    if (item.payday < start || item.payday > payday || opening.has(item.key)) continue;
    included.add(item.key);
    gross += item.gross;
    if (item.component === "Salary") salary += item.gross;
  }
  const advances = new Set(charges.filter((c) => c.kind === "ADVANCE").map((c) => c.id));
  let deductions = BigInt(0);
  let repayments = BigInt(0);
  for (const item of targets.recoveries) {
    if (!included.has(item.key)) continue;
    if (advances.has(item.chargeId)) repayments += item.amount;
    else deductions += item.amount;
  }
  return {
    today,
    payday,
    dailyCommission,
    weeklyCommission,
    commission,
    salary,
    gross,
    deductions,
    repayments,
    net: gross - deductions - repayments,
  };
}

type EarningsPeriod = PayPeriod & {
  component: "Salary" | "Commission" | "Leave pay";
  key: string;
  previous: boolean;
  fullSalary: bigint | null;
  accrued: bigint;
  due: bigint;
  allocation: ReturnType<typeof salaryByBranch> | null;
};

export async function getEarningsPreview(id?: string, asOf = new Date()) {
  const account = await requireActiveUser();
  const owner = account.role === "SUPER_ADMIN";
  if (id !== undefined && !owner)
    throw new CompensationError("You can only view your own earnings.");
  const workerId = id ?? account.id;
  const { db } = await import("@/db");
  return db.transaction(
    async (tx) => (await earningsFor(tx, workerId, asOf, owner))?.preview ?? null,
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

type EarningsRange = { from: string; to: string };

async function earningsFor(
  tx: Transaction,
  workerId: string,
  asOf: Date,
  owner: boolean,
  range?: EarningsRange,
) {
  const inputs = await loadEarnings(tx, [workerId], asOf, owner);
  return calculateWorkerEarnings(inputs, workerId, asOf, range, false);
}

// The dashboard and payroll list read one set of sources for all requested
// workers. Group before calculating so every cap and balance stays personal.
async function agreementHistory(tx: Transaction, asOf: Date, ids?: string[]) {
  return tx
    .select({
      workerId: agreements.workerId,
      version: agreements.version,
      effectiveAt: agreements.effectiveAt,
      endedAt: agreements.endedAt,
      level: agreements.level,
      locumLeave: agreements.locumLeave,
      salaryPesewas: agreements.salaryPesewas,
      salaryFrequency: agreements.salaryFrequency,
      commissionBps: agreements.commissionBps,
      commissionFrequency: agreements.commissionFrequency,
      recoveryBps: agreements.recoveryBps,
      weeklyPayday: agreements.weeklyPayday,
      monthlyPayday: agreements.monthlyPayday,
    })
    .from(agreements)
    .where(
      and(
        ids ? inArray(agreements.workerId, ids) : undefined,
        isNull(agreements.cancelledAt),
        lte(agreements.effectiveAt, asOf),
        or(isNull(agreements.endedAt), lt(agreements.effectiveAt, agreements.endedAt)),
      ),
    )
    .orderBy(desc(agreements.effectiveAt));
}

async function approvedAbsences(tx: Transaction, from: string, to: string, ids?: string[]) {
  const t = timeOffRequests;
  const rows = await tx
    .select({
      workerId: t.workerId,
      kind: t.kind,
      start: t.start,
      end: t.end,
      entryLeave: t.entryLeave,
      middleLeave: t.middleLeave,
      managerLeave: t.managerLeave,
    })
    .from(t)
    .where(
      and(
        eq(t.status, "APPROVED"),
        lte(t.start, to),
        gte(t.end, from),
        ids ? inArray(t.workerId, ids) : undefined,
      ),
    );
  return Map.groupBy(rows, (r) => r.workerId);
}

// Derive one source per Ghana date from approved requests, never from daily attendance.
function leaveDays(
  absences: Awaited<ReturnType<typeof approvedAbsences>>,
  history: Awaited<ReturnType<typeof agreementHistory>>,
  from: string,
  to: string,
) {
  const days = [];
  const rows = absences.get(history[0].workerId) ?? [];
  const off = rows.filter((r) => r.kind === "OFF");
  for (const row of rows) {
    if (row.kind !== "LEAVE") continue;
    const last = Date.parse(row.end < to ? row.end : to);
    for (let time = Date.parse(row.start > from ? row.start : from); time <= last; time += dayMs) {
      const date = dateKey(new Date(time));
      if (off.some((d) => d.start <= date && d.end >= date)) continue;
      const terms = history.find((r) => dateKey(r.effectiveAt) <= date);
      if (!terms || (terms.endedAt && dateKey(terms.endedAt) < date)) continue;
      const amount = dailyLeavePay(terms.level, row, terms.locumLeave);
      if (amount) days.push({ date, amount: BigInt(amount), terms });
    }
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

export function emptyPayrollCosts() {
  return {
    salary: BigInt(0),
    commission: BigInt(0),
    bonuses: BigInt(0),
    leavePay: BigInt(0),
    recovered: BigInt(0),
  };
}

// Compute each worker's weights across branches before filtering. The caller supplies
// the same read-only snapshot used for sales and operational expenses.
export async function payrollCosts(
  tx: Transaction,
  range: { start: Date; end: Date; from: string; to: string },
  now: Date,
) {
  const owner = await requireSuperAdmin();
  const byBranch = new Map<string, ReturnType<typeof emptyPayrollCosts>>();
  const unallocated = emptyPayrollCosts();
  const total = emptyPayrollCosts();
  function branch(id: string) {
    const costs = byBranch.get(id) ?? emptyPayrollCosts();
    byBranch.set(id, costs);
    return costs;
  }
  const through = new Date(Math.min(now.getTime(), range.end.getTime() - 1));
  if (through < range.start) return { byBranch, unallocated, total };
  const to = dateKey(through);
  const { match, fields } = commissionForSale(tx, owner);
  const [history, commissions, bonuses, recoveries, absences] = await Promise.all([
    agreementHistory(tx, through),
    tx
      .select({
        workerId: sales.barberId,
        id: sales.branchId,
        code: branches.code,
        name: branches.name,
        weight: sql<bigint>`sum(${fields.amountPesewas})`.mapWith(BigInt),
      })
      .from(sales)
      .innerJoin(agreements, match)
      .innerJoin(branches, eq(branches.id, sales.branchId))
      .where(and(gte(sales.serviceTime, range.start), lt(sales.serviceTime, range.end)))
      .groupBy(sales.barberId, sales.branchId, branches.code, branches.name),
    tx
      .select({
        workerId: payrollBonuses.workerId,
        amount: sql<bigint>`sum(${payrollBonuses.amount})`.mapWith(BigInt),
      })
      .from(payrollBonuses)
      .where(and(gte(payrollBonuses.date, range.from), lte(payrollBonuses.date, to)))
      .groupBy(payrollBonuses.workerId),
    // Signed postings include reversals. Advance repayments and overpayments
    // settle balances and are never retained deductions.
    tx
      .select({
        workerId: payrollRecoveries.workerId,
        amount: sql<bigint>`sum(${payrollRecoveries.amount})`.mapWith(BigInt),
      })
      .from(payrollRecoveries)
      .leftJoin(openings, eq(openings.id, payrollRecoveries.openingId))
      .where(
        and(
          gte(payrollRecoveries.payday, range.from),
          lte(payrollRecoveries.payday, to),
          or(isNotNull(payrollRecoveries.deductionId), eq(openings.kind, "PRIOR")),
        ),
      )
      .groupBy(payrollRecoveries.workerId),
    approvedAbsences(tx, range.from, to),
  ]);

  for (const row of commissions) branch(row.id).commission += row.weight;
  const weights = Map.groupBy(
    commissions.filter((row) => row.weight > 0),
    (row) => row.workerId,
  );
  const workers = Map.groupBy(history, (row) => row.workerId);
  const leavePay = [];
  for (const workerId of absences.keys()) {
    const revisions = workers.get(workerId);
    if (!revisions) continue;
    const amount = leaveDays(absences, revisions, range.from, to).reduce(
      (sum, d) => sum + d.amount,
      BigInt(0),
    );
    if (amount) leavePay.push({ workerId, amount });
  }
  for (const [key, entries] of [
    ["leavePay", leavePay],
    ["bonuses", bonuses],
    ["recovered", recoveries],
  ] as const) {
    for (const { workerId, amount } of entries) {
      const split = weights.get(workerId);
      if (!split) unallocated[key] += amount;
      else for (const part of splitByWeight(amount, split)) branch(part.id)[key] += part.amount;
    }
  }

  const ids = [...workers.keys()].filter((id) =>
    workers.get(id)!.some((r) => r.salaryPesewas !== null),
  );
  if (ids.length) {
    const allocation = await salaryAllocations(tx, ids, through);
    for (const id of ids) {
      const revisions = workers.get(id)!;
      const { endedAt } = revisions[0];
      const last = endedAt && endedAt < through ? endedAt : through;
      const start = Math.max(
        range.start.getTime(),
        revisions[revisions.length - 1].effectiveAt.getTime(),
      );
      const assignments = eligibleAssignments(allocation.assignments.get(id) ?? [], last, endedAt);
      const shares = allocation.shares.get(id) ?? [];
      const frequencies = new Set(
        revisions.filter((r) => r.salaryPesewas !== null).map((r) => r.salaryFrequency),
      );
      for (const frequency of frequencies) {
        // Start each accrual at the pay-period boundary to preserve running rounding.
        for (let cursor = new Date(start); cursor <= last;) {
          const period = payPeriodFor(cursor, frequency, revisions[0]);
          const { days } = salaryAccruedThrough(period, last, revisions);
          const split = salaryByBranch(
            days.filter((d) => d.day >= range.start.getTime()),
            assignments,
            shares,
          );
          for (const part of split.branches) branch(part.id).salary += part.amount;
          unallocated.salary += split.unallocated;
          cursor = period.end;
        }
      }
    }
  }
  for (const costs of [...byBranch.values(), unallocated]) {
    total.salary += costs.salary;
    total.commission += costs.commission;
    total.bonuses += costs.bonuses;
    total.leavePay += costs.leavePay;
    total.recovered += costs.recovered;
  }
  return { byBranch, unallocated, total };
}

async function loadEarnings(tx: Transaction, ids: string[], asOf: Date, owner: boolean) {
  const history = await agreementHistory(tx, asOf, ids);
  if (!history.length) return null;
  const first = history[history.length - 1];
  const start = dateKey(first.effectiveAt);
  const [absences, allocation, salesHistory, charges, balances, recorded, bonuses, advances] =
    await Promise.all([
      approvedAbsences(tx, start, dateKey(asOf), ids),
      owner && history.some((r) => r.salaryPesewas !== null)
        ? salaryAllocations(tx, ids, asOf)
        : null,
      history.some((r) => r.commissionBps !== null)
        ? commissionSources(tx, ids, first.effectiveAt, new Date(asOf.getTime() + 1))
        : null,
      deductionSources(tx, ids, start, dateKey(asOf)),
      tx
        .select({
          workerId: openings.workerId,
          id: openings.id,
          kind: openings.kind,
          through: openings.through,
          reason: openings.reason,
          amount: openings.amount,
        })
        .from(openings)
        .where(inArray(openings.workerId, ids))
        .orderBy(asc(openings.recordedAt), asc(openings.id)),
      tx
        .select({
          workerId: payrollRecoveries.workerId,
          sourceId: payrollRecoveries.sourceId,
          period: payrollRecoveries.period,
          amount: payrollRecoveries.amount,
          payday: payrollRecoveries.payday,
        })
        .from(payrollRecoveries)
        .where(
          and(
            inArray(payrollRecoveries.workerId, ids),
            or(
              lte(payrollRecoveries.payday, dateKey(asOf)),
              lte(payrollRecoveries.recordedAt, asOf),
            ),
          ),
        )
        .orderBy(asc(payrollRecoveries.payday), asc(payrollRecoveries.recordedAt)),
      tx
        .select()
        .from(payrollBonuses)
        .where(and(inArray(payrollBonuses.workerId, ids), lte(payrollBonuses.date, dateKey(asOf))))
        .orderBy(asc(payrollBonuses.date), asc(payrollBonuses.recordedAt), asc(payrollBonuses.id)),
      tx
        .select()
        .from(payrollAdvances)
        .where(
          and(inArray(payrollAdvances.workerId, ids), lte(payrollAdvances.date, dateKey(asOf))),
        )
        .orderBy(
          asc(payrollAdvances.date),
          asc(payrollAdvances.recordedAt),
          asc(payrollAdvances.id),
        ),
    ]);
  return {
    history: Map.groupBy(history, (r) => r.workerId),
    absences,
    allocation,
    salesHistory,
    charges,
    balances: Map.groupBy(balances, (r) => r.workerId),
    recorded: Map.groupBy(recorded, (r) => r.workerId),
    bonuses: Map.groupBy(bonuses, (b) => b.workerId),
    advances: Map.groupBy(advances, (a) => a.workerId),
  };
}

function calculateWorkerEarnings(
  inputs: Awaited<ReturnType<typeof loadEarnings>>,
  workerId: string,
  asOf: Date,
  range: EarningsRange | undefined,
  review: boolean,
) {
  const history = inputs?.history.get(workerId);
  if (!inputs || !history) return null;
  const periods: EarningsPeriod[] = [];
  let selectedSalary = BigInt(0);
  let selectedLeave = BigInt(0);
  const endedAt = history[0].endedAt;
  const through = endedAt && endedAt < asOf ? endedAt : asOf;
  const first = history[history.length - 1];
  const start = dateKey(first.effectiveAt);
  const allocation = inputs.allocation
    ? {
        assignments: eligibleAssignments(
          inputs.allocation.assignments.get(workerId) ?? [],
          through,
          endedAt,
        ),
        shares: inputs.allocation.shares.get(workerId) ?? [],
      }
    : null;
  const salesHistory = inputs.salesHistory?.get(workerId) ?? [];
  const charges = (inputs.charges.get(workerId) ?? []).filter(
    (c) => c.date >= start && c.date <= dateKey(through),
  );
  const balances = inputs.balances.get(workerId) ?? [];
  const recorded = inputs.recorded.get(workerId) ?? [];
  const bonuses = inputs.bonuses.get(workerId) ?? [];
  const advances = inputs.advances.get(workerId) ?? [];
  for (const advance of advances) {
    charges.push({
      id: advance.id,
      sourceId: advance.id,
      date: advance.start,
      kind: "ADVANCE",
      amount: BigInt(advance.amount),
      reason: "Advance issued " + advance.date,
      schedule: advance,
      through: dateKey(asOf),
    });
  }
  const earnings: Omit<Earning, "capacity">[] = [];
  for (const { id, kind, amount } of balances) {
    if (kind === "SALARY" || kind === "COMMISSION") {
      earnings.push({
        key: id,
        gross: BigInt(amount),
        component: kind === "SALARY" ? "Salary" : "Commission",
        payday: start,
      });
    } else {
      charges.push({ id, sourceId: id, kind, amount: BigInt(amount), date: start });
    }
  }

  const versions = new Map(history.map((r) => [r.version, r]));
  const commissions = new Map<string, bigint>();
  const sources = new Map<string, PayrollStatement["earnings"][number]["sources"]>();
  let bonusTotal = BigInt(0);
  const leave = new Map<string, bigint>();
  for (const { date, amount, terms } of leaveDays(
    inputs.absences,
    history,
    start,
    dateKey(through),
  )) {
    const key = earningKey(
      "Leave pay",
      payPeriodFor(new Date(date), terms.commissionFrequency, terms),
    );
    leave.set(key, (leave.get(key) ?? BigInt(0)) + amount);
    if (range && date >= range.from && date <= range.to) selectedLeave += amount;
    if (review) {
      const items = sources.get(key) ?? [];
      items.push({
        id: "leave:" + date,
        date,
        amount: String(amount),
        agreement: terms.version,
        label: "Paid leave",
      });
      sources.set(key, items);
    }
  }
  for (const bonus of bonuses) {
    const gross = BigInt(bonus.amount);
    bonusTotal += gross;
    earnings.push({ key: bonus.id, component: "Bonus", payday: bonus.date, gross });
    if (review)
      sources.set(bonus.id, [
        {
          id: bonus.id,
          date: bonus.date,
          amount: String(gross),
          label: bonus.reason,
          agreement: history.find((r) => dateKey(r.effectiveAt) <= bonus.date)!.version,
        },
      ]);
  }
  for (const sale of salesHistory) {
    const terms = versions.get(sale.agreementId)!;
    const key = earningKey(
      "Commission",
      payPeriodFor(new Date(sale.date), terms.commissionFrequency, terms),
    );
    commissions.set(key, (commissions.get(key) ?? BigInt(0)) + sale.amount);
    if (review) {
      const items = sources.get(key) ?? [];
      items.push({
        id: sale.id,
        date: sale.date,
        amount: String(sale.amount),
        agreement: sale.agreementId,
        label: "Sale #" + sale.referenceNumber,
      });
      sources.set(key, items);
    }
  }

  // Replay from the first agreement, including debt carried from periods
  // older than the two windows displayed on the dashboard.
  for (const component of ["Salary", "Commission", "Leave pay"] as const) {
    if (component === "Leave pay" && !leave.size) continue;
    const salary = component === "Salary";
    const schedules = new Set(
      history
        .filter((r) => (salary ? r.salaryPesewas : r.commissionBps) !== null)
        .map((r) => (salary ? r.salaryFrequency : r.commissionFrequency)),
    );
    for (const frequency of schedules) {
      const current = payPeriodFor(through, frequency, history[0]);
      const previous = payPeriodFor(
        new Date(current.start.getTime() - dayMs),
        frequency,
        history[0],
      );
      let window = current;
      while (window.end > first.effectiveAt) {
        const date = window.start;
        const end = window.end;
        window = payPeriodFor(new Date(date.getTime() - dayMs), frequency, history[0]);
        const terms = history.find(
          (r, index) =>
            r.effectiveAt < end &&
            (!index || history[index - 1].effectiveAt > date) &&
            (salary
              ? r.salaryFrequency === frequency && r.salaryPesewas !== null
              : r.commissionFrequency === frequency && r.commissionBps !== null),
        );
        if (!terms) continue;
        const period = payPeriodFor(date, frequency, terms);
        const key = earningKey(component, period);
        const result = salary ? salaryAccruedThrough(period, through, history) : null;
        if (result && !result.days.length) continue;
        // Preserve the full period's running rounding when selecting a partial week or month.
        if (result && range) {
          for (const day of result.days) {
            const date = dateKey(new Date(day.day));
            if (date >= range.from && date <= range.to) selectedSalary += day.amount;
          }
        }
        const accrued = result?.accrued ?? leave.get(key) ?? commissions.get(key) ?? BigInt(0);
        if (component === "Leave pay" && !accrued) continue;
        if (accrued)
          earnings.push({ key, component, payday: dateKey(period.payday), gross: accrued });
        if (!review && period.start < previous.start) continue;
        if (review && result)
          sources.set(
            key,
            result.days.map((day) => ({
              id: dateKey(new Date(day.day)),
              date: dateKey(new Date(day.day)),
              amount: String(day.amount),
              agreement: day.version,
              label: "Salary",
            })),
          );
        periods.push({
          ...period,
          key,
          component,
          previous: period.start < current.start,
          fullSalary: salary && terms.salaryPesewas !== null ? BigInt(terms.salaryPesewas) : null,
          accrued,
          due: asOf >= period.payday ? accrued : BigInt(0),
          allocation:
            allocation && result
              ? salaryByBranch(result.days, allocation.assignments, allocation.shares)
              : null,
        });
      }
    }
  }
  // Replay the combined cap on current accrual, including paydays approved
  // early. Only the difference from permanent postings is still estimated.
  const posted = new Map<string, bigint>();
  const withheld = new Map<string, bigint>();
  const completed = new Set<string>();
  for (const row of recorded) {
    const key = row.period.split("#")[0];
    posted.set(key, (posted.get(key) ?? BigInt(0)) + row.amount);
    withheld.set(row.sourceId, (withheld.get(row.sourceId) ?? BigInt(0)) + row.amount);
    completed.add(row.payday);
  }
  const rateOn = (date: string) => history.find((r) => dateKey(r.effectiveAt) <= date)!.recoveryBps;
  const targets = calculatePaydays(earnings, charges, rateOn);
  const recovered = new Map<string, bigint>();
  const recoveries = [];
  for (const row of targets.recoveries) {
    const prior = withheld.get(row.sourceId) ?? BigInt(0);
    const covered = prior < row.amount ? prior : row.amount;
    withheld.set(row.sourceId, prior - covered);
    const amount = row.amount - covered;
    if (!amount) continue;
    recoveries.push({ ...row, amount });
    recovered.set(row.key, (recovered.get(row.key) ?? BigInt(0)) + amount);
  }
  const calculation = {
    periods: targets.periods.map((p) => ({ ...p, recovered: recovered.get(p.key) ?? BigInt(0) })),
    outstanding: targets.outstanding,
    recoveries,
  };
  const credit = [...withheld.values()].reduce((sum, amount) => sum + amount, BigInt(0));
  const applied = recorded.reduce((sum, row) => sum + row.amount, BigInt(0));
  const estimatedRecovery = calculation.recoveries.reduce((sum, r) => sum + r.amount, BigInt(0));
  const gross = earnings.reduce((sum, e) => sum + e.gross, BigInt(0));
  const net = gross - applied + credit - estimatedRecovery;
  const current = history[0];
  const preview = {
    month: {
      ...monthlyEarnings(asOf, salesHistory, targets, charges, balances),
      monthEndPay:
        current.monthlyPayday === 0 &&
        (current.salaryPesewas === null || current.salaryFrequency === "MONTHLY") &&
        (current.commissionBps === null || current.commissionFrequency === "MONTHLY"),
    },
    bonusTotal,
    advances: advanceHistory(advances, recorded),
    bonuses,
    start,
    version: first.version,
    today: dateKey(asOf),
    balances,
    net: net > BigInt(0) ? net : BigInt(0),
    estimatedRecovery,
    applied,
    credit,
    outstanding: calculation.outstanding + (net < BigInt(0) ? -net : BigInt(0)),
    periods: periods.map((period) => {
      const amount =
        (posted.get(period.key) ?? BigInt(0)) + (recovered.get(period.key) ?? BigInt(0));
      return {
        ...period,
        recovered: amount,
        net: period.accrued > amount ? period.accrued - amount : BigInt(0),
      };
    }),
  };
  return {
    preview,
    targets,
    sources,
    rateOn,
    history,
    calculation,
    completed,
    selectedSalary,
    selectedLeave,
    salesHistory,
    charges,
    recorded,
    versions,
    current,
  };
}

export async function getMyEarnings(range: EarningsRange, requestedPage = 1) {
  const account = await requireActiveUser();
  if (account.role === "SUPER_ADMIN")
    throw new CompensationError("Use Staff to view a worker's earnings.");
  const { from, to } = range;
  if (!validDay(from) || !validDay(to) || from > to)
    throw new CompensationError("Choose a valid earnings period.");
  const inRange = (date: string) => date >= from && date <= to;
  const { db } = await import("@/db");
  return db.transaction(
    async (tx) => {
      const result = await earningsFor(tx, account.id, new Date(), false, range);
      if (!result) return null;
      const {
        preview,
        current,
        selectedSalary,
        salesHistory,
        versions,
        charges,
        recorded,
        calculation,
      } = result;
      const sales = salesHistory.filter((sale) => inRange(sale.date));
      const branchIds = [...new Set(sales.map((sale) => sale.branchId))];
      const locations = branchIds.length
        ? await tx
            .select({ id: branches.id, name: branches.name, code: branches.code })
            .from(branches)
            .where(inArray(branches.id, branchIds))
            .orderBy(asc(branches.code))
        : [];
      const byBranch = new Map(
        locations.map((branch) => [branch.id, { ...branch, count: 0, commission: BigInt(0) }]),
      );
      let commission = BigInt(0);
      const services = sales.map((sale) => {
        const branch = byBranch.get(sale.branchId)!;
        branch.count++;
        branch.commission += sale.amount;
        commission += sale.amount;
        return {
          kind: "sale" as const,
          id: sale.id,
          date: sale.date,
          amount: sale.amount,
          branch: branch.name,
          reference: sale.referenceNumber,
          total: BigInt(sale.totalPesewas),
          rate: versions.get(sale.agreementId)!.commissionBps!,
        };
      });
      // Match by original source even after a void and linked replacement.
      const applied = new Map<string, bigint>();
      const estimated = new Map<string, bigint>();
      let recovered = BigInt(0);
      for (const row of recorded) {
        applied.set(row.sourceId, (applied.get(row.sourceId) ?? BigInt(0)) + row.amount);
        if (inRange(row.payday)) recovered += row.amount;
      }
      for (const row of calculation.recoveries)
        estimated.set(row.sourceId, (estimated.get(row.sourceId) ?? BigInt(0)) + row.amount);
      const estimatedRecovery = calculation.periods.reduce(
        (sum, period) => (inRange(period.payday) ? sum + period.recovered : sum),
        BigInt(0),
      );
      const deductions = charges
        .filter(
          (charge) => inRange(charge.date) && (charge.kind === "LATE" || charge.kind === "MANUAL"),
        )
        .map((charge) => ({
          kind: "deduction" as const,
          id: charge.id,
          date: charge.date,
          amount: charge.amount,
          reason: charge.reason,
          late: charge.kind === "LATE",
          applied: applied.get(charge.sourceId) ?? BigInt(0),
          estimated: estimated.get(charge.sourceId) ?? BigInt(0),
        }));
      const activity = [...services, ...deductions].sort((a, b) => b.date.localeCompare(a.date));
      const bonus = preview.bonuses.reduce(
        (sum, b) => (inRange(b.date) ? sum + BigInt(b.amount) : sum),
        BigInt(0),
      );
      const pageSize = 20;
      const page = Number.isSafeInteger(requestedPage)
        ? Math.max(1, Math.min(requestedPage, Math.ceil(activity.length / pageSize)))
        : 1;
      return {
        from,
        to,
        salary: selectedSalary,
        leavePay: result.selectedLeave,
        commission,
        bonus,
        gross: selectedSalary + commission + bonus + result.selectedLeave,
        deductions: deductions.reduce((sum, charge) => sum + charge.amount, BigInt(0)),
        estimatedRecovery,
        recovered,
        terms: {
          level: current.level,
          locumLeave: current.locumLeave,
          salaryPesewas: current.salaryPesewas,
          salaryFrequency: current.salaryFrequency,
          commissionBps: current.commissionBps,
          commissionFrequency: current.commissionFrequency,
          recoveryBps: current.recoveryBps,
          effectiveDate: dateKey(current.effectiveAt),
        },
        branches: [...byBranch.values()],
        preview,
        page,
        hasNext: page * pageSize < activity.length,
        activity: activity.slice((page - 1) * pageSize, page * pageSize),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

// Called only within the owner's payroll transaction. Reading an earnings
// preview must never post deductions. Recalculate under the worker lock and
// accept only the expected amount for the next outstanding payday.
export async function recordPaydayRecoveries(
  tx: Transaction,
  workerId: string,
  payday: string,
  expected: bigint,
) {
  const { id: actorId } = await requireSuperAdmin();
  await lockOwner(tx, actorId);
  const [worker] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, workerId))
    .for("update");
  const now = new Date();
  if (!worker || !validDay(payday) || payday > dateKey(now) || expected <= BigInt(0))
    throw new CompensationError("Check the recovery date and amount.");
  const result = await earningsFor(tx, workerId, now, false);
  if (!result) throw new CompensationError(stale);
  if (result.completed.has(payday)) {
    const [saved] = await tx
      .select({ amount: sql<bigint>`sum(${payrollRecoveries.amount})`.mapWith(BigInt) })
      .from(payrollRecoveries)
      .where(and(eq(payrollRecoveries.workerId, workerId), eq(payrollRecoveries.payday, payday)));
    if (saved.amount !== expected) throw new CompensationError(stale);
    return;
  }
  const { periods, recoveries } = result.calculation;
  if (periods.find((period) => period.recovered > BigInt(0))?.payday !== payday)
    throw new CompensationError("Review the earliest outstanding recovery first.");
  const keys = new Set(
    periods.filter((period) => period.payday === payday).map((period) => period.key),
  );
  const balances = new Set(result.preview.balances.map((balance) => balance.id));
  const advances = new Set(result.preview.advances.map((a) => a.id));
  const rows = recoveries
    .filter((r) => keys.has(r.key))
    .map((r) => ({
      workerId,
      payday,
      period: r.key,
      sourceId: r.sourceId,
      amount: r.amount,
      recordedBy: actorId,
      openingId: balances.has(r.chargeId) ? r.chargeId : null,
      advanceId: advances.has(r.chargeId) ? r.chargeId : null,
      deductionId: balances.has(r.chargeId) || advances.has(r.chargeId) ? null : r.chargeId,
    }));
  if (rows.reduce((sum, row) => sum + row.amount, BigInt(0)) !== expected)
    throw new CompensationError("Deductions changed. Review earnings again.");
  await insertRecoveries(tx, actorId, rows);
}

async function insertRecoveries(
  tx: Transaction,
  actorId: string,
  rows: (typeof payrollRecoveries.$inferInsert)[],
) {
  const saved = await tx.insert(payrollRecoveries).values(rows).returning();
  await tx.insert(auditLogs).values(
    saved.map(({ id, amount, recordedAt, ...values }) => ({
      actorId,
      action: "PAYROLL_RECOVERED",
      entityType: "PAYROLL_RECOVERY",
      entityId: id,
      newValues: { ...values, recordedAt: recordedAt.toISOString(), amount: amount.toString() },
    })),
  );
}

type PayrollReview = NonNullable<Awaited<ReturnType<typeof earningsFor>>>;
type Approval = typeof payrollApprovals.$inferSelect;
type Worker = { id: string; name: string; staffId: string; inactive: boolean };

// Periods are calendar facts. Catch up all elapsed windows on the next visit,
// even for zero commission, without changing any balance or requiring a timer.
async function closeDuePeriods(
  tx: Transaction,
  results: { worker: Worker; result: PayrollReview }[],
) {
  const rows = results.flatMap(({ worker, result }) =>
    result.preview.periods
      .filter((p) => dateKey(p.last) < result.preview.today)
      .map((p) => ({
        workerId: worker.id,
        period: p.key,
        start: dateKey(p.start),
        last: dateKey(p.last),
        payday: dateKey(p.payday),
      })),
  );
  if (!rows.length) return;
  const saved = await tx
    .select({ id: payrollPeriods.workerId, key: payrollPeriods.period })
    .from(payrollPeriods)
    .where(
      inArray(
        payrollPeriods.workerId,
        results.map((r) => r.worker.id),
      ),
    );
  const existing = new Set(saved.map((r) => r.id + r.key));
  const missing = rows.filter((r) => !existing.has(r.workerId + r.period));
  for (let i = 0; i < missing.length; i += 500)
    await tx
      .insert(payrollPeriods)
      .values(missing.slice(i, i + 500))
      .onConflictDoNothing();
}

function paydayStatements(result: PayrollReview) {
  const { preview, sources, rateOn, charges, salesHistory, targets } = result;
  const byDate = new Map<string, PayrollStatement>();
  const locations = new Map<string, Set<string>>();
  const periods = new Map(preview.periods.map((p) => [p.key, p]));
  const salesById = new Map(salesHistory.map((s) => [s.id, s]));
  const balances = new Map(preview.balances.map((b) => [b.id, b]));
  const debts = new Map(charges.map((c) => [c.id, c]));
  function statement(payday: string) {
    let item = byDate.get(payday);
    if (!item) {
      item = { recoveryBps: rateOn(payday), earnings: [], recoveries: [] };
      byDate.set(payday, item);
      locations.set(payday, new Set());
    }
    return item;
  }
  const dates = new Map<string, string>();
  for (const p of targets.periods) {
    const { key, payday, gross } = p;
    dates.set(key, payday);
    const period = periods.get(key);
    const opening = balances.get(key);
    const items = sources.get(key) ?? [];
    const current = statement(payday);
    const branchIds = locations.get(payday)!;
    for (const branch of period?.allocation?.branches ?? []) branchIds.add(branch.id);
    for (const item of items) {
      const sale = salesById.get(item.id);
      if (sale) branchIds.add(sale.branchId);
    }
    current.earnings.push({
      key,
      component: p.component,
      start: period ? dateKey(period.start) : (opening?.through ?? payday),
      last: period ? dateKey(period.last) : (opening?.through ?? payday),
      gross: String(gross),
      opening: !!opening,
      sources: opening
        ? [
            {
              id: key,
              date: opening.through,
              amount: String(gross),
              agreement: preview.version,
              label: opening.reason,
            },
          ]
        : items,
    });
  }
  for (const r of targets.recoveries) {
    const debt = debts.get(r.chargeId)!;
    statement(dates.get(r.key)!).recoveries.push({
      ...r,
      amount: String(r.amount),
      date: debt.date,
      opening: balances.has(r.chargeId),
      ...(debt.schedule ? { advanceId: debt.id } : {}),
      reason: debt.reason ?? balances.get(r.chargeId)?.reason ?? debt.kind,
    });
  }
  return { byDate, locations };
}

function sumAmounts(rows: { amount: string }[]) {
  return rows.reduce((sum, r) => sum + BigInt(r.amount), BigInt(0));
}

type Payment = typeof payrollPayments.$inferSelect;
type EventKind = typeof paymentEvents.$inferSelect.kind;
type PaymentHistory = Awaited<ReturnType<typeof paymentHistory>>;
async function paymentHistory(tx: Transaction, ids: string[]) {
  const records = await tx
    .select()
    .from(payrollPayments)
    .where(inArray(payrollPayments.workerId, ids))
    .orderBy(desc(payrollPayments.recordedAt), asc(payrollPayments.id));
  const keys = records.map((r) => r.id);
  const [events, allocations] = await Promise.all([
    tx
      .select()
      .from(paymentEvents)
      .where(inArray(paymentEvents.paymentId, keys))
      .orderBy(asc(paymentEvents.createdAt), asc(paymentEvents.id)),
    tx
      .select({
        paymentId: paymentAllocations.paymentId,
        approvalId: paymentAllocations.approvalId,
        amount: paymentAllocations.amount,
        payday: payrollApprovals.payday,
      })
      .from(paymentAllocations)
      .innerJoin(payrollApprovals, eq(paymentAllocations.approvalId, payrollApprovals.id))
      .where(inArray(paymentAllocations.paymentId, keys))
      .orderBy(asc(payrollApprovals.payday)),
  ]);
  const byPayment = Map.groupBy(events, (e) => e.paymentId);
  const splits = Map.groupBy(allocations, (a) => a.paymentId);
  return records.map((record) => {
    const history = byPayment.get(record.id) ?? [];
    const kinds = new Set(history.map((e) => e.kind));
    const reversed = kinds.has("VOIDED") || kinds.has("REPLACED");
    const status = kinds.has("VOIDED")
      ? "Voided"
      : kinds.has("REPLACED")
        ? "Replaced"
        : kinds.has("CONFIRMED")
          ? "Confirmed"
          : kinds.has("DISPUTED")
            ? "Disputed"
            : kinds.has("RECEIVED")
              ? "Received"
              : "Awaiting confirmation";
    return {
      ...record,
      events: history,
      allocations: splits.get(record.id) ?? [],
      status,
      reversed,
    };
  });
}

export async function hasPaidLeave(tx: Transaction, workerId: string, day: string) {
  const approvals = await tx
    .select({ payday: payrollApprovals.payday, statement: payrollApprovals.statement })
    .from(payrollApprovals)
    .where(and(eq(payrollApprovals.workerId, workerId), gte(payrollApprovals.payday, day)));
  const affected = new Set(
    approvals
      .filter(({ statement }) =>
        statement.earnings.some(
          (e) => e.component === "Leave pay" && e.sources.some((source) => source.date === day),
        ),
      )
      .map((a) => a.payday),
  );
  if (!affected.size) return false;
  const payments = await paymentHistory(tx, [workerId]);
  return payments.some((p) => !p.reversed && p.allocations.some((a) => affected.has(a.payday)));
}

function statementNet(s: PayrollStatement) {
  return (
    s.earnings.reduce((sum, e) => sum + BigInt(e.gross), BigInt(0)) -
    sumAmounts(s.recoveries) +
    sumAmounts(s.adjustments ?? [])
  );
}

// Paid statements retain their approved sources. Compare today's earnings
// with that baseline and subtract differences already approved elsewhere.
function reconcilePaidStatements(
  result: PayrollReview,
  byDate: Map<string, PayrollStatement>,
  saved: Map<string, Approval[]>,
  payments: PaymentHistory,
) {
  const paid = new Map<string, bigint>();
  const disputed = new Set<string>();
  for (const p of payments) {
    if (p.reversed) continue;
    for (const a of p.allocations) {
      paid.set(a.payday, (paid.get(a.payday) ?? BigInt(0)) + a.amount);
      if (p.status === "Disputed") disputed.add(a.payday);
    }
  }
  const frozen = new Set<string>();
  const changes = new Map<string, { payday: string; amount: bigint }>();
  const settledCharges: Settlement[] = [];
  for (const [date, [approval]] of [...saved].sort(([a], [b]) => a.localeCompare(b))) {
    const total = paid.get(date) ?? BigInt(0);
    const live = byDate.get(date)!;
    const original = approval.statement;
    const due = approval.gross - approval.recovered;
    // Early approval reserves only accrued work. Later days and new sales
    // still belong to the original period until final review.
    const grew =
      approval.early &&
      live.earnings.some((e) => {
        const before = original.earnings.find((item) => item.key === e.key);
        return !before || e.sources.length > before.sources.length;
      });
    if (!total || total < due || grew) continue;
    frozen.add(date);
    byDate.set(date, original);
    // A settled withholding is permanent. Recalculate from the change in
    // gross and refund only the excess if the original charge was reduced.
    const delta =
      statementNet(live) +
      sumAmounts(live.recoveries) -
      sumAmounts(original.recoveries) +
      sumAmounts(original.adjustments ?? []) -
      total;
    changes.set(approval.id, { payday: date, amount: delta });
    for (const charge of original.recoveries)
      settledCharges.push({
        sourceId: charge.sourceId,
        kind: "DEDUCTION",
        period: approval.id,
        amount: BigInt(charge.amount),
      });
  }
  // Settle prior overpayments before advances. Replay the advance schedule
  // with the remaining capacity so shortfalls carry into later paydays.
  let deferred: Charge[] | undefined;
  if (frozen.size) {
    const rest = reconcileEarnings([], result.charges, settledCharges);
    for (const credit of rest.adjustments) changes.get(credit.period)!.amount += credit.amount;
    const open = result.targets.periods.filter((p) => !frozen.has(p.payday));
    if (rest.charges.some((c) => c.kind === "ADVANCE")) deferred = rest.charges;
    const charges = deferred ? rest.charges.filter((c) => c.kind !== "ADVANCE") : rest.charges;
    const targets = calculatePaydays(open, charges, result.rateOn);
    for (const [date, entry] of paydayStatements({ ...result, targets }).byDate)
      byDate.set(date, entry);
  }
  const reserved = new Map<string, bigint>();
  function adjustmentRoom(date: string, target: PayrollStatement) {
    const gross = target.earnings.reduce((sum, e) => sum + BigInt(e.gross), BigInt(0));
    return (
      recoveryCapacity(gross, target.recoveryBps) -
      sumAmounts(target.recoveries) -
      (reserved.get(date) ?? BigInt(0))
    );
  }
  // Preserve the destination of a previously approved adjustment on replay.
  for (const [date, [approval]] of saved) {
    for (const entry of approval.statement.adjustments ?? []) {
      const pending = changes.get(entry.approvalId);
      if (frozen.has(date)) {
        if (pending) pending.amount -= BigInt(entry.amount);
        else changes.set(entry.approvalId, { payday: entry.payday, amount: -BigInt(entry.amount) });
      } else if (
        pending &&
        pending.amount &&
        pending.amount > BigInt(0) === BigInt(entry.amount) > BigInt(0)
      ) {
        const current = byDate.get(date)!;
        const amount = BigInt(entry.amount);
        if (
          (amount > BigInt(0) ? amount <= pending.amount : amount >= pending.amount) &&
          (amount > BigInt(0) || -amount <= adjustmentRoom(date, current))
        ) {
          (current.adjustments ??= []).push(entry);
          if (amount < BigInt(0)) reserved.set(date, (reserved.get(date) ?? BigInt(0)) - amount);
          pending.amount -= amount;
        }
      }
    }
  }
  const today = result.preview.today;
  const debt = new Map<string, bigint>();
  for (const [approvalId, change] of changes) {
    if (!change.amount) continue;
    const open = result.preview.periods
      .map((p) => dateKey(p.payday))
      .filter((d) => d > change.payday && d >= today && !frozen.has(d))
      .sort();
    let date = open[0] ?? today;
    if (date <= change.payday) date = dateKey(new Date(Date.parse(change.payday) + dayMs));
    while (frozen.has(date)) date = dateKey(new Date(Date.parse(date) + dayMs));
    const target = byDate.get(date) ?? {
      recoveryBps: result.rateOn(date),
      earnings: [],
      recoveries: [],
    };
    byDate.set(date, target);
    let amount = change.amount;
    if (amount < BigInt(0)) {
      const capacity = adjustmentRoom(date, target);
      const available = capacity > BigInt(0) ? capacity : BigInt(0);
      if (-amount > available) {
        debt.set(date, (debt.get(date) ?? BigInt(0)) - amount - available);
        amount = -available;
      }
      reserved.set(date, (reserved.get(date) ?? BigInt(0)) - amount);
    }
    if (amount || !target.earnings.length)
      (target.adjustments ??= []).push({
        approvalId,
        payday: change.payday,
        amount: String(amount),
      });
  }
  if (deferred) {
    const open = result.targets.periods.filter((p) => !frozen.has(p.payday));
    const targets = calculatePaydays(open, deferred, result.rateOn, reserved);
    for (const [date, entry] of paydayStatements({ ...result, targets }).byDate)
      byDate.get(date)!.recoveries = entry.recoveries;
  }
  return { paid, disputed, debt, frozen };
}

function reviewPaydays(
  worker: Worker,
  result: PayrollReview,
  history: Approval[],
  payments: PaymentHistory,
) {
  const { byDate, locations } = paydayStatements(result);
  const saved = new Map<string, Approval[]>();
  for (const row of history) {
    const revisions = saved.get(row.payday) ?? [];
    revisions.push(row);
    saved.set(row.payday, revisions);
    // A void can remove the last earning on a previously approved payday.
    if (!byDate.has(row.payday))
      byDate.set(row.payday, {
        recoveryBps: result.rateOn(row.payday),
        earnings: [],
        recoveries: [],
      });
  }
  const today = result.preview.today;
  const settlements = reconcilePaidStatements(result, byDate, saved, payments);
  // A correction can move a recovery between paydays. Release the old
  // allocation before approving the new one, even if it falls earlier.
  const releases = new Map<string, string>();
  const increases = new Map<string, string[]>();
  for (const [date, statement] of byDate) {
    const delta = new Map<string, bigint>();
    for (const item of saved.get(date)?.[0].statement.recoveries ?? [])
      delta.set(item.sourceId, (delta.get(item.sourceId) ?? BigInt(0)) - BigInt(item.amount));
    for (const item of statement.recoveries)
      delta.set(item.sourceId, (delta.get(item.sourceId) ?? BigInt(0)) + BigInt(item.amount));
    const added = [];
    for (const [source, amount] of delta) {
      if (amount < BigInt(0)) releases.set(source, date);
      if (amount > BigInt(0)) added.push(source);
    }
    increases.set(date, added);
  }
  let pendingRecovery = "";
  return [...byDate.keys()].sort().map((payday) => {
    const statement = byDate.get(payday)!;
    const revisions = saved.get(payday) ?? [];
    const previous = revisions[0];
    const early = !worker.inactive && statement.earnings.some((e) => !e.opening && e.last >= today);
    const adjustments = sumAmounts(statement.adjustments ?? []);
    const gross =
      statement.earnings.reduce((sum, e) => sum + BigInt(e.gross), BigInt(0)) +
      (adjustments > BigInt(0) ? adjustments : BigInt(0));
    const recovered =
      sumAmounts(statement.recoveries) - (adjustments < BigInt(0) ? adjustments : BigInt(0));
    const net = gross - recovered;
    const paid = settlements.paid.get(payday) ?? BigInt(0);
    const outstanding = net > paid ? net - paid : BigInt(0);
    const disputed = settlements.disputed.has(payday);
    const approved = !!previous && isDeepStrictEqual(previous.statement, statement);
    const status = approved
      ? paid
        ? outstanding
          ? "Partially paid"
          : "Paid"
        : "Approved"
      : early
        ? "In progress"
        : "Pending approval";
    const blockedBy =
      increases
        .get(payday)!
        .map((id) => releases.get(id))
        .find(Boolean) ?? (previous ? "" : pendingRecovery);
    if (!approved && !pendingRecovery && (recovered || previous?.recovered))
      pendingRecovery = payday;
    const version = createHash("sha256")
      .update(JSON.stringify([worker.id, payday, previous?.id, early, statement, String(paid)]))
      .digest("hex");
    const terms = result.history.find((r) => dateKey(r.effectiveAt) <= payday) ?? result.current;
    const agreement =
      terms.commissionBps === null
        ? "salary"
        : terms.salaryPesewas === null
          ? "commission"
          : "hybrid";
    return {
      worker,
      agreement,
      payday,
      early,
      gross,
      recovered,
      net,
      status,
      approved,
      blockedBy,
      version,
      statement,
      revisions,
      paid,
      outstanding,
      disputed,
      carried:
        (settlements.debt.get(payday) ?? BigInt(0)) +
        (!settlements.frozen.has(payday) && paid > net ? paid - net : BigInt(0)),
      overdue: payday < today && outstanding > BigInt(0),
      branchIds: locations.get(payday) ?? new Set<string>(),
    };
  });
}

async function payrollStaff(tx: Transaction, workerId?: string) {
  const rows = await tx
    .select({ ...staffFields, status: users.status })
    .from(workerProfiles)
    .innerJoin(users, eq(users.id, workerProfiles.userId))
    .where(
      workerId
        ? eq(workerProfiles.userId, workerId)
        : inArray(
            workerProfiles.userId,
            tx
              .select({ worker: agreements.workerId })
              .from(agreements)
              .where(isNull(agreements.cancelledAt)),
          ),
    )
    .orderBy(asc(workerProfiles.fullName), asc(users.id));
  return rows.map((w) => ({
    id: w.id,
    name: w.name,
    staffId: formatWorkerId(w.initials, w.number),
    inactive: w.status === "INACTIVE",
  }));
}

async function workerPaydays(
  tx: Transaction,
  staff: Worker[],
  now: Date,
  owner = true,
  records?: PaymentHistory,
) {
  const ids = staff.map((worker) => worker.id);
  const inputs = await loadEarnings(tx, ids, now, owner);
  const results = staff.flatMap((worker) => {
    const result = calculateWorkerEarnings(inputs, worker.id, now, undefined, true);
    return result ? [{ worker, result }] : [];
  });
  if (owner) await closeDuePeriods(tx, results);
  const payments = Map.groupBy(records ?? (await paymentHistory(tx, ids)), (p) => p.workerId);
  const history = await tx
    .select()
    .from(payrollApprovals)
    .where(inArray(payrollApprovals.workerId, ids))
    .orderBy(desc(payrollApprovals.revision));
  const byWorker = Map.groupBy(history, (r) => r.workerId);
  const rows = results.flatMap(({ worker, result }) =>
    reviewPaydays(worker, result, byWorker.get(worker.id) ?? [], payments.get(worker.id) ?? []),
  );
  return {
    rows,
    monthly: results.map(({ worker, result }) => ({ worker, ...result.preview.month })),
  };
}

type Advance = typeof payrollAdvances.$inferSelect;
type PostedRecovery = Pick<typeof payrollRecoveries.$inferSelect, "sourceId" | "payday" | "amount">;

function advanceHistory(advances: Advance[], posted: PostedRecovery[]) {
  const byAdvance = Map.groupBy(posted, (p) => p.sourceId);
  return advances.map((a) => {
    const amounts = new Map<string, bigint>();
    for (const p of byAdvance.get(a.id) ?? [])
      amounts.set(p.payday, (amounts.get(p.payday) ?? BigInt(0)) + p.amount);
    const repayments = [...amounts]
      .filter(([, amount]) => amount > BigInt(0))
      .map(([date, amount]) => ({ date, amount }));
    const recovered = repayments.reduce((sum, r) => sum + r.amount, BigInt(0));
    return { ...a, repayments, recovered, outstanding: BigInt(a.amount) - recovered };
  });
}

async function advanceSummary(tx: Transaction, ids: string[]) {
  const [advances, posted] = await Promise.all([
    tx
      .select()
      .from(payrollAdvances)
      .where(inArray(payrollAdvances.workerId, ids))
      .orderBy(desc(payrollAdvances.date), desc(payrollAdvances.recordedAt)),
    tx
      .select({
        sourceId: payrollRecoveries.sourceId,
        payday: payrollRecoveries.payday,
        amount: payrollRecoveries.amount,
      })
      .from(payrollRecoveries)
      .where(and(inArray(payrollRecoveries.workerId, ids), isNotNull(payrollRecoveries.advanceId)))
      .orderBy(asc(payrollRecoveries.payday)),
  ]);
  const history = advanceHistory(advances, posted);
  return {
    history,
    recovered: history.reduce((sum, a) => sum + a.recovered, BigInt(0)),
    outstanding: history.reduce((sum, a) => sum + a.outstanding, BigInt(0)),
  };
}

export async function getPayrollEntries(kind: "bonus" | "advance") {
  const { id } = await requireSuperAdmin();
  const { db } = await import("@/db");
  return db.transaction(
    async (tx) => {
      await lockOwner(tx, id);
      const now = new Date();
      const staff = await payrollStaff(tx);
      const ids = staff.map((w) => w.id);
      const terms = await tx
        .select({ workerId: agreements.workerId, start: agreements.effectiveAt })
        .from(agreements)
        .where(
          and(
            inArray(agreements.workerId, ids),
            lte(agreements.effectiveAt, now),
            isNull(agreements.cancelledAt),
            isNull(agreements.endedAt),
          ),
        )
        .orderBy(desc(agreements.effectiveAt));
      const starts = new Map(terms.map((t) => [t.workerId, dateKey(t.start)]));
      const eligible = staff.flatMap((w) => {
        const start = starts.get(w.id);
        return !w.inactive && start ? [{ id: w.id, label: w.name + " · " + w.staffId, start }] : [];
      });
      const bonuses =
        kind === "bonus"
          ? await tx
              .select()
              .from(payrollBonuses)
              .where(inArray(payrollBonuses.workerId, ids))
              .orderBy(desc(payrollBonuses.date), desc(payrollBonuses.recordedAt))
          : [];
      const advances = kind === "advance" ? await advanceSummary(tx, ids) : null;
      return { staff, eligible, today: dateKey(now), bonuses, advances };
    },
    { isolationLevel: "repeatable read" },
  );
}

export async function awardBonus(data: FormData) {
  return savePayrollEntry("bonus", data);
}
export async function issueAdvance(data: FormData) {
  return savePayrollEntry("advance", data);
}
async function savePayrollEntry(kind: "bonus" | "advance", data: FormData) {
  const { id: actorId } = await requireSuperAdmin();
  const id = field(data, "submissionId");
  const now = new Date();
  const entry = readPayrollEntry(data, kind, dateKey(now));
  if (typeof entry === "string") throw new CompensationError(entry);
  const { workerId } = entry;
  if (!paymentIdPattern.test(workerId) || !paymentIdPattern.test(id))
    throw new CompensationError("Reload payroll and select a staff member.");
  const { db } = await import("@/db");
  await db.transaction(async (tx) => {
    await lockOwner(tx, actorId);
    const [worker] = await tx
      .select({ status: users.status })
      .from(users)
      .where(eq(users.id, workerId))
      .for("update");
    const [first] = await tx
      .select({ start: agreements.effectiveAt })
      .from(agreements)
      .where(
        and(
          eq(agreements.workerId, workerId),
          isNull(agreements.cancelledAt),
          isNull(agreements.endedAt),
          lte(agreements.effectiveAt, now),
        ),
      )
      .orderBy(asc(agreements.effectiveAt))
      .limit(1);
    if (!worker || worker.status === "INACTIVE" || !first || entry.date < dateKey(first.start))
      throw new CompensationError(
        "Choose an eligible worker and a date within their compensation history.",
      );
    const common = { id, workerId, date: entry.date, amount: entry.amount, recordedBy: actorId };
    const values =
      entry.kind === "bonus"
        ? { ...common, reason: entry.reason }
        : {
            ...common,
            plan: entry.plan,
            start: entry.start,
            frequency: entry.frequency,
            instalments: entry.instalments,
            custom: entry.custom,
          };
    const table = entry.kind === "bonus" ? payrollBonuses : payrollAdvances;
    const [prior] = await tx.select().from(table).where(eq(table.id, id));
    if (prior) {
      const { recordedAt, ...saved } = prior;
      if (!recordedAt || !isDeepStrictEqual(saved, values))
        throw new CompensationError("This form was already submitted. Reload payroll.");
      return;
    }
    if ("reason" in values) await tx.insert(payrollBonuses).values(values);
    else await tx.insert(payrollAdvances).values(values);
    await saveNotices(tx, [
      {
        recipientId: workerId,
        event: kind + ":" + id,
        message:
          (kind === "bonus" ? "Bonus awarded for " : "Advance recorded for ") + entry.date + ".",
        href: "/earnings",
      },
    ]);
    await tx.insert(auditLogs).values({
      actorId,
      action: kind === "bonus" ? "PAYROLL_BONUS_AWARDED" : "PAYROLL_ADVANCE_ISSUED",
      entityType: kind === "bonus" ? "PAYROLL_BONUS" : "PAYROLL_ADVANCE",
      entityId: id,
      newValues: values,
    });
  });
  notifyChange({ accountIds: [workerId] });
}

type Notice = typeof notifications.$inferInsert;

async function saveNotices(tx: Transaction, rows: Notice[]) {
  if (rows.length) await tx.insert(notifications).values(rows).onConflictDoNothing();
}

export async function listPayrollNotifications(page = 1) {
  const { id } = await requireActiveUser();
  const { db } = await import("@/db");
  const mine = eq(notifications.recipientId, id);
  const size = 20;
  const offset = Number.isSafeInteger(page) && page > 0 && page < 100000 ? (page - 1) * size : 0;
  const [items, [counts]] = await Promise.all([
    db
      .select({
        id: notifications.id,
        message: notifications.message,
        href: notifications.href,
        createdAt: notifications.createdAt,
        readAt: notifications.readAt,
      })
      .from(notifications)
      .where(mine)
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(size + 1)
      .offset(offset),
    db
      .select({ unread: count() })
      .from(notifications)
      .where(and(mine, isNull(notifications.readAt))),
  ]);
  return { items: items.slice(0, size), hasNext: items.length > size, unread: counts.unread };
}

export async function readPayrollNotification(id: string) {
  const { id: recipient } = await requireActiveUser();
  if (id !== "all" && !paymentIdPattern.test(id)) return;
  const { db } = await import("@/db");
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.recipientId, recipient),
        isNull(notifications.readAt),
        id === "all" ? undefined : eq(notifications.id, id),
      ),
    );
}

// Catch up on owner review, including days when nobody opened payroll.
async function payrollReminders(
  tx: Transaction,
  recipientId: string,
  rows: Payday[],
  today: string,
) {
  const missing = await tx
    .select({ id: workerProfiles.userId, name: workerProfiles.fullName })
    .from(workerProfiles)
    .innerJoin(users, eq(users.id, workerProfiles.userId))
    .where(
      and(
        ne(users.status, "INACTIVE"),
        notExists(
          tx
            .select({ id: agreements.version })
            .from(agreements)
            .where(
              and(
                eq(agreements.workerId, workerProfiles.userId),
                isNull(agreements.cancelledAt),
                isNull(agreements.endedAt),
              ),
            ),
        ),
      ),
    );
  const notices: Notice[] = missing.map((w) => ({
    recipientId,
    event: "setup:" + w.id,
    message: w.name + " needs compensation setup.",
    href: "/workers/" + w.id,
  }));
  for (const r of rows) {
    if (r.payday > today) continue;
    const key = r.worker.id + ":" + r.payday;
    const message = r.worker.name + " · " + r.payday;
    const href = "/payroll?view=periods&worker=" + r.worker.id;
    if (!r.approved && (r.gross || r.revisions.length || r.statement.adjustments?.length))
      notices.push({
        recipientId,
        event: "review:" + key + ":" + r.revisions.length,
        message: message + " needs payroll approval.",
        href,
      });
    if (r.overdue && r.approved)
      notices.push({
        recipientId,
        event: "overdue:" + key,
        message: message + " has an overdue balance.",
        href: "/payroll?view=payments&worker=" + r.worker.id,
      });
  }
  for (let i = 0; i < notices.length; i += 500) await saveNotices(tx, notices.slice(i, i + 500));
}

export async function getPayrollOverview(workerId?: string) {
  const { id: actorId } = await requireSuperAdmin();
  const { db } = await import("@/db");
  return db.transaction(
    async (tx) => {
      await lockOwner(tx, actorId);
      const now = new Date();
      const staff = await payrollStaff(tx, workerId);
      const locations = await tx
        .select({ id: branches.id, name: branches.name })
        .from(branches)
        .orderBy(asc(branches.name));
      const history = await paymentHistory(
        tx,
        staff.map((worker) => worker.id),
      );
      const { rows, monthly } = await workerPaydays(tx, staff, now, true, history);
      if (!workerId) await payrollReminders(tx, actorId, rows, dateKey(now));
      const { recovered, outstanding } = await advanceSummary(
        tx,
        staff.map((w) => w.id),
      );
      return {
        staff,
        locations,
        monthly,
        advanceRecovered: recovered,
        advanceOutstanding: outstanding,
        disputedPayments: history.filter((payment) => payment.status === "Disputed").length,
        rows: rows.sort((a, b) => b.payday.localeCompare(a.payday)),
      };
    },
    { isolationLevel: "repeatable read" },
  );
}

type Payday = Awaited<ReturnType<typeof workerPaydays>>["rows"][number];
const paymentIdPattern = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function paymentVersion(items: unknown) {
  return createHash("sha256").update(JSON.stringify(items)).digest("hex");
}

function paymentBalance(rows: Payday[]) {
  const available = rows
    .filter((r) => r.approved && r.outstanding > BigInt(0))
    .sort((a, b) => a.payday.localeCompare(b.payday));
  const balance = available.reduce((sum, r) => sum + r.outstanding, BigInt(0));
  const version = paymentVersion(available.map((r) => [r.version, String(r.outstanding)]));
  return { available, balance, version };
}

export async function getPayments(personal = false) {
  const account = personal ? await requireActiveUser() : await requireSuperAdmin();
  if (personal && account.role === "SUPER_ADMIN")
    throw new CompensationError("Use Payroll to review staff payments.");
  const { db } = await import("@/db");
  return db.transaction(
    async (tx) => {
      if (!personal) await lockOwner(tx, account.id);
      const staff = await payrollStaff(tx, personal ? account.id : undefined);
      const now = new Date();
      const history = await paymentHistory(
        tx,
        staff.map((w) => w.id),
      );
      const { rows } = await workerPaydays(tx, staff, now, !personal, history);
      const grouped = Map.groupBy(rows, (r) => r.worker.id);
      const workers = staff.map((worker) => {
        const paydays = grouped.get(worker.id) ?? [];
        const { balance, version } = paymentBalance(paydays);
        return {
          ...worker,
          balance,
          version,
          paid: paydays.reduce((sum, row) => sum + row.paid, BigInt(0)),
          carried: paydays.reduce((sum, row) => sum + row.carried, BigInt(0)),
        };
      });
      return {
        today: dateKey(now),
        workers,
        history: personal ? history.map((p) => ({ ...p, notes: null })) : history,
      };
    },
    { isolationLevel: "repeatable read" },
  );
}

export async function listMyPayslips() {
  const { id } = await requireActiveUser();
  const { db } = await import("@/db");
  return db
    .select({
      id: payrollApprovals.id,
      payday: payrollApprovals.payday,
      revision: payrollApprovals.revision,
      gross: payrollApprovals.gross,
      recovered: payrollApprovals.recovered,
    })
    .from(payrollApprovals)
    .where(eq(payrollApprovals.workerId, id))
    .orderBy(desc(payrollApprovals.payday), desc(payrollApprovals.revision));
}

// Select by approval ID for a single document. Monthly management reports
// count only the latest approved revision of each worker's payday.
export async function payrollDocuments(request: { slip: string } | { month: string }) {
  const account = "month" in request ? await requireSuperAdmin() : await requireActiveUser();
  const owner = account.role === "SUPER_ADMIN";
  const month = "month" in request ? request.month : undefined;
  const slip = "slip" in request ? request.slip : undefined;
  if (
    "slip" in request
      ? !paymentIdPattern.test(request.slip)
      : !/^\d{4}-(0[1-9]|1[0-2])$/.test(request.month) || !validDay(request.month + "-01")
  )
    throw new CompensationError("Check the selected document.");
  const { db } = await import("@/db");
  return db.transaction(
    async (tx) => {
      if (owner) await lockOwner(tx, account.id);
      const a = payrollApprovals;
      const records = await tx
        .select()
        .from(a)
        .where(
          and(
            owner ? undefined : eq(a.workerId, account.id),
            slip
              ? eq(a.id, slip)
              : and(
                  gte(a.payday, month + "-01"),
                  lt(a.payday, sql`(${month + "-01"}::date + interval '1 month')::date`),
                ),
          ),
        )
        .orderBy(desc(a.payday), asc(a.workerId), desc(a.revision));
      if (slip && !records.length) throw new CompensationError("Payslip unavailable.");
      const rows = [...Map.groupBy(records, (r) => r.workerId + ":" + r.payday).values()].map(
        (r) => r[0],
      );
      const staff = await payrollStaff(tx, slip ? rows[0].workerId : undefined);
      const workers = new Map(staff.map((w) => [w.id, w]));
      const ids = staff.map((w) => w.id);
      const saleIds = new Set<string>();
      const versions = new Set<string>();
      for (const r of rows)
        for (const e of r.statement.earnings)
          for (const source of e.sources) {
            versions.add(source.agreement);
            if (!e.opening && e.component === "Commission") saleIds.add(source.id);
          }
      // Retain the original sale total even if a later void created an adjustment.
      const [history, terms, originals] = await Promise.all([
        paymentHistory(tx, ids),
        tx
          .select()
          .from(agreements)
          .where(
            and(inArray(agreements.workerId, ids), inArray(agreements.version, [...versions])),
          ),
        tx
          .select({ id: sales.id, amount: sales.totalPesewas })
          .from(sales)
          .where(and(inArray(sales.barberId, ids), inArray(sales.id, [...saleIds]))),
      ]);
      const bySale = new Map(originals.map((s) => [s.id, BigInt(s.amount)]));
      const byVersion = new Map(terms.map((t) => [t.version, payLabel(t)]));
      const allocations = new Map<string, bigint>();
      const disputes = new Set<string>();
      for (const p of history)
        if (!p.reversed)
          for (const part of p.allocations) {
            const key = p.workerId + ":" + part.payday;
            allocations.set(key, (allocations.get(key) ?? BigInt(0)) + part.amount);
            if (p.status === "Disputed") disputes.add(key);
          }
      const slips = rows.map((r) => {
        const key = r.workerId + ":" + r.payday;
        const paid = allocations.get(key) ?? BigInt(0);
        const net = r.gross - r.recovered;
        const outstanding = net > paid ? net - paid : BigInt(0);
        const status = disputes.has(key)
          ? "Disputed"
          : !outstanding
            ? "Paid"
            : paid
              ? "Partially paid"
              : "Approved";
        const identity = r.identity ?? workers.get(r.workerId)!;
        const labels = new Set<string>();
        const commissions = [];
        let revenue = BigInt(0);
        for (const e of r.statement.earnings)
          for (const s of e.sources) {
            const label = byVersion.get(s.agreement);
            if (label) labels.add(label);
            if (e.component !== "Commission" || e.opening) continue;
            const total = bySale.get(s.id) ?? BigInt(0);
            revenue += total;
            commissions.push({
              date: s.date,
              label: s.label,
              amount: BigInt(s.amount),
              total,
              terms: label ?? "",
            });
          }
        return {
          id: r.id,
          name: identity.name,
          staffId: identity.staffId,
          payday: r.payday,
          revision: r.revision,
          early: r.early,
          statement: r.statement,
          terms: [...labels],
          commissions,
          revenue,
          gross: r.gross,
          recovered: r.recovered,
          net,
          paid,
          outstanding,
          status,
        };
      });
      const payments = month
        ? history
            .filter((p) => p.date.startsWith(month + "-"))
            .map((p) => {
              const w = workers.get(p.workerId)!;
              return {
                staffId: w.staffId,
                name: w.name,
                date: p.date,
                method: p.method,
                reference: p.reference ?? "",
                status: p.status,
                amount: p.amount,
                reversed: p.reversed,
              };
            })
        : [];
      return { slips, payments };
    },
    { isolationLevel: "repeatable read" },
  );
}

export type PayslipData = Awaited<ReturnType<typeof payrollDocuments>>["slips"][number];

function paymentInput(data: FormData) {
  const submissionId = field(data, "submissionId");
  const date = field(data, "date");
  const method = field(data, "method");
  const reference = field(data, "reference") || null;
  const notes = field(data, "notes") || null;
  if (!paymentIdPattern.test(submissionId) || !validDay(date) || date > dateKey(new Date()))
    throw new CompensationError("Enter a valid payment date up to today.");
  if (method !== "CASH" && method !== "MOBILE_MONEY" && method !== "BANK_TRANSFER")
    throw new CompensationError("Choose a payment method.");
  if ((reference?.length ?? 0) > 150 || (notes?.length ?? 0) > 500)
    throw new CompensationError("Use up to 150 characters for the reference and 500 for notes.");
  const ids = data.getAll("worker").map(String).sort();
  if (
    !ids.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !paymentIdPattern.test(id))
  )
    throw new CompensationError("Select each staff member once.");
  const entries = ids.map((workerId) => {
    const text = field(data, "amount-" + workerId);
    if (!/^\d{1,17}(?:\.\d{1,2})?$/.test(text))
      throw new CompensationError("Use positive amounts with up to two decimal places.");
    const [whole, fraction = ""] = text.split(".");
    const amount = BigInt(whole + fraction.padEnd(2, "0"));
    if (amount <= BigInt(0) || amount > BigInt("9223372036854775807"))
      throw new CompensationError("Check the payment amount.");
    return { workerId, amount, version: field(data, "version-" + workerId) };
  });
  const values = { submissionId, date, method: method as Payment["method"], reference, notes };
  const requestVersion = paymentVersion([
    values,
    entries.map((e) => [e.workerId, String(e.amount), e.version]),
    field(data, "reason"),
  ]);
  return { entries, ids, values, requestVersion };
}

async function lockPaymentWorkers(tx: Transaction, ids: string[]) {
  const found = await tx
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.id, ids))
    .orderBy(asc(users.id))
    .for("update");
  if (found.length !== ids.length) throw new CompensationError("Check the selected staff.");
}

async function savePayments(
  tx: Transaction,
  actorId: string,
  input: ReturnType<typeof paymentInput>,
  original?: Payment,
) {
  const { ids, values, entries, requestVersion } = input;
  const retry = await tx
    .select()
    .from(payrollPayments)
    .where(eq(payrollPayments.submissionId, values.submissionId));
  if (retry.length) {
    if (
      retry.length !== entries.length ||
      retry.some(
        (r) => r.requestVersion !== requestVersion || r.replacesId !== (original?.id ?? null),
      )
    )
      throw new CompensationError(changedReview);
    return;
  }
  const staff = (await payrollStaff(tx)).filter((w) => ids.includes(w.id));
  const { rows } = await workerPaydays(tx, staff, new Date());
  const grouped = Map.groupBy(rows, (r) => r.worker.id);
  for (const { workerId, amount, version } of entries) {
    const current = paymentBalance(grouped.get(workerId) ?? []);
    if (!original && current.version !== version) throw new CompensationError(changedReview);
    if (amount > current.balance)
      throw new CompensationError("Payment exceeds the approved outstanding balance.");
    const [saved] = await tx
      .insert(payrollPayments)
      .values({
        ...values,
        amount,
        workerId,
        recordedBy: actorId,
        requestVersion,
        replacesId: original?.id ?? null,
      })
      .returning();
    let remaining = amount;
    const splits = [];
    for (const row of current.available) {
      if (!remaining) break;
      const part = remaining < row.outstanding ? remaining : row.outstanding;
      splits.push({ paymentId: saved.id, approvalId: row.revisions[0].id, amount: part });
      remaining -= part;
    }
    await tx.insert(paymentAllocations).values(splits);
    await saveNotices(tx, [
      {
        recipientId: workerId,
        event: "payment:" + saved.id,
        message: original
          ? "A corrected payment was recorded."
          : "A payment was recorded. Check your payment history.",
        href: "/earnings",
      },
    ]);
    await tx.insert(auditLogs).values({
      actorId,
      action: "PAYROLL_PAYMENT_RECORDED",
      entityType: "PAYROLL_PAYMENT",
      entityId: saved.id,
      newValues: {
        ...values,
        workerId,
        amount: String(amount),
        replacesId: saved.replacesId,
        allocations: splits.map((s) => ({ ...s, amount: String(s.amount) })),
      },
    });
  }
}

export async function recordPayments(data: FormData) {
  const { id: actorId } = await requireSuperAdmin();
  const input = paymentInput(data);
  const { db } = await import("@/db");
  await db.transaction(
    async (tx) => {
      await lockOwner(tx, actorId);
      await lockPaymentWorkers(tx, input.ids);
      await savePayments(tx, actorId, input);
    },
    { isolationLevel: "serializable" },
  );
  notifyChange({ accountIds: input.ids });
}

export async function respondToPayment(id: string, kind: "RECEIVED" | "DISPUTED", reason = "") {
  if (kind !== "RECEIVED" && kind !== "DISPUTED")
    throw new CompensationError("Choose a valid response.");
  return paymentEvent(id, kind, reason);
}
export async function resolveDispute(id: string, reason: string) {
  return paymentEvent(id, "CONFIRMED", reason);
}
export async function correctPayment(id: string, reason: string, replacement?: FormData) {
  return paymentEvent(id, replacement ? "REPLACED" : "VOIDED", reason, replacement);
}

async function paymentEvent(id: string, kind: EventKind, reason: string, replacement?: FormData) {
  const personal = kind === "RECEIVED" || kind === "DISPUTED";
  const actor = personal ? await requireActiveUser() : await requireSuperAdmin();
  const invalid = "Payment unavailable or already updated. Refresh the history.";
  if (typeof id !== "string" || !paymentIdPattern.test(id) || typeof reason !== "string")
    throw new CompensationError(invalid);
  const explanation = kind === "RECEIVED" ? null : reason.trim();
  if (kind !== "RECEIVED" && (!explanation || explanation.length > 500))
    throw new CompensationError("Give a reason in up to 500 characters.");
  const { db } = await import("@/db");
  const workerId = await db.transaction(
    async (tx) => {
      if (!personal) await lockOwner(tx, actor.id);
      const [payment] = await tx
        .select()
        .from(payrollPayments)
        .where(
          and(
            eq(payrollPayments.id, id),
            personal ? eq(payrollPayments.workerId, actor.id) : undefined,
          ),
        );
      if (!payment) throw new CompensationError(invalid);
      const workerId = payment.workerId;
      await lockPaymentWorkers(tx, [workerId]);
      if (personal) {
        const [active] = await tx
          .select({ id: users.id })
          .from(users)
          .where(
            and(eq(users.id, actor.id), eq(users.status, "ACTIVE"), ne(users.role, "SUPER_ADMIN")),
          );
        if (!active) throw new CompensationError(invalid);
      }
      const events = await tx.select().from(paymentEvents).where(eq(paymentEvents.paymentId, id));
      const existing = events.find((e) => e.kind === kind);
      const input = replacement ? paymentInput(replacement) : undefined;
      if (input && (input.ids.length !== 1 || input.ids[0] !== workerId))
        throw new CompensationError(invalid);
      if (existing) {
        if (existing.reason !== explanation) throw new CompensationError(invalid);
        if (input) {
          const [saved] = await tx
            .select()
            .from(payrollPayments)
            .where(eq(payrollPayments.replacesId, id));
          if (saved?.requestVersion !== input.requestVersion) throw new CompensationError(invalid);
        }
        return workerId;
      }
      if (
        events.some((e) => e.kind === "VOIDED" || e.kind === "REPLACED") ||
        (personal && events.length) ||
        (kind === "CONFIRMED" && !events.some((e) => e.kind === "DISPUTED"))
      )
        throw new CompensationError(invalid);
      if (input) {
        const [worker] = await payrollStaff(tx, workerId);
        const current = paymentBalance((await workerPaydays(tx, [worker], new Date())).rows);
        if (input.entries[0].version !== current.version)
          throw new CompensationError(changedReview);
      }
      const [event] = await tx
        .insert(paymentEvents)
        .values({ paymentId: id, kind, actorId: actor.id, reason: explanation })
        .returning();
      if (input) await savePayments(tx, actor.id, input, payment);
      if (kind === "DISPUTED") {
        const owners = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.role, "SUPER_ADMIN"), eq(users.status, "ACTIVE")));
        await saveNotices(
          tx,
          owners.map((o) => ({
            recipientId: o.id,
            event: "dispute:" + event.id,
            message: "A payment dated " + payment.date + " was disputed.",
            href: "/payroll?view=payments&worker=" + workerId,
          })),
        );
      } else if (kind === "VOIDED" || kind === "CONFIRMED") {
        await saveNotices(tx, [
          {
            recipientId: workerId,
            event: "resolution:" + event.id,
            message:
              kind === "VOIDED"
                ? "Your payment dated " + payment.date + " was voided."
                : "The owner confirmed your disputed payment dated " + payment.date + ".",
            href: "/earnings",
          },
        ]);
      }
      await tx.insert(auditLogs).values({
        actorId: actor.id,
        action: "PAYROLL_PAYMENT_" + kind,
        entityType: "PAYROLL_PAYMENT",
        entityId: id,
        newValues: { eventId: event.id, workerId, reason: explanation },
      });
      return workerId;
    },
    { isolationLevel: "serializable" },
  );
  notifyChange({ accountIds: [workerId] });
}

const changedReview = "Payroll changed. Reload and review this payday again.";

// Use the complete reviewed amounts for each revision. Post just the signed
// change per source, so an early approval is never collected a second time.
async function applyRecoveries(
  tx: Transaction,
  workerId: string,
  actorId: string,
  payday: string,
  revision: number,
  statement: PayrollStatement,
) {
  const prior = await tx
    .select()
    .from(payrollRecoveries)
    .where(and(eq(payrollRecoveries.workerId, workerId), eq(payrollRecoveries.payday, payday)));
  const changes = new Map<string, typeof payrollRecoveries.$inferInsert>();
  for (const item of statement.recoveries) {
    changes.set(item.key + ":" + item.sourceId, {
      workerId,
      payday,
      period: item.key + "#" + revision,
      sourceId: item.sourceId,
      recordedBy: actorId,
      amount: BigInt(item.amount),
      deductionId: item.opening || item.advanceId ? null : item.chargeId,
      advanceId: item.advanceId ?? null,
      openingId: item.opening ? item.chargeId : null,
    });
  }
  for (const row of prior) {
    const period = row.period.split("#")[0];
    const key = period + ":" + row.sourceId;
    const item = changes.get(key) ?? {
      workerId,
      payday,
      period: period + "#" + revision,
      sourceId: row.sourceId,
      recordedBy: actorId,
      amount: BigInt(0),
      deductionId: row.deductionId,
      openingId: row.openingId,
      advanceId: row.advanceId,
    };
    item.amount -= row.amount;
    changes.set(key, item);
  }
  const rows = [...changes.values()].filter((row) => row.amount !== BigInt(0));
  if (rows.length) await insertRecoveries(tx, actorId, rows);
}

export async function approvePayroll(workerId: string, payday: string, version: string) {
  const { id: actorId } = await requireSuperAdmin();
  if (
    typeof workerId !== "string" ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(workerId) ||
    typeof payday !== "string" ||
    !validDay(payday) ||
    typeof version !== "string" ||
    !/^[a-f0-9]{64}$/.test(version)
  )
    throw new CompensationError(changedReview);
  const { db } = await import("@/db");
  await db.transaction(
    async (tx) => {
      await lockOwner(tx, actorId);
      const [locked] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, workerId))
        .for("update");
      const [worker] = locked ? await payrollStaff(tx, workerId) : [];
      if (!worker) throw new CompensationError(changedReview);
      const { rows } = await workerPaydays(tx, [worker], new Date());
      const row = rows.find((r) => r.payday === payday);
      if (!row) throw new CompensationError(changedReview);
      if (row.approved) return;
      if (row.version !== version) throw new CompensationError(changedReview);
      if (row.blockedBy)
        throw new CompensationError("Review deductions for " + row.blockedBy + " first.");
      const revision = row.revisions.length + 1;
      const { early, gross, recovered, statement } = row;
      const [saved] = await tx
        .insert(payrollApprovals)
        .values({
          workerId,
          payday,
          revision,
          early,
          gross,
          recovered,
          statement,
          identity: { name: worker.name, staffId: worker.staffId },
          approvedBy: actorId,
        })
        .returning({ id: payrollApprovals.id });
      await applyRecoveries(tx, workerId, actorId, payday, revision, statement);
      await saveNotices(tx, [
        {
          recipientId: workerId,
          event: "approval:" + saved.id,
          message:
            (statement.adjustments?.length || revision > 1 ? "Adjusted payslip" : "Payslip") +
            " approved for " +
            payday +
            ".",
          href: "/earnings?slip=" + saved.id,
        },
      ]);
      await tx.insert(auditLogs).values({
        actorId,
        action: "PAYROLL_APPROVED",
        entityType: "PAYROLL_APPROVAL",
        entityId: saved.id,
        newValues: {
          workerId,
          payday,
          revision,
          early,
          gross: String(gross),
          recovered: String(recovered),
          net: String(row.net),
          previousId: row.revisions[0]?.id ?? null,
        },
      });
    },
    { isolationLevel: "serializable" },
  );
  notifyChange({ accountIds: [workerId] });
}

export async function getPeriodEarnings(id?: string, asOf = new Date()) {
  return (await getEarningsPreview(id, asOf))?.periods ?? [];
}

const stale = "Compensation changed while you were editing. Reload and review the latest terms.";

async function lockOwner(tx: Transaction, actorId: string, exclusive = false) {
  const [owner] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, actorId), eq(users.role, "SUPER_ADMIN"), eq(users.status, "ACTIVE")))
    .for(exclusive ? "no key update" : "share");
  if (!owner) throw new CompensationError("Payroll access is unavailable.");
}

export async function saveOpeningBalance(workerId: string, data: FormData) {
  const { id: actorId } = await requireSuperAdmin();
  const { db } = await import("@/db");
  await db.transaction(async (tx) => {
    await lockOwner(tx, actorId);
    const [worker] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, workerId))
      .for("update");
    if (!worker) throw new CompensationError(stale);
    const now = new Date();
    const [first] = await tx
      .select({ version: agreements.version, date: agreements.effectiveAt })
      .from(agreements)
      .where(
        and(
          eq(agreements.workerId, workerId),
          isNull(agreements.cancelledAt),
          lte(agreements.effectiveAt, now),
          or(isNull(agreements.endedAt), lt(agreements.effectiveAt, agreements.endedAt)),
        ),
      )
      .orderBy(asc(agreements.effectiveAt))
      .limit(1);
    if (!first || first.version !== field(data, "agreementVersion"))
      throw new CompensationError(stale);
    const values = readOpeningBalance(
      data,
      first.date.toISOString().slice(0, 10),
      now.toISOString().slice(0, 10),
    );
    if (typeof values === "string") throw new CompensationError(values);
    const [existing] = await tx
      .select()
      .from(openings)
      .where(and(eq(openings.workerId, workerId), eq(openings.kind, values.kind)));
    if (existing) {
      if (
        existing.through === values.through &&
        existing.amount === values.amount &&
        existing.reason === values.reason &&
        existing.agreementId === first.version
      )
        return;
      throw new CompensationError("An opening balance of this type already exists.");
    }
    const record = { ...values, workerId, agreementId: first.version, recordedBy: actorId };
    const [saved] = await tx.insert(openings).values(record).returning({ id: openings.id });
    await saveNotices(tx, [
      {
        recipientId: workerId,
        event: "opening:" + saved.id,
        message: "An opening payroll balance was recorded.",
        href: "/earnings",
      },
    ]);
    await tx.insert(auditLogs).values({
      action: "PAYROLL_OPENING_RECORDED",
      actorId,
      entityType: "PAYROLL_OPENING",
      entityId: saved.id,
      newValues: record,
    });
  });
  notifyChange({ accountIds: [workerId] });
}

async function settingsFor(db: Reader) {
  const [settings] = await db
    .select({
      version: payrollDefaults.version,
      entryLeave: payrollDefaults.entryLeave,
      middleLeave: payrollDefaults.middleLeave,
      managerLeave: payrollDefaults.managerLeave,
      entryBps: payrollDefaults.entryBps,
      middleBps: payrollDefaults.middleBps,
      managerBps: payrollDefaults.managerBps,
      probationPesewas: payrollDefaults.probationPesewas,
      commissionBps: payrollDefaults.commissionBps,
      commissionFrequency: payrollDefaults.commissionFrequency,
      salaryFrequency: payrollDefaults.salaryFrequency,
      recoveryBps: payrollDefaults.recoveryBps,
      weeklyPayday: payrollDefaults.weeklyPayday,
      monthlyPayday: payrollDefaults.monthlyPayday,
    })
    .from(payrollDefaults);
  return settings ?? { ...initialSettings, version: "" };
}

export async function getPayrollSettings() {
  await requireSuperAdmin();
  const { db } = await import("@/db");
  const settings = await settingsFor(db);
  return {
    settings: { ...settings, ...monthlySchedule },
    today: new Date().toISOString().slice(0, 10),
  };
}

export async function countMissingCompensation() {
  await requireSuperAdmin();
  const { db } = await import("@/db");
  const [row] = await db
    .select({ total: count() })
    .from(workerProfiles)
    .innerJoin(users, eq(users.id, workerProfiles.userId))
    .where(
      and(
        ne(users.status, "INACTIVE"),
        notExists(
          db
            .select({ id: agreements.version })
            .from(agreements)
            .where(
              and(
                eq(agreements.workerId, workerProfiles.userId),
                isNull(agreements.cancelledAt),
                isNull(agreements.endedAt),
              ),
            ),
        ),
      ),
    );
  return row.total;
}

export async function savePayrollDefaults(data: FormData) {
  const { id: actorId } = await requireSuperAdmin();
  const values = readSettings(data);
  if (typeof values === "string") return values;
  const { db } = await import("@/db");
  await db.transaction(async (tx) => {
    await lockOwner(tx, actorId, true);
    const previous = await settingsFor(tx);
    if (previous.version !== field(data, "defaultsVersion")) throw new CompensationError(stale);
    const version = crypto.randomUUID();
    const record = { ...values, version, recordedBy: actorId, recordedAt: new Date() };
    await tx
      .insert(payrollDefaults)
      .values(record)
      .onConflictDoUpdate({ target: payrollDefaults.singleton, set: record });
    await tx.insert(auditLogs).values({
      action: "PAYROLL_DEFAULTS_UPDATED",
      actorId,
      entityType: "PAYROLL_DEFAULTS",
      entityId: version,
      previousValues: previous,
      newValues: values,
    });
  });
  notifyChange({});
}

// Each worker has a current agreement and at most one pending replacement.
async function latest(db: Reader, ids: string[], now: Date, scheduled: boolean) {
  return db
    .selectDistinctOn([agreements.workerId], {
      level: agreements.level,
      locumLeave: agreements.locumLeave,
      workerId: agreements.workerId,
      version: agreements.version,
      effectiveAt: agreements.effectiveAt,
      commissionBps: agreements.commissionBps,
      salaryPesewas: agreements.salaryPesewas,
      commissionFrequency: agreements.commissionFrequency,
      salaryFrequency: agreements.salaryFrequency,
      weeklyPayday: agreements.weeklyPayday,
      monthlyPayday: agreements.monthlyPayday,
      recoveryBps: agreements.recoveryBps,
    })
    .from(agreements)
    .where(
      and(
        inArray(agreements.workerId, ids),
        isNull(agreements.cancelledAt),
        isNull(agreements.endedAt),
        scheduled ? gt(agreements.effectiveAt, now) : lte(agreements.effectiveAt, now),
      ),
    )
    .orderBy(agreements.workerId, desc(agreements.effectiveAt));
}

async function loadTerms(db: Reader, ids: string[], now: Date, includeShares: boolean) {
  const [active, pending] = await Promise.all([
    latest(db, ids, now, false),
    latest(db, ids, now, true),
  ]);
  const rows = [...active, ...pending];
  const shares = new Map<string, Record<string, number>>();
  if (includeShares && rows.some((r) => r.salaryPesewas !== null)) {
    for (const row of await db
      .select()
      .from(salaryShares)
      .where(
        inArray(
          salaryShares.agreementId,
          rows.map((r) => r.version),
        ),
      )) {
      const split = shares.get(row.agreementId) ?? {};
      split[row.branchId] = row.shareBps;
      shares.set(row.agreementId, split);
    }
  }
  const terms = new Map<string, { current?: Agreement; scheduled?: Agreement }>();
  for (const { workerId, effectiveAt, ...values } of rows) {
    const entry = terms.get(workerId) ?? {};
    entry[effectiveAt > now ? "scheduled" : "current"] = {
      ...values,
      effectiveDate: effectiveAt.toISOString().slice(0, 10),
      shares: shares.get(values.version) ?? {},
      reason: null,
    };
    terms.set(workerId, entry);
  }
  return terms;
}

export async function getWorkerCompensation(id: string) {
  await requireSuperAdmin();
  const { db } = await import("@/db");
  const terms = await loadTerms(db, [id], new Date(), true);
  return terms.get(id) ?? {};
}

const staffFields = {
  id: workerProfiles.userId,
  name: workerProfiles.fullName,
  role: users.role,
  managerBarber: workerProfiles.managerBarber,
  initials: workerProfiles.workerInitials,
  number: workerProfiles.workerNumber,
};

export async function getPayrollStaff() {
  await requireSuperAdmin();
  const { db } = await import("@/db");
  const staff = await db
    .select(staffFields)
    .from(workerProfiles)
    .innerJoin(users, eq(users.id, workerProfiles.userId))
    .where(ne(users.status, "INACTIVE"))
    .orderBy(asc(workerProfiles.fullName), asc(users.id));
  const terms = await loadTerms(
    db,
    staff.map((w) => w.id),
    new Date(),
    false,
  );
  return staff.map((w) => {
    const { current, scheduled } = terms.get(w.id) ?? {};
    const saved = scheduled ?? current;
    return {
      id: w.id,
      name: w.name,
      staffId: formatWorkerId(w.initials, w.number),
      eligible: w.role === "BARBER" || (w.role === "MANAGER" && w.managerBarber),
      manager: w.role === "MANAGER",
      version: saved?.version ?? "",
      summary: current ? payLabel(current) : scheduled ? "Starts soon" : "Setup required",
      scheduled: scheduled ? scheduled.effectiveDate + " · " + payLabel(scheduled) : null,
    };
  });
}

type Change = { id: string; agreement: Agreement; provider: boolean };

async function writeTerms(
  tx: Transaction,
  actorId: string,
  changes: Change[],
  now: Date,
  terms: Awaited<ReturnType<typeof loadTerms>>,
) {
  const ids = changes.map((c) => c.id);
  const custom = changes.filter((c) => Object.keys(c.agreement.shares).length);
  const memberships = custom.length
    ? await tx
        .select({ worker: branchMemberships.userId, branch: branchMemberships.branchId })
        .from(branchMemberships)
        .where(and(inArray(branchMemberships.userId, ids), isNull(branchMemberships.endedAt)))
    : [];
  const today = now.toISOString().slice(0, 10);
  const cancel: string[] = [];
  const audits: (typeof auditLogs.$inferInsert)[] = [];
  const splits: (typeof salaryShares.$inferInsert)[] = [];
  const records = changes.map(({ id, agreement, provider }) => {
    const { current, scheduled } = terms.get(id) ?? {};
    const previous = scheduled ?? current;
    const { version: expected, effectiveDate, shares, ...pay } = agreement;
    if ((previous?.version ?? "") !== expected) throw new CompensationError(stale);
    if (!validDay(effectiveDate) || (previous && effectiveDate < today))
      throw new CompensationError("Only first agreements can start before today.");
    if (previous && !pay.reason?.trim())
      throw new CompensationError("Enter a reason for the change.");
    if (pay.commissionBps !== null && !provider)
      throw new CompensationError("Only service providers can earn commission.");
    const version = crypto.randomUUID();
    const portions = Object.entries(shares);
    if (portions.length) {
      const branches = new Set(memberships.filter((m) => m.worker === id).map((m) => m.branch));
      if (
        !pay.salaryPesewas ||
        portions.length !== branches.size ||
        portions.some(([branch]) => !branches.has(branch)) ||
        portions.reduce((sum, [, bps]) => sum + bps, 0) !== 10000
      )
        throw new CompensationError(
          "Check assigned branches and distribute exactly 100% of salary.",
        );
      for (const [branchId, shareBps] of portions)
        splits.push({ agreementId: version, branchId, shareBps });
    }
    if (scheduled) cancel.push(scheduled.version);
    // Initial setup covers the chosen day. Today's changes preserve earlier sales.
    const effectiveAt =
      previous && effectiveDate === today ? now : new Date(effectiveDate + "T00:00:00Z");
    audits.push({
      actorId,
      action: "COMPENSATION_SAVED",
      entityType: "WORKER",
      entityId: id,
      previousValues: previous ?? null,
      newValues: { ...agreement, version, effectiveAt },
    });
    return { ...pay, workerId: id, version, effectiveAt, recordedBy: actorId };
  });
  if (cancel.length)
    await tx
      .update(agreements)
      .set({ cancelledAt: now })
      .where(inArray(agreements.version, cancel));
  await tx.insert(agreements).values(records);
  await saveNotices(
    tx,
    records.map((r) => ({
      recipientId: r.workerId,
      event: "terms:" + r.version,
      message: "Pay terms recorded from " + dateKey(r.effectiveAt) + ".",
      href: "/earnings",
    })),
  );
  if (splits.length) await tx.insert(salaryShares).values(splits);
  await tx.insert(auditLogs).values(audits);
}

// Worker enrollment and editing hold the worker lock in this same transaction.
export async function saveCompensation(tx: Transaction, actorId: string, change: Change) {
  await lockOwner(tx, actorId);
  const { level, commissionBps, salaryPesewas } = change.agreement;
  const defaults = await settingsFor(tx);
  if (level === "LOCUM") {
    if (!change.provider) throw new CompensationError("Locum Barber requires the Barber role.");
  } else if (level) {
    const expected = levelValue(level, defaults);
    if (!change.provider || (level === "PROBATIONARY" ? salaryPesewas : commissionBps) !== expected)
      throw new CompensationError(stale);
  }
  const now = new Date();
  const terms = await loadTerms(tx, [change.id], now, true);
  const saved = terms.get(change.id);
  const recovery = (saved?.scheduled ?? saved?.current ?? defaults).recoveryBps;
  if (change.agreement.recoveryBps !== recovery) throw new CompensationError(stale);
  await writeTerms(tx, actorId, [change], now, terms);
}

export async function changeCommissionRates(data: FormData) {
  const { id: actorId } = await requireSuperAdmin();
  const request = readRateChange(data);
  if (typeof request === "string") return request;
  const { db } = await import("@/db");
  const ids = request.workers.map((w) => w.id);
  await db.transaction(async (tx) => {
    await lockOwner(tx, actorId);
    const staff = await tx
      .select(staffFields)
      .from(users)
      .innerJoin(workerProfiles, eq(users.id, workerProfiles.userId))
      .where(and(inArray(users.id, ids), ne(users.status, "INACTIVE")))
      .orderBy(asc(users.id))
      .for("update", { of: users });
    if (staff.length !== ids.length) throw new CompensationError(stale);
    const defaults = await settingsFor(tx);
    if (defaults.version !== field(data, "defaultsVersion")) throw new CompensationError(stale);
    const now = new Date();
    const terms = await loadTerms(tx, ids, now, true);
    const versions = new Map(request.workers.map((w) => [w.id, w.version]));
    const changes = staff.map((w) => {
      const saved = terms.get(w.id);
      const previous = saved?.scheduled ?? saved?.current;
      if (saved?.scheduled && request.effectiveDate !== saved.scheduled.effectiveDate)
        throw new CompensationError(
          "A selected worker already has scheduled terms. Use the scheduled date or edit the worker individually.",
        );
      const { level } = request;
      if (w.role !== "BARBER" && !(w.role === "MANAGER" && w.managerBarber))
        throw new CompensationError("Use Edit to manage fixed salary for non-providers.");
      if (level === "BRANCH_MANAGER" && w.role !== "MANAGER")
        throw new CompensationError(
          "Select only managers who provide barber services for this level.",
        );
      const salary = level === "PROBATIONARY";
      const value = levelValue(level, defaults);
      const schedule = previous ?? defaults;
      return {
        id: w.id,
        provider: true,
        agreement: {
          level,
          locumLeave: null,
          ...monthlySchedule,
          recoveryBps: schedule.recoveryBps,
          shares: salary ? (previous?.shares ?? {}) : {},
          salaryPesewas: salary ? value : null,
          version: versions.get(w.id)!,
          commissionBps: salary ? null : value,
          effectiveDate: request.effectiveDate,
          reason: request.reason,
        },
      };
    });
    await writeTerms(tx, actorId, changes, now, terms);
  });
  notifyChange({ accountIds: ids });
}
