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
    "insert into worker_profiles (user_id,worker_initials,full_name,phone_number,enrolled_by) values ($1,'TS','Test Staff','0241234567',$3), ($2,'TM','Test Manager','0241234568',$3)",
    [staff, manager, owner],
  );
  console.log("Temporary tables ready");
  time("16T08:00");
  await assertError(clockOut(uuid(), 0, 0), /confirmed clock-in/);
  await assertError(clockIn(latitude(-5.01), 0), /just over 5/);
  assert.ok((await clockIn(latitude(5), 0)).success);
  const first = (await getAttendancePage()).own[0];
  assert.equal(first.branch, "Home");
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
  time("18T17:00");
  assert.ok((await request(third.id, "16:15")).success);
  await assertError(clockOut(third.id, 0, 0), /awaiting review/);
  account = { id: manager, role: "MANAGER" };
  const pending = (await getAttendancePage()).rows.find((r) => r.id === third.id);
  assert.equal(pending.departureReason, "Forgot");
  assert.ok(!(await review(third.id, pending.departureRequestId, "APPROVED")).error);
  assert.equal((await entry(third.id)).departed_at.toISOString(), "2026-12-18T16:15:00.000Z");
  const logs = await query("select * from audit_logs");
  assert.equal(logs.filter((r) => r.action === "ATTENDANCE_CLOCKED_OUT").length, 1);
  assert.equal(logs.filter((r) => r.action === "ATTENDANCE_CLOCK_OUT_REVIEWED").length, 3);
  assert.doesNotMatch(JSON.stringify(logs), /latitude|longitude|Forgot/);
  console.log("Manager approval, pending lock, audit and privacy checks passed");
} finally {
  setSystemTime();
  await client.end();
}
