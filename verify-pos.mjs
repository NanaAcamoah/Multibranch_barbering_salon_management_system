import { mock, setSystemTime } from "bun:test";
import assert from "node:assert/strict";
import { Client } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";

const connectionString = process.env.DATABASE_URL_UNPOOLED;
assert.equal(process.env.NODE_ENV, "development");
assert.ok(connectionString && !new URL(connectionString).hostname.includes("-pooler."));
const client = new Client({ connectionString });
delete process.env.DATABASE_URL;
const query = async (sql, values = []) => (await client.query(sql, values)).rows;
const db = drizzle(client);
const owner = { id: crypto.randomUUID(), role: "SUPER_ADMIN" };
const home = crypto.randomUUID();
const other = crypto.randomUUID();
let account = owner;
let selected = home;
mock.module("server-only", () => ({}));
mock.module("@/db", () => ({ db }));
mock.module("@/server/services/worker-access", () => ({
  issueWorkerAccessCode: async () => assert.fail("No Clerk access during POS checks"),
}));
mock.module("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: selected }) }),
}));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("next/navigation", () => ({
  redirect: (path) => {
    throw new Error("redirect " + path);
  },
}));
mock.module("@/server/auth/require-active-user", () => ({
  requireActiveUser: async () => account,
  requireSuperAdmin: async () => {
    if (account.role !== "SUPER_ADMIN") throw new Error("Owner required");
    return account;
  },
}));
const photos = new Set();
mock.module("uploadthing/server", () => ({
  UTApi: class {
    async uploadFiles(file, options) {
      assert.equal(options.acl, "public-read");
      assert.equal(file.type, "image/png");
      const key = crypto.randomUUID();
      photos.add(key);
      return { data: { key } };
    }
    async generateSignedURL(key) {
      return { ufsUrl: "https://example.test/" + key };
    }
    async deleteFiles(key) {
      return { success: photos.delete(key) };
    }
  },
}));

const { saveCatalogueItem } = await import("./src/app/(dashboard)/services/actions.ts");
const { getBranchCatalogue, getCatalogue } = await import("./src/server/services/catalogue.ts");
const { saveWorker } = await import("./src/app/(dashboard)/workers/actions.ts");
const { getWorker } = await import("./src/server/services/workers.ts");
const { getBarberProfiles } = await import("./src/server/services/barbers.ts");
const { listAvailableBarbers, recordSale } = await import("./src/server/services/pos.ts");
const { submitSale } = await import("./src/app/(dashboard)/pos/actions.ts");
const { submitAttendance, submitDeparture, reviewAttendance } =
  await import("./src/server/services/attendance.ts");
const ids = (rows) => rows.map(({ id }) => id).sort();
const available = async () => ids(await listAvailableBarbers(home));
const clockIn = () => submitAttendance({ kind: "clock-in", latitude: 0, longitude: 0 });
const arrivalId = async (id) =>
  (await query("select id from attendance where user_id=$1", [id]))[0].id;

async function save(worker, mode, optIn = false, branch = home) {
  const data = new FormData();
  data.set("role", worker.role);
  data.set("fullName", "Test " + worker.role);
  data.set("phoneNumber", "0241234567");
  data.set("employmentStartDate", "2026-12-01");
  if (optIn) data.set("managerBarber", "on");
  data.set("branchIds", branch);
  await assert.rejects(saveWorker(worker.id, mode, data), {
    message: "redirect /workers/" + worker.id + (mode === "enroll" ? "?enrolled=1" : ""),
  });
}
async function enroll(role, optIn, branch) {
  const worker = { id: crypto.randomUUID(), role };
  await save(worker, "enroll", optIn, branch);
  await query("update users set status='ACTIVE' where id=$1", [worker.id]);
  return worker;
}

async function verifyCatalogue(manager, cashier, barber) {
  const categoryId = crypto.randomUUID();
  const serviceId = crypto.randomUUID();
  const category = new FormData();
  category.set("name", "Hair");
  category.set("active", "on");
  const service = new FormData();
  service.set("name", "Fade");
  service.set("active", "on");
  service.set("categoryId", categoryId);
  service.set("price", "30.05");
  for (const id of [home, other]) {
    service.append("branchIds", id);
    service.set("available-" + id, "on");
  }
  const saveItem = (version = null) => saveCatalogueItem("service", serviceId, version, service);
  const saveGroup = (version = null) =>
    saveCatalogueItem("category", categoryId, version, category);
  const saved = (action, kind = "service") =>
    assert.rejects(action, { message: "redirect /services?saved=" + kind });
  const version = async () => (await getCatalogue()).services[0].updatedAt.toISOString();
  const categoryVersion = async () => (await getCatalogue()).categories[0].updatedAt.toISOString();
  const price = async () => (await getBranchCatalogue(selected)).map((item) => item.pricePesewas);
  const png = new File([Buffer.from("89504e470d0a1a0a", "hex")], "test.png", { type: "image/png" });
  service.set("picture", png);
  for (const worker of [manager, cashier, barber]) {
    account = worker;
    await assert.rejects(getCatalogue(), /Owner required/);
    await assert.rejects(saveGroup(), /Owner required/);
    await assert.rejects(saveItem(), /Owner required/);
  }
  await assert.rejects(price(), /redirect/);
  account = owner;
  await saved(saveGroup(), "category");
  for (const file of [
    new File(["invalid"], "fake.png", { type: "image/png" }),
    new File(["invalid"], "text.txt", { type: "text/plain" }),
    new File([png, new Uint8Array(5 * 1024 * 1024)], "large.png", { type: "image/png" }),
  ]) {
    service.set("picture", file);
    assert.ok((await saveItem()).fieldErrors.picture);
  }
  service.set("picture", png);
  for (const invalid of ["0", "-1", "1.234", "1e2", "21474836.48", ""]) {
    service.set("price", invalid);
    assert.ok((await saveItem()).fieldErrors.price);
  }
  service.set("price", "30.05");
  service.set("price-" + other, "0");
  assert.ok((await saveItem()).fieldErrors["price-" + other]);
  service.delete("price-" + other);
  assert.equal(photos.size, 0);
  await saved(saveItem());
  assert.equal(photos.size, 1);
  service.delete("picture");
  assert.equal((await getCatalogue()).settings.length, 0);
  assert.deepEqual(await price(), [3005]);
  await assert.rejects(getBranchCatalogue(other), /redirect/);
  selected = other;
  assert.deepEqual(await price(), [3005]);
  service.set("price-" + other, "20.1");
  service.delete("available-" + home);
  const oldVersion = await version();
  await saved(saveItem(oldVersion));
  assert.deepEqual(await price(), [2010]);
  assert.match((await saveItem(oldVersion)).error, /changed/);
  await assert.rejects(query("update services set price_pesewas = 0"), /positive_price/);
  await assert.rejects(
    query("update service_branch_settings set price_pesewas = -1"),
    /positive_price/,
  );
  await assert.rejects(
    query("insert into service_branch_settings select * from service_branch_settings"),
    /duplicate key/,
  );
  selected = home;
  account = manager;
  assert.deepEqual(await price(), []);
  account = owner;
  service.set("available-" + home, "on");
  service.delete("price-" + other);
  service.set("removePicture", "on");
  await saved(saveItem(await version()));
  assert.equal(photos.size, 0);
  assert.equal((await getCatalogue()).settings.length, 0);
  account = cashier;
  assert.deepEqual(await price(), [3005]);
  account = owner;
  category.delete("active");
  await saved(saveGroup(await categoryVersion()), "category");
  assert.deepEqual(await price(), []);
  category.set("active", "on");
  await saved(saveGroup(await categoryVersion()), "category");
  assert.deepEqual(await price(), [3005]);
  service.delete("active");
  await saved(saveItem(await version()));
  assert.deepEqual(await price(), []);
  const logs = await query(
    "select previous_values, new_values from audit_logs where entity_id=$1",
    [serviceId],
  );
  assert.equal(logs.length, 4);
  assert.ok(
    logs.some(
      (log) => log.previous_values?.settings.length === 2 && !log.new_values.settings.length,
    ),
  );
  await query(
    "alter table audit_logs add constraint block_service check (action <> 'SERVICE_UPDATED') not valid",
  );
  service.set("active", "on");
  service.set("picture", png);
  assert.ok((await saveItem(await version())).error);
  assert.equal(photos.size, 0);
  assert.deepEqual(await price(), []);
  await query("alter table audit_logs drop constraint block_service");
  console.log(
    "Catalogue permissions, uploads, exact prices, defaults, overrides, deactivation, stale edits and audit rollback passed",
  );
}

async function verifySales(manager, cashier, visitor) {
  account = owner;
  const [{ id: category }] = await query("select id from service_categories");
  const [{ id: cut }, { id: trim }] = await query(
    "insert into services (category_id,name,price_pesewas) values ($1,'Cut',3000), ($1,'Trim',2500) returning id",
    [category],
  );
  await query(
    "insert into service_branch_settings (service_id, branch_id, price_pesewas) values ($1,$2,2000)",
    [trim, home],
  );
  const sale = {
    submissionId: crypto.randomUUID(),
    barberId: visitor.id,
    branchId: home,
    totalPesewas: 11000,
    items: [
      { serviceId: cut, serviceName: "Cut", quantity: 3, pricePesewas: 3000 },
      { serviceId: trim, serviceName: "Trim", quantity: 1, pricePesewas: 2000 },
    ],
  };
  const another = (changes = {}) => ({ ...sale, submissionId: crypto.randomUUID(), ...changes });
  const fail = async (input) => assert.ok((await recordSale(input)).error);
  for (const quantity of [0, -1, 0.5, "1", 2147483648, NaN]) {
    await fail(another({ items: [{ ...sale.items[0], quantity }] }));
  }
  await fail(another({ items: [] }));
  await fail(another({ items: [sale.items[0], sale.items[0]] }));
  await fail(another({ totalPesewas: 1 }));
  await fail(another({ branchId: other }));
  await fail(another({ barberId: owner.id }));
  await fail(another({ barberId: cashier.id }));
  account = visitor;
  await fail(another());
  account = cashier;
  await query("update attendance set departed_at=arrived_at where user_id=$1", [visitor.id]);
  await fail(another());
  await query("update attendance set departed_at=null where user_id=$1", [visitor.id]);
  await query("update attendance set departed_at=arrived_at where user_id=$1", [cashier.id]);
  await fail(another());
  await query("update attendance set departed_at=null where user_id=$1", [cashier.id]);
  await query("update service_branch_settings set available=false where service_id=$1", [trim]);
  await fail(another());
  await query("update service_branch_settings set available=true where service_id=$1", [trim]);
  assert.equal((await query("select * from haircut_transactions")).length, 0);

  // Temporary tables are private to one connection. Interleave two requests inside
  // one outer transaction so both can reach the unique submission constraint.
  const transaction = db.transaction.bind(db);
  const [first, retry] = await transaction(async (tx) => {
    db.transaction = (run) => run(tx);
    try {
      return await Promise.all([submitSale(sale), submitSale(sale)]);
    } finally {
      db.transaction = transaction;
    }
  });
  assert.deepEqual(first, { reference: "TXN-000001", totalPesewas: 11000 });
  assert.deepEqual(first, retry);
  assert.deepEqual(await recordSale({ ...sale, items: [...sale.items].reverse() }), first);
  await fail({ ...sale, barberId: manager.id });
  await fail({ ...sale, items: [{ ...sale.items[0], quantity: 2 }, sale.items[1]] });
  account = owner;
  await fail(sale);
  const [saved] = await query("select * from haircut_transactions");
  assert.equal(saved.status, "APPROVED");
  assert.equal(saved.operator_id, cashier.id);
  assert.equal(saved.barber_id, visitor.id);
  assert.equal(saved.branch_id, home);
  assert.equal(Number(saved.total_pesewas), 11000);
  assert.equal(
    (await listAvailableBarbers(home)).find((row) => row.id === visitor.id).saleCount,
    1,
  );
  assert.equal((await query("select * from audit_logs where action='SALE_CREATED'")).length, 1);
  await query(
    "alter table audit_logs add constraint block_sale check (action <> 'SALE_CREATED') not valid",
  );
  await fail(another());
  await query("alter table audit_logs drop constraint block_sale");
  assert.equal((await query("select * from haircut_transactions")).length, 1);
  assert.equal((await query("select * from haircut_transaction_items")).length, 2);
  const [totals] = await query(
    "select sum(quantity) as qty, sum(quantity * price_pesewas) as total from haircut_transaction_items",
  );
  assert.equal(Number(totals.qty), 4);
  assert.equal(Number(totals.total), 11000);
  account = manager;
  assert.ok((await recordSale(another({ barberId: manager.id }))).reference);
  account = owner;
  assert.ok((await recordSale(another())).reference);
  await query("update services set price_pesewas=4000 where id=$1", [cut]);
  const revised = another();
  assert.equal((await recordSale(revised)).refresh, true);
  assert.equal((await query("select * from haircut_transactions")).length, 3);
  revised.items = [{ ...sale.items[0], pricePesewas: 4000 }, sale.items[1]];
  revised.totalPesewas = 14000;
  assert.ok((await recordSale(revised)).reference);
  await query("update services set name='New cut',active=false where id=$1", [cut]);
  account = cashier;
  assert.deepEqual(await recordSale(sale), first);
  const [original] = await query(
    "select service_name,price_pesewas from haircut_transaction_items where transaction_id=$1 and service_id=$2",
    [saved.id, cut],
  );
  assert.deepEqual(original, { service_name: "Cut", price_pesewas: 3000 });
  console.log(
    "POS eligibility, duplicate submissions, exact totals, checkout, price changes, historical snapshots and audit rollback passed",
  );
}

await client.connect();
try {
  await query("set search_path to pg_temp, pg_catalog");
  for (const table of [
    "users",
    "worker_profiles",
    "barber_profiles",
    "branches",
    "branch_memberships",
    "attendance",
    "audit_logs",
    "service_categories",
    "services",
    "service_branch_settings",
    "haircut_transactions",
    "haircut_transaction_items",
  ]) {
    await query(
      "create temporary table " +
        table +
        " (like public." +
        table +
        " including defaults including identity including constraints including indexes)",
    );
  }
  await query(
    "insert into branches (id,name,code,location,contact_number,attendance_latitude,attendance_longitude) values ($1,'Home','HOME','Test','123',0,0),($2,'Other','OTHER','Test','123',1,1)",
    [home, other],
  );
  await query("insert into users (id, role, status) values ($1,'SUPER_ADMIN','ACTIVE')", [
    owner.id,
  ]);
  // Set assignment dates explicitly so server clock simulations are repeatable.
  setSystemTime(new Date("2026-12-18T09:00:00Z"));
  const manager = await enroll("MANAGER", true);
  const visitor = await enroll("BARBER", false, other);
  const cashier = await enroll("CASHIER", true);
  const office = await enroll("MANAGER", false);
  await query("update branch_memberships set started_at='2026-12-01T00:00:00Z'");
  assert.equal((await getWorker(cashier.id)).managerBarber, false);
  assert.deepEqual(ids(await getBarberProfiles()), [manager.id]);
  assert.deepEqual(await available(), []);
  await save(manager, "edit", false);
  assert.deepEqual(ids(await getBarberProfiles()), []);
  assert.equal((await getWorker(manager.id)).employmentStartDate, "2026-12-01");
  assert.equal((await getWorker(manager.id)).managerBarber, false);
  await save(manager, "edit", true);
  assert.equal((await getWorker(manager.id)).role, "MANAGER");
  assert.deepEqual(ids(await getBarberProfiles()), [manager.id]);
  const changes = await query(
    "select previous_values, new_values from audit_logs where action='WORKER_UPDATED' and entity_id=$1",
    [manager.id],
  );
  assert.equal(changes.length, 2);
  assert.ok(
    changes.some((row) => row.previous_values.managerBarber && !row.new_values.managerBarber),
  );
  console.log(
    "Manager enrollment, opt-in changes, role restrictions, profile retention and audits passed",
  );

  account = visitor;
  assert.equal(await clockIn(), undefined);
  await assert.rejects(available(), /redirect/);
  account = manager;
  await assert.rejects(available(), /redirect .*attendance/);
  await assert.rejects(save(office, "edit", true), /Owner required/);
  assert.deepEqual(ids(await getBarberProfiles(true)), [manager.id]);
  assert.equal(await clockIn(), undefined);
  assert.deepEqual(await available(), [manager.id, visitor.id].sort());
  assert.deepEqual(ids(await getBarberProfiles()), [manager.id]);
  await assert.rejects(listAvailableBarbers(other), /redirect/);
  account = office;
  assert.equal(await clockIn(), undefined);
  assert.deepEqual(await getBarberProfiles(true), []);
  assert.deepEqual(await available(), [manager.id, visitor.id].sort());
  account = cashier;
  assert.equal(
    await submitAttendance({
      kind: "request",
      branchId: home,
      arrivedAt: "2026-12-18T08:00",
      reason: "Forgot",
    }),
    undefined,
  );
  await assert.rejects(available(), /redirect .*attendance/);
  account = owner;
  assert.equal(await reviewAttendance(await arrivalId(cashier.id), "APPROVED"), undefined);
  account = cashier;
  assert.deepEqual(await available(), [manager.id, visitor.id].sort());
  await verifyCatalogue(manager, cashier, visitor);
  await verifySales(manager, cashier, visitor);
  account = cashier;
  await query(
    "update branch_memberships set ended_at='2026-12-18T08:55:00Z',ended_by=$1 where user_id=$2",
    [owner.id, cashier.id],
  );
  await assert.rejects(available(), /redirect/);
  console.log(
    "Visiting barber, directory scope, operator attendance and assignment restrictions passed",
  );

  account = owner;
  await query("update users set status='SUSPENDED' where id=$1", [visitor.id]);
  assert.deepEqual(await available(), [manager.id]);
  await query("update branches set status='INACTIVE' where id=$1", [home]);
  await assert.rejects(available(), /redirect/);
  await query("update branches set status='ACTIVE' where id=$1", [home]);
  selected = undefined;
  await assert.rejects(available(), /redirect/);
  selected = home;
  account = manager;
  assert.equal(
    await submitDeparture(await arrivalId(manager.id), {
      kind: "clock-out",
      latitude: 0,
      longitude: 0,
    }),
    undefined,
  );
  await assert.rejects(available(), /redirect .*attendance/);
  assert.match(await clockIn(), /already exists/);
  account = owner;
  assert.deepEqual(await available(), []);
  await save(office, "edit", true);
  assert.deepEqual(await available(), [office.id]);
  setSystemTime(new Date("2026-12-19T00:00:00Z"));
  assert.deepEqual(await available(), []);
  account = office;
  await assert.rejects(available(), /redirect .*attendance/);
  console.log(
    "Inactive accounts and branches, owner exemption, clock-out, duplicate check-in and midnight expiry passed",
  );
} finally {
  setSystemTime();
  await client.end();
}
