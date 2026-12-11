import { sql } from "drizzle-orm";
import { check, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["SUPER_ADMIN", "MANAGER", "BARBER", "CASHIER"]);

export const accountStatus = pgEnum("account_status", [
  "PENDING",
  "ACTIVE",
  "REJECTED",
  "SUSPENDED",
  "INACTIVE",
]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clerkUserId: text("clerk_user_id").unique(),
    role: userRole("role"),
    status: accountStatus("status").default("PENDING").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "users_active_account_requires_role",
      sql`${table.status} <> 'ACTIVE' OR ${table.role} IS NOT NULL`,
    ),
    uniqueIndex("users_single_super_admin")
      .on(table.role)
      .where(sql`${table.role} = 'SUPER_ADMIN'`),
  ],
);
