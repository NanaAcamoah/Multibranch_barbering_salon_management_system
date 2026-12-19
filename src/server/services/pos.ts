import "server-only";
import { notifyChange } from "./realtime";
import { and, asc, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import {
  attendance,
  auditLogs,
  barberProfiles,
  branches,
  branchMemberships,
  haircutTransactions,
  haircutTransactionItems,
  serviceBranchSettings,
  serviceCategories,
  services,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { worksAsBarber } from "./barbers";
import { getBranchContext } from "./branches";
import { getWorkerPictureUrl } from "./worker-pictures";

export function openAttendance(branchId: string | undefined, now: Date) {
  // Ghana uses UTC year-round. Yesterday's unclosed visit cannot carry over.
  return and(
    branchId !== undefined ? eq(attendance.branchId, branchId) : undefined,
    eq(attendance.day, now.toISOString().slice(0, 10)),
    inArray(attendance.status, ["CLOCKED_IN", "APPROVED"]),
    lte(attendance.arrivedAt, now),
    isNull(attendance.departedAt),
  );
}

export async function requirePosOperator(branchId: string) {
  const [account, { selected }] = await Promise.all([requireActiveUser(), getBranchContext()]);
  const now = new Date();
  // Branch context resolves the selection against current assignments on every request.
  if (!selected || selected.id !== branchId || selected.status !== "ACTIVE") redirect("/dashboard");
  if (account.role === "SUPER_ADMIN") return { account, now };
  if (account.role !== "MANAGER" && account.role !== "CASHIER") redirect("/dashboard");

  const { db } = await import("@/db");
  const [visit] = await db
    .select({ id: attendance.id })
    .from(attendance)
    .where(and(eq(attendance.userId, account.id), openAttendance(branchId, now)))
    .limit(1);
  if (!visit) redirect("/attendance");
  return { account, now };
}

export async function listAvailableBarbers(branchId: string) {
  const { now } = await requirePosOperator(branchId);
  const { db } = await import("@/db");
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 86400000);
  const sales = db
    .select({
      barberId: haircutTransactions.barberId,
      count: sql<number>`count(*)::int`.as("sale_count"),
    })
    .from(haircutTransactions)
    .where(
      and(
        eq(haircutTransactions.branchId, branchId),
        eq(haircutTransactions.status, "APPROVED"),
        gte(haircutTransactions.serviceTime, start),
        lt(haircutTransactions.serviceTime, end),
      ),
    )
    .groupBy(haircutTransactions.barberId)
    .as("sales");
  // A visiting barber can provide services here without gaining operator access.
  const rows = await db
    .select({
      id: barberProfiles.userId,
      fullName: workerProfiles.fullName,
      pictureKey: workerProfiles.pictureKey,
      saleCount: sql<number>`coalesce(${sales.count}, 0)`,
    })
    .from(attendance)
    .innerJoin(barberProfiles, eq(barberProfiles.userId, attendance.userId))
    .innerJoin(workerProfiles, eq(workerProfiles.userId, attendance.userId))
    .innerJoin(users, eq(users.id, attendance.userId))
    .leftJoin(sales, eq(sales.barberId, barberProfiles.userId))
    .where(and(openAttendance(branchId, now), eq(users.status, "ACTIVE"), worksAsBarber))
    .orderBy(asc(workerProfiles.fullName), asc(workerProfiles.workerNumber));

  return Promise.all(
    rows.map(async ({ pictureKey, ...barber }) => ({
      ...barber,
      pictureUrl: pictureKey ? await getWorkerPictureUrl(pictureKey) : undefined,
    })),
  );
}

type Transaction = Parameters<Parameters<(typeof import("@/db"))["db"]["transaction"]>[0]>[0];

export type SaleInput = {
  branchId: string;
  barberId: string;
  submissionId: string;
  totalPesewas: number;
  items: { serviceId: string; serviceName: string; quantity: number; pricePesewas: number }[];
};

type SaleResult =
  { reference: string; totalPesewas: number } | { error: string; refresh?: boolean };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const changed = {
  error: "Services or prices changed. Review the updated sale before confirming again.",
  refresh: true,
};
const conflict = {
  error: "This submission was already used. Check the recorded sale before starting another.",
};

export function saleReference(number: number) {
  return "TXN-" + String(number).padStart(6, "0");
}

export function validSale(input: SaleInput) {
  if (
    !input ||
    ![input.branchId, input.barberId, input.submissionId].every(
      (id) => typeof id === "string" && uuid.test(id),
    ) ||
    !Number.isSafeInteger(input.totalPesewas) ||
    input.totalPesewas <= 0 ||
    !Array.isArray(input.items) ||
    !input.items.length
  )
    return false;
  const seen = new Set<string>();
  for (const item of input.items) {
    if (
      !item ||
      typeof item.serviceId !== "string" ||
      !uuid.test(item.serviceId) ||
      seen.has(item.serviceId) ||
      !Number.isInteger(item.quantity) ||
      item.quantity <= 0 ||
      item.quantity > 2147483647 ||
      typeof item.serviceName !== "string" ||
      !Number.isSafeInteger(item.pricePesewas) ||
      item.pricePesewas <= 0
    )
      return false;
    seen.add(item.serviceId);
  }
  return true;
}

async function findSubmission(
  tx: Transaction,
  input: SaleInput,
  operatorId: string,
): Promise<SaleResult | undefined> {
  const [sale] = await tx
    .select()
    .from(haircutTransactions)
    .where(eq(haircutTransactions.submissionId, input.submissionId));
  if (!sale) return;
  if (
    sale.operatorId !== operatorId ||
    sale.branchId !== input.branchId ||
    sale.barberId !== input.barberId ||
    sale.totalPesewas !== input.totalPesewas
  )
    return conflict;
  const saved = await tx
    .select()
    .from(haircutTransactionItems)
    .where(eq(haircutTransactionItems.transactionId, sale.id));
  const expected = new Map(input.items.map((item) => [item.serviceId, item]));
  if (
    saved.length !== expected.size ||
    saved.some((line) => {
      const item = expected.get(line.serviceId);
      return (
        !item ||
        item.quantity !== line.quantity ||
        item.pricePesewas !== line.pricePesewas ||
        item.serviceName !== line.serviceName
      );
    })
  )
    return conflict;
  return { reference: saleReference(sale.referenceNumber), totalPesewas: sale.totalPesewas };
}

async function lockOperator(tx: Transaction, operatorId: string, branchId: string, now: Date) {
  const [operator] = await tx
    .select({ role: users.role })
    .from(users)
    .innerJoin(branches, eq(branches.id, branchId))
    .where(and(eq(users.id, operatorId), eq(users.status, "ACTIVE"), eq(branches.status, "ACTIVE")))
    .for("share");
  if (operator?.role === "SUPER_ADMIN") return true;
  if (operator?.role !== "CASHIER" && operator?.role !== "MANAGER") return false;
  const [visit] = await tx
    .select({ id: attendance.id })
    .from(attendance)
    .innerJoin(
      branchMemberships,
      and(
        eq(branchMemberships.userId, attendance.userId),
        eq(branchMemberships.branchId, attendance.branchId),
        isNull(branchMemberships.endedAt),
        lte(branchMemberships.startedAt, now),
      ),
    )
    .where(and(eq(attendance.userId, operatorId), openAttendance(branchId, now)))
    .for("share");
  return Boolean(visit);
}

export async function priceItems(
  tx: Transaction,
  input: SaleInput,
  original: SaleInput["items"] = [],
) {
  const snapshots = new Set(original.map((line) => line.serviceId));
  const ids = input.items.map((line) => line.serviceId).filter((id) => !snapshots.has(id));
  // Catalogue edits lock the service before replacing overrides, including when no override exists.
  const rows = ids.length
    ? await tx
        .select({ id: services.id, name: services.name, price: services.pricePesewas })
        .from(services)
        .innerJoin(serviceCategories, eq(services.categoryId, serviceCategories.id))
        .where(
          and(
            inArray(services.id, ids),
            eq(services.active, true),
            eq(serviceCategories.active, true),
          ),
        )
        .orderBy(asc(services.id))
        .for("share")
    : [];
  if (rows.length !== ids.length) return;
  const settings = ids.length
    ? await tx
        .select()
        .from(serviceBranchSettings)
        .where(
          and(
            eq(serviceBranchSettings.branchId, input.branchId),
            inArray(serviceBranchSettings.serviceId, ids),
          ),
        )
        .for("share")
    : [];
  const overrides = new Map(settings.map((row) => [row.serviceId, row]));
  const quotes = new Map(input.items.map((line) => [line.serviceId, line]));
  // Only newly added services use the current branch catalogue.
  for (const line of original) {
    if (quotes.has(line.serviceId))
      rows.push({ id: line.serviceId, name: line.serviceName, price: line.pricePesewas });
  }
  let totalPesewas = 0;
  const items = [];
  for (const row of rows) {
    const setting = overrides.get(row.id);
    const pricePesewas = setting?.pricePesewas ?? row.price;
    const quote = quotes.get(row.id);
    if (
      !quote ||
      setting?.available === false ||
      pricePesewas !== quote.pricePesewas ||
      row.name !== quote.serviceName
    )
      return;
    totalPesewas += pricePesewas * quote.quantity;
    if (!Number.isSafeInteger(totalPesewas)) return;
    items.push({
      serviceId: row.id,
      serviceName: row.name,
      quantity: quote.quantity,
      pricePesewas,
    });
  }
  if (totalPesewas !== input.totalPesewas) return;
  return { totalPesewas, items };
}

export async function recordSale(input: SaleInput): Promise<SaleResult> {
  const [{ id: operatorId }, { selected }] = await Promise.all([
    requireActiveUser(),
    getBranchContext(),
  ]);
  if (!validSale(input)) return { error: "Choose a barber and valid whole service quantities." };
  const { branchId, barberId, submissionId } = input;
  if (selected?.id !== branchId)
    return { error: "The selected branch changed. Check the branch before recording." };
  const { db } = await import("@/db");
  let created = false;
  return db
    .transaction(async (tx): Promise<SaleResult> => {
      const now = new Date();
      if (!(await lockOperator(tx, operatorId, branchId, now))) {
        return { error: "Check your branch access and clock-in before recording a sale." };
      }
      const existing = await findSubmission(tx, input, operatorId);
      if (existing) return existing;
      const [provider] = await tx
        .select({ id: barberProfiles.userId })
        .from(attendance)
        .innerJoin(barberProfiles, eq(barberProfiles.userId, attendance.userId))
        .innerJoin(workerProfiles, eq(workerProfiles.userId, attendance.userId))
        .innerJoin(users, eq(users.id, attendance.userId))
        .where(
          and(
            eq(attendance.userId, barberId),
            openAttendance(branchId, now),
            eq(users.status, "ACTIVE"),
            worksAsBarber,
          ),
        )
        .for("share");
      if (!provider)
        return {
          error: "This barber is no longer available. Choose another barber.",
          refresh: true,
        };
      const priced = await priceItems(tx, input);
      if (!priced) return changed;
      const serviceTime = new Date();
      if (serviceTime.toISOString().slice(0, 10) !== now.toISOString().slice(0, 10)) {
        return {
          error: "A new business day has started. Check today’s attendance.",
          refresh: true,
        };
      }
      const { totalPesewas, items } = priced;
      const [sale] = await tx
        .insert(haircutTransactions)
        .values({ branchId, operatorId, barberId, submissionId, serviceTime, totalPesewas })
        .onConflictDoNothing({ target: haircutTransactions.submissionId })
        .returning({
          id: haircutTransactions.id,
          referenceNumber: haircutTransactions.referenceNumber,
        });
      // A simultaneous request may have committed between the first lookup and the insert.
      if (!sale) return (await findSubmission(tx, input, operatorId)) ?? conflict;
      await tx
        .insert(haircutTransactionItems)
        .values(items.map((item) => ({ ...item, transactionId: sale.id })));
      const reference = saleReference(sale.referenceNumber);
      await tx.insert(auditLogs).values({
        actorId: operatorId,
        action: "SALE_CREATED",
        entityType: "HAIRCUT_TRANSACTION",
        entityId: sale.id,
        branchId,
        newValues: { reference, barberId, serviceTime, totalPesewas, items },
      });
      created = true;
      return { reference, totalPesewas };
    })
    .then((result) => {
      if (created) notifyChange({ branchIds: [branchId], accountIds: [barberId] });
      return result;
    })
    .catch(() => ({
      error: "Could not confirm the sale. Retry this submission to check whether it was saved.",
    }));
}
