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
const { attendanceRadiusMeters, getAttendancePage, submitAttendance, reviewAttendance } =
  await import("./src/server/services/attendance.ts");
const { clockIn, reviewCorrection } = await import("./src/app/(dashboard)/attendance/actions.ts");
const { ClockForm, verifyClockLocation } =
  await import("./src/app/(dashboard)/attendance/attendance-forms.tsx");
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
assert.equal(attendanceRadiusMeters, 10);
const clockMarkup = renderToStaticMarkup(createElement(ClockForm, { attendanceRadiusMeters }));
assert.doesNotMatch(clockMarkup, /metres|meters|distance/i);
const latitude = (metres) => ((metres / 6371000) * 180) / Math.PI;
async function simulatePhone(attempts) {
  const controller = new AbortController();
  const cleared = [];
  let watches = 0;
  let retries = 0;
  const phone = {
    watchPosition(success, failure, options) {
      assert.deepEqual(options, { enableHighAccuracy: true, maximumAge: 0 });
      const attempt = attempts[watches++];
      queueMicrotask(() => {
        if (attempt === "cancel") return controller.abort();
        if (attempt === "denied") return failure({ code: 1, PERMISSION_DENIED: 1 });
        for (const [offset, accuracy] of attempt) {
          success({ coords: { latitude: latitude(offset), longitude: 0, accuracy } });
        }
      });
      return watches;
    },
    clearWatch(id) {
      cleared.push(id);
    },
  };
  const result = await verifyClockLocation(
    phone,
    attendanceRadiusMeters,
    controller.signal,
    () => retries++,
  );
  assert.equal(watches, attempts.length);
  assert.equal(retries, attempts.length - 1);
  assert.deepEqual(
    cleared,
    attempts.map((_, index) => index + 1),
  );
  return result;
}
const time = (v) => setSystemTime(new Date("2026-12-" + v + ":00Z"));
const assertError = async (p, pattern) => assert.match((await p).error, pattern);
const review = (id, decision) => {
  const data = new FormData();
  data.set("decision", decision);
  return reviewCorrection(id, {}, data);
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
    "time_off_requests",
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
  await assertError(clockIn(NaN, 0), /location/);
  const outside = await clockIn(latitude(-10.01), 0);
  assert.equal(outside.retryLocation, true);
  assert.equal(outside.error, "Please move closer to the shop and try again.");
  assert.deepEqual(await clockIn(latitude(-500), 0), outside);
  assert.deepEqual(await simulatePhone(["cancel"]), {});
  await assertError(simulatePhone(["denied"]), /Allow location/);
  const far = [
    [-12, 4],
    [-11, 3],
  ];
  assert.deepEqual(await simulatePhone([far, far]), outside);
  assert.deepEqual(await simulatePhone([far, "cancel"]), {});
  assert.equal((await query("select id from attendance")).length, 0);
  // Ignore an isolated high-precision outlier. The fresh readings agree at the boundary.
  const near = [
    [-25, 1],
    [10, 8],
    [11, 9],
  ];
  assert.ok((await simulatePhone([far, near])).success);
  assert.equal((await query("select id from attendance")).length, 1);
  await assertError(simulatePhone([near]), /already exists/);
  console.log("Private clock-in feedback, fresh retry, stable readings and cleanup passed");
  const first = (await getAttendancePage()).own[0];
  assert.equal(first.branch, "Home");
  assert.equal(first.deduction, null);
  assert.equal((await entry(first.id)).departed_at.toISOString(), "2026-12-17T00:00:00.000Z");
  time("16T23:59");
  await assertError(clockIn(0, 0), /already exists/);
  time("17T00:00");
  const next = await getAttendancePage();
  assert.equal(next.today, "2026-12-17");
  assert.equal(
    next.own.some((r) => r.day === next.today),
    false,
  );
  // A stationary phone may return just one reading with low reported precision.
  assert.ok((await simulatePhone([[[55, 15]]])).success);
  assert.equal((await getAttendancePage()).own[0].branch, "Other");
  account = { id: owner, role: "SUPER_ADMIN" };
  await assertError(clockIn(0, 0), /Only staff/);
  console.log(
    "Location boundary, duplicate protection, midnight and next-day branch change passed",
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
  assert.equal((await entry(second.id)).departed_at, null);
  await assertError(review(second.id, "APPROVED"), /Another reviewer/);
  time("18T10:00");
  account = { id: other, role: "MANAGER" };
  selected = { id: b };
  assert.equal((await getAttendancePage()).rows.length, 0);
  await assertError(review(second.id, "APPROVED"), /cannot review/);
  account = { id: owner, role: "SUPER_ADMIN" };
  selected = undefined;
  assert.equal((await getAttendancePage()).rows[0].id, second.id);
  assert.ok(!(await review(second.id, "APPROVED")).error);
  await assertError(review(second.id, "APPROVED"), /unavailable/);
  const done = await entry(second.id);
  assert.equal(done.departed_at.toISOString(), "2026-12-18T00:00:00.000Z");
  assert.equal(done.status, "APPROVED");
  assert.equal(done.reviewed_by, owner);
  console.log(
    "Prior-day correction, assigned review, self-review prevention and stale review passed",
  );
  account = { id: staff, role: "BARBER" };
  assert.ok((await clockIn(0, 0)).success);
  const third = (await getAttendancePage()).own[0];
  assert.equal(third.deduction.minutesLate, 120);
  assert.equal(third.deduction.amountPesewas, 6000);
  account = { id: manager, role: "MANAGER" };
  selected = { id: a };
  assert.equal((await getAttendancePage()).rows.find((r) => r.id === third.id).deduction, null);
  const logs = await query("select * from audit_logs");
  assert.equal(logs.filter((r) => r.action === "ATTENDANCE_CLOCKED_IN").length, 3);
  assert.equal(logs.filter((r) => r.action === "ATTENDANCE_CORRECTION_REVIEWED").length, 1);
  assert.doesNotMatch(JSON.stringify(logs), /latitude|longitude|Forgot/);
  console.log("Review, audit and privacy checks passed");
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
