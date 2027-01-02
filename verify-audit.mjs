import assert from "node:assert/strict";
import { mock } from "bun:test";
import { Client } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { renderToStaticMarkup } from "react-dom/server";

// Exercise the real account guards. Never call Clerk, Pusher or a running app.
let identity = null;
let clerkFailure = false;
let account;
const database = process.argv.includes("--database");
const connectionString = process.env.DATABASE_URL_UNPOOLED;
delete process.env.DATABASE_URL;
if (database) {
  assert.equal(process.env.NODE_ENV, "development");
  assert.ok(connectionString && !new URL(connectionString).hostname.includes("-pooler."));
}
const client = database ? new Client({ connectionString }) : null;
const lookup = {
  select: () => lookup,
  from: () => lookup,
  leftJoin: () => lookup,
  where: () => lookup,
  limit: () => (account ? [account] : []),
};
const db = database ? drizzle(client) : lookup;
const id = () => crypto.randomUUID();
const owner = id(),
  worker = id(),
  home = id(),
  other = id();
mock.module("server-only", () => ({}));
mock.module("@/db", () => ({ db }));
mock.module("next/navigation", () => ({
  redirect(path) {
    throw Error("redirect " + path);
  },
}));
mock.module("next/cache", () => ({ revalidatePath() {} }));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: home }) }) }));
mock.module("@/server/services/realtime", () => ({ notifyChange() {} }));
mock.module("@/server/services/worker-pictures", () => ({
  getWorkerPictureUrl() {},
  deleteWorkerPicture() {},
  uploadWorkerPicture() {
    assert.fail();
  },
}));
mock.module("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: identity }),
  clerkClient: async () => ({
    users: {
      getUserList: async () => ({ data: [] }),
      createUser: async () => ({ id: "clerk-worker" }),
      updateUser: async () => {
        if (clerkFailure) throw Error("Simulated provider error");
      },
    },
  }),
}));

const { requireActiveUser } = await import("./src/server/auth/require-active-user.ts");
const { listAuditLogs } = await import("./src/server/services/audit-logs.ts");
const { default: Page } = await import("./src/app/(dashboard)/audit-logs/page.tsx");
const { saveWorker, generateWorkerAccessCode } =
  await import("./src/app/(dashboard)/workers/actions.ts");
const { saveBranchDetails } = await import("./src/app/(dashboard)/branches/actions.ts");
const { saveDeduction } = await import("./src/app/(dashboard)/deductions/actions.ts");
const { savePayroll } = await import("./src/app/(dashboard)/payroll/actions.ts");
const { GET: download } = await import("./src/app/(dashboard)/payroll/export/route.ts");
const { saveCatalogueItem } = await import("./src/app/(dashboard)/services/actions.ts");
const { getWorkforceSummary } = await import("./src/server/services/reports.ts");
const history = (filters = {}) => {
  const section = Page({ searchParams: Promise.resolve(filters) }).props.children[1].props.children;
  return section.type(section.props);
};
await assert.rejects(history(), /^Error: redirect \/$/);
if (!database) {
  identity = "fixture";
  for (const status of ["PENDING", "REJECTED", "INACTIVE", "SUSPENDED"]) {
    account = { id: owner, role: "SUPER_ADMIN", status };
    await assert.rejects(history(), /redirect \/pending-approval/);
  }
  for (const role of ["CASHIER", "MANAGER", "BARBER"]) {
    account = { id: worker, role, status: "ACTIVE" };
    for (const request of [
      () => history({ role: "SUPER_ADMIN", branch: home }),
      () => getWorkforceSummary({}),
      () => generateWorkerAccessCode(worker),
      () => saveWorker(worker, "enroll", new FormData()),
      () => saveBranchDetails(null, {}, new FormData()),
      () => saveCatalogueItem("service", id(), null, new FormData()),
      () => saveDeduction("create", new FormData()),
      () => savePayroll("defaults", new FormData()),
      () => download(new Request("https://example.test/payroll/export?month=2027-01&type=xlsx")),
    ])
      await assert.rejects(request(), /redirect \/dashboard/);
  }
  console.log(
    "Signed-out, inactive and non-owner access to history, reports and owner actions denied.",
  );
} else {
  const schema = "audit_test_" + id().replaceAll("-", "");
  const second = new Client({ connectionString });
  const query = async (text, params = []) => (await client.query(text, params)).rows;
  let created = false;
  await client.connect();
  try {
    await query("create schema " + schema);
    created = true;
    await second.connect();
    for (const connection of [client, second]) {
      await connection.query("set search_path to " + schema + ", pg_catalog");
    }
    for (const table of [
      "audit_logs",
      "users",
      "worker_profiles",
      "barber_profiles",
      "branches",
      "branch_memberships",
      "service_categories",
      "services",
      "service_branch_settings",
      "attendance",
      "time_off_requests",
      "haircut_transactions",
      "haircut_transaction_items",
    ])
      await query(
        "create unlogged table " +
          table +
          " (like public." +
          table +
          " including defaults including identity including constraints including indexes)",
      );
    await query(
      "insert into users(id,role,status,clerk_user_id) values ($1,'SUPER_ADMIN','ACTIVE','clerk-owner'), ($2,'BARBER','PENDING',null)",
      [owner, worker],
    );
    await query(
      "insert into branches(id,name,code,location,contact_number) values ($1,'Home','HOME','Test','123'),($2,'Other','OTHER','Test','123')",
      [home, other],
    );
    await query(
      "insert into worker_profiles(user_id,worker_initials,worker_number,full_name,phone_number,enrolled_by) values ($1,'TS',45,'Test Staff','0241234567',$2)",
      [worker, owner],
    );
    await query("insert into barber_profiles(user_id) values ($1)", [worker]);
    await query(
      "insert into branch_memberships(user_id,branch_id,started_at,started_by) values ($1,$2,now()-interval '1 day',$3)",
      [worker, home, owner],
    );
    identity = "clerk-owner";
    assert.equal((await listAuditLogs()).rows.length, 0);
    const { redeemWorkerAccessCode } = await import("./src/server/services/worker-access.ts");
    const issue = async () => (await generateWorkerAccessCode(worker)).code.replaceAll("-", "");
    const redeem = (code) => redeemWorkerAccessCode("EHS-TS-45", code, "fixture-password");
    const activation = await issue();
    assert.equal(await redeem(activation), true);
    assert.equal(await redeem(activation), false);
    const reset = await issue();
    clerkFailure = true;
    await assert.rejects(redeem(reset), /Simulated/);
    assert.equal((await listAuditLogs({ action: "WORKER_PASSWORD_RESET" })).rows.length, 0);
    clerkFailure = false;
    assert.equal(await redeem(reset), true);
    const audit = await query("select * from audit_logs");
    assert.equal(audit.length, 4);
    for (const secret of [activation, reset, "fixture-password", "accessCodeHash"])
      assert.ok(!JSON.stringify(audit).includes(secret));
    identity = "clerk-worker";
    assert.equal((await requireActiveUser()).role, "BARBER");
    await assert.rejects(history(), /redirect \/dashboard/);
    await query("update users set status='SUSPENDED' where id=$1", [worker]);
    await assert.rejects(requireActiveUser(), /redirect \/pending-approval/);
    await query("update users set status='ACTIVE' where id=$1", [worker]);
    identity = "clerk-owner";
    const { submitSale } = await import("./src/app/(dashboard)/pos/actions.ts");
    const { voidSale } = await import("./src/server/services/transactions.ts");
    const { updateWorkerBranches } = await import("./src/server/services/workers.ts");
    const [{ id: category }] = await query(
      "insert into service_categories(name) values ('Test') returning id",
    );
    const [{ id: serviceId }] = await query(
      "insert into services(category_id,name,price_pesewas) values ($1,'Cut',1200) returning id",
      [category],
    );
    const sale = {
      branchId: home,
      barberId: worker,
      submissionId: id(),
      paymentMethod: "CASH",
      totalPesewas: 1200,
      items: [{ serviceId, serviceName: "Cut", pricePesewas: 1200, quantity: 1 }],
    };
    const otherDb = drizzle(second);
    async function race(left, right) {
      const original = db.transaction.bind(db);
      let calls = 0;
      db.transaction = (...args) =>
        calls++ === 0 ? original(...args) : otherDb.transaction(...args);
      try {
        const results = await Promise.all([left(), right()]);
        assert.equal(calls, 2);
        return results;
      } finally {
        db.transaction = original;
      }
    }
    const [first, retry] = await race(
      () => submitSale(sale),
      () => submitSale(sale),
    );
    assert.ok(first.reference, first.error);
    assert.deepEqual(first, retry);
    const sales = await listAuditLogs({ search: first.reference, branch: home });
    assert.equal(sales.rows.length, 1);
    const saleId = sales.rows[0].entityId;
    const voided = await race(
      () => voidSale(saleId, "Duplicate"),
      () => voidSale(saleId, "Duplicate"),
    );
    assert.equal(voided.filter((r) => r.id).length, 1);
    assert.equal((await listAuditLogs({ search: saleId })).rows.length, 2);
    const assignments = await race(
      () => updateWorkerBranches(worker, [home], [other]),
      () => updateWorkerBranches(worker, [home], [home, other]),
    );
    assert.deepEqual(assignments.sort(), ["assignments-changed", "saved"]);
    assert.equal(
      (await listAuditLogs({ action: "WORKER_BRANCH_ASSIGNMENTS_UPDATED" })).rows.length,
      1,
    );
    assert.equal((await listAuditLogs({ search: "EHS-TS-45", branch: "none" })).rows.length, 5);
    await query(
      `insert into audit_logs(actor_id,branch_id,action,entity_type,entity_id,new_values,created_at)
      select $1,$2,'EXPENSE_CREATED','EXPENSE',gen_random_uuid(),
      '{"title":"Shop supplies","amountPesewas":1250,"notes":"private-note","bankDetailsEncrypted":"bank-secret","phoneNumber":"123-private","accessCodeHash":"private-hash"}',
      '2026-01-31T23:59:59Z' from generate_series(1,21)`,
      [owner, other],
    );
    const filters = {
      from: "2026-01-31",
      to: "2026-01-31",
      action: "EXPENSE_CREATED",
      branch: other,
      sort: "oldest",
    };
    const a = await listAuditLogs(filters);
    const b = await listAuditLogs({ ...filters, page: "2" });
    assert.equal(a.rows.length, 20);
    assert.equal(b.rows.length, 1);
    assert.equal(new Set([...a.rows, ...b.rows].map((r) => r.id)).size, 21);
    assert.equal((await listAuditLogs({ ...filters, branch: home })).rows.length, 0);
    assert.equal((await listAuditLogs({ ...filters, search: "%" })).rows.length, 0);
    assert.equal((await listAuditLogs({ ...filters, from: "2026-02-01" })).invalidDates, true);
    const markup = renderToStaticMarkup(await history(filters));
    assert.match(markup, /Shop supplies/);
    assert.match(markup, /12\.50/);
    assert.match(markup, /page=2/);
    assert.doesNotMatch(
      markup + JSON.stringify(a),
      /private-note|bank-secret|123-private|private-hash/,
    );
    console.log(
      "Activation, resets, audit privacy, filtering, paging and two-connection sales, voids and assignments passed.",
    );
  } finally {
    try {
      await second.end();
      if (created && /^audit_test_[a-f0-9]{32}$/.test(schema))
        await query("drop schema " + schema + " cascade");
    } finally {
      await client.end();
    }
  }
}
