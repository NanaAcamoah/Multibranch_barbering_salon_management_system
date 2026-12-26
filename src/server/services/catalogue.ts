import "server-only";
import { notifyChange } from "./realtime";
import { and, asc, desc, eq, gte, inArray, isNull, like, lte, or, sql } from "drizzle-orm";
import { availableServiceCode, serviceCodeBase } from "@/app/(dashboard)/services/service-code";
import {
  auditLogs,
  branches,
  haircutTransactionItems as lines,
  haircutTransactions as sales,
  serviceBranchSettings,
  serviceCategories,
  services,
  users,
} from "@/db/schema";
import { requireSuperAdmin } from "@/server/auth/require-active-user";
import { requirePosOperator } from "./pos";
import {
  deleteWorkerPicture as deletePicture,
  getWorkerPictureUrl as getPictureUrl,
  uploadWorkerPicture as uploadPicture,
} from "./worker-pictures";

const categoryFields = {
  id: serviceCategories.id,
  name: serviceCategories.name,
  active: serviceCategories.active,
  updatedAt: serviceCategories.updatedAt,
};
const serviceFields = {
  id: services.id,
  name: services.name,
  code: services.code,
  active: services.active,
  categoryId: services.categoryId,
  description: services.description,
  pricePesewas: services.pricePesewas,
  pictureKey: services.pictureKey,
  updatedAt: services.updatedAt,
};

async function withPicture<T extends { pictureKey: string | null }>({ pictureKey, ...row }: T) {
  return {
    ...row,
    pictureUrl: pictureKey ? await getPictureUrl(pictureKey) : undefined,
  };
}

export async function getCatalogue() {
  await requireSuperAdmin();
  const { db } = await import("@/db");
  const [categories, rows, settings, locations] = await Promise.all([
    db.select(categoryFields).from(serviceCategories).orderBy(asc(serviceCategories.name)),
    db.select(serviceFields).from(services).orderBy(asc(services.name)),
    db.select().from(serviceBranchSettings),
    db
      .select({
        id: branches.id,
        name: branches.name,
        code: branches.code,
        status: branches.status,
      })
      .from(branches)
      .orderBy(asc(branches.name), asc(branches.code)),
  ]);
  return {
    categories,
    services: await Promise.all(rows.map(withPicture)),
    settings,
    branches: locations,
  };
}

export async function getBranchCatalogue(branchId: string) {
  const { now } = await requirePosOperator(branchId);
  const { db } = await import("@/db");
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - 29);
  const [rows, ranked] = await Promise.all([
    branchServices(branchId),
    db
      .select({ id: lines.serviceId })
      .from(sales)
      .innerJoin(lines, eq(lines.transactionId, sales.id))
      .where(
        and(
          eq(sales.branchId, branchId),
          eq(sales.status, "APPROVED"),
          gte(sales.serviceTime, start),
          lte(sales.serviceTime, now),
        ),
      )
      .groupBy(lines.serviceId)
      .orderBy(desc(sql`sum(${lines.quantity})`), asc(lines.serviceId)),
  ]);
  // Retired and unavailable services must not use up a Popular slot.
  const available = new Set(rows.map((row) => row.id));
  const popular = ranked.filter((row) => available.has(row.id)).slice(0, 12);
  const ranks = new Map(popular.map((row, index) => [row.id, index + 1]));
  return Promise.all(rows.map((row) => withPicture({ ...row, popularRank: ranks.get(row.id) })));
}

export async function getReplacementServices(branchId: string) {
  await requireSuperAdmin();
  const rows = await branchServices(branchId);
  return rows.map(({ id, name, pricePesewas }) => ({
    serviceId: id,
    serviceName: name,
    pricePesewas,
  }));
}

async function branchServices(branchId: string) {
  const { db } = await import("@/db");
  const settings = serviceBranchSettings;
  return db
    .select({
      id: services.id,
      name: services.name,
      code: services.code,
      description: services.description,
      categoryId: services.categoryId,
      categoryName: serviceCategories.name,
      pictureKey: services.pictureKey,
      pricePesewas: sql<number>`coalesce(${settings.pricePesewas}, ${services.pricePesewas})`,
    })
    .from(services)
    .innerJoin(serviceCategories, eq(serviceCategories.id, services.categoryId))
    .leftJoin(settings, and(eq(settings.serviceId, services.id), eq(settings.branchId, branchId)))
    .where(
      and(
        eq(services.active, true),
        eq(serviceCategories.active, true),
        or(isNull(settings.serviceId), eq(settings.available, true)),
      ),
    )
    .orderBy(asc(serviceCategories.name), asc(services.name), asc(services.code), asc(services.id));
}

type CategoryInput = {
  id: string;
  version: string | null;
  name: string;
  active: boolean;
};

type ServiceInput = CategoryInput & {
  categoryId: string;
  description: string | null;
  pricePesewas: number;
  picture?: File;
  removePicture: boolean;
  settings: Omit<typeof serviceBranchSettings.$inferSelect, "serviceId">[];
};

export async function deleteCatalogueItem(
  kind: "category" | "service",
  id: string,
  version: string,
  serviceVersions: Record<string, string>,
) {
  const { id: actorId } = await requireSuperAdmin();
  const { db } = await import("@/db");
  const result = await db
    .transaction(async (tx) => {
      const [category] =
        kind === "category"
          ? await tx
              .select(categoryFields)
              .from(serviceCategories)
              .where(eq(serviceCategories.id, id))
              .for("update")
          : [];
      if (kind === "category" && category?.updatedAt.toISOString() !== version) return "changed";

      const items = await tx
        .select(serviceFields)
        .from(services)
        .where(category ? eq(services.categoryId, id) : eq(services.id, id))
        .orderBy(asc(services.id))
        .for("update");
      // A stale category confirmation must never delete newly added or edited services.
      if (
        category
          ? items.length !== Object.keys(serviceVersions).length ||
            items.some((item) => serviceVersions[item.id] !== item.updatedAt.toISOString())
          : items[0]?.updatedAt.toISOString() !== version
      )
        return "changed";

      if (items.length) {
        const ids = items.map((item) => item.id);
        const settings = await tx
          .delete(serviceBranchSettings)
          .where(inArray(serviceBranchSettings.serviceId, ids))
          .returning();
        await tx.delete(services).where(inArray(services.id, ids));
        await tx.insert(auditLogs).values(
          items.map(({ id, pictureKey, ...details }) => ({
            actorId,
            action: "SERVICE_DELETED",
            entityType: "SERVICE",
            entityId: id,
            previousValues: {
              ...details,
              hasPicture: Boolean(pictureKey),
              settings: settings.filter((row) => row.serviceId === id),
            },
          })),
        );
      }
      if (category) {
        await tx.delete(serviceCategories).where(eq(serviceCategories.id, id));
        await tx.insert(auditLogs).values({
          actorId,
          action: "SERVICE_CATEGORY_DELETED",
          entityType: "SERVICE_CATEGORY",
          entityId: id,
          previousValues: {
            name: category.name,
            active: category.active,
            serviceCount: items.length,
          },
        });
      }
      return items;
    })
    .catch(() => "delete-failed" as const);
  if (typeof result === "string") return result;
  notifyChange({ catalogue: true });
  await Promise.all(result.map(({ pictureKey }) => pictureKey && deletePicture(pictureKey)));
  return "deleted";
}

export async function saveCategory({ id, version, name, active }: CategoryInput) {
  const { id: actorId } = await requireSuperAdmin();
  const { db } = await import("@/db");
  return db
    .transaction(async (tx) => {
      const values = { name, active };
      let previousValues;
      if (version === null) {
        await tx.insert(serviceCategories).values({ id, ...values });
      } else {
        const [current] = await tx
          .select(categoryFields)
          .from(serviceCategories)
          .where(eq(serviceCategories.id, id))
          .for("update");
        if (!current || current.updatedAt.toISOString() !== version) return "changed" as const;
        previousValues = { name: current.name, active: current.active };
        await tx
          .update(serviceCategories)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(serviceCategories.id, id));
      }
      await tx.insert(auditLogs).values({
        actorId,
        action: previousValues ? "SERVICE_CATEGORY_UPDATED" : "SERVICE_CATEGORY_CREATED",
        entityType: "SERVICE_CATEGORY",
        entityId: id,
        previousValues,
        newValues: values,
      });
      return "saved" as const;
    })
    .then((result) => {
      if (result === "saved") notifyChange({ catalogue: true });
      return result;
    })
    .catch(() => "save-failed" as const);
}

export async function saveService(input: ServiceInput) {
  const { id: actorId } = await requireSuperAdmin();
  const { db } = await import("@/db");
  const { id, version, picture, removePicture, settings, ...details } = input;
  const upload = picture ? await uploadPicture(picture, "service") : undefined;
  if (upload?.error) return upload.error;

  try {
    const result = await db.transaction(async (tx) => {
      const [category] = await tx
        .select({ name: serviceCategories.name })
        .from(serviceCategories)
        .where(eq(serviceCategories.id, details.categoryId))
        .for("share");
      if (!category) return { status: "invalid-category" } as const;

      // Replace only a complete branch form so stale tabs cannot clear newer settings.
      const locations = await tx.select({ id: branches.id }).from(branches);
      const submitted = new Set(settings.map((row) => row.branchId));
      if (locations.length !== settings.length || locations.some((row) => !submitted.has(row.id))) {
        return { status: "changed" } as const;
      }
      const overrides = settings.filter((row) => !row.available || row.pricePesewas !== null);
      const forService = eq(serviceBranchSettings.serviceId, id);
      // Serialize code allocation across categories on the single owner's row, as for Staff IDs.
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, actorId))
        .for("no key update");
      let previousValues;
      let oldPicture: string | null = null;
      if (version !== null) {
        const [current] = await tx
          .select(serviceFields)
          .from(services)
          .where(eq(services.id, id))
          .for("update");
        if (!current || current.updatedAt.toISOString() !== version)
          return { status: "changed" } as const;
        oldPicture = current.pictureKey;
        previousValues = {
          name: current.name,
          code: current.code,
          active: current.active,
          categoryId: current.categoryId,
          description: current.description,
          pricePesewas: current.pricePesewas,
          hasPicture: Boolean(oldPicture),
          settings: await tx
            .select({
              branchId: serviceBranchSettings.branchId,
              available: serviceBranchSettings.available,
              pricePesewas: serviceBranchSettings.pricePesewas,
            })
            .from(serviceBranchSettings)
            .where(forService),
        };
      }
      let code = previousValues?.code;
      if (!code) {
        const base = serviceCodeBase(category.name, details.name);
        const taken = await tx
          .select({ code: services.code })
          .from(services)
          .where(like(services.code, base + "%"));
        code = availableServiceCode(
          base,
          new Set(taken.flatMap((row) => (row.code ? [row.code] : []))),
        );
      }
      const values = { ...details, code };
      const pictureKey = upload?.key ?? (removePicture ? null : oldPicture);
      if (version === null) {
        await tx.insert(services).values({ id, ...values, pictureKey });
      } else {
        await tx
          .update(services)
          .set({ ...values, pictureKey, updatedAt: new Date() })
          .where(eq(services.id, id));
        await tx.delete(serviceBranchSettings).where(forService);
      }
      if (overrides.length) {
        await tx
          .insert(serviceBranchSettings)
          .values(overrides.map((row) => ({ ...row, serviceId: id })));
      }
      await tx.insert(auditLogs).values({
        actorId,
        action: previousValues ? "SERVICE_UPDATED" : "SERVICE_CREATED",
        entityType: "SERVICE",
        entityId: id,
        previousValues,
        newValues: {
          ...values,
          hasPicture: Boolean(pictureKey),
          pictureChanged: oldPicture !== pictureKey,
          settings: overrides,
        },
      });
      return { status: "saved", replaced: oldPicture !== pictureKey ? oldPicture : null } as const;
    });

    if (result.status === "saved") {
      notifyChange({ catalogue: true });
      if (result.replaced) await deletePicture(result.replaced);
    } else if (upload?.key) await deletePicture(upload.key);
    return result.status;
  } catch {
    if (upload?.key) {
      // A dropped connection can hide a successful commit. Check before deleting the file.
      try {
        const [current] = await db
          .select({ pictureKey: services.pictureKey })
          .from(services)
          .where(eq(services.id, id));
        if (current?.pictureKey === upload.key) return "saved";
        await deletePicture(upload.key);
      } catch {
        console.error("Could not verify whether the service photo was saved.");
      }
    }
    return "save-failed";
  }
}
