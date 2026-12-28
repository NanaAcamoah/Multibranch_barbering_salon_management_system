import "server-only";
import { notifyChange } from "./realtime";
import {
  and,
  asc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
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
  timeOffRequests,
  users,
  workerProfiles,
} from "@/db/schema";
import { requireActiveUser } from "@/server/auth/require-active-user";
import { worksAsBarber } from "./barbers";
import { getBranchContext } from "./branches";
import { getWorkerPictureUrl } from "./worker-pictures";

function confirmedToday(now: Date) {
  // Ghana uses UTC year-round. Yesterday's unclosed visit cannot carry over.
  return and(
    eq(attendance.day, now.toISOString().slice(0, 10)),
    inArray(attendance.status, ["CLOCKED_IN", "APPROVED"]),
  );
}

export function openAttendance(branchId: string | undefined, now: Date) {
  return and(
    confirmedToday(now),
    branchId !== undefined ? eq(attendance.branchId, branchId) : undefined,
    lte(attendance.arrivedAt, now),
    or(isNull(attendance.departedAt), gt(attendance.departedAt, now)),
  );
}

export const requirePosOperator = cache(async function requirePosOperator(branchId: string) {
  const [account, { selected }] = await Promise.all([requireActiveUser(), getBranchContext()]);
  // Branch context resolves the selection against current assignments on every request.
  if (!selected || selected.id !== branchId || selected.status !== "ACTIVE") redirect("/dashboard");
  if (account.role !== "SUPER_ADMIN" && account.role !== "MANAGER" && account.role !== "CASHIER")
    redirect("/dashboard");
  return { account, now: new Date() };
});

function providerEligibility(
  db: Pick<Transaction, "select">,
  branchId: string,
  now: Date,
  lock = false,
) {
  const visit = db
    .select({ id: attendance.id })
    .from(attendance)
    .where(and(eq(attendance.userId, barberProfiles.userId), openAttendance(branchId, now)));
  const assignment = db
    .select({ id: branchMemberships.id })
    .from(branchMemberships)
    .where(
      and(
        eq(branchMemberships.userId, barberProfiles.userId),
        eq(branchMemberships.branchId, branchId),
        isNull(branchMemberships.endedAt),
        lte(branchMemberships.startedAt, now),
      ),
    );
  // A confirmed visit takes precedence over assignments, until Ghana midnight.
  const noConfirmedArrival = notExists(
    db
      .select({ id: attendance.id })
      .from(attendance)
      .where(and(eq(attendance.userId, barberProfiles.userId), confirmedToday(now))),
  );
  const clockedIn = exists(lock ? visit.for("share") : visit);
  const assigned = exists(lock ? assignment.for("share") : assignment);
  const eligible = and(
    eq(users.status, "ACTIVE"),
    worksAsBarber,
    notExists(
      db
        .select({ id: timeOffRequests.id })
        .from(timeOffRequests)
        .where(
          and(
            eq(timeOffRequests.workerId, barberProfiles.userId),
            eq(timeOffRequests.status, "APPROVED"),
            lte(timeOffRequests.start, now.toISOString().slice(0, 10)),
            gte(timeOffRequests.end, now.toISOString().slice(0, 10)),
          ),
        ),
    ),
    or(clockedIn, and(noConfirmedArrival, assigned)),
  );
  return { clockedIn, eligible };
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
  const { clockedIn, eligible } = providerEligibility(db, branchId, now);
  const rows = await db
    .select({
      id: barberProfiles.userId,
      fullName: workerProfiles.fullName,
      pictureKey: workerProfiles.pictureKey,
      clockedIn: sql<boolean>`${clockedIn}`,
      saleCount: sql<number>`coalesce(${sales.count}, 0)`,
    })
    .from(barberProfiles)
    .innerJoin(workerProfiles, eq(workerProfiles.userId, barberProfiles.userId))
    .innerJoin(users, eq(users.id, barberProfiles.userId))
    .leftJoin(sales, eq(sales.barberId, barberProfiles.userId))
    .where(eligible)
    .orderBy(asc(workerProfiles.fullName), asc(workerProfiles.workerNumber));

  return Promise.all(
    rows.map(async ({ pictureKey, ...barber }) => ({
      ...barber,
      pictureUrl: pictureKey ? await getWorkerPictureUrl(pictureKey) : undefined,
    })),
  );
}

type Transaction = Parameters<Parameters<(typeof import("@/db"))["db"]["transaction"]>[0]>[0];

type SaleQuote = {
  branchId: string;
  barberId: string;
  submissionId: string;
  totalPesewas: number;
  items: { serviceId: string; serviceName: string; quantity: number; pricePesewas: number }[];
};

export type SaleInput = SaleQuote & {
  paymentMethod: NonNullable<typeof haircutTransactions.$inferSelect.paymentMethod>;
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

export function validSale(input: SaleQuote) {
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
    sale.paymentMethod !== input.paymentMethod ||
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
  const [assignment] = await tx
    .select({ id: branchMemberships.id })
    .from(branchMemberships)
    .where(
      and(
        eq(branchMemberships.userId, operatorId),
        eq(branchMemberships.branchId, branchId),
        isNull(branchMemberships.endedAt),
        lte(branchMemberships.startedAt, now),
      ),
    )
    .for("share");
  return Boolean(assignment);
}

export async function priceItems(
  tx: Transaction,
  input: SaleQuote,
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
  const { branchId, barberId, submissionId, paymentMethod } = input;
  if (paymentMethod !== "CASH" && paymentMethod !== "MOBILE_MONEY")
    return { error: "Choose Cash or Mobile Money." };
  if (selected?.id !== branchId)
    return { error: "The selected branch changed. Check the branch before recording." };
  const { db } = await import("@/db");
  let created = false;
  return db
    .transaction(async (tx): Promise<SaleResult> => {
      const now = new Date();
      if (!(await lockOperator(tx, operatorId, branchId, now))) {
        return { error: "Check your branch access before recording a sale." };
      }
      const existing = await findSubmission(tx, input, operatorId);
      if (existing) return existing;
      // Wait for a concurrent time-off approval before reading the provider's availability.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, barberId)).for("share");
      const { eligible } = providerEligibility(tx, branchId, now, true);
      const [provider] = await tx
        .select({ id: barberProfiles.userId })
        .from(barberProfiles)
        .innerJoin(workerProfiles, eq(workerProfiles.userId, barberProfiles.userId))
        .innerJoin(users, eq(users.id, barberProfiles.userId))
        .where(and(eq(barberProfiles.userId, barberId), eligible))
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
          error: "A new business day has started. Review the sale again.",
          refresh: true,
        };
      }
      const { totalPesewas, items } = priced;
      const [sale] = await tx
        .insert(haircutTransactions)
        .values({
          branchId,
          operatorId,
          barberId,
          submissionId,
          serviceTime,
          totalPesewas,
          paymentMethod,
        })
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
        newValues: { reference, barberId, serviceTime, totalPesewas, paymentMethod, items },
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
