import { sql } from "drizzle-orm";
import {
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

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

export const branchStatus = pgEnum("branch_status", ["ACTIVE", "INACTIVE"]);

export const branches = pgTable(
  "branches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    code: text("code").notNull().unique("branches_code_unique"),
    location: text("location").notNull(),
    attendanceLatitude: doublePrecision("attendance_latitude"),
    attendanceLongitude: doublePrecision("attendance_longitude"),
    contactNumber: text("contact_number").notNull(),
    description: text("description"),
    status: branchStatus("status").default("ACTIVE").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "branches_attendance_coordinates",
      sql`((${table.attendanceLatitude} IS NULL AND ${table.attendanceLongitude} IS NULL) OR (${table.attendanceLatitude} BETWEEN -90 AND 90 AND ${table.attendanceLongitude} BETWEEN -180 AND 180)) IS TRUE`,
    ),
    check(
      "branches_required_details",
      sql`btrim(${table.name}) <> '' AND btrim(${table.location}) <> '' AND btrim(${table.contactNumber}) <> ''`,
    ),
    check(
      "branches_normalized_code",
      sql`${table.code} <> '' AND ${table.code} = upper(btrim(${table.code}))`,
    ),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    branchId: uuid("branch_id").references(() => branches.id),
    previousValues: jsonb("previous_values").$type<Record<string, unknown>>(),
    newValues: jsonb("new_values").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("audit_logs_branch_created_at_idx").on(table.branchId, table.createdAt)],
);

export const workerProfiles = pgTable(
  "worker_profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id),
    workerNumber: integer("worker_number").generatedAlwaysAsIdentity({ maxValue: 9999 }).unique(),
    workerInitials: text("worker_initials").notNull(),
    fullName: text("full_name").notNull(),
    phoneNumber: text("phone_number").notNull(),
    guarantorName: text("guarantor_name"),
    guarantorPhoneNumber: text("guarantor_phone_number"),
    pictureKey: text("picture_key"),
    enrolledBy: uuid("enrolled_by")
      .notNull()
      .references(() => users.id),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true }).defaultNow().notNull(),
    accessCodeHash: text("access_code_hash"),
    accessCodeExpiresAt: timestamp("access_code_expires_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "worker_profiles_required_details",
      sql`btrim(${table.fullName}) <> '' AND btrim(${table.phoneNumber}) <> ''`,
    ),
    check(
      "worker_profiles_guarantor_pair",
      sql`(${table.guarantorName} IS NULL AND ${table.guarantorPhoneNumber} IS NULL) OR
          (nullif(btrim(${table.guarantorName}), '') IS NOT NULL AND
           nullif(btrim(${table.guarantorPhoneNumber}), '') IS NOT NULL)`,
    ),
    check(
      "worker_profiles_access_code_pair",
      sql`(${table.accessCodeHash} IS NULL) = (${table.accessCodeExpiresAt} IS NULL)`,
    ),
  ],
);

export const barberProfiles = pgTable("barber_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => workerProfiles.userId, { onDelete: "cascade" }),
  employmentStartDate: date("employment_start_date"),
});

export const branchMemberships = pgTable(
  "branch_memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    startedBy: uuid("started_by")
      .notNull()
      .references(() => users.id),
    endedBy: uuid("ended_by").references(() => users.id),
  },
  (table) => [
    index("branch_memberships_user_branch_idx").on(table.userId, table.branchId),
    index("branch_memberships_branch_idx").on(table.branchId),
    uniqueIndex("branch_memberships_open_user_branch")
      .on(table.userId, table.branchId)
      .where(sql`${table.endedAt} IS NULL`),
    check(
      "branch_memberships_valid_period",
      sql`(${table.endedAt} IS NULL AND ${table.endedBy} IS NULL) OR (${table.endedAt} IS NOT NULL AND ${table.endedBy} IS NOT NULL AND ${table.endedAt} > ${table.startedAt})`,
    ),
  ],
);

export const attendanceStatus = pgEnum("attendance_status", [
  "CLOCKED_IN",
  "PENDING",
  "APPROVED",
  "REJECTED",
]);

export const attendance = pgTable(
  "attendance",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    day: date("day").notNull(),
    arrivedAt: timestamp("arrived_at", { withTimezone: true }).notNull(),
    departedAt: timestamp("departed_at", { withTimezone: true }),
    departureRequestId: uuid("departure_request_id"),
    requestedDepartureAt: timestamp("requested_departure_at", { withTimezone: true }),
    departureReason: text("departure_reason"),
    departureReviewedAt: timestamp("departure_reviewed_at", { withTimezone: true }),
    departureReviewedBy: uuid("departure_reviewed_by").references(() => users.id),
    status: attendanceStatus("status").notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
  },
  (table) => [
    check(
      "attendance_departure_times",
      sql`(${table.departedAt} IS NULL OR ${table.departedAt} >= ${table.arrivedAt})
        AND (${table.requestedDepartureAt} IS NULL OR ${table.requestedDepartureAt} >= ${table.arrivedAt})
        AND ((${table.departedAt} IS NULL AND ${table.requestedDepartureAt} IS NULL)
          OR ${table.status} IN ('CLOCKED_IN', 'APPROVED'))`,
    ),
    uniqueIndex("attendance_open_day_unique")
      .on(table.userId, table.day)
      .where(sql`${table.status} <> 'REJECTED'`),
    index("attendance_day_branch_idx").on(table.day, table.branchId),
    index("attendance_worker_day_idx").on(table.userId, table.day),
  ],
);
