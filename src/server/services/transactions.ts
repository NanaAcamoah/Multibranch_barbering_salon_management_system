import "server-only";
import { notifyChange } from "./realtime";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  auditLogs,
  branches,
  branchMemberships,
  compensationAgreements,
  haircutTransactions as sales,
  haircutTransactionItems as lines,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { getBranchContext } from "./branches";
import { commissionForSale } from "./payroll";
import { priceItems, saleReference, validSale, type SaleInput } from "./pos";

const recorder = alias(workerProfiles, "recorder");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pageSize = 20;

export function startOfDay(date: string) {
  const start = new Date(date + "T00:00:00Z");
  if (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !date.startsWith("0000") &&
    Number.isFinite(start.getTime()) &&
    start.toISOString().startsWith(date)
  )
    return start;
}

async function historyScope() {
  const account = await requireActiveUser();
  const today = new Date().toISOString().slice(0, 10);
  let scope;
  if (account.role === "BARBER") {
    scope = eq(sales.barberId, account.id);
  } else if (account.role !== "SUPER_ADMIN") {
    const { options, selected } = await getBranchContext();
    const start = new Date(today + "T00:00:00Z");
    scope =
      account.role === "MANAGER"
        ? inArray(
            sales.branchId,
            options.map((branch) => branch.id),
          )
        : selected
          ? and(
              eq(sales.branchId, selected.id),
              gte(sales.serviceTime, start),
              lt(sales.serviceTime, new Date(start.getTime() + 86400000)),
            )
          : sql`false`;
  }
  return { account, today, scope };
}

const summary = {
  id: sales.id,
  referenceNumber: sales.referenceNumber,
  serviceTime: sales.serviceTime,
  branch: branches.name,
  branchId: sales.branchId,
  barber: workerProfiles.fullName,
  barberId: sales.barberId,
  status: sales.status,
  paymentMethod: sales.paymentMethod,
  totalPesewas: sales.totalPesewas,
};

export type TransactionFilters = {
  search?: string;
  from?: string;
  to?: string;
  branch?: string;
  barber?: string;
  status?: string;
  page?: string;
};

export async function listTransactions(requested: TransactionFilters = {}) {
  const { account, scope } = await historyScope();
  const { db } = await import("@/db");
  const personal = account.role === "BARBER";
  const filters: TransactionFilters = personal ? {} : requested;
  if (personal) {
    if (requested.from) filters.from = requested.from;
    if (requested.to) filters.to = requested.to;
    if (requested.page) filters.page = requested.page;
  }
  const { from, to, branch, status } = filters;
  const { barber } = requested;
  const search = filters.search?.trim().slice(0, 100);
  const start = from ? startOfDay(from) : undefined;
  const end = to ? startOfDay(to) : personal ? start : undefined;
  const invalidDates = Boolean((from && !start) || (to && !end) || (start && end && start > end));
  const page = Math.max(1, Math.min(1000000, Math.trunc(Number(filters.page)) || 1));
  const pattern = search && "%" + search.replace(/[\\_%]/g, "\\$&") + "%";
  const reference = Number(search?.replace(/^txn-/i, ""));
  const commission = commissionForSale(db, account);
  const [rows, locations, providers] = await Promise.all([
    db
      .select({ ...summary, commission: commission.fields })
      .from(sales)
      .leftJoin(compensationAgreements, commission.match)
      .innerJoin(branches, eq(branches.id, sales.branchId))
      .innerJoin(workerProfiles, eq(workerProfiles.userId, sales.barberId))
      .where(
        and(
          scope,
          invalidDates ? sql`false` : undefined,
          start && gte(sales.serviceTime, start),
          end && lt(sales.serviceTime, new Date(end.getTime() + 86400000)),
          branch ? (uuid.test(branch) ? eq(sales.branchId, branch) : sql`false`) : undefined,
          barber ? (uuid.test(barber) ? eq(sales.barberId, barber) : sql`false`) : undefined,
          status
            ? status === "APPROVED" || status === "VOIDED"
              ? eq(sales.status, status)
              : sql`false`
            : undefined,
          pattern
            ? or(
                ilike(workerProfiles.fullName, pattern),
                ilike(branches.name, pattern),
                Number.isInteger(reference) && reference > 0 && reference <= 2147483647
                  ? eq(sales.referenceNumber, reference)
                  : undefined,
              )
            : undefined,
        ),
      )
      .orderBy(desc(sales.serviceTime), desc(sales.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize),
    personal || account.role === "CASHIER"
      ? []
      : db
          .selectDistinct({ id: branches.id, name: branches.name, code: branches.code })
          .from(sales)
          .innerJoin(branches, eq(branches.id, sales.branchId))
          .where(scope)
          .orderBy(asc(branches.name)),
    account.role === "BARBER"
      ? []
      : db
          .selectDistinct({ id: workerProfiles.userId, name: workerProfiles.fullName })
          .from(sales)
          .innerJoin(workerProfiles, eq(workerProfiles.userId, sales.barberId))
          .where(scope)
          .orderBy(asc(workerProfiles.fullName)),
  ]);
  return {
    role: account.role,
    filters,
    locations,
    providers,
    invalidDates,
    page,
    hasNext: rows.length > pageSize,
    rows: rows
      .slice(0, pageSize)
      .map((row) => ({ ...row, reference: saleReference(row.referenceNumber) })),
  };
}

export async function getTransaction(id: string) {
  const { account, today, scope } = await historyScope();
  if (!uuid.test(id)) return;
  const { db } = await import("@/db");
  const commission = commissionForSale(db, account);
  const [sale] = await db
    .select({
      ...summary,
      commission: commission.fields,
      recorder: recorder.fullName,
      voidReason: sales.voidReason,
      voidedAt: sales.voidedAt,
      replacesId: sales.replacesId,
    })
    .from(sales)
    .leftJoin(compensationAgreements, commission.match)
    .innerJoin(branches, eq(branches.id, sales.branchId))
    .innerJoin(workerProfiles, eq(workerProfiles.userId, sales.barberId))
    .leftJoin(recorder, eq(recorder.userId, sales.operatorId))
    .where(and(scope, eq(sales.id, id)));
  if (!sale) return;
  const [items, links] = await Promise.all([
    db
      .select({
        serviceId: lines.serviceId,
        serviceName: lines.serviceName,
        pricePesewas: lines.pricePesewas,
        quantity: lines.quantity,
      })
      .from(lines)
      .where(eq(lines.transactionId, id))
      .orderBy(asc(lines.serviceName)),
    db
      .select({ id: sales.id, referenceNumber: sales.referenceNumber })
      .from(sales)
      .where(
        and(
          scope,
          or(eq(sales.replacesId, id), sale.replacesId ? eq(sales.id, sale.replacesId) : undefined),
        ),
      ),
  ]);
  const canReplace = sale.status === "APPROVED" && account.role === "SUPER_ADMIN";
  const canVoid =
    canReplace ||
    (sale.status === "APPROVED" &&
      account.role === "MANAGER" &&
      sale.barberId !== account.id &&
      sale.serviceTime.toISOString().slice(0, 10) === today);
  return {
    ...sale,
    reference: saleReference(sale.referenceNumber),
    items,
    canVoid,
    canReplace,
    links: links.map((link) => ({
      id: link.id,
      reference: saleReference(link.referenceNumber),
      label: link.id === sale.replacesId ? "Replaces" : "Replaced by",
    })),
  };
}

export type Replacement = Pick<SaleInput, "items" | "totalPesewas">;
type Change = { kind: "void" } | { kind: "replace"; quote: Replacement };
type ChangeResult = { error: string; refresh?: boolean } | { id: string };

export function voidSale(id: string, reason: string) {
  return changeSale(id, reason, { kind: "void" });
}

export function replaceSale(id: string, reason: string, quote: Replacement) {
  return changeSale(id, reason, { kind: "replace", quote });
}

async function changeSale(id: string, reason: string, change: Change): Promise<ChangeResult> {
  const account = await requireActiveUser();
  const denied = {
    error: "This transaction is unavailable or you do not have permission to change it.",
  };
  if (
    typeof id !== "string" ||
    !uuid.test(id) ||
    (account.role !== "SUPER_ADMIN" && (account.role !== "MANAGER" || change.kind === "replace"))
  )
    return denied;
  if (typeof reason !== "string" || !reason.trim() || reason.trim().length > 500)
    return { error: "Enter a reason of up to 500 characters." };
  const voidReason = reason.trim();
  const { db } = await import("@/db");
  return db
    .transaction(async (tx) => {
      const [actor] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(eq(users.id, account.id), eq(users.role, account.role), eq(users.status, "ACTIVE")),
        )
        .for("share");
      if (!actor) return denied;
      const [original] = await tx
        .select()
        .from(sales)
        .where(and(eq(sales.id, id), eq(sales.status, "APPROVED")))
        .for("update");
      if (!original) return denied;
      const { branchId, barberId, serviceTime } = original;
      if (account.role === "MANAGER") {
        const [membership] = await tx
          .select({ id: branches.id })
          .from(branchMemberships)
          .innerJoin(branches, eq(branches.id, branchMemberships.branchId))
          .where(
            and(
              eq(branchMemberships.userId, actor.id),
              eq(branchMemberships.branchId, branchId),
              isNull(branchMemberships.endedAt),
              lte(branchMemberships.startedAt, new Date()),
              eq(branches.status, "ACTIVE"),
            ),
          )
          .for("share");
        if (
          !membership ||
          barberId === actor.id ||
          serviceTime.toISOString().slice(0, 10) !== new Date().toISOString().slice(0, 10)
        )
          return denied;
      }
      let replacementId;
      if (change.kind === "replace") {
        const input = {
          branchId,
          barberId,
          submissionId: crypto.randomUUID(),
          items: change.quote?.items,
          totalPesewas: change.quote?.totalPesewas,
        };
        if (!validSale(input))
          return { error: "Choose at least one service with a valid whole quantity." };
        const saved = await tx.select().from(lines).where(eq(lines.transactionId, id));
        const priced = await priceItems(tx, input, saved);
        if (!priced)
          return {
            error: "Services or prices changed. Review the updated total and confirm again.",
            refresh: true,
          };
        const { items, totalPesewas } = priced;
        const quantities = new Map(saved.map((line) => [line.serviceId, line.quantity]));
        if (
          items.length === saved.length &&
          items.every((line) => quantities.get(line.serviceId) === line.quantity)
        )
          return { error: "Change at least one service or quantity." };
        const [replacement] = await tx
          .insert(sales)
          .values({
            branchId,
            barberId,
            operatorId: actor.id,
            serviceTime,
            submissionId: input.submissionId,
            paymentMethod: original.paymentMethod,
            totalPesewas,
            replacesId: id,
          })
          .returning({ id: sales.id, referenceNumber: sales.referenceNumber });
        replacementId = replacement.id;
        await tx
          .insert(lines)
          .values(items.map((item) => ({ ...item, transactionId: replacement.id })));
        await tx.insert(auditLogs).values({
          actorId: actor.id,
          action: "SALE_CREATED",
          entityType: "HAIRCUT_TRANSACTION",
          entityId: replacement.id,
          branchId,
          newValues: {
            reference: saleReference(replacement.referenceNumber),
            paymentMethod: original.paymentMethod,
            barberId,
            serviceTime,
            totalPesewas,
            items,
            replacesId: id,
            reason: voidReason,
          },
        });
      }
      const voidedAt = new Date();
      const [voided] = await tx
        .update(sales)
        .set({ status: "VOIDED", voidedAt, voidedBy: actor.id, voidReason })
        .where(and(eq(sales.id, id), eq(sales.status, "APPROVED")))
        .returning({ id: sales.id });
      if (!voided) throw new Error("Sale already voided");
      await tx.insert(auditLogs).values({
        actorId: actor.id,
        action: "SALE_VOIDED",
        entityType: "HAIRCUT_TRANSACTION",
        entityId: id,
        branchId,
        previousValues: {
          status: original.status,
          reference: saleReference(original.referenceNumber),
          paymentMethod: original.paymentMethod,
          totalPesewas: original.totalPesewas,
        },
        newValues: { status: "VOIDED", voidedAt, voidReason, replacementId },
      });
      return { id: replacementId ?? id, branchId, barberId };
    })
    .then((result): ChangeResult => {
      if ("error" in result) return result;
      notifyChange({ branchIds: [result.branchId], accountIds: [result.barberId] });
      return { id: result.id };
    })
    .catch(() => ({
      error: "Could not confirm the change. Check the transaction before trying again.",
    }));
}
