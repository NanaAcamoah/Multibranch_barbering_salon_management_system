import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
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

export const serviceCategories = pgTable(
  "service_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [check("service_categories_name_required", sql`btrim(${table.name}) <> ''`)],
);

export const services = pgTable(
  "services",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => serviceCategories.id),
    name: text("name").notNull(),
    code: text("code").unique("services_code_unique"),
    description: text("description"),
    pictureKey: text("picture_key"),
    pricePesewas: integer("price_pesewas").notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("services_name_required", sql`btrim(${table.name}) <> ''`),
    check(
      "services_normalized_code",
      sql`${table.code} <> '' AND ${table.code} = upper(btrim(${table.code}))`,
    ),
    check("services_positive_price", sql`${table.pricePesewas} > 0`),
    index("services_category_idx").on(table.categoryId),
  ],
);

export const serviceBranchSettings = pgTable(
  "service_branch_settings",
  {
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    available: boolean("available").default(true).notNull(),
    pricePesewas: integer("price_pesewas"),
  },
  (table) => [
    primaryKey({ columns: [table.serviceId, table.branchId] }),
    check("service_branch_settings_positive_price", sql`${table.pricePesewas} > 0`),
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
    workerNumber: integer("worker_number").notNull(),
    workerInitials: text("worker_initials").notNull(),
    managerBarber: boolean("manager_barber").default(false).notNull(),
    fullName: text("full_name").notNull(),
    phoneNumber: text("phone_number").notNull(),
    guarantorName: text("guarantor_name"),
    guarantorPhoneNumber: text("guarantor_phone_number"),
    bankDetailsEncrypted: text("bank_details_encrypted"),
    pictureKey: text("picture_key"),
    enrolledBy: uuid("enrolled_by")
      .notNull()
      .references(() => users.id),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true }).defaultNow().notNull(),
    accessCodeHash: text("access_code_hash"),
    accessCodeExpiresAt: timestamp("access_code_expires_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("worker_profiles_staff_id_unique").on(table.workerInitials, table.workerNumber),
    check("worker_profiles_two_digit_number", sql`${table.workerNumber} between 10 and 99`),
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

export const transactionStatus = pgEnum("transaction_status", ["APPROVED", "VOIDED"]);

export const haircutTransactions = pgTable(
  "haircut_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    referenceNumber: integer("reference_number").generatedAlwaysAsIdentity().unique(),
    submissionId: uuid("submission_id").notNull().unique(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    operatorId: uuid("operator_id")
      .notNull()
      .references(() => users.id),
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barberProfiles.userId),
    serviceTime: timestamp("service_time", { withTimezone: true }).notNull(),
    totalPesewas: bigint("total_pesewas", { mode: "number" }).notNull(),
    paymentMethod: text("payment_method", { enum: ["CASH", "MOBILE_MONEY"] }),
    status: transactionStatus("status").default("APPROVED").notNull(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id),
    voidReason: text("void_reason"),
    replacesId: uuid("replaces_id")
      .unique()
      .references((): AnyPgColumn => haircutTransactions.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("transactions_branch_status_time_idx").on(
      table.branchId,
      table.status,
      table.serviceTime,
    ),
    index("transactions_barber_status_time_idx").on(
      table.barberId,
      table.status,
      table.serviceTime,
    ),
    check("transactions_valid_total", sql`${table.totalPesewas} BETWEEN 1 AND 9007199254740991`),
    check("transactions_payment_method", sql`${table.paymentMethod} IN ('CASH', 'MOBILE_MONEY')`),
    check("transactions_distinct_replacement", sql`${table.id} <> ${table.replacesId}`),
    check(
      "transactions_void_details",
      sql`
      (${table.status} = 'APPROVED' AND ${table.voidedAt} IS NULL AND ${table.voidedBy} IS NULL AND ${table.voidReason} IS NULL)
      OR (${table.status} = 'VOIDED' AND ${table.voidedAt} IS NOT NULL AND ${table.voidedBy} IS NOT NULL AND nullif(btrim(${table.voidReason}), '') IS NOT NULL)`,
    ),
  ],
);

export const haircutTransactionItems = pgTable(
  "haircut_transaction_items",
  {
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => haircutTransactions.id),
    // Part of the sale snapshot, even after the catalogue entry is deleted.
    serviceId: uuid("service_id").notNull(),
    serviceName: text("service_name").notNull(),
    pricePesewas: integer("price_pesewas").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.transactionId, table.serviceId] }),
    check(
      "transaction_items_valid_details",
      sql`btrim(${table.serviceName}) <> '' AND ${table.pricePesewas} > 0 AND ${table.quantity} > 0`,
    ),
  ],
);

// Retained for the original category references on pre-0024 expenses and audit events.
export const expenseCategories = pgTable(
  "expense_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("expense_categories_name_required", sql`btrim(${table.name}) <> ''`),
    uniqueIndex("expense_categories_name_unique").on(sql`lower(btrim(${table.name}))`),
  ],
);

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    categoryId: uuid("category_id").references(() => expenseCategories.id),
    title: text("title").notNull(),
    description: text("description"),
    amountPesewas: integer("amount_pesewas").notNull(),
    expenseDate: date("expense_date").notNull(),
    receiptReference: text("receipt_reference"),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id),
    voidReason: text("void_reason"),
    replacesId: uuid("replaces_id")
      .unique()
      .references((): AnyPgColumn => expenses.id),
  },
  (table) => [
    index("expenses_branch_date_idx").on(table.branchId, table.expenseDate),
    check("expenses_positive_amount", sql`${table.amountPesewas} > 0`),
    check(
      "expenses_valid_title",
      sql`btrim(${table.title}) <> '' AND length(${table.title}) <= 100`,
    ),
    check("expenses_distinct_replacement", sql`${table.id} <> ${table.replacesId}`),
    check(
      "expenses_void_details",
      sql`
      (${table.voidedAt} IS NULL AND ${table.voidedBy} IS NULL AND ${table.voidReason} IS NULL)
      OR (${table.voidedAt} IS NOT NULL AND ${table.voidedBy} IS NOT NULL AND nullif(btrim(${table.voidReason}), '') IS NOT NULL)`,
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

export const barberDeductions = pgTable(
  "barber_deductions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // Keep the original column name for existing deductions. All staff have a worker profile.
    workerId: uuid("barber_id")
      .notNull()
      .references(() => workerProfiles.userId),
    attendanceId: uuid("attendance_id")
      .unique()
      .references(() => attendance.id),
    recordedBy: uuid("recorded_by").references(() => users.id),
    effectiveDate: date("effective_date").notNull(),
    reason: text("reason").notNull(),
    startTime: timestamp("start_time", { withTimezone: true }),
    minutesLate: integer("minutes_late"),
    ratePesewas: integer("rate_pesewas"),
    amountPesewas: integer("amount_pesewas").notNull(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id),
    voidReason: text("void_reason"),
    replacesId: uuid("replaces_id")
      .unique()
      .references((): AnyPgColumn => barberDeductions.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("barber_deductions_barber_date_idx").on(table.workerId, table.effectiveDate),
    check("barber_deductions_reason_required", sql`btrim(${table.reason}) <> ''`),
    check(
      "barber_deductions_replacement",
      sql`${table.replacesId} IS NULL OR (${table.id} <> ${table.replacesId} AND ${table.recordedBy} IS NOT NULL)`,
    ),
    check(
      "barber_deductions_void_details",
      sql`
      (${table.voidedAt} IS NULL AND ${table.voidedBy} IS NULL AND ${table.voidReason} IS NULL)
      OR (${table.voidedAt} IS NOT NULL AND ${table.voidedBy} IS NOT NULL AND nullif(btrim(${table.voidReason}), '') IS NOT NULL)`,
    ),
    check(
      "barber_deductions_source",
      sql`
      ${table.amountPesewas} > 0 AND (
        (${table.attendanceId} IS NULL AND ${table.recordedBy} IS NOT NULL
          AND ${table.startTime} IS NULL AND ${table.minutesLate} IS NULL AND ${table.ratePesewas} IS NULL)
        OR
        (${table.attendanceId} IS NOT NULL AND ${table.recordedBy} IS NULL AND ${table.startTime} IS NOT NULL
          AND ${table.minutesLate} IS NOT NULL AND ${table.minutesLate} > 0
          AND ${table.ratePesewas} IS NOT NULL AND ${table.ratePesewas} > 0
          AND ${table.amountPesewas} = ${table.minutesLate} * ${table.ratePesewas})
      )`,
    ),
  ],
);

const payColumns = () => ({
  version: uuid("version").primaryKey().defaultRandom(),
  commissionBps: integer("commission_bps"),
  commissionFrequency: text("commission_frequency", {
    enum: ["DAILY", "WEEKLY", "MONTHLY"],
  }).notNull(),
  salaryFrequency: text("salary_frequency", { enum: ["DAILY", "WEEKLY", "MONTHLY"] }).notNull(),
  weeklyPayday: integer("weekly_payday").notNull(),
  monthlyPayday: integer("monthly_payday").notNull(),
  recoveryBps: integer("recovery_bps").notNull(),
  recordedBy: uuid("recorded_by")
    .notNull()
    .references(() => users.id),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
});

const validSchedule = sql`commission_bps between 0 and 10000 and recovery_bps between 0 and 10000
  and weekly_payday between 1 and 7 and monthly_payday between 0 and 31
  and commission_frequency in ('DAILY','WEEKLY','MONTHLY') and salary_frequency in ('DAILY','WEEKLY','MONTHLY')`;

const leaveRates = () => ({
  entryLeave: integer("entry_leave_pesewas").notNull().default(8000),
  middleLeave: integer("middle_leave_pesewas").notNull().default(10000),
  managerLeave: integer("manager_leave_pesewas").notNull().default(12000),
});
const validLeaveRates = sql`entry_leave_pesewas > 0 and middle_leave_pesewas > 0 and manager_leave_pesewas > 0`;

export const timeOffRequests = pgTable(
  "time_off_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workerId: uuid("worker_id")
      .notNull()
      .references(() => workerProfiles.userId),
    kind: text("kind", { enum: ["LEAVE", "OFF"] }).notNull(),
    start: date("start_date").notNull(),
    end: date("end_date").notNull(),
    reason: text("reason").notNull(),
    status: text("status", { enum: ["PENDING", "APPROVED", "REJECTED"] }).notNull(),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => users.id),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    ...leaveRates(),
  },
  (t) => [
    index("time_off_worker_dates_idx").on(t.workerId, t.status, t.start, t.end),
    check(
      "time_off_valid",
      sql`${t.start} <= ${t.end} and ${t.kind} in ('LEAVE','OFF')
    and length(btrim(${t.reason})) between 1 and 500 and ${validLeaveRates}
    and ((${t.status} = 'PENDING' and ${t.reviewedBy} is null and ${t.reviewedAt} is null)
      or (${t.status} in ('APPROVED','REJECTED') and ${t.reviewedBy} is not null and ${t.reviewedAt} is not null))`,
    ),
  ],
);

export const payrollDefaults = pgTable(
  "payroll_defaults",
  {
    ...payColumns(),
    ...leaveRates(),
    entryBps: integer("entry_bps").notNull().default(3000),
    middleBps: integer("middle_bps").notNull().default(3300),
    managerBps: integer("manager_bps").notNull().default(3500),
    probationPesewas: bigint("probation_pesewas", { mode: "number" }).notNull().default(200000),
    singleton: boolean("singleton").notNull().default(true).unique(),
  },
  (t) => [
    check("payroll_defaults_valid", sql`${t.singleton} and ${validSchedule}`),
    check("payroll_leave_rates", validLeaveRates),
    check(
      "payroll_level_rates",
      sql`${t.entryBps} between 0 and 10000 and ${t.middleBps} between 0 and 10000
      and ${t.managerBps} between 0 and 10000 and ${t.probationPesewas} between 1 and 9007199254740991`,
    ),
  ],
);

export const compensationAgreements = pgTable(
  "compensation_agreements",
  {
    ...payColumns(),
    level: text("level", { enum: ["ENTRY", "PROBATIONARY", "MIDDLE", "BRANCH_MANAGER", "LOCUM"] }),
    locumLeave: integer("locum_leave_pesewas"),
    workerId: uuid("worker_id")
      .notNull()
      .references(() => workerProfiles.userId),
    salaryPesewas: bigint("salary_pesewas", { mode: "number" }),
    effectiveAt: timestamp("effective_at", { withTimezone: true }).notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    reason: text("reason"),
  },
  (t) => [
    check("compensation_valid_schedule", validSchedule),
    check(
      "compensation_level_terms",
      sql`case when ${t.level} = 'LOCUM' then
        ${t.salaryFrequency} = 'MONTHLY' and ${t.commissionFrequency} = 'MONTHLY' and ${t.monthlyPayday} = 0
        and ((${t.salaryPesewas} is not null and ${t.commissionBps} is null and ${t.locumLeave} is null)
          or (${t.salaryPesewas} is null and ${t.commissionBps} is not null and ${t.locumLeave} is not null and ${t.locumLeave} > 0))
      else ${t.locumLeave} is null and (${t.level} is null or
      (${t.level} = 'PROBATIONARY' and ${t.salaryPesewas} is not null and ${t.salaryFrequency} = 'MONTHLY' and ${t.commissionBps} is null)
      or (${t.level} in ('ENTRY','MIDDLE','BRANCH_MANAGER') and ${t.salaryPesewas} is null and ${t.commissionBps} is not null)) end`,
    ),
    check(
      "compensation_valid_terms",
      sql`(${t.salaryPesewas} is not null or ${t.commissionBps} is not null)
   and (${t.salaryPesewas} is null or ${t.salaryPesewas} between 1 and 9007199254740991)
   and (${t.reason} is null or length(btrim(${t.reason})) between 1 and 500)`,
    ),
    uniqueIndex("compensation_worker_effective_idx")
      .on(t.workerId, t.effectiveAt)
      .where(sql`${t.cancelledAt} is null`),
  ],
);

export const salaryShares = pgTable(
  "salary_shares",
  {
    agreementId: uuid("agreement_id")
      .notNull()
      .references(() => compensationAgreements.version),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    shareBps: integer("share_bps").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.agreementId, t.branchId] }),
    check("salary_share_valid", sql`${t.shareBps} between 0 and 10000`),
  ],
);

export const payrollOpeningBalances = pgTable(
  "payroll_opening_balances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workerId: uuid("worker_id")
      .notNull()
      .references(() => workerProfiles.userId),
    agreementId: uuid("agreement_id")
      .notNull()
      .references(() => compensationAgreements.version),
    kind: text("kind", {
      enum: ["SALARY", "COMMISSION", "PRIOR", "OVERPAYMENT", "ADVANCE"],
    }).notNull(),
    through: date("through").notNull(),
    amount: bigint("amount_pesewas", { mode: "number" }).notNull(),
    reason: text("reason").notNull(),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("payroll_opening_worker_kind_idx").on(t.workerId, t.kind),
    check(
      "payroll_opening_valid",
      sql`${t.kind} in ('SALARY','COMMISSION','PRIOR','OVERPAYMENT','ADVANCE')
      and ${t.amount} between 1 and 9007199254740991 and length(btrim(${t.reason})) between 1 and 500`,
    ),
  ],
);

// One calendar closure per worker and component, independent of approval.
export const payrollPeriods = pgTable(
  "payroll_periods",
  {
    workerId: uuid("worker_id")
      .notNull()
      .references(() => workerProfiles.userId),
    period: text("period").notNull(),
    start: date("start_date").notNull(),
    last: date("last_date").notNull(),
    payday: date("payday").notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workerId, t.period] }),
    check("payroll_period_dates", sql`${t.start} <= ${t.last} and ${t.last} <= ${t.payday}`),
  ],
);

export type PayrollStatement = {
  adjustments?: { approvalId: string; payday: string; amount: string }[];
  recoveryBps: number;
  earnings: {
    key: string;
    component: "Commission" | "Salary" | "Leave pay" | "Bonus";
    start: string;
    last: string;
    gross: string;
    opening: boolean;
    sources: { id: string; date: string; amount: string; agreement: string; label: string }[];
  }[];
  recoveries: {
    key: string;
    sourceId: string;
    chargeId: string;
    advanceId?: string;
    opening: boolean;
    amount: string;
    date: string;
    reason: string;
  }[];
};

export const payrollNotifications = pgTable(
  "payroll_notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => users.id),
    event: text("event").notNull(),
    message: text("message").notNull(),
    href: text("href").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("payroll_notification_event_idx").on(t.recipientId, t.event),
    index("payroll_notification_history_idx").on(t.recipientId, t.createdAt),
  ],
);

// Each revision is the full reviewed entitlement for a payday. Never sum revisions.
export const payrollApprovals = pgTable(
  "payroll_approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workerId: uuid("worker_id")
      .notNull()
      .references(() => workerProfiles.userId),
    payday: date("payday").notNull(),
    revision: integer("revision").notNull(),
    early: boolean("early").notNull(),
    gross: bigint("gross_pesewas", { mode: "bigint" }).notNull(),
    recovered: bigint("recovered_pesewas", { mode: "bigint" }).notNull(),
    statement: jsonb("statement").$type<PayrollStatement>().notNull(),
    identity: jsonb("identity").$type<{ name: string; staffId: string }>(),
    approvedBy: uuid("approved_by")
      .notNull()
      .references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("payroll_approval_revision_idx").on(t.workerId, t.payday, t.revision),
    check(
      "payroll_approval_valid",
      sql`${t.revision} > 0 and ${t.recovered} between 0 and ${t.gross}`,
    ),
  ],
);

export const payrollPayments = pgTable(
  "payroll_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workerId: uuid("worker_id")
      .notNull()
      .references(() => workerProfiles.userId),
    submissionId: uuid("submission_id").notNull(),
    requestVersion: text("request_version").notNull(),
    amount: bigint("amount_pesewas", { mode: "bigint" }).notNull(),
    method: text("method", { enum: ["CASH", "MOBILE_MONEY", "BANK_TRANSFER"] }).notNull(),
    date: date("payment_date").notNull(),
    reference: text("reference"),
    notes: text("notes"),
    replacesId: uuid("replaces_id").references((): AnyPgColumn => payrollPayments.id),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("payment_submission_worker_idx").on(t.submissionId, t.workerId),
    uniqueIndex("payment_replacement_idx").on(t.replacesId),
    check(
      "payment_valid",
      sql`${t.amount} > 0 and ${t.method} in ('CASH','MOBILE_MONEY','BANK_TRANSFER') and length(coalesce(${t.reference},'')) <= 150 and length(coalesce(${t.notes},'')) <= 500`,
    ),
  ],
);

export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payrollPayments.id),
    approvalId: uuid("approval_id")
      .notNull()
      .references(() => payrollApprovals.id),
    amount: bigint("amount_pesewas", { mode: "bigint" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.paymentId, t.approvalId] }),
    check("payment_allocation_positive", sql`${t.amount}>0`),
  ],
);

// Each payment retains the original entry, the staff response and the owner's decision.
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payrollPayments.id),
    kind: text("kind", {
      enum: ["RECEIVED", "DISPUTED", "CONFIRMED", "VOIDED", "REPLACED"],
    }).notNull(),
    reason: text("reason"),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("payment_event_kind_idx").on(t.paymentId, t.kind),
    uniqueIndex("payment_response_idx")
      .on(t.paymentId)
      .where(sql`${t.kind} in ('RECEIVED','DISPUTED')`),
    uniqueIndex("payment_reversal_idx")
      .on(t.paymentId)
      .where(sql`${t.kind} in ('VOIDED','REPLACED')`),
    check(
      "payment_event_valid",
      sql`${t.kind} in ('RECEIVED','DISPUTED','CONFIRMED','VOIDED','REPLACED') and (${t.kind}='RECEIVED' or length(btrim(coalesce(${t.reason},''))) between 1 and 500)`,
    ),
  ],
);

const payrollEntryColumns = () => ({
  id: uuid("id").primaryKey(),
  workerId: uuid("worker_id")
    .notNull()
    .references(() => workerProfiles.userId),
  date: date("entry_date").notNull(),
  amount: bigint("amount_pesewas", { mode: "number" }).notNull(),
  recordedBy: uuid("recorded_by")
    .notNull()
    .references(() => users.id),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
});

export const payrollBonuses = pgTable(
  "payroll_bonuses",
  {
    ...payrollEntryColumns(),
    reason: text("reason").notNull(),
  },
  (t) => [
    index("payroll_bonus_worker_date_idx").on(t.workerId, t.date),
    check(
      "payroll_bonus_valid",
      sql`${t.amount} between 1 and 9007199254740991 and length(btrim(${t.reason})) between 1 and 500`,
    ),
  ],
);

export const payrollAdvances = pgTable(
  "payroll_advances",
  {
    ...payrollEntryColumns(),
    start: date("repayment_start").notNull(),
    frequency: text("frequency", { enum: ["DAILY", "WEEKLY", "MONTHLY"] }).notNull(),
    plan: text("plan", { enum: ["FULL", "EQUAL", "CUSTOM"] }).notNull(),
    instalments: integer("instalments"),
    custom: bigint("custom_pesewas", { mode: "number" }),
  },
  (t) => [
    index("payroll_advance_worker_date_idx").on(t.workerId, t.date),
    check(
      "payroll_advance_valid",
      sql`${t.amount} between 1 and 9007199254740991 and ${t.start} >= ${t.date}
    and ${t.frequency} in ('DAILY','WEEKLY','MONTHLY') and (
      (${t.plan}='FULL' and ${t.instalments} is null and ${t.custom} is null)
      or (${t.plan}='EQUAL' and ${t.custom} is null and ${t.instalments} is not null and ${t.instalments} between 2 and ${t.amount})
      or (${t.plan}='CUSTOM' and ${t.instalments} is null and ${t.custom} is not null and ${t.custom} between 1 and ${t.amount}))`,
    ),
  ],
);

// Signed entries preserve the original source across voids and replacements.
export const payrollRecoveries = pgTable(
  "payroll_recoveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workerId: uuid("worker_id")
      .notNull()
      .references(() => workerProfiles.userId),
    period: text("period").notNull(),
    payday: date("payday").notNull(),
    sourceId: uuid("source_id").notNull(),
    deductionId: uuid("deduction_id").references(() => barberDeductions.id),
    openingId: uuid("opening_id").references(() => payrollOpeningBalances.id),
    advanceId: uuid("advance_id").references(() => payrollAdvances.id),
    amount: bigint("amount_pesewas", { mode: "bigint" }).notNull(),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("payroll_recovery_period_source_idx").on(t.workerId, t.period, t.sourceId),
    check(
      "payroll_recovery_valid",
      sql`${t.amount} <> 0 and length(btrim(${t.period})) > 0
      and num_nonnulls(${t.deductionId},${t.openingId},${t.advanceId}) = 1
      and (${t.deductionId} is not null or ${t.sourceId} = coalesce(${t.openingId},${t.advanceId}))`,
    ),
  ],
);
