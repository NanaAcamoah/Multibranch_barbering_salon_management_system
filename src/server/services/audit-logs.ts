import "server-only";
import { and, asc, desc, eq, gte, ilike, isNull, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { formatWorkerId } from "@/app/(dashboard)/workers/worker-id";
import { auditLogs as log, branches, users, workerProfiles } from "@/db/schema";
import { requireSuperAdmin } from "@/server/auth/require-active-user";
import { startOfDay } from "./transactions";

type Params = Record<string, string | string[] | undefined>;
const fields = ["search", "action", "branch", "from", "to", "sort", "page"] as const;
const subject = alias(workerProfiles, "subject");
const pageSize = 20;

// Audit payloads are historical snapshots. Only project known display fields,
// even when an old record contains additional personal or internal data.
const labels = {
  name: "Name",
  title: "Title",
  status: "Status",
  role: "Role",
  managerBarber: "Also works as a barber",
  branchIds: "Assignments",
  nameChanged: "Name changed",
  phoneChanged: "Phone changed",
  guarantorChanged: "Guarantor changed",
  pictureChanged: "Photo changed",
  bankChange: "Bank details change",
  startDateChanged: "Start date changed",
  active: "Active",
  pricePesewas: "Price",
  totalPesewas: "Sale total",
  paymentMethod: "Payment method",
  serviceTime: "Service time",
  replacesId: "Replaces",
  replacementId: "Replaced by",
  voidReason: "Void reason",
  reason: "Reason",
  amountPesewas: "Amount",
  expenseDate: "Expense date",
  effectiveDate: "Effective date",
  arrivedAt: "Arrival",
  minutesLate: "Minutes late",
  kind: "Type",
  start: "Start",
  end: "End",
  level: "Staff level",
  commissionBps: "Commission",
  salaryPesewas: "Salary",
  recoveryBps: "Recovery limit",
  probationPesewas: "Probationary salary",
  entryBps: "Entry level",
  middleBps: "Middle level",
  managerBps: "Branch manager",
  entryLeave: "Entry leave pay",
  middleLeave: "Middle leave pay",
  managerLeave: "Manager leave pay",
  effectiveAt: "Effective from",
  date: "Date",
  payday: "Payday",
  method: "Method",
  amount: "Amount",
  gross: "Gross pay",
  recovered: "Recovered",
  net: "Net pay",
  revision: "Revision",
};

function details(values: Record<string, unknown> | null, locations: Map<string, string>) {
  const result: { label: string; value: string; unit?: "money" | "percent" | "date" | "time" }[] =
    [];
  if (!values) return result;
  for (const [key, label] of Object.entries(labels)) {
    const value = values[key];
    if (key === "branchIds" && Array.isArray(value)) {
      const names = value.map((id) => locations.get(id) ?? "Former branch");
      result.push({ label, value: names.join(", ") || "None" });
    } else if (typeof value === "boolean") {
      result.push({ label, value: value ? "Yes" : "No" });
    } else if (typeof value === "string" || typeof value === "number") {
      const text = String(value);
      if (!text) continue;
      if (
        key.endsWith("Pesewas") ||
        [
          "amount",
          "gross",
          "recovered",
          "net",
          "entryLeave",
          "middleLeave",
          "managerLeave",
        ].includes(key)
      ) {
        if (/^-?\d+$/.test(text)) result.push({ label, value: text, unit: "money" });
      } else if (key.endsWith("Bps")) {
        if (/^\d+$/.test(text)) result.push({ label, value: text, unit: "percent" });
      } else if (
        ["date", "payday", "expenseDate", "effectiveDate", "start", "end"].includes(key) &&
        startOfDay(text)
      ) {
        result.push({ label, value: text, unit: "date" });
      } else if (
        ["arrivedAt", "serviceTime", "effectiveAt"].includes(key) &&
        Number.isFinite(Date.parse(text))
      ) {
        result.push({ label, value: text, unit: "time" });
      } else {
        const choice = ["role", "status", "paymentMethod", "method", "level", "kind"].includes(key);
        result.push({ label, value: choice ? humanize(text) : text });
      }
    }
  }
  return result;
}

function humanize(value: string) {
  return value.slice(0, 1) + value.slice(1).toLowerCase().replaceAll("_", " ");
}

export async function listAuditLogs(params: Params = {}) {
  await requireSuperAdmin();
  const filters: Partial<Record<(typeof fields)[number], string>> = {};
  for (const key of fields) {
    const raw = params[key];
    const value = typeof raw === "string" ? raw.trim().slice(0, 100) : "";
    if (value && (value !== "all" || key === "search")) filters[key] = value;
  }
  const { search, branch, action, from, to } = filters;
  const start = from ? startOfDay(from) : undefined;
  const end = to ? startOfDay(to) : undefined;
  const invalidDates = Boolean((from && !start) || (to && !end) || (start && end && start > end));
  const page = Math.min(1000000, Math.max(1, Math.trunc(Number(filters.page)) || 1));
  const order = filters.sort === "oldest" ? asc : desc;
  const pattern = search && "%" + search.replace(/[\\_%]/g, "\\$&") + "%";
  const actor = sql<string>`case when ${users.role} = 'SUPER_ADMIN' then 'Super Admin' else coalesce(${workerProfiles.fullName}, 'Staff') end`;
  const target = sql`case when ${log.entityType} = 'WORKER' then ${log.entityId}::text
    else coalesce(${log.newValues}->>'workerId', ${log.previousValues}->>'workerId', ${log.newValues}->>'barberId') end`;
  const reference = sql<string | null>`case when ${log.entityType} = 'HAIRCUT_TRANSACTION'
    then coalesce(${log.newValues}->>'reference', ${log.previousValues}->>'reference') end`;
  const { db } = await import("@/db");
  const [locations, actions, events] = await Promise.all([
    db
      .select({ id: branches.id, name: branches.name, code: branches.code })
      .from(branches)
      .orderBy(asc(branches.name)),
    db.selectDistinct({ action: log.action }).from(log).orderBy(asc(log.action)),
    db
      .select({
        id: log.id,
        createdAt: log.createdAt,
        actor,
        actorInitials: workerProfiles.workerInitials,
        actorNumber: workerProfiles.workerNumber,
        staff: subject.fullName,
        initials: subject.workerInitials,
        number: subject.workerNumber,
        action: log.action,
        type: log.entityType,
        entityId: log.entityId,
        branch: log.branchId,
        before: log.previousValues,
        after: log.newValues,
        reference,
      })
      .from(log)
      .innerJoin(users, eq(users.id, log.actorId))
      .leftJoin(workerProfiles, eq(workerProfiles.userId, log.actorId))
      .leftJoin(subject, sql`${subject.userId}::text = ${target}`)
      .where(
        and(
          invalidDates ? sql`false` : undefined,
          start && gte(log.createdAt, start),
          end && lt(log.createdAt, new Date(end.getTime() + 86400000)),
          action ? eq(log.action, action) : undefined,
          branch === "none"
            ? isNull(log.branchId)
            : branch
              ? /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(branch)
                ? eq(log.branchId, branch)
                : sql`false`
              : undefined,
          pattern
            ? or(
                ilike(actor, pattern),
                ilike(subject.fullName, pattern),
                ilike(reference, pattern),
                ilike(sql`replace(${log.action}, '_', ' ')`, pattern),
                ilike(sql`${log.entityId}::text`, pattern),
                ilike(
                  sql`'EHS-' || ${subject.workerInitials} || '-' || ${subject.workerNumber}`,
                  pattern,
                ),
                ilike(
                  sql`'EHS-' || ${workerProfiles.workerInitials} || '-' || ${workerProfiles.workerNumber}`,
                  pattern,
                ),
              )
            : undefined,
        ),
      )
      .orderBy(order(log.createdAt), order(log.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize),
  ]);
  const names = new Map(locations.map((b) => [b.id, b.name + " (" + b.code + ")"]));
  const rows = events.slice(0, pageSize).map((event) => {
    const { before, after, staff, initials, number, actorInitials, actorNumber } = event;
    const deleted =
      event.action === "WORKER_DELETED" &&
      typeof before?.workerInitials === "string" &&
      typeof before.workerNumber === "number"
        ? formatWorkerId(before.workerInitials, before.workerNumber)
        : null;
    return {
      id: event.id,
      createdAt: event.createdAt,
      action: humanize(event.action),
      actor:
        actorInitials && actorNumber
          ? event.actor + " · " + formatWorkerId(actorInitials, actorNumber)
          : event.actor,
      type: humanize(event.type),
      entityId: event.entityId,
      target:
        staff && initials && number ? staff + " · " + formatWorkerId(initials, number) : deleted,
      branch: event.branch ? names.get(event.branch) : null,
      reference: event.reference,
      before: details(before, names),
      after: details(after, names),
    };
  });
  return {
    rows,
    filters,
    invalidDates,
    page,
    hasNext: events.length > pageSize,
    locations: Object.fromEntries(names),
    actions: Object.fromEntries(actions.map(({ action }) => [action, humanize(action)])),
  };
}
