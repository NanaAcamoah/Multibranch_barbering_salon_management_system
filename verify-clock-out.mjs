import { mock, setSystemTime } from "bun:test";
import assert from "node:assert/strict";
import { Client } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
const connectionString = process.env.DATABASE_URL_UNPOOLED;
assert.equal(process.env.NODE_ENV, "development");
assert.ok(connectionString && !new URL(connectionString).hostname.includes("-pooler."));
const client = new Client({ connectionString });
// Fail closed if the service ever bypasses the temporary-table client.
delete process.env.DATABASE_URL;
delete process.env.PUSHER_APP_ID;
const query = async (sql, values = []) => (await client.query(sql, values)).rows;
const db = drizzle(client);
const uuid = () => crypto.randomUUID();
const staff = uuid(),
  manager = uuid(),
  other = uuid(),
  owner = uuid(),
  a = uuid(),
  b = uuid();
let account = { id: staff, role: "BARBER" },
  selected;
mock.module("server-only", () => ({}));
mock.module("@/db", () => ({ db }));
mock.module("@/server/auth/require-active-user", () => ({
  requireActiveUser: async () => account,
}));
mock.module("@/server/services/branches", () => ({ getBranchContext: async () => ({ selected }) }));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const { getAttendancePage, submitAttendance, reviewAttendance } =
  await import("./src/server/services/attendance.ts");
const { clockIn, clockOut, requestDepartureCorrection, reviewCorrection } =
  await import("./src/app/(dashboard)/attendance/actions.ts");
const latitude = (metres) => ((metres / 6371000) * 180) / Math.PI;
const time = (v) => setSystemTime(new Date("2026-12-" + v + ":00Z"));
const assertError = async (p, pattern) => assert.match((await p).error, pattern);
const request = (id, t, reason = "Forgot") => {
  const data = new FormData();
  data.set("time", t);
  data.set("reason", reason);
  return requestDepartureCorrection(id, {}, data);
};
const review = (id, rid, decision) => {
  const data = new FormData();
  data.set("decision", decision);
  return reviewCorrection(id, rid, {}, data);
};
const entry = async (id) => (await query("select * from attendance where id=$1", [id]))[0];
await client.connect();
try {
  await query("set search_path to pg_temp, pg_catalog");
  for (const name of [
    "users",
    "barber_profiles",
    "barber_deductions",
    "payroll_notifications",
    "attendance",
    "audit_logs",
    "branch_memberships",
    "branches",
    "worker_profiles",
  ])
    await query(
      "create temporary table " +
        name +
        " (like public." +
        name +
        " including defaults including identity including constraints including indexes)",
    );
  await query(
    "insert into branches (id, name, code, location, contact_number, attendance_latitude, attendance_longitude) values ($1,'Home','HOME','Test','123',0,0),($2,'Other','OTHER','Test','123',$3,0)",
    [a, b, latitude(47)],
  );
  await query(
    "insert into branch_memberships (user_id,branch_id,started_at,started_by) values ($1,$2,'2026-01-01',$3),($4,$5,'2026-01-01',$3)",
    [manager, a, owner, other, b],
  );
  await query(
    "insert into worker_profiles (user_id,worker_initials,worker_number,full_name,phone_number,enrolled_by) values ($1,'TS',45,'Test Staff','0241234567',$3), ($2,'TM',45,'Test Manager','0241234568',$3)",
    [staff, manager, owner],
  );
  await query(
    "insert into users (id,role,status) values ($1,'BARBER','ACTIVE'),($2,'MANAGER','ACTIVE')",
    [staff, manager],
  );
  await query("insert into barber_profiles (user_id) values ($1)", [staff]);
  await query(
    "alter table barber_deductions add foreign key (barber_id) references worker_profiles(user_id), add foreign key (attendance_id) references attendance(id)",
  );
  console.log("Temporary tables ready");
  time("16T08:00");
  await assertError(clockOut(uuid(), 0, 0), /confirmed clock-in/);
  await assertError(clockIn(latitude(-5.01), 0), /just over 5/);
  assert.ok((await clockIn(latitude(5), 0)).success);
  const first = (await getAttendancePage()).own[0];
  assert.equal(first.branch, "Home");
  assert.equal(first.deduction, null);
  assert.equal(first.departedAt, null);
  time("16T18:30");
  selected = { id: b };
  await assertError(clockOut(first.id, latitude(47), 0), /about 47 metres from Home/);
  await assertError(clockOut(first.id, latitude(5.01), 0), /just over 5/);
  await assertError(clockOut(first.id, NaN, 0), /location/);
  await assertError(request(first.id, "07:59"), /departure time/);
  await assertError(request(first.id, "24:00"), /departure time/);
  await assertError(request(first.id, "19:00"), /departure time/);
  await assertError(request(first.id, "12:00", "  "), /reason/);
  await assertError(request(first.id, "12:00", "a".repeat(501)), /reason/);
  account = { id: other, role: "CASHIER" };
  await assertError(clockOut(first.id, 0, 0), /confirmed clock-in/);
  await assertError(request(first.id, "17:00"), /confirmed clock-in/);
  account = { id: owner, role: "SUPER_ADMIN" };
  await assertError(clockOut(first.id, 0, 0), /cannot clock out/);
  account = { id: staff, role: "BARBER" };
  await query("update branches set status='INACTIVE' where id=$1", [a]);
  await assertError(clockOut(first.id, 0, 0), /unavailable/);
  await query("update branches set status='ACTIVE' where id=$1", [a]);
  assert.equal((await entry(first.id)).departed_at, null);
  assert.ok((await clockOut(first.id, latitude(5), 0)).success);
  await assertError(clockOut(first.id, 0, 0), /already clocked out/);
  await assertError(request(first.id, "17:00"), /already clocked out/);
  await assertError(clockIn(0, 0), /already exists/);
  const closed = (await getAttendancePage()).own[0];
  assert.equal((closed.departedAt - closed.arrivedAt) / 60000, 630);
  console.log(
    "Live same-branch check, 5m boundary, authorization, duplicate protection and duration passed",
  );
  time("17T08:00");
  account = { id: manager, role: "MANAGER" };
  selected = { id: a };
  assert.equal(
    await submitAttendance({
      kind: "request",
      branchId: a,
      arrivedAt: "2026-12-17T07:00",
      reason: "Forgot",
    }),
    undefined,
  );
  const second = (await getAttendancePage()).own[0];
  await assertError(clockOut(second.id, 0, 0), /confirmed clock-in/);
  account = { id: owner, role: "SUPER_ADMIN" };
  assert.equal(await reviewAttendance(second.id, "APPROVED"), undefined);
  time("18T10:00");
  account = { id: manager, role: "MANAGER" };
  await assertError(clockOut(second.id, 0, 0), /missed clock-out/);
  assert.ok((await request(second.id, "18:00")).success);
  const rid = (await entry(second.id)).departure_request_id;
  await assertError(request(second.id, "18:00"), /awaiting review/);
  await assertError(review(second.id, rid, "APPROVED"), /Another reviewer/);
  account = { id: other, role: "MANAGER" };
  selected = { id: b };
  assert.equal((await getAttendancePage()).rows.length, 0);
  await assertError(review(second.id, rid, "APPROVED"), /cannot review/);
  account = { id: owner, role: "SUPER_ADMIN" };
  selected = undefined;
  assert.equal((await getAttendancePage()).rows[0].departureRequestId, rid);
  assert.ok(!(await review(second.id, rid, "REJECTED")).error);
  assert.equal((await entry(second.id)).departed_at, null);
  account = { id: manager, role: "MANAGER" };
  selected = { id: a };
  assert.ok((await request(second.id, "18:15")).success);
  const rid2 = (await entry(second.id)).departure_request_id;
  account = { id: owner, role: "SUPER_ADMIN" };
  await assertError(review(second.id, rid, "APPROVED"), /unavailable/);
  assert.ok(!(await review(second.id, rid2, "APPROVED")).error);
  await assertError(review(second.id, rid2, "APPROVED"), /unavailable/);
  const done = await entry(second.id);
  assert.equal(done.departed_at.toISOString(), "2026-12-17T18:15:00.000Z");
  assert.equal(done.status, "APPROVED");
  assert.equal(done.departure_reviewed_by, owner);
  console.log(
    "Prior-day corrections, assigned review, self-review prevention, rejection, resubmission and stale review passed",
  );
  account = { id: staff, role: "BARBER" };
  assert.ok((await clockIn(0, 0)).success);
  const third = (await getAttendancePage()).own[0];
  assert.equal(third.deduction.minutesLate, 120);
  assert.equal(third.deduction.amountPesewas, 6000);
  time("18T17:00");
  assert.ok((await request(third.id, "16:15")).success);
  await assertError(clockOut(third.id, 0, 0), /awaiting review/);
  account = { id: manager, role: "MANAGER" };
  const pending = (await getAttendancePage()).rows.find((r) => r.id === third.id);
  assert.equal(pending.departureReason, "Forgot");
  assert.equal(pending.deduction, null);
  assert.ok(!(await review(third.id, pending.departureRequestId, "APPROVED")).error);
  assert.equal((await entry(third.id)).departed_at.toISOString(), "2026-12-18T16:15:00.000Z");
  const logs = await query("select * from audit_logs");
  assert.equal(logs.filter((r) => r.action === "ATTENDANCE_CLOCKED_OUT").length, 1);
  assert.equal(logs.filter((r) => r.action === "ATTENDANCE_CLOCK_OUT_REVIEWED").length, 3);
  assert.doesNotMatch(JSON.stringify(logs), /latitude|longitude|Forgot/);
  console.log("Manager approval, pending lock, audit and privacy checks passed");
  assert.equal((await query("select id from barber_deductions")).length, 1);
  account = { id: staff, role: "BARBER" };
  time("19T07:59");
  assert.ok((await clockIn(0, 0)).success);
  setSystemTime(new Date("2026-12-20T08:00:59.999Z"));
  assert.ok((await clockIn(0, 0)).success);
  assert.equal((await query("select id from barber_deductions")).length, 1);
  time("21T08:01");
  assert.ok((await clockIn(0, 0)).success);
  await assertError(clockIn(0, 0), /already exists/);
  const oneMinute = (await getAttendancePage()).own[0];
  assert.equal(oneMinute.deduction.minutesLate, 1);
  assert.equal(oneMinute.deduction.amountPesewas, 50);
  assert.equal(oneMinute.deduction.startTime.toISOString(), "2026-12-21T08:00:00.000Z");
  time("23T16:00");
  await query(
    "insert into branch_memberships (user_id,branch_id,started_at,started_by) values ($1,$2,'2026-01-01',$3)",
    [staff, a, owner],
  );
  const missed = async () => {
    account = { id: staff, role: "BARBER" };
    assert.equal(
      await submitAttendance({
        kind: "request",
        branchId: a,
        arrivedAt: "2026-12-22T08:10",
        reason: "Forgot",
      }),
      undefined,
    );
    const pending = (await getAttendancePage()).own.find((row) => row.status === "PENDING");
    assert.equal(pending.deduction, null);
    account = { id: manager, role: "MANAGER" };
    return pending.id;
  };
  const rejectedId = await missed();
  assert.equal(await reviewAttendance(rejectedId, "REJECTED"), undefined);
  const approvedId = await missed();
  assert.equal((await query("select id from barber_deductions")).length, 2);
  assert.equal(await reviewAttendance(approvedId, "APPROVED"), undefined);
  assert.match(await reviewAttendance(approvedId, "APPROVED"), /already/);
  assert.equal(
    (await getAttendancePage("2026-12-22")).rows.find((row) => row.id === approvedId).deduction,
    null,
  );
  account = { id: owner, role: "SUPER_ADMIN" };
  const approved = (await getAttendancePage("2026-12-22")).rows.find(
    (row) => row.id === approvedId,
  );
  assert.equal(approved.deduction.amountPesewas, 500);
  assert.equal(approved.deduction.minutesLate, 10);
  const changes = await query(
    "select actor_id,new_values from audit_logs where action='AUTOMATIC_LATENESS_DEDUCTION'",
  );
  assert.equal(changes.length, 3);
  assert.ok(
    changes.some(
      (row) =>
        row.actor_id === manager &&
        row.new_values.attendanceId === approvedId &&
        row.new_values.effectiveDate === "2026-12-22",
    ),
  );
  account = { id: staff, role: "BARBER" };
  await query(
    "alter table audit_logs add constraint block_lateness check (action <> 'AUTOMATIC_LATENESS_DEDUCTION') not valid",
  );
  await assertError(clockIn(0, 0), /Could not save/);
  assert.equal((await query("select id from attendance where day='2026-12-23'")).length, 0);
  assert.equal((await query("select id from barber_deductions")).length, 3);
  console.log(
    "Lateness boundaries, reviewer privacy, confirmed arrivals, retries and rollback passed",
  );
  await query("alter table audit_logs drop constraint block_lateness");
  const cashier = uuid();
  await query("insert into users (id,role,status) values ($1,'CASHIER','ACTIVE')", [cashier]);
  await query(
    "insert into worker_profiles (user_id,worker_initials,worker_number,full_name,phone_number,enrolled_by) values ($1,'TC',89,'Test Cashier','0241234569',$2)",
    [cashier, owner],
  );
  time("24T08:02");
  account = { id: cashier, role: "CASHIER" };
  assert.ok((await clockIn(0, 0)).success);
  const cashierHistory = await getAttendancePage();
  assert.equal(cashierHistory.own[0].deduction.amountPesewas, 100);
  assert.deepEqual(cashierHistory.rows, []);
  account = { id: manager, role: "MANAGER" };
  assert.equal(
    await submitAttendance({
      kind: "request",
      branchId: a,
      arrivedAt: "2026-12-24T08:01",
      reason: "Forgot",
    }),
    undefined,
  );
  const requestId = (await getAttendancePage()).own[0].id;
  assert.match(await reviewAttendance(requestId, "APPROVED"), /Another reviewer/);
  account = { id: owner, role: "SUPER_ADMIN" };
  assert.equal(await reviewAttendance(requestId, "APPROVED"), undefined);
  assert.equal((await getAttendancePage()).rows.filter((row) => row.deduction).length, 2);
  account = { id: manager, role: "MANAGER" };
  const managerHistory = await getAttendancePage();
  assert.equal(managerHistory.own[0].deduction.amountPesewas, 50);
  assert.equal(managerHistory.rows.find((row) => row.userId === cashier).deduction, null);
  console.log("Cashier check-in, manager missed arrival and private staff deductions passed");
} finally {
  setSystemTime();
  await client.end();
}
