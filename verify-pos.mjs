import { mock, setSystemTime } from "bun:test";
import assert from "node:assert/strict";
import { Client } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";

const connectionString = process.env.DATABASE_URL_UNPOOLED;
assert.equal(process.env.NODE_ENV, "development");
assert.ok(connectionString && !new URL(connectionString).hostname.includes("-pooler."));
const client = new Client({ connectionString });
delete process.env.DATABASE_URL;
// Never publish test events to a configured Channels app.
Object.assign(process.env, {
  PUSHER_APP_ID: "1234",
  PUSHER_APP_SECRET: "fixture",
  NEXT_PUBLIC_PUSHER_APP_KEY: "test",
  NEXT_PUBLIC_PUSHER_APP_CLUSTER: "eu",
});
const scheduled = [];
const signals = [];
mock.module("next/server", () => ({ after: (callback) => scheduled.push(callback) }));
mock.module("pusher", () => ({
  default: class {
    async trigger(channels, event, payload) {
      signals.push({ channels, event, payload });
    }
    authorizeChannel(socket, channel) {
      return { auth: socket + "-" + channel };
    }
  },
}));
mock.module("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: account?.id }) }));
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
  findAccountForClerkUser: async () => ({ ...account, status: account.status ?? "ACTIVE" }),
  requireActiveUser: async () => ({
    ...account,
    canViewPerformance:
      account.role === "BARBER" || (account.role === "MANAGER" && account.managerBarber),
  }),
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

const { removeCatalogueItem, saveCatalogueItem } =
  await import("./src/app/(dashboard)/services/actions.ts");
const { availableServiceCode, serviceCodeBase } =
  await import("./src/app/(dashboard)/services/service-code.ts");
const { getBranchCatalogue, getCatalogue } = await import("./src/server/services/catalogue.ts");
const { saveWorker, deactivateStaffMember, removeWorker } =
  await import("./src/app/(dashboard)/workers/actions.ts");
const { formatWorkerId, normalizeWorkerId } =
  await import("./src/app/(dashboard)/workers/worker-id.ts");
const { getWorker, deleteWorker, listWorkers, updateWorkerBranches } =
  await import("./src/server/services/workers.ts");
const { listTransactions, getTransaction, voidSale, replaceSale } =
  await import("./src/server/services/transactions.ts");
const { getBarberProfiles } = await import("./src/server/services/barbers.ts");
const { getSalesSummary, getMyPerformance, getPosTotals, getWorkforceSummary } =
  await import("./src/server/services/reports.ts");
const getBusinessSummary = (filters = {}) => getSalesSummary({ ...filters, view: "performance" });
const { changeExpense, listExpenses } = await import("./src/server/services/expenses.ts");
const { saveExpense, findExpenseTitles } =
  await import("./src/app/(dashboard)/expenses/actions.ts");
const { saveDeduction } = await import("./src/app/(dashboard)/deductions/actions.ts");
const { listDeductions, listDeductionWorkers } =
  await import("./src/server/services/deductions.ts");
const { listAvailableBarbers, recordSale } = await import("./src/server/services/pos.ts");
const { submitSale } = await import("./src/app/(dashboard)/pos/actions.ts");
async function checkPosTotals(customers, services, cash, mobileMoney, unrecorded = 0n) {
  assert.deepEqual(await getPosTotals(selected), {
    customers,
    services,
    cash,
    mobileMoney,
    unrecorded,
    revenue: cash + mobileMoney + unrecorded,
  });
}
const { POST: authorize } = await import("./src/app/api/pusher/auth/route.ts");
async function subscription(channel, socket = "123.456") {
  const response = await authorize(
    new Request("https://example.test/api/pusher/auth", {
      method: "POST",
      body: new URLSearchParams({ channel_name: channel, socket_id: socket }),
    }),
  );
  return response.status;
}
const { submitAttendance, reviewAttendance, getAttendancePage } =
  await import("./src/server/services/attendance.ts");
const ids = (rows) => rows.map(({ id }) => id).sort();
const available = async () => ids(await listAvailableBarbers(home));
const clockIn = () => submitAttendance({ kind: "clock-in", latitude: 0, longitude: 0 });
const arrivalId = async (id) =>
  (await query("select id from attendance where user_id=$1", [id]))[0].id;

function workerForm(worker, optIn = false, branch = home) {
  const data = new FormData();
  data.set("role", worker.role);
  data.set("fullName", "Test " + worker.role);
  data.set("phoneNumber", "0241234567");
  data.set("employmentStartDate", "2026-12-01");
  if (optIn) data.set("managerBarber", "on");
  data.set("branchIds", branch);
  return data;
}

async function save(worker, mode, optIn = false, branch = home) {
  const data = workerForm(worker, optIn, branch);
  await assert.rejects(saveWorker(worker.id, mode, data), {
    message: "redirect /workers/" + worker.id + (mode === "enroll" ? "?enrolled=1" : ""),
  });
  worker.managerBarber = optIn;
}

async function verifyStaffFilters(manager, office, cashier, barber) {
  assert.deepEqual(ids(await listWorkers()), [manager.id, office.id, cashier.id, barber.id].sort());
  assert.deepEqual(ids(await listWorkers("MANAGER")), [manager.id, office.id].sort());
  assert.deepEqual(ids(await listWorkers("CASHIER")), [cashier.id]);
  assert.deepEqual(ids(await getBarberProfiles()), [manager.id, barber.id].sort());
  for (const user of [manager, cashier, barber]) {
    account = user;
    await assert.rejects(listWorkers("MANAGER"), /Owner required/);
    await assert.rejects(listWorkers("CASHIER"), /Owner required/);
  }
  account = owner;
  console.log("Staff role filters, dual-role managers and directory permissions passed");
}

async function verifyBankDetails() {
  account = owner;
  const worker = { id: crypto.randomUUID(), role: "CASHIER" };
  const { id } = worker;
  const data = workerForm(worker);
  const saved = (form, mode = "edit") =>
    assert.rejects(saveWorker(id, mode, form), {
      message: "redirect /workers/" + id + (mode === "enroll" ? "?enrolled=1" : ""),
    });
  const encrypted = async () =>
    (
      await query("select bank_details_encrypted as value from worker_profiles where user_id=$1", [
        id,
      ])
    )[0].value;
  const key = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
  process.env.STAFF_BANK_ENCRYPTION_KEY = key;
  data.set("bankBranch", "Test bank branch");
  const partial = await saveWorker(id, "enroll", data);
  assert.deepEqual(Object.keys(partial.fieldErrors).sort(), [
    "accountHolder",
    "accountNumber",
    "bankName",
  ]);
  data.set("bankName", "Fixture Bank");
  data.set("accountHolder", "Test Beneficiary");
  data.set("accountNumber", "012-34");
  assert.ok((await saveWorker(id, "enroll", data)).fieldErrors.accountNumber);
  data.set("accountNumber", "0000123456");
  await saved(data, "enroll");
  const original = await encrypted();
  assert.match(original, /^v1:/);
  const profile = await getWorker(id);
  const { version, ...summary } = profile.bank;
  assert.ok(version);
  assert.deepEqual(summary, {
    bankName: "Fixture Bank",
    accountHolder: "Test Beneficiary",
    bankBranch: "Test bank branch",
    lastFour: "3456",
  });
  assert.ok(!("bankDetailsEncrypted" in profile));
  assert.ok(!JSON.stringify(profile).includes("0000123456"));
  const directoryEntry = (await listWorkers()).find((row) => row.id === id);
  assert.ok(!("bank" in directoryEntry) && !("bankDetailsEncrypted" in directoryEntry));
  for (const role of ["BARBER", "CASHIER", "MANAGER"]) {
    account = { ...worker, role };
    await assert.rejects(getWorker(id), /Owner required/);
    await assert.rejects(saveWorker(id, "edit", data), /Owner required/);
  }
  account = owner;
  const ordinary = workerForm(worker);
  ordinary.set("phoneNumber", "0247654321");
  delete process.env.STAFF_BANK_ENCRYPTION_KEY;
  assert.equal((await getWorker(id)).bank, "unavailable");
  await saved(ordinary);
  const remove = workerForm(worker);
  remove.set("bankAction", "remove");
  remove.set("bankVersion", version);
  assert.ok((await saveWorker(id, "edit", remove)).error);
  assert.equal(await encrypted(), original);
  process.env.STAFF_BANK_ENCRYPTION_KEY = key;
  data.set("phoneNumber", "0247654321");
  data.set("bankAction", "replace");
  data.set("bankVersion", version);
  data.delete("bankBranch");
  data.set("accountNumber", "0012340099");
  await saved(data);
  assert.notEqual(await encrypted(), original);
  assert.equal((await getWorker(id)).bank.lastFour, "0099");
  assert.equal((await getWorker(id)).bank.bankBranch, null);
  assert.ok((await saveWorker(id, "edit", remove)).error);
  remove.set("bankVersion", (await getWorker(id)).bank.version);
  await saved(remove);
  assert.equal(await encrypted(), null);
  assert.equal((await getWorker(id)).bank, null);
  const audits = await query(
    "select previous_values, new_values from audit_logs where entity_id=$1",
    [id],
  );
  assert.deepEqual(
    audits
      .map((row) => row.new_values?.bankChange)
      .filter(Boolean)
      .sort(),
    ["add", "remove", "replace"],
  );
  assert.ok(!JSON.stringify(audits).includes(original));
  for (const value of [
    "Fixture Bank",
    "Test Beneficiary",
    "Test bank branch",
    "0000123456",
    "0012340099",
  ]) {
    assert.ok(!JSON.stringify(audits).includes(value));
    assert.ok(!original.includes(value));
  }
  assert.equal(await deleteWorker(id), "deleted");
  console.log(
    "Staff bank details, validation, masking, permissions, key failure and audit privacy passed",
  );
}
async function enroll(role, optIn, branch) {
  const worker = { id: crypto.randomUUID(), role };
  await save(worker, "enroll", optIn, branch);
  await query("update users set status='ACTIVE' where id=$1", [worker.id]);
  return worker;
}

async function verifyCatalogue(manager, cashier, barber) {
  for (const [group, name, code] of [
    ["Adults", "Cut only", "AHO"],
    ["Adults", "Shape + Black Dye", "ASBD"],
    ["Adults", "Shape only", "ASO"],
    ["Children", "cut + black  dye", "CHBD"],
    ["Children", "Cut Only", "CHO"],
    ["Children", "shape+black dye", "CSBD"],
    ["Children", "shape only", "CSO"],
    ["General", "color dye portion", "CDP"],
    [" general ", "Gold Dye Portion", "GDP"],
    ["Teenagers", "CUT + BLACK DYE", "THBD"],
    ["Teenagers", "cut only", "THO"],
    ["Hair", "Fade", "HF"],
    ["Adults", " ", ""],
    ["", "Cut only", ""],
  ]) {
    assert.equal(serviceCodeBase(group, name), code);
  }
  assert.equal(availableServiceCode("AHO", new Set(["AHO", "AHO2", "AHO4"])), "AHO3");
  const categoryId = crypto.randomUUID();
  const serviceId = crypto.randomUUID();
  const category = new FormData();
  category.set("name", "Children");
  category.set("active", "on");
  const service = new FormData();
  service.set("name", "Cut Only");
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
  const saved = (action, kind = "service", expanded = service.get("categoryId")) =>
    assert.rejects(action, { message: `redirect /services?saved=${kind}&expanded=${expanded}` });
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
    new File([], "empty.png", { type: "image/png" }),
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
  // An empty file input can acquire this name during multipart Server Action decoding.
  const blank = new File([], "undefined", { type: "application/octet-stream" });
  service.set("picture", blank);
  await saved(saveItem());
  assert.equal(photos.size, 0);
  assert.equal((await getCatalogue()).services[0].code, "CHO");
  assert.equal((await getCatalogue()).services[0].pictureUrl, undefined);
  assert.equal((await getBranchCatalogue(home))[0].pictureUrl, undefined);
  service.set("code", "FORGED");
  service.set("name", "Fade");
  service.set("picture", png);
  await saved(saveItem(await version()));
  assert.equal((await getCatalogue()).services[0].code, "CHO");
  assert.equal((await getBranchCatalogue(home))[0].code, "CHO");
  assert.equal(photos.size, 1);
  service.set("picture", blank);
  service.delete("code");
  assert.equal((await getCatalogue()).settings.length, 0);
  assert.deepEqual(await price(), [3005]);
  await assert.rejects(getBranchCatalogue(other), /redirect/);
  selected = other;
  assert.deepEqual(await price(), [3005]);
  service.set("price-" + other, "20.1");
  service.delete("available-" + home);
  const oldVersion = await version();
  // The photo update already used the frozen clock. Give this edit a distinct version.
  const now = Date.now();
  setSystemTime(new Date(now + 1000));
  await saved(saveItem(oldVersion));
  assert.ok((await getCatalogue()).services[0].pictureUrl);
  assert.deepEqual(await price(), [2010]);
  assert.match((await saveItem(oldVersion)).error, /changed/);
  setSystemTime(new Date(now));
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
  assert.equal((await getBranchCatalogue(home))[0].code, "CHO");
  assert.equal(photos.size, 0);
  assert.equal((await getCatalogue()).services[0].pictureUrl, undefined);
  service.delete("picture");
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
  assert.equal(logs.length, 5);
  assert.ok(logs.every((log) => log.new_values.code === "CHO"));
  assert.ok(logs.some((log) => log.previous_values?.code === "CHO"));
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
  service.delete("picture");
  // An inactive service in another category still reserves its code.
  const otherCategory = crypto.randomUUID();
  category.set("name", "Club");
  await saved(
    saveCatalogueItem("category", otherCategory, null, category),
    "category",
    otherCategory,
  );
  service.set("categoryId", otherCategory);
  service.set("name", "Cut Only");
  const secondId = crypto.randomUUID();
  service.set("code", "FORGED");
  await saved(saveCatalogueItem("service", secondId, null, service));
  const second = (await getCatalogue()).services.find((item) => item.id === secondId);
  assert.equal(second.code, "CHO2");
  await assert.rejects(
    query("update services set code='CHO' where id=$1", [secondId]),
    /duplicate key/,
  );
  // An older service without a code receives one on its next save.
  await query("update services set code=null where id=$1", [secondId]);
  service.set("categoryId", categoryId);
  service.set("name", "shape + black  dye");
  await saved(saveCatalogueItem("service", secondId, second.updatedAt.toISOString(), service));
  assert.equal((await getBranchCatalogue(home))[0].code, "CSBD");
  await query("delete from services where id=$1", [secondId]);
  await query("delete from service_categories where id=$1", [otherCategory]);
  console.log("Automatic service codes, stable edits, suffixes, legacy blanks and audits passed");
  console.log(
    "Catalogue permissions, uploads, exact prices, defaults, overrides, deactivation, stale edits and audit rollback passed",
  );
}

async function verifyCatalogueDeletion(manager) {
  account = owner;
  const {
    categories: [category],
    services,
  } = await getCatalogue();
  const history = () =>
    query("select * from haircut_transaction_items order by transaction_id,service_id");
  const sold = await history();
  const service = services.find((row) => row.id === sold[0].service_id);
  const remaining = services.filter(
    (row) => row.id !== service.id && row.categoryId === category.id,
  );
  assert.ok(remaining.length);
  const versions = (items) =>
    Object.fromEntries(items.map((row) => [row.id, row.updatedAt.toISOString()]));
  const remove = () =>
    removeCatalogueItem("service", service.id, service.updatedAt.toISOString(), {});
  const removeGroup = (items) =>
    removeCatalogueItem("category", category.id, category.updatedAt.toISOString(), versions(items));
  account = manager;
  await assert.rejects(remove(), /Owner required/);
  await assert.rejects(removeGroup(services), /Owner required/);
  account = owner;
  assert.ok((await removeGroup(remaining)).error);
  await assert.rejects(remove(), /redirect \/services\?deleted=service/);
  assert.ok((await remove()).error);
  assert.ok(!(await getCatalogue()).services.some((row) => row.id === service.id));
  assert.ok((await removeGroup(services)).error);

  const key = crypto.randomUUID();
  photos.add(key);
  await query("update services set picture_key=$1 where id=$2", [key, remaining[0].id]);
  await query(
    "alter table audit_logs add constraint block_delete check (action <> 'SERVICE_CATEGORY_DELETED') not valid",
  );
  assert.ok((await removeGroup(remaining)).error);
  assert.ok(photos.has(key));
  assert.equal((await getCatalogue()).services.length, remaining.length);
  await query("alter table audit_logs drop constraint block_delete");
  await assert.rejects(removeGroup(remaining), /redirect \/services\?deleted=category/);
  assert.ok(!photos.has(key));
  const deleted = await getCatalogue();
  assert.deepEqual(deleted.categories, []);
  assert.deepEqual(deleted.services, []);
  assert.deepEqual(deleted.settings, []);
  assert.deepEqual(await history(), sold);
  assert.equal(
    (await query("select id from audit_logs where action='SERVICE_DELETED'")).length,
    services.length,
  );
  console.log(
    "Permanent service and category deletion, permissions, stale tabs, rollback, photos, branch settings and sold items passed",
  );
}

async function verifySalesBeforeClockIn(operator) {
  account = owner;
  const barber = await enroll("BARBER", false);
  await query("update branch_memberships set started_at='2026-12-19T07:00Z' where user_id=$1", [
    barber.id,
  ]);
  const [{ id: serviceId }] = await query(
    "with category as (insert into service_categories(name) values ('Hair') returning id) insert into services(category_id,name,price_pesewas) select id,'Cut',3000 from category returning id",
  );
  const sale = {
    submissionId: crypto.randomUUID(),
    paymentMethod: "CASH",
    branchId: home,
    barberId: barber.id,
    items: [{ serviceId, serviceName: "Cut", quantity: 1, pricePesewas: 3000 }],
    totalPesewas: 3000,
  };
  const provider = async () =>
    (await listAvailableBarbers(home)).find((row) => row.id === barber.id);
  const deductions = () =>
    query("select amount_pesewas from barber_deductions where barber_id=$1", [barber.id]);
  setSystemTime(new Date("2026-12-19T08:30Z"));
  selected = other;
  assert.deepEqual(await listAvailableBarbers(other), []);
  assert.ok((await recordSale({ ...sale, branchId: other })).error);
  selected = home;
  account = operator;
  assert.equal((await getBranchCatalogue(home))[0].id, serviceId);
  assert.equal((await provider()).clockedIn, false);
  const saved = await submitSale(sale);
  assert.ok(saved.reference, saved.error);
  assert.deepEqual(
    await query("select id from attendance where user_id=$1 and day='2026-12-19'", [operator.id]),
    [],
  );
  assert.equal((await provider()).saleCount, 1);
  assert.deepEqual(await query("select id from attendance where user_id=$1", [barber.id]), []);
  await checkPosTotals(1, 1, 3000n, 0n);
  assert.deepEqual(await deductions(), []);
  assert.ok(!ids((await getSalesSummary()).active).includes(barber.id));

  account = barber;
  assert.equal(
    await submitAttendance({
      kind: "request",
      branchId: home,
      arrivedAt: "2026-12-19T08:10",
      reason: "Missed clock-in",
    }),
    undefined,
  );
  account = owner;
  assert.equal((await provider()).clockedIn, false);
  assert.deepEqual(await deductions(), []);
  setSystemTime(new Date("2026-12-19T10:00Z"));
  const arrival = await arrivalId(barber.id);
  assert.equal(await reviewAttendance(arrival, "APPROVED"), undefined);
  assert.equal((await provider()).clockedIn, true);
  assert.equal((await provider()).saleCount, 1);
  account = operator;
  assert.deepEqual(await submitSale(sale), saved);
  assert.deepEqual(await deductions(), [{ amount_pesewas: 500 }]);
  account = barber;
  assert.deepEqual((await getMyPerformance()).attendanceSummary, {
    present: 1,
    late: 1,
    leave: 0,
    off: 0,
    latePesewas: 500n,
  });
  account = owner;
  setSystemTime(new Date("2026-12-19T23:59:59.999Z"));
  assert.equal((await provider()).clockedIn, true);
  await checkPosTotals(1, 1, 3000n, 0n);
  setSystemTime(new Date("2026-12-20T00:00Z"));
  assert.equal((await provider()).clockedIn, false);
  setSystemTime(new Date("2026-12-20T08:00Z"));
  await checkPosTotals(0, 0, 0n, 0n);
  assert.equal((await provider()).clockedIn, false);
  const cashier = await enroll("CASHIER", false);
  await query("update branch_memberships set started_at='2026-12-20T07:00Z' where user_id=$1", [
    cashier.id,
  ]);
  account = cashier;
  assert.equal((await getBranchCatalogue(home))[0].id, serviceId);
  assert.equal((await provider()).clockedIn, false);
  assert.ok((await submitSale({ ...sale, submissionId: crypto.randomUUID() })).reference);
  await checkPosTotals(1, 1, 3000n, 0n);
  assert.deepEqual(await query("select id from attendance where user_id=$1", [cashier.id]), []);
  assert.deepEqual(
    await query("select id from barber_deductions where barber_id=$1", [cashier.id]),
    [],
  );
  await query(
    "update branch_memberships set ended_at='2026-12-20T08:00Z', ended_by=$1 where user_id=$2",
    [owner.id, cashier.id],
  );
  await assert.rejects(getBranchCatalogue(home), /redirect/);
  assert.ok((await recordSale({ ...sale, submissionId: crypto.randomUUID() })).error);
  console.log(
    "Assigned managers and cashiers can use POS before clock-in. Revoked access is denied.",
  );
  account = barber;
  assert.equal(await submitAttendance({ kind: "clock-in", latitude: 1, longitude: 1 }), undefined);
  await scheduled.at(-1)();
  assert.ok(signals.at(-1).channels.includes("private-branch-" + home));
  assert.ok(signals.at(-1).channels.includes("private-branch-" + other));
  account = owner;
  assert.equal(await provider(), undefined);
  assert.ok((await recordSale({ ...sale, submissionId: crypto.randomUUID() })).error);
  selected = other;
  assert.deepEqual(ids(await listAvailableBarbers(other)), [barber.id]);
  console.log(
    "Pre-clock-in sale, delayed approval, single deduction, midnight and branch rotation passed",
  );
  await verifyStaffDeactivation(barber, operator);
}

async function verifyStaffDeactivation(barber, operator) {
  const { id } = barber;
  account = operator;
  await assert.rejects(deactivateStaffMember(id), /Owner required/);
  account = owner;
  assert.ok((await deactivateStaffMember(owner.id)).error);
  assert.ok((await deactivateStaffMember("invalid")).error);
  assert.match((await removeWorker(id)).error, /Deactivate/);
  assert.equal(await updateWorkerBranches(id, [home], [home, other]), "saved");
  await query(
    "update worker_profiles set access_code_hash='test', access_code_expires_at=now() where user_id=$1",
    [id],
  );
  const history = () =>
    query(
      `select (select count(*) from attendance where user_id=$1) as attendance,
            (select count(*) from haircut_transactions where barber_id=$1) as sales,
            (select count(*) from barber_deductions where barber_id=$1) as deductions`,
      [id],
    );
  const records = await history();
  assert.ok(Object.values(records[0]).every((count) => Number(count) > 0));
  const before = scheduled.length;
  await query(
    "alter table audit_logs add constraint block_deactivation check (action <> 'WORKER_DEACTIVATED') not valid",
  );
  assert.ok((await deactivateStaffMember(id)).error);
  await query("alter table audit_logs drop constraint block_deactivation");
  assert.equal(scheduled.length, before);
  const active = await getWorker(id);
  assert.equal(active.status, "ACTIVE");
  assert.equal(active.branchIds.length, 2);

  assert.deepEqual(await deactivateStaffMember(id), {});
  assert.ok((await deactivateStaffMember(id)).error);
  assert.equal(scheduled.length, before + 1);
  await scheduled.at(-1)();
  const { channels } = signals.at(-1);
  assert.ok(channels.includes("private-account-" + id));
  assert.ok(channels.includes("private-branch-" + home));
  assert.ok(channels.includes("private-branch-" + other));
  assert.equal(await getWorker(id), undefined);
  assert.ok(!ids(await listWorkers()).includes(id));
  assert.ok(!ids(await listAvailableBarbers(other)).includes(id));
  selected = undefined;
  assert.ok(!ids(await getBarberProfiles()).includes(id));
  assert.deepEqual(await history(), records);
  assert.deepEqual(
    await query(
      "select status, access_code_hash, access_code_expires_at from users join worker_profiles on user_id=users.id where users.id=$1",
      [id],
    ),
    [{ status: "INACTIVE", access_code_hash: null, access_code_expires_at: null }],
  );
  const memberships = await query(
    "select ended_by, ended_at from branch_memberships where user_id=$1",
    [id],
  );
  assert.equal(memberships.length, 2);
  assert.ok(memberships.every((row) => row.ended_by === owner.id && row.ended_at));
  const events = await query(
    "select actor_id, previous_values, new_values from audit_logs where entity_id=$1 and action='WORKER_DEACTIVATED'",
    [id],
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].actor_id, owner.id);
  assert.deepEqual(events[0].previous_values.branchIds.sort(), [home, other].sort());
  assert.deepEqual(events[0].new_values, { status: "INACTIVE", branchIds: [] });
  const unlinked = await enroll("CASHIER", false);
  assert.deepEqual(await removeWorker(unlinked.id), {});
  assert.deepEqual(await query("select id from users where id=$1", [unlinked.id]), []);
  console.log(
    "Staff deactivation, permissions, rollback, access codes, branch closures, preserved history and unlinked deletion passed",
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
    paymentMethod: "MOBILE_MONEY",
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
  for (const paymentMethod of [undefined, null, "", "BANK_TRANSFER", ["CASH"]]) {
    await fail(another({ paymentMethod }));
  }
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
  await query("update users set status='SUSPENDED' where id=$1", [cashier.id]);
  await fail(another());
  await query("update users set status='ACTIVE' where id=$1", [cashier.id]);
  await query("update service_branch_settings set available=false where service_id=$1", [trim]);
  await fail(another());
  await query("update service_branch_settings set available=true where service_id=$1", [trim]);
  assert.equal((await query("select * from haircut_transactions")).length, 0);
  // Rolling back the leave fixtures does not roll back their generated sale numbers.
  await query(
    "alter table pg_temp.haircut_transactions alter column reference_number restart with 1",
  );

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
  await fail({ ...sale, paymentMethod: "CASH" });
  assert.deepEqual(await recordSale({ ...sale, items: [...sale.items].reverse() }), first);
  const commissionPeriod = {
    workerId: visitor.id,
    start: new Date("2026-12-18T00:00:00Z"),
    end: new Date("2026-12-19T00:00:00Z"),
  };
  const { listCommissions, getMyEarnings } = await import("./src/server/services/payroll.ts");
  const { reportRange } = await import("./src/server/services/reports.ts");
  const today = reportRange({ period: "today" }, new Date());
  const personalEarnings = () => getMyEarnings({ ...today, workerId: visitor.id, branch: other });
  account = owner;
  assert.equal((await listCommissions(commissionPeriod)).byBranch.size, 0);
  await query(
    "insert into compensation_agreements (worker_id,commission_bps,commission_frequency,salary_frequency,weekly_payday,monthly_payday,recovery_bps,recorded_by,effective_at) values ($1,4000,'WEEKLY','MONTHLY',1,0,10000,$2,'2026-12-18T00:00:00Z'), ($1,4500,'WEEKLY','MONTHLY',1,0,10000,$2,'2026-12-19T00:00:00Z')",
    [visitor.id, owner.id],
  );
  assert.equal((await listCommissions(commissionPeriod)).totalPesewas, 4400n);
  await assert.rejects(personalEarnings(), /Staff/);
  account = manager;
  assert.equal(await personalEarnings(), null);
  account = visitor;
  const firstPreview = await personalEarnings();
  assert.equal(firstPreview.commission, 4400n);
  assert.equal(firstPreview.activity.find((row) => row.kind === "sale").rate, 4000);
  account = cashier;
  assert.equal(await personalEarnings(), null);
  await checkPosTotals(1, 4, 0n, 11000n);
  const popular = async () =>
    (await getBranchCatalogue(selected))
      .filter((row) => row.popularRank)
      .sort((a, b) => a.popularRank - b.popularRank)
      .map((row) => row.id);
  assert.deepEqual(await popular(), [cut, trim]);
  await assert.rejects(getPosTotals(other), /redirect/);
  await fail({ ...sale, barberId: manager.id });
  await fail({ ...sale, items: [{ ...sale.items[0], quantity: 2 }, sale.items[1]] });
  account = owner;
  await fail(sale);
  selected = other;
  assert.deepEqual(await popular(), []);
  selected = home;
  const saleTime = new Date();
  setSystemTime(new Date(saleTime.getTime() + 30 * 86400000));
  assert.deepEqual(await popular(), []);
  setSystemTime(saleTime);
  const [saved] = await query("select * from haircut_transactions");
  assert.equal(firstPreview.activity.find((row) => row.kind === "sale").id, saved.id);
  assert.equal(saved.status, "APPROVED");
  assert.equal(saved.payment_method, "MOBILE_MONEY");
  assert.equal(
    (await query("select new_values from audit_logs where action='SALE_CREATED'"))[0].new_values
      .paymentMethod,
    "MOBILE_MONEY",
  );
  assert.equal(saved.operator_id, cashier.id);
  assert.equal(saved.barber_id, visitor.id);
  assert.equal(saved.branch_id, home);
  assert.equal(Number(saved.total_pesewas), 11000);
  assert.equal(
    (await listAvailableBarbers(home)).find((row) => row.id === visitor.id).saleCount,
    1,
  );
  assert.equal((await query("select * from audit_logs where action='SALE_CREATED'")).length, 1);
  await scheduled.at(-1)();
  assert.deepEqual(signals.at(-1), {
    channels: ["private-owner", "private-branch-" + home, "private-account-" + visitor.id],
    event: "changed",
    payload: {},
  });
  const beforeFailure = scheduled.length;
  await query(
    "alter table audit_logs add constraint block_sale check (action <> 'SALE_CREATED') not valid",
  );
  await fail(another());
  await query("alter table audit_logs drop constraint block_sale");
  assert.equal(scheduled.length, beforeFailure);
  assert.equal((await query("select * from haircut_transactions")).length, 1);
  assert.equal((await query("select * from haircut_transaction_items")).length, 2);
  const [totals] = await query(
    "select sum(quantity) as qty, sum(quantity * price_pesewas) as total from haircut_transaction_items",
  );
  assert.equal(Number(totals.qty), 4);
  assert.equal(Number(totals.total), 11000);
  account = manager;
  assert.ok((await recordSale(another({ barberId: manager.id, paymentMethod: "CASH" }))).reference);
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
  assert.deepEqual(await popular(), [trim]);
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

async function verifyHistory(manager, cashier, visitor) {
  account = owner;
  const [sale, self, duplicate] = await query(
    "select * from haircut_transactions order by reference_number",
  );
  const original = await getTransaction(sale.id);
  assert.equal(original.paymentMethod, "MOBILE_MONEY");
  assert.equal(original.commission.rateBps, 4000);
  assert.equal(original.commission.amountPesewas, 4400n);
  assert.equal(original.recorder, "Test CASHIER");
  assert.equal(original.items.length, 2);
  const [away] = await query(
    "insert into haircut_transactions (submission_id,operator_id,branch_id,barber_id,service_time,total_pesewas) values (gen_random_uuid(),$1,$2,$3,'2026-12-18T09:00:00Z',3000) returning id",
    [owner.id, other, visitor.id],
  );
  assert.equal((await listTransactions({ branch: other })).rows.length, 1);
  assert.equal((await listTransactions({ branch: other })).rows[0].paymentMethod, null);
  selected = other;
  await checkPosTotals(1, 0, 0n, 0n, 3000n);
  selected = home;
  assert.equal((await listTransactions({ search: "TXN-000001" })).rows[0].id, sale.id);
  assert.equal((await listTransactions({ from: "2026-12-19" })).rows.length, 0);
  assert.equal((await listTransactions({ to: "2026-12-17" })).rows.length, 0);
  assert.ok((await listTransactions({ from: "2026-02-29" })).invalidDates);
  assert.equal(await getTransaction("invalid"), undefined);
  assert.ok((await voidSale(sale.id, " ")).error);
  assert.equal(await deleteWorker(cashier.id), "related-records");
  assert.ok(await getWorker(cashier.id));
  for (const worker of [manager, cashier, visitor]) {
    account = worker;
    const detail = await getTransaction(sale.id);
    assert.equal(detail.id, sale.id);
    assert.deepEqual(detail.commission, worker === visitor ? original.commission : null);
    const listed = await listTransactions();
    assert.deepEqual(listed.rows.find((row) => row.id === sale.id).commission, detail.commission);
    assert.ok((await replaceSale(sale.id, "Correction", original)).error);
    if (worker === visitor) {
      const personal = await listTransactions({
        from: "2026-12-18",
        search: "TXN-000001",
        branch: other,
        status: "VOIDED",
      });
      assert.deepEqual(personal.filters, { from: "2026-12-18" });
      assert.equal(personal.rows.length, 4);
      assert.ok(personal.rows.every((row) => row.barberId === visitor.id));
      assert.ok(ids(personal.rows).includes(away.id));
      assert.deepEqual(personal.locations, []);
      assert.deepEqual(personal.providers, []);
      assert.equal((await listTransactions({ from: "2026-12-17" })).rows.length, 0);
      assert.equal(
        (await listTransactions({ from: "2026-12-17", to: "2026-12-18" })).rows.length,
        4,
      );
      assert.equal(await getTransaction(self.id), undefined);
      assert.equal((await listTransactions({ barber: manager.id })).rows.length, 0);
    } else {
      for (const search of ["Home", "Test BARBER"]) {
        assert.ok(ids((await listTransactions({ search })).rows).includes(sale.id));
      }
      assert.equal(await getTransaction(away.id), undefined);
      assert.equal((await listTransactions({ branch: other })).rows.length, 0);
      assert.ok(!(await listTransactions()).locations.some((row) => row.id === other));
    }
    assert.ok((await voidSale(worker === manager ? self.id : sale.id, "Test")).error);
  }
  account = manager;
  assert.ok((await voidSale(away.id, "Test")).error);
  const transaction = db.transaction.bind(db);
  const attempts = await transaction(async (tx) => {
    db.transaction = (run) => run(tx);
    try {
      return await Promise.all([
        voidSale(duplicate.id, "Duplicate"),
        voidSale(duplicate.id, "Duplicate"),
      ]);
    } finally {
      db.transaction = transaction;
    }
  });
  assert.equal(attempts.filter((r) => r.id).length, 1);
  assert.equal((await listTransactions({ status: "VOIDED" })).rows.length, 1);
  await checkPosTotals(3, 12, 11000n, 25000n);
  assert.equal((await query("select * from audit_logs where action='SALE_VOIDED'")).length, 1);
  setSystemTime(new Date("2026-12-19T00:00:00Z"));
  assert.ok((await voidSale(sale.id, "Previous day")).error);
  account = cashier;
  assert.equal(await getTransaction(sale.id), undefined);
  assert.equal((await listTransactions()).rows.length, 0);
  account = owner;
  selected = other;
  await query("update attendance set departed_at=arrived_at where user_id=$1", [visitor.id]);
  const [added] = await query(
    "insert into services (category_id,name,price_pesewas) select id,'Shave',1200 from service_categories limit 1 returning id",
  );
  await query(
    "insert into service_branch_settings(service_id,branch_id,price_pesewas) values ($1,$2,1500)",
    [added.id, home],
  );
  const quote = {
    items: [
      { ...original.items.find((item) => item.serviceName === "Cut"), quantity: 2 },
      { serviceId: added.id, serviceName: "Shave", pricePesewas: 1500, quantity: 1 },
    ],
    totalPesewas: 7500,
  };
  const replace = (input) => replaceSale(sale.id, " Wrong items ", input);
  assert.ok((await replace({ ...quote, totalPesewas: 1 })).error);
  assert.ok(
    (
      await replace({
        ...quote,
        items: [quote.items[0], { ...quote.items[1], pricePesewas: 1200 }],
        totalPesewas: 7200,
      })
    ).refresh,
  );
  assert.ok((await replace(original)).error);
  await query(
    "alter table audit_logs add constraint block_void check (action <> 'SALE_VOIDED') not valid",
  );
  assert.ok((await replace(quote)).error);
  selected = home;
  const unchanged = await getSalesSummary({ period: "yesterday" });
  assert.deepEqual(unchanged.totals, { transactions: 3, services: 12, revenue: 36000n, voids: 1 });
  assert.equal((await getSalesSummary()).totals.transactions, 0);
  account = manager;
  assert.equal((await getMyPerformance({ period: "yesterday" })).totals.revenue, 11000n);
  account = owner;
  assert.equal((await getTransaction(sale.id)).status, "APPROVED");
  assert.equal(
    (await query("select * from haircut_transactions where replaces_id=$1", [sale.id])).length,
    0,
  );
  await query("alter table audit_logs drop constraint block_void");
  selected = other;
  const result = await replace(quote);
  assert.ok(result.id, result.error);
  const replacement = await getTransaction(result.id);
  assert.equal(replacement.paymentMethod, original.paymentMethod);
  assert.equal(replacement.commission.agreementId, original.commission.agreementId);
  assert.equal(replacement.commission.amountPesewas, 3000n);
  assert.equal((await getTransaction(sale.id)).commission, null);
  account = visitor;
  const earnings = (await getMyPerformance({ period: "yesterday" })).commissions;
  assert.equal(earnings.byBranch.get(home), 8600n);
  assert.equal(earnings.byBranch.get(other), 1200n);
  assert.equal(earnings.totalPesewas, 9800n);
  const { getMyEarnings } = await import("./src/server/services/payroll.ts");
  const { reportRange } = await import("./src/server/services/reports.ts");
  const yesterday = reportRange({ period: "yesterday" }, new Date());
  const refreshedEarnings = await getMyEarnings(yesterday);
  assert.equal(refreshedEarnings.commission, 9800n);
  assert.equal(refreshedEarnings.branches.length, 2);
  assert.equal(
    refreshedEarnings.activity.some((row) => row.id === sale.id),
    false,
  );
  assert.equal(refreshedEarnings.activity.find((row) => row.id === result.id).amount, 3000n);
  await scheduled.at(-1)();
  assert.ok(signals.at(-1).channels.includes("private-account-" + visitor.id));
  assert.deepEqual(signals.at(-1).payload, {});
  account = owner;
  assert.equal(replacement.links[0].id, sale.id);
  assert.equal(replacement.totalPesewas, 7500);
  assert.equal(replacement.branchId, home);
  assert.equal(replacement.barberId, visitor.id);
  assert.deepEqual(replacement.serviceTime, original.serviceTime);
  assert.equal((await getTransaction(sale.id)).voidReason, "Wrong items");
  assert.equal((await getTransaction(sale.id)).links[0].id, result.id);
  assert.ok((await replace(quote)).error);
  selected = home;
  const corrected = await getSalesSummary({ period: "yesterday" });
  assert.deepEqual(corrected.totals, { transactions: 3, services: 11, revenue: 32500n, voids: 2 });
  setSystemTime(new Date("2026-12-18T09:00:00Z"));
  await checkPosTotals(3, 11, 11000n, 21500n);
  setSystemTime(new Date("2026-12-19T00:00:00Z"));
  assert.equal(corrected.barbers.find((row) => row.id === visitor.id).revenue, 21500n);
  await query(
    "insert into haircut_transactions (submission_id,operator_id,branch_id,barber_id,service_time,total_pesewas) select gen_random_uuid(),$1,$2,$3,'2026-12-18T09:00:00Z',3000 from generate_series(1,20)",
    [owner.id, home, visitor.id],
  );
  const first = await listTransactions();
  const second = await listTransactions({ page: "2" });
  assert.ok(first.hasNext);
  assert.equal(first.rows.length, 20);
  assert.equal(new Set(ids([...first.rows, ...second.rows])).size, 26);
  selected = home;
  setSystemTime(new Date("2026-12-18T09:00:00Z"));
  await query("update attendance set departed_at=null where user_id=$1", [visitor.id]);
  console.log(
    "Transaction scope, filters, pagination, overlapping voids, worker retention and audited replacements after checkout passed",
  );
}

async function verifyDeductions(workers) {
  const [manager, cashier, barber] = workers;
  const data = new FormData();
  data.set("amount", "10.05");
  data.set("reason", "  Damaged equipment  ");
  data.set("workerId", barber.id);
  const save = (id = crypto.randomUUID()) => saveDeduction({ kind: "create", id }, data);
  for (const worker of workers) {
    account = worker;
    await assert.rejects(save(), /Owner required/);
    await assert.rejects(listDeductionWorkers(), /Owner required/);
    const own = await listDeductions({ worker: worker === barber ? cashier.id : barber.id });
    assert.equal(own.rows.length, 1);
    assert.equal(own.rows[0].worker.id, worker.id);
    assert.deepEqual(own.workers, []);
  }
  account = owner;
  assert.deepEqual(ids(await listDeductionWorkers()), ids(workers));
  const { totals, operations } = await getSalesSummary();
  selected = undefined;
  const consolidated = await getSalesSummary();
  selected = home;
  for (const invalid of ["", "0", "-5", "0.005", "1e2", "21474836.48"]) {
    data.set("amount", invalid);
    assert.ok((await save()).fieldErrors.amount);
  }
  data.set("amount", "10.05");
  for (const invalid of ["  ", "x".repeat(501)]) {
    data.set("reason", invalid);
    assert.ok((await save()).fieldErrors.reason);
  }
  data.set("reason", "  Damaged equipment  ");
  data.set("workerId", owner.id);
  assert.ok((await save()).error);
  data.set("workerId", manager.id);
  await query("update users set status='SUSPENDED' where id=$1", [manager.id]);
  assert.ok((await save()).error);
  await query("update users set status='ACTIVE' where id=$1", [manager.id]);
  await query(
    "alter table audit_logs add constraint block_manual check (action <> 'MANUAL_DEDUCTION_CREATED') not valid",
  );
  const before = scheduled.length;
  assert.ok((await save()).error);
  assert.equal(scheduled.length, before);
  await query("alter table audit_logs drop constraint block_manual");
  assert.equal((await listDeductions()).rows.length, workers.length);
  for (const worker of workers) {
    const id = crypto.randomUUID();
    data.set("workerId", worker.id);
    await assert.rejects(save(id), { message: "redirect /deductions?saved=1&worker=" + worker.id });
    await scheduled.at(-1)();
    assert.deepEqual(signals.at(-1), {
      channels: ["private-owner", "private-account-" + worker.id],
      event: "changed",
      payload: {},
    });
    assert.ok((await save(id)).error);
    account = worker;
    const history = await listDeductions({
      from: "2026-12-18",
      to: "2026-12-18",
      worker: owner.id,
    });
    assert.equal(history.rows.length, 2);
    const manual = history.rows.find((row) => row.id === id);
    assert.equal(manual.worker.id, worker.id);
    assert.equal(manual.reason, "Damaged equipment");
    assert.equal(manual.minutesLate, null);
    assert.equal(manual.amountPesewas, 1005);
    assert.equal(history.total, worker === cashier ? 1505n : 4005n);
    account = owner;
  }
  const events = await query(
    "select actor_id, new_values from audit_logs where action='MANUAL_DEDUCTION_CREATED'",
  );
  assert.equal(events.length, workers.length);
  assert.ok(
    events.every((row) => row.actor_id === owner.id && row.new_values.amountPesewas === 1005),
  );
  assert.equal((await listDeductions({ worker: manager.id })).rows.length, 2);
  assert.equal((await listDeductions({ to: "2026-12-17" })).rows.length, 0);
  assert.ok((await listDeductions({ from: "2026-02-30" })).invalidDates);
  assert.equal((await listDeductions()).rows.length, workers.length * 2);
  await verifyDeductionChanges(workers);
  const after = await getSalesSummary();
  assert.deepEqual(after.totals, totals);
  assert.deepEqual(after.operations, operations);
  selected = undefined;
  const all = await getSalesSummary();
  assert.deepEqual(all.totals, consolidated.totals);
  assert.deepEqual(all.operations, consolidated.operations);
  selected = home;
  console.log(
    "Manual deductions for all roles, mixed history, privacy, audit rollback, retries and unchanged financial reports passed",
  );
}

async function verifyDeductionChanges(workers) {
  const [manager, cashier] = workers;
  const history = () =>
    listDeductions({ worker: cashier.id, from: "2026-12-18", to: "2026-12-18" });
  const { rows } = await history();
  const manual = rows.find((row) => row.minutesLate === null);
  const automatic = rows.find((row) => row.minutesLate === 10);
  const attendanceCharge = async () =>
    (await getAttendancePage()).own.find((row) => row.day === automatic.effectiveDate).deduction;
  account = cashier;
  assert.equal((await attendanceCharge()).amountPesewas, 500);
  assert.equal((await attendanceCharge()).voidedAt, null);
  const change = new FormData();
  change.set("workerId", manager.id);
  change.set("amount", "2.25");
  change.set("reason", "Adjusted lateness");
  change.set("changeReason", "  Approved adjustment  ");
  const id = crypto.randomUUID();
  const correct = () => saveDeduction({ kind: "correct", id, originalId: automatic.id }, change);
  const cancel = (originalId) => saveDeduction({ kind: "void", originalId }, change);
  for (const worker of workers) {
    account = worker;
    await assert.rejects(correct(), /Owner required/);
    await assert.rejects(cancel(manual.id), /Owner required/);
    assert.equal((await listDeductions({}, automatic.id)).rows.length, 0);
  }
  account = owner;
  change.set("changeReason", "   ");
  assert.ok((await correct()).fieldErrors.changeReason);
  assert.ok((await cancel(manual.id)).fieldErrors.changeReason);
  change.set("changeReason", "  Approved adjustment  ");
  change.set("amount", "0");
  assert.ok((await correct()).fieldErrors.amount);
  change.set("amount", "5.00");
  change.set("reason", automatic.reason);
  assert.ok((await correct()).error);
  change.set("amount", "2.25");
  change.set("reason", "Adjusted lateness");
  await query(
    "alter table audit_logs add constraint block_correction check (action <> 'DEDUCTION_CORRECTED') not valid",
  );
  const before = scheduled.length;
  assert.ok((await correct()).error);
  assert.equal(scheduled.length, before);
  await query("alter table audit_logs drop constraint block_correction");
  assert.deepEqual((await history()).rows, rows);
  assert.equal((await listDeductions({}, automatic.id)).rows.length, 1);
  setSystemTime(new Date("2026-12-19T09:00:00Z"));
  await assert.rejects(correct(), {
    message: "redirect /deductions?saved=correct&worker=" + cashier.id,
  });
  assert.ok((await correct()).error);
  assert.ok((await cancel(automatic.id)).error);
  assert.equal((await listDeductions({}, automatic.id)).rows.length, 0);
  account = cashier;
  const corrected = await history();
  assert.equal(corrected.total, 1230n);
  assert.equal(corrected.rows.length, 3);
  const original = corrected.rows.find((row) => row.id === automatic.id);
  assert.equal(original.amountPesewas, 500);
  assert.equal(original.minutesLate, 10);
  assert.equal(original.voidReason, "Approved adjustment");
  assert.equal(original.replacementAmount, 225);
  const replacement = corrected.rows.find((row) => row.id === id);
  assert.equal(replacement.replacesId, automatic.id);
  assert.equal(replacement.worker.id, cashier.id);
  assert.equal(replacement.reason, "Adjusted lateness");
  assert.equal(replacement.effectiveDate, automatic.effectiveDate);
  assert.ok((await attendanceCharge()).voidedAt);
  account = owner;
  const [event] = await query(
    "select actor_id, previous_values, new_values from audit_logs where entity_id=$1 and action='DEDUCTION_VOIDED'",
    [automatic.id],
  );
  assert.equal(event.actor_id, owner.id);
  assert.equal(event.previous_values.amountPesewas, 500);
  assert.equal(event.new_values.replacementId, id);
  assert.equal(event.new_values.voidReason, "Approved adjustment");
  assert.ok(event.new_values.voidedAt);
  change.set("changeReason", "Waived");
  for (const target of [manual.id, id]) {
    await assert.rejects(cancel(target), {
      message: "redirect /deductions?saved=void&worker=" + cashier.id,
    });
    assert.ok((await cancel(target)).error);
  }
  account = cashier;
  const cancelled = await history();
  assert.equal(cancelled.total, 0n);
  assert.ok(cancelled.rows.every((row) => row.voidedAt));
  assert.equal(cancelled.rows.find((row) => row.id === manual.id).voidReason, "Waived");
  account = owner;
  const managerHistory = () => listDeductions({ worker: manager.id });
  const originalManual = (await managerHistory()).rows.find((row) => row.minutesLate === null);
  const correction = { kind: "correct", originalId: originalManual.id, id: crypto.randomUUID() };
  change.set("reason", originalManual.reason);
  change.set("changeReason", "Incorrect amount");
  change.set("amount", "7.50");
  await assert.rejects(saveDeduction(correction, change), {
    message: "redirect /deductions?saved=correct&worker=" + manager.id,
  });
  assert.equal((await managerHistory()).total, 3750n);
  setSystemTime(new Date("2026-12-18T09:00:00Z"));
  console.log(
    "Deduction corrections, voids, stale submissions, privacy, original dates, zero totals and audit rollback passed",
  );
}

async function verifyExpenses(manager, cashier, visitor) {
  const data = new FormData();
  data.set("description", "Cleaning supplies");
  data.set("receiptReference", "R-10");
  data.set("title", "Other branch supplies");
  const create = { kind: "create", id: crypto.randomUUID(), branchId: home };
  const save = (action) => saveExpense(action, data);
  const saved = (action) =>
    assert.rejects(save(action), { message: "redirect /expenses?saved=" + action.kind });
  const results = async () => (await getSalesSummary()).operations;
  account = visitor;
  await assert.rejects(listExpenses(), /redirect/);
  await assert.rejects(save(create), /redirect/);
  assert.equal(await results(), undefined);
  account = owner;
  selected = undefined;
  data.set("amount", "30.05");
  assert.ok((await save(create)).error);
  selected = other;
  const elsewhere = { ...create, id: crypto.randomUUID(), branchId: other };
  await saved(elsewhere);
  assert.deepEqual(await results(), { costs: 3005n, profit: -3005n, marginHundredths: null });
  const expenseOnly = await getBusinessSummary();
  assert.equal(expenseOnly.performance.trend[8].revenue, 0n);
  assert.equal(expenseOnly.performance.trend[8].costs, 0n);
  selected = undefined;
  const consolidated = await getBusinessSummary({
    period: "custom",
    from: "2027-01-04",
    to: "2027-01-05",
  });
  assert.equal(consolidated.performance.locations.find((row) => row.id === other).profit, -3005n);
  assert.equal(consolidated.performance.locations.find((row) => row.id === home).profit, 9015n);
  assert.equal(consolidated.performance.trend[0].costs, 3005n);
  assert.equal(consolidated.performance.trend[1].revenue, 0n);
  assert.equal(consolidated.operations.profit, 6010n);
  selected = home;
  account = manager;
  assert.ok((await save({ ...elsewhere, id: crypto.randomUUID() })).error);
  assert.equal((await listExpenses()).rows.length, 0);
  for (const amount of ["0", "-1", "1.005", "1e2", "21474836.48", ""]) {
    data.set("amount", amount);
    assert.ok((await save(create)).fieldErrors.amount);
  }
  data.set("amount", "30.05");
  for (const title of [" ", "a".repeat(101)]) {
    data.set("title", title);
    assert.ok((await save(create)).fieldErrors.title);
  }
  data.set("title", "  Detergent  ");
  // A stale or manually submitted date cannot override the server clock.
  data.set("expenseDate", "2027-01-05");
  await saved(create);
  data.delete("expenseDate");
  assert.ok((await save(create)).error);
  assert.deepEqual(await results(), { costs: 3005n, profit: 6010n, marginHundredths: 6667n });
  const history = await listExpenses({
    from: "2027-01-04",
    to: "2027-01-04",
    search: "ETER",
  });
  assert.equal(history.rows.length, 1);
  assert.equal(history.canVoid, true);
  assert.equal(history.rows[0].receiptReference, "R-10");
  assert.equal(history.rows[0].title, "Detergent");
  assert.deepEqual(history.summary, { total: 3005n, count: 1 });
  assert.equal((await listExpenses({ search: "clean" })).rows.length, 1);
  assert.equal((await listExpenses({ search: "%" })).rows.length, 0);
  assert.equal((await listExpenses({ to: "2027-01-03" })).rows.length, 0);
  assert.ok((await listExpenses({ from: "2027-02-29" })).invalidDates);
  const correction = {
    kind: "correct",
    id: crypto.randomUUID(),
    branchId: home,
    originalId: create.id,
  };
  data.set("amount", "100.01");
  data.set("reason", "  ");
  assert.ok((await save(correction)).fieldErrors.reason);
  data.set("reason", "Wrong amount");
  assert.ok((await save({ ...correction, originalId: elsewhere.id })).error);
  await query(
    "alter table audit_logs add constraint block_expense check (action <> 'EXPENSE_CREATED') not valid",
  );
  const before = scheduled.length;
  assert.ok((await save(correction)).error);
  await query("alter table audit_logs drop constraint block_expense");
  assert.equal(scheduled.length, before);
  assert.equal((await results()).costs, 3005n);
  await saved(correction);
  assert.ok((await save(correction)).error);
  assert.deepEqual(await results(), { costs: 10001n, profit: -986n, marginHundredths: -1094n });
  const rows = (await listExpenses()).rows;
  assert.equal(rows.find((row) => row.id === create.id).voidReason, "Wrong amount");
  assert.equal(rows.find((row) => row.id === correction.id).replacesId, create.id);
  account = owner;
  selected = undefined;
  assert.deepEqual(await results(), { costs: 13006n, profit: -3991n, marginHundredths: -4427n });
  assert.equal((await getSalesSummary({ period: "yesterday" })).operations.costs, 0n);
  account = cashier;
  selected = home;
  assert.equal(await results(), undefined);
  assert.equal((await listExpenses()).canVoid, false);
  assert.equal((await listExpenses({}, elsewhere.id)).rows.length, 0);
  assert.ok((await save({ ...elsewhere, id: crypto.randomUUID() })).error);
  assert.ok(
    (await save({ ...correction, id: crypto.randomUUID(), originalId: elsewhere.id })).error,
  );
  const cashierView = await listExpenses();
  assert.equal(cashierView.summary, undefined);
  assert.equal(cashierView.rows.find((row) => row.id === correction.id).canCorrect, false);
  assert.equal(cashierView.rows.find((row) => row.id === create.id).corrected, true);
  assert.equal((await listExpenses({}, correction.id)).rows.length, 0);
  data.set("title", "detergent");
  data.delete("description");
  data.delete("receiptReference");
  assert.ok(
    (await save({ ...correction, id: crypto.randomUUID(), originalId: correction.id })).error,
  );
  assert.deepEqual(await findExpenseTitles(other, "branch"), []);
  assert.deepEqual(await findExpenseTitles(home, "branch"), []);
  const purchase = { ...create, id: crypto.randomUUID() };
  data.set("expenseDate", "2027-01-03");
  await saved(purchase);
  data.delete("expenseDate");
  assert.equal((await findExpenseTitles(home, "DeTer")).length, 1);
  const [own] = (await listExpenses({}, purchase.id)).rows;
  assert.equal(own.canCorrect, true);
  assert.equal(own.expenseDate, "2027-01-04");
  assert.equal(own.description, null);
  const replacement = { ...correction, id: crypto.randomUUID(), originalId: purchase.id };
  data.set("amount", "15.00");
  setSystemTime(new Date("2027-01-05T00:00:00Z"));
  assert.equal((await listExpenses({ from: "2027-01-04" })).rows.length, 0);
  assert.equal((await listExpenses({}, purchase.id)).rows.length, 0);
  assert.ok((await save(replacement)).error);
  setSystemTime(new Date("2027-01-04T10:00:00Z"));
  data.set("title", "Mop");
  await saved(replacement);
  const cashierVoid = { kind: "void", branchId: home, originalId: replacement.id };
  await assert.rejects(save(cashierVoid), /redirect/);
  assert.ok((await changeExpense(home, { ...cashierVoid, reason: "Duplicate" })).error);
  const [updated] = (await listExpenses({}, replacement.id)).rows;
  assert.equal(updated.replacesId, purchase.id);
  assert.equal(updated.amountPesewas, 1500);
  account = manager;
  assert.equal((await results()).costs, 11501n);
  await saved(cashierVoid);
  assert.deepEqual(await findExpenseTitles(home, "mop"), []);
  const cancelled = await listExpenses({ search: "mop" });
  assert.deepEqual(cancelled.summary, { total: 0n, count: 0 });
  assert.equal(cancelled.rows[0].corrected, false);
  account = owner;
  const cancel = { kind: "void", branchId: home, originalId: correction.id };
  await saved(cancel);
  assert.ok((await save(cancel)).error);
  assert.equal((await results()).costs, 0n);
  const audits = await query("select actor_id from audit_logs where entity_type='EXPENSE'");
  assert.equal(audits.length, 9);
  assert.equal(audits.filter((row) => row.actor_id === cashier.id).length, 3);
  account = manager;
  data.set("title", "Late purchase");
  const late = { ...create, id: crypto.randomUUID() };
  setSystemTime(new Date("2027-01-04T23:59:59Z"));
  await saved(late);
  setSystemTime(new Date("2027-01-05T00:00:00Z"));
  data.set("amount", "12.50");
  const revised = { ...correction, id: crypto.randomUUID(), originalId: late.id };
  await saved(revised);
  assert.equal((await listExpenses({}, revised.id)).rows[0].expenseDate, "2027-01-04");
  const nextDay = { ...create, id: crypto.randomUUID() };
  await saved(nextDay);
  assert.equal((await listExpenses({}, nextDay.id)).rows[0].expenseDate, "2027-01-05");
  setSystemTime(new Date("2027-01-04T10:00:00Z"));
  await query(
    "insert into expenses (branch_id,title,amount_pesewas,expense_date,recorded_by) select $1,'Filter test '||n,100,'2027-01-03',$2 from generate_series(1,22) n",
    [home, manager.id],
  );
  assert.equal((await findExpenseTitles(home, "filter test")).length, 5);
  const filtered = await listExpenses({
    search: "test",
    from: "2027-01-03",
    to: "2027-01-03",
    page: "2",
  });
  assert.equal(filtered.rows.length, 2);
  assert.deepEqual(filtered.summary, { total: 2200n, count: 22 });
  account = owner;
  console.log(
    "Expense titles, suggestions, scoped search, totals, retries, audit rollback, corrections, voids and cashier restrictions passed",
  );
}

async function verifyPayrollReport(worker, cashier) {
  account = owner;
  selected = undefined;
  setSystemTime(new Date("2027-04-02T12:00:00Z"));
  const [{ version }] = await query(
    `insert into compensation_agreements
      (worker_id,commission_bps,commission_frequency,salary_pesewas,salary_frequency,weekly_payday,monthly_payday,recovery_bps,recorded_by,effective_at)
      values ($1,3000,'WEEKLY',600000,'DAILY',1,0,10000,$2,'2027-04-01T00:00Z') returning version`,
    [worker.id, owner.id],
  );
  await query(
    "insert into salary_shares (agreement_id,branch_id,share_bps) values ($1,$2,2500),($1,$3,7500)",
    [version, home, other],
  );
  await query(
    `insert into haircut_transactions (submission_id,operator_id,branch_id,barber_id,service_time,total_pesewas)
      values (gen_random_uuid(),$1,$2,$4,'2027-04-02T08:00Z',3000000),
             (gen_random_uuid(),$1,$3,$4,'2027-04-02T09:00Z',2000000)`,
    [owner.id, home, other, worker.id],
  );
  await query(
    "insert into expenses (branch_id,title,amount_pesewas,expense_date,recorded_by) values ($1,'Rent',800000,'2027-04-02',$2)",
    [home, owner.id],
  );
  await query(
    `insert into payroll_bonuses (id,worker_id,entry_date,amount_pesewas,recorded_by,reason)
      values (gen_random_uuid(),$1,'2027-04-02',50000,$2,'Target'),
             (gen_random_uuid(),$1,'2027-04-01',10001,$2,'No commission')`,
    [worker.id, owner.id],
  );
  const [{ id: deduction }] = await query(
    "insert into barber_deductions (barber_id,effective_date,reason,amount_pesewas,recorded_by) values ($1,'2027-04-02','Tools',110000,$2) returning id",
    [worker.id, owner.id],
  );
  await query(
    `insert into payroll_recoveries (worker_id,period,payday,source_id,deduction_id,advance_id,amount_pesewas,recorded_by)
      values ($1,'salary#1','2027-04-02',$2,$2,null,110000,$3),
             ($1,'salary#2','2027-04-02',$2,$2,null,-10000,$3),
             ($1,'advance','2027-04-02',$4,null,$4,30000,$3)`,
    [worker.id, deduction, owner.id, crypto.randomUUID()],
  );
  const report = await getBusinessSummary({ compare: "previous" });
  const { payroll, locations, unallocated, comparison } = report.performance;
  const workforce = await getWorkforceSummary({ worker: worker.id });
  assert.equal(workforce.totals.revenue, 5000000n);
  assert.equal(workforce.totals.commission, 1500000n);
  assert.equal(report.operations.profit, 4200000n);
  assert.deepEqual(payroll, {
    salary: 600000n,
    commission: 1500000n,
    bonuses: 50000n,
    leavePay: 0n,
    recovered: 100000n,
    profit: 2150000n,
    marginHundredths: 4300n,
  });
  assert.equal(comparison.payroll.marginHundredths, null);
  assert.equal(comparison.payroll.profit, -610001n);
  assert.equal(comparison.unallocatedImpact, -10001n);
  assert.equal(
    locations.reduce((sum, r) => sum + r.payroll.profit, unallocated.profit),
    payroll.profit,
  );
  assert.deepEqual(locations.find((r) => r.id === home).payroll, {
    salary: 150000n,
    commission: 900000n,
    bonuses: 30000n,
    leavePay: 0n,
    recovered: 60000n,
    profit: 1180000n,
    marginHundredths: 3933n,
  });
  const prior = (await getBusinessSummary({ period: "yesterday" })).performance;
  assert.equal(prior.unallocated.bonuses, 10001n);
  assert.equal(
    prior.locations.reduce((sum, r) => sum + r.payroll.profit, prior.unallocated.profit),
    prior.payroll.profit,
  );
  selected = home;
  const local = (await getBusinessSummary({ compare: "previous" })).performance;
  assert.equal((await getWorkforceSummary({ worker: worker.id })).totals.commission, 900000n);
  assert.deepEqual(local.payroll, locations.find((r) => r.id === home).payroll);
  assert.equal(local.unallocated, undefined);
  assert.equal(local.comparison.payroll.profit, -150000n);
  account = cashier;
  const { payrollCosts } = await import("./src/server/services/payroll.ts");
  await assert.rejects(payrollCosts(db, report.range, new Date()), /Owner required/);
  console.log(
    "Owner profit after payroll, signed recoveries, branch allocation, prior period and zero revenue passed",
  );
}

async function verifyReports(manager, cashier, visitor, office) {
  account = owner;
  assert.deepEqual(ids((await getSalesSummary()).active), [manager.id, visitor.id].sort());
  await assert.rejects(getMyPerformance(), /redirect/);
  account = office;
  await assert.rejects(getWorkforceSummary({}), /Owner required/);
  await assert.rejects(getMyPerformance(), /redirect/);
  account = cashier;
  await assert.rejects(getMyPerformance(), /redirect/);
  account = owner;
  // Use a new period so the history pagination fixtures cannot affect these totals.
  setSystemTime(new Date("2027-01-04T10:00:00Z"));
  const [{ id: service }] = await query("select id from services where name='New cut'");
  for (const [time, branch, barber, quantity] of [
    ["2026-12-31T23:59:59Z", other, visitor.id, 1],
    ["2027-01-03T23:59:59Z", home, visitor.id, 2],
    ["2027-01-04T00:00:00Z", home, visitor.id, 3],
    ["2027-01-04T08:30:00Z", other, manager.id, 4],
  ]) {
    const [sale] = await query(
      "insert into haircut_transactions (submission_id,operator_id,branch_id,barber_id,service_time,total_pesewas) values (gen_random_uuid(),$1,$2,$3,$4,$5) returning id",
      [owner.id, branch, barber, time, quantity * 3005],
    );
    await query(
      "insert into haircut_transaction_items (transaction_id,service_id,service_name,quantity,price_pesewas) values ($1,$2,'Original cut',$3,3005)",
      [sale.id, service, quantity],
    );
  }
  await query(
    "insert into attendance (user_id,branch_id,day,arrived_at,departed_at,status) values ($1,$2,'2027-01-03','2027-01-03T08:00:00Z','2027-01-03T17:15:00Z','APPROVED'),($1,$2,'2027-01-04','2027-01-04T00:00:00Z',null,'CLOCKED_IN')",
    [visitor.id, home],
  );
  selected = undefined;
  for (const [period, transactions, services] of [
    ["today", 2, 7],
    ["yesterday", 1, 2],
    ["week", 2, 7],
    ["last-week", 2, 3],
    ["month", 3, 9],
    ["year", 3, 9],
  ]) {
    assert.deepEqual(
      (await getSalesSummary({ period })).totals,
      { transactions, services, revenue: BigInt(services * 3005), voids: 0 },
      period,
    );
  }
  const range = { period: "custom", from: "2027-01-03", to: "2027-01-04" };
  const team = await getWorkforceSummary({ ...range, worker: visitor.id });
  assert.equal(team.total, 1);
  assert.equal(team.totals.services, 5);
  assert.equal(team.totals.revenue, 15025n);
  assert.equal(team.totals.present, 2);
  assert.equal(team.totals.late, 0);
  assert.ok((await getWorkforceSummary({ ...range, to: "2027-01-01" })).error);
  selected = other;
  const visiting = await getWorkforceSummary({ ...range, worker: visitor.id });
  assert.equal(visiting.totals.missing, 0);
  assert.equal(visiting.totals.waiting, 0);
  assert.equal(visiting.totals.present, 0);
  assert.equal(visiting.totals.services, 0);
  selected = undefined;
  assert.equal((await getSalesSummary({ compare: "previous" })).performance, undefined);
  const ownerView = await getBusinessSummary();
  assert.equal(ownerView.active, undefined);
  assert.equal(ownerView.performance.comparison, undefined);
  assert.equal(ownerView.performance.hourly, true);
  assert.equal(ownerView.performance.trend[8].revenue, 12020n);
  assert.equal(ownerView.performance.heat[0].customers, 1);
  assert.equal(ownerView.performance.trend.length, 11);
  assert.deepEqual(ids(ownerView.performance.locations), [home, other].sort());
  const week = await getBusinessSummary({ period: "week", compare: "previous" });
  assert.equal(week.range.to, "2027-01-04");
  assert.equal(week.performance.comparison.range.from, "2026-12-28");
  assert.equal(week.performance.comparison.range.to, "2026-12-28");
  const year = await getBusinessSummary({ period: "last-year", compare: "previous" });
  assert.equal(year.range.from, "2026-01-01");
  assert.equal(year.range.to, "2026-12-31");
  assert.equal(year.performance.trend.length, 12);
  assert.equal(year.performance.trend[11].revenue, 98505n);
  assert.equal(year.performance.comparison.range.from, "2025-01-01");
  assert.equal(year.performance.comparison.range.to, "2025-12-31");
  const single = await getBusinessSummary({
    period: "custom",
    from: range.to,
    compare: "custom",
    compareFrom: range.from,
  });
  assert.equal(single.performance.comparison.totals.revenue, 6010n);
  assert.equal(single.performance.comparison.operations.profit, 6010n);
  assert.equal(single.totals.revenue, ownerView.totals.revenue);
  assert.ok(
    (await getBusinessSummary({ compare: "custom", compareFrom: range.to, compareTo: range.from }))
      .error,
  );
  assert.ok((await getBusinessSummary({ compare: ["custom", "previous"] })).error);
  const prior = (await getBusinessSummary({ ...range, compare: "previous" })).performance
    .comparison;
  assert.equal(prior.range.from, "2027-01-01");
  assert.equal(prior.range.to, "2027-01-02");
  setSystemTime(new Date("2028-02-29T12:00:00Z"));
  const leap = await getBusinessSummary({ period: "year", compare: "previous" });
  assert.equal(leap.performance.comparison.range.to, "2027-02-28");
  const feb = await getBusinessSummary({ period: "month", compare: "previous" });
  assert.equal(feb.performance.comparison.range.to, "2028-01-31");
  setSystemTime(new Date("2027-01-04T10:00:00Z"));
  assert.equal((await getSalesSummary(range)).totals.revenue, 27045n);
  assert.equal((await getSalesSummary({ period: "last-month" })).totals.revenue, 98505n);
  assert.ok((await getSalesSummary({ ...range, from: "2027-02-29" })).error);
  assert.ok((await getSalesSummary({ ...range, to: "2027-01-01" })).error);
  assert.deepEqual(
    (await getSalesSummary({ ...range, from: "2027-01-01", to: "2027-01-02" })).totals,
    { transactions: 0, services: 0, revenue: 0n, voids: 0 },
  );
  selected = other;
  assert.equal((await getSalesSummary()).totals.services, 4);
  const local = await getBusinessSummary({ compare: "previous" });
  assert.deepEqual(local.performance.locations, []);
  assert.equal(local.performance.comparison.totals.revenue, 0n);
  account = cashier;
  const today = await getBusinessSummary({ period: "year" });
  assert.equal(today.totals.services, 3);
  assert.equal(today.barbers, undefined);
  assert.equal(today.performance, undefined);
  assert.deepEqual(ids(today.active), [visitor.id]);
  account = manager;
  assert.equal((await getBusinessSummary({ compare: "previous" })).performance, undefined);
  assert.equal((await getSalesSummary()).totals.services, 3);
  assert.equal((await getMyPerformance()).totals.services, 4);
  account = visitor;
  assert.equal((await getSalesSummary()).totals.services, 0);
  const personal = await getMyPerformance(range);
  assert.equal(personal.totals.services, 5);
  assert.equal(personal.attendanceSummary.present, 2);
  assert.equal(personal.locations[0].present, 2);
  assert.deepEqual(personal.popular, [{ id: service, name: "Original cut", quantity: 5 }]);
  assert.equal(personal.daily.get("2027-01-04").revenue, 9015n);
  assert.equal(personal.weekly.get("2026-12-28").services, 2);
  assert.equal(personal.weekly.get("2027-01-04").services, 3);
  const acrossBranches = await getMyPerformance({ ...range, from: "2026-12-31" });
  assert.equal(acrossBranches.locations.length, 2);
  assert.equal(acrossBranches.totals.services, 6);
  account = owner;
  const [onlySale] = (await listTransactions({ branch: other, from: "2027-01-04" })).rows;
  assert.ok((await voidSale(onlySale.id, "Duplicate service")).id);
  const voidOnly = await getSalesSummary();
  assert.deepEqual(voidOnly.totals, { transactions: 0, services: 0, revenue: 0n, voids: 1 });
  assert.equal(voidOnly.barbers[0].voids, 1);
  account = manager;
  const voided = await getMyPerformance();
  assert.deepEqual(voided.totals, voidOnly.totals);
  assert.equal(voided.popular.length, 0);
  await verifyExpenses(manager, cashier, visitor);
  selected = home;
  setSystemTime(new Date("2026-12-18T09:00:00Z"));
  console.log(
    "Role-scoped reports, midnight, Monday, month and year boundaries, replacements, historical prices, trends and attendance days passed",
  );
}

async function verifyTimeOff(manager, cashier) {
  const { saveTimeOff, submitAttendance, timeOffPage } =
    await import("./src/server/services/attendance.ts");
  const { getPeriodEarnings, getMyEarnings, payrollCosts } =
    await import("./src/server/services/payroll.ts");
  const form = (values) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(values)) f.set(k, v);
    return f;
  };
  const send = async (data) => {
    const review = await saveTimeOff(data);
    assert.ok(review.preview, JSON.stringify(review));
    data.set("preview", review.preview);
    const saved = await saveTimeOff(data);
    assert.ok(saved.success, JSON.stringify(saved));
    return review.preview;
  };
  const transaction = db.transaction.bind(db);
  const before = scheduled.length;
  try {
    await transaction(async (tx) => {
      db.transaction = (run) => run(tx);
      await query("update branch_memberships set started_at='2026-12-01'");
      await query(
        "insert into compensation_agreements(worker_id,level,commission_bps,salary_pesewas,commission_frequency,salary_frequency,weekly_payday,monthly_payday,recovery_bps,recorded_by,effective_at) values ($1,'BRANCH_MANAGER',3500,null,'WEEKLY','MONTHLY',1,0,10000,$3,'2026-12-18'),($2,null,null,200000,'WEEKLY','MONTHLY',1,0,10000,$3,'2026-12-18')",
        [manager.id, cashier.id, owner.id],
      );
      account = owner;
      const off = {
        workerId: manager.id,
        kind: "OFF",
        start: "2026-12-19",
        end: "2026-12-19",
        reason: "Weekly rest",
      };
      await send(form(off));
      const leave = { ...off, kind: "LEAVE", start: "2026-12-18", end: "2026-12-20" };
      assert.match(await send(form({ ...leave, workerId: cashier.id })), /Salary continues/);
      account = manager;
      assert.match(await send(form({ ...leave, workerId: cashier.id })), /240/);
      const [request] = (await timeOffPage("pending", "")).rows;
      assert.equal(request.workerId, manager.id);
      const approve = form({ requestId: request.id, decision: "APPROVED" });
      assert.ok((await saveTimeOff(approve)).error);
      assert.ok((await available()).includes(manager.id));
      account = owner;
      const current = async () =>
        (await timeOffPage("history", "")).rows.find((r) => r.id === request.id);
      const edit = (row, changes) =>
        form({
          editId: row.id,
          version: row.version,
          start: row.start,
          end: row.end,
          reason: row.reason,
          ...changes,
        });
      const initial = await current();
      const shorten = edit(initial, { end: "2026-12-18", reason: "Short break" });
      account = manager;
      assert.ok((await saveTimeOff(shorten)).error);
      account = owner;
      assert.match(await send(shorten), /120/);
      assert.ok((await saveTimeOff(shorten)).error);
      const revised = await current();
      assert.equal(revised.status, "PENDING");
      assert.equal(revised.reason, "Short break");
      approve.set("version", initial.version);
      assert.ok((await saveTimeOff(approve)).error);
      approve.set("version", revised.version);
      await send(approve);
      const approved = await current();
      assert.equal(approved.status, "APPROVED");
      assert.match((await saveTimeOff(edit(approved, { start: "2026-12-17" }))).error, /Past/);
      assert.match(await send(edit(approved, { start: leave.end, end: leave.end })), /120/);
      assert.ok((await available()).includes(manager.id));
      const moved = await current();
      assert.equal(moved.status, "APPROVED");
      assert.equal(moved.start, leave.end);
      await query(
        "insert into attendance (user_id,branch_id,day,arrived_at,status) values ($1,$2,'2026-12-18','2026-12-18T08:00:00Z','CLOCKED_IN')",
        [manager.id, home],
      );
      const extend = edit(moved, { start: leave.start, workerId: cashier.id, kind: "OFF" });
      assert.match((await saveTimeOff(extend)).error, /arrival/);
      await query("delete from attendance where user_id=$1", [manager.id]);
      await query(
        "insert into haircut_transactions (submission_id,operator_id,branch_id,barber_id,service_time,total_pesewas) values (gen_random_uuid(),$1,$2,$3,'2026-12-18T09:00:00Z',3000)",
        [owner.id, home, manager.id],
      );
      assert.match((await saveTimeOff(extend)).error, /provided services/);
      await query("delete from haircut_transactions where barber_id=$1", [manager.id]);
      assert.match(await send(extend), /240/);
      const updated = await current();
      assert.equal(updated.workerId, manager.id);
      assert.equal(updated.kind, "LEAVE");
      const edits = await query(
        "select previous_values,new_values from audit_logs where entity_id=$1 and action='TIME_OFF_EDITED'",
        [request.id],
      );
      assert.equal(edits.length, 3);
      assert.ok(
        edits.some(
          (e) => e.previous_values.start === leave.end && e.new_values.start === leave.start,
        ),
      );
      assert.equal(
        (
          await query(
            "select id from payroll_notifications where recipient_id=$1 and message like '%updated.%'",
            [manager.id],
          )
        ).length,
        3,
      );
      assert.ok((await saveTimeOff(approve)).error);
      assert.ok((await saveTimeOff(form(leave))).error);
      assert.equal((await available()).includes(manager.id), false);
      account = manager;
      assert.match(
        await submitAttendance({ kind: "clock-in", latitude: 0, longitude: 0 }),
        /approved leave/,
      );
      assert.match(
        await submitAttendance({
          kind: "request",
          branchId: home,
          arrivedAt: "2026-12-18T08:45",
          reason: "Test",
        }),
        /approved leave/,
      );
      const range = { from: "2026-12-18", to: "2026-12-20" };
      const stats = async () =>
        (await getMyPerformance({ period: "custom", ...range })).attendanceSummary;
      assert.deepEqual(await stats(), { present: 0, late: 0, leave: 1, off: 0, latePesewas: 0n });
      assert.equal((await getMyEarnings(range)).leavePay, 12000n);
      setSystemTime(new Date("2026-12-19T12:00Z"));
      assert.equal((await getMyEarnings(range)).leavePay, 12000n);
      assert.equal((await available()).includes(manager.id), false);
      setSystemTime(new Date("2026-12-21T12:00Z"));
      assert.ok((await available()).includes(manager.id));
      assert.equal((await getMyEarnings(range)).leavePay, 24000n);
      assert.deepEqual(await stats(), { present: 0, late: 0, leave: 2, off: 1, latePesewas: 0n });
      account = owner;
      const staff = await getWorkforceSummary({ period: "custom", ...range, worker: manager.id });
      assert.equal(staff.totals.leave, 2);
      assert.equal(staff.totals.off, 1);
      assert.equal(staff.totals.missing, 0);
      assert.equal(staff.distribution[0].MANAGER, 1);
      assert.equal((await getWorkforceSummary()).overview.active, 4);
      assert.equal((await getWorkforceSummary({ role: "CASHIER" })).total, 1);
      assert.equal(
        (
          await payrollCosts(
            tx,
            { ...range, start: new Date(range.from), end: new Date("2026-12-21") },
            new Date(),
          )
        ).total.leavePay,
        24000n,
      );
      const salary = await getPeriodEarnings(cashier.id);
      assert.equal(salary.find((p) => p.component === "Salary").fullSalary, 200000n);
      assert.ok(!salary.some((p) => p.component === "Leave pay"));
      assert.equal(
        (await query("select * from payroll_notifications where event like 'time-off:%'")).length,
        7,
      );
      account = manager;
      await send(form({ ...off, start: "2026-12-22", end: "2026-12-22" }));
      const [next] = (await timeOffPage("pending", "")).rows;
      account = owner;
      const [pendingOff] = (await timeOffPage("pending", "")).rows;
      assert.ok((await saveTimeOff(edit(pendingOff, { reason: "Updated" }))).error);
      setSystemTime(new Date("2026-12-19T12:00Z"));
      assert.match((await saveTimeOff(edit(updated, { end: next.end }))).error, /already covers/);
      setSystemTime(new Date("2026-12-21T12:00Z"));
      assert.ok(
        (
          await saveTimeOff(
            form({ requestId: next.id, version: pendingOff.version, decision: "REJECTED" }),
          )
        ).success,
      );
      const { getPayrollOverview, approvePayroll, payrollDocuments } =
        await import("./src/server/services/payroll.ts");
      const { statementLines } = await import("./src/app/(dashboard)/payroll/statement.ts");
      const [payday] = (await getPayrollOverview(manager.id)).rows;
      assert.equal(payday.gross, 24000n);
      assert.equal(
        payday.statement.earnings.find((e) => e.component === "Leave pay").sources.length,
        2,
      );
      await approvePayroll(manager.id, payday.payday, payday.version);
      const [approval] = await query("select id from payroll_approvals where worker_id=$1", [
        manager.id,
      ]);
      const [slip] = (await payrollDocuments({ slip: approval.id })).slips;
      assert.equal(slip.net, 24000n);
      assert.ok(
        statementLines(slip).some(
          (l) => l.label.startsWith("Leave pay") && l.value === "GHS 240.00",
        ),
      );
      assert.equal((await getPayrollOverview(manager.id)).rows[0].gross, 24000n);
      const [paid] = await query(
        "insert into payroll_payments (worker_id,submission_id,request_version,amount_pesewas,method,payment_date,recorded_by) values ($1,gen_random_uuid(),'test',24000,'CASH','2026-12-21',$2) returning id",
        [manager.id, owner.id],
      );
      await query(
        "insert into payment_allocations (payment_id,approval_id,amount_pesewas) values ($1,$2,24000)",
        [paid.id, approval.id],
      );
      setSystemTime(new Date("2026-12-18T12:00Z"));
      assert.match(
        (await saveTimeOff(edit(updated, { start: leave.end }))).error,
        /recorded payment/,
      );
      setSystemTime(new Date("2026-12-19T12:00Z"));
      assert.match((await saveTimeOff(edit(updated, { start: leave.end }))).error, /Past/);
      assert.match(await send(edit(updated, { end: "2026-12-21" })), /360/);
      console.log(
        "Leave edits, permissions, stale reviews, date conflicts, payment protection, audit and notifications passed",
      );
      const locum = { id: crypto.randomUUID(), role: "BARBER" };
      const pay = workerForm(locum);
      pay.set("compensation", "LOCUM");
      pay.set("locumPayment", "commission");
      pay.set("locumCommission", "41.25");
      pay.set("effectiveDate", "2026-12-19");
      pay.set("recovery", "100");
      const { getWorkerCompensation } = await import("./src/server/services/payroll.ts");
      const saveLocum = async (mode) => {
        await assert.rejects(saveWorker(locum.id, mode, pay), {
          message: "redirect /workers/" + locum.id + (mode === "enroll" ? "?enrolled=1" : ""),
        });
        return (await getWorkerCompensation(locum.id)).current;
      };
      const sale = (date) =>
        query(
          "insert into haircut_transactions (submission_id,operator_id,branch_id,barber_id,service_time,total_pesewas) values (gen_random_uuid(),$1,$2,$3,$4,10000)",
          [owner.id, home, locum.id, date],
        );
      const first = await saveLocum("enroll");
      assert.equal(first.level, "LOCUM");
      assert.equal(first.commissionBps, 4125);
      assert.equal(first.locumLeave, null);
      await query("update users set status='ACTIVE' where id=$1", [locum.id]);
      await sale("2026-12-19T09:00Z");
      pay.set("agreementVersion", first.version);
      pay.set("compensationReason", "New commission");
      pay.set("locumCommission", "42");
      pay.set("locumLeave", "85");
      pay.set("effectiveDate", "2026-12-21");
      await saveLocum("edit");
      const revisedTerms = await getWorkerCompensation(locum.id);
      assert.equal(revisedTerms.current.commissionBps, 4125);
      assert.equal(revisedTerms.scheduled.commissionBps, 4200);
      assert.equal(revisedTerms.scheduled.locumLeave, null);
      const locumLeave = { ...leave, workerId: locum.id, start: "2026-12-20", end: "2026-12-21" };
      assert.match(await send(form(locumLeave)), /Unpaid leave.*Leave pay GHS 0\.00/);
      setSystemTime(new Date("2026-12-21T12:00Z"));
      pay.set("agreementVersion", revisedTerms.scheduled.version);
      pay.set("compensationReason", "Switch to fixed pay");
      pay.set("locumPayment", "salary");
      pay.set("salary", "3100");
      pay.set("effectiveDate", "2026-12-22");
      await saveLocum("edit");
      assert.match(
        await send(form({ ...locumLeave, start: "2026-12-22", end: "2026-12-22" })),
        /Salary continues/,
      );
      setSystemTime(new Date("2026-12-23T12:00Z"));
      await sale("2026-12-23T09:00Z");
      account = locum;
      const earned = await getMyEarnings({ from: "2026-12-19", to: "2026-12-23" });
      assert.equal(earned.terms.commissionBps, null);
      assert.equal(earned.commission, 4125n);
      assert.equal(earned.leavePay, 0n);
      assert.equal(earned.salary, 20000n);
      account = owner;
      const locumRows = (await getPayrollOverview(locum.id)).rows;
      assert.equal(locumRows.length, 1);
      assert.equal(locumRows[0].payday, "2026-12-31");
      assert.equal(locumRows[0].gross, 24125n);
      // Simulate an agreement saved before migration 0036 spanning the policy change.
      await query(
        "update compensation_agreements set salary_pesewas=null,commission_bps=4200,locum_leave_pesewas=7650 where worker_id=$1 and salary_pesewas is not null",
        [locum.id],
      );
      const historical = { start: "2026-12-30", end: "2026-12-31" };
      assert.match(
        await send(form({ ...locumLeave, ...historical })),
        /Unpaid leave.*Leave pay GHS 76\.50/,
      );
      setSystemTime(new Date("2026-12-31T12:00Z"));
      account = locum;
      assert.equal(
        (await getMyEarnings({ from: historical.start, to: historical.end })).leavePay,
        7650n,
      );
      account = owner;
      console.log(
        "Locum enrollment, unpaid leave, historical leave, monthly salary and commission passed",
      );
      const history = () => timeOffPage("history", "2026-12-31");
      const balance = async () => (await history()).staff.find((w) => w.id === manager.id).balance;
      // The manager's approved four-day range includes one approved off day.
      assert.deepEqual(await balance(), { limit: 21, used: { 2026: 3 } });
      const acrossYears = await send(form({ ...leave, start: "2026-12-31", end: "2027-01-05" }));
      assert.match(acrossYears, /2026 leave.*17 of 21 remaining.*2027 leave.*16 of 21 remaining/);
      account = manager;
      const pendingLeave = { ...leave, start: "2027-01-06", end: "2027-01-12" };
      await send(form(pendingLeave));
      const personal = await history();
      assert.deepEqual(personal.staff, []);
      assert.deepEqual(personal.ownBalance, { limit: 21, used: { 2026: 4, 2027: 5 } });
      const crossing = personal.rows.find((r) => r.start === "2026-12-31");
      assert.deepEqual(crossing.balances, [
        { year: "2026", used: 4, limit: 21, remaining: 17 },
        { year: "2027", used: 5, limit: 21, remaining: 16 },
      ]);
      assert.ok(
        personal.rows
          .filter((r) => r.kind === "OFF" || r.status === "PENDING")
          .every((r) => !r.balances.length),
      );
      account = owner;
      const [waiting] = (await timeOffPage("pending", "")).rows;
      const decision = form({
        requestId: waiting.id,
        version: waiting.version,
        decision: "APPROVED",
      });
      assert.match((await saveTimeOff(decision)).preview, /9 of 21 remaining/);
      const full = { ...leave, start: "2027-01-13", end: "2027-01-28" };
      assert.match(await send(form(full)), /0 of 21 remaining/);
      const ownerHistory = await history();
      assert.deepEqual(ownerHistory.rows.find((r) => r.id === crossing.id).balances[1], {
        year: "2027",
        used: 21,
        limit: 21,
        remaining: 0,
      });
      assert.deepEqual(ownerHistory.rows.find((r) => r.workerId === cashier.id).balances, [
        { year: "2026", used: 3, limit: 21, remaining: 18 },
      ]);
      assert.match((await saveTimeOff(decision)).error, /2027 has 0 leave days/);
      decision.set("decision", "REJECTED");
      assert.ok((await saveTimeOff(decision)).success);
      const extra = { ...leave, start: "2027-02-01", end: "2027-02-01" };
      account = manager;
      assert.match((await saveTimeOff(form(extra))).error, /2027 has 0 leave days/);
      account = owner;
      assert.match((await saveTimeOff(form(extra))).error, /2027 has 0 leave days/);
      await send(form({ ...extra, kind: "OFF" }));
      const booked = (await history()).rows.find((r) => r.start === full.start);
      assert.match((await saveTimeOff(edit(booked, { end: "2027-01-29" }))).error, /16 leave days/);
      await send(edit(booked, { end: "2027-01-27" }));
      assert.equal((await balance()).used[2027], 20);
      assert.match(
        await send(form({ ...pendingLeave, end: pendingLeave.start })),
        /0 of 21 remaining/,
      );
      assert.match(
        (await saveTimeOff(form({ ...leave, start: "2027-12-31", end: "2028-01-01" }))).error,
        /2027 has 0 leave days/,
      );
      assert.match(
        await send(form({ ...leave, start: "2028-01-01", end: "2028-01-21" })),
        /0 of 21 remaining/,
      );
      assert.deepEqual((await balance()).used, { 2026: 4, 2027: 21, 2028: 21 });
      console.log("Annual leave limits, year split, pending approvals, off days and edits passed");
      tx.rollback();
    });
  } catch (e) {
    if (e.name !== "DrizzleRollbackError" && e.message !== "Rollback") throw e;
  } finally {
    db.transaction = transaction;
    scheduled.length = before;
    account = owner;
    setSystemTime(new Date("2026-12-18T09:00:00Z"));
  }
  console.log(
    "Time off approval, access, off-day exclusions, salary, earnings, POS restoration, notifications and rejection passed",
  );
}

await client.connect();
try {
  await query("set search_path to pg_temp, pg_catalog");
  for (const table of [
    "users",
    "worker_profiles",
    "compensation_agreements",
    "salary_shares",
    "payroll_defaults",
    "time_off_requests",
    "payroll_approvals",
    "payroll_periods",
    "payroll_payments",
    "payment_allocations",
    "payment_events",
    "payroll_opening_balances",
    "payroll_bonuses",
    "payroll_notifications",
    "payroll_advances",
    "payroll_recoveries",
    "barber_profiles",
    "barber_deductions",
    "branches",
    "branch_memberships",
    "attendance",
    "audit_logs",
    "service_categories",
    "services",
    "service_branch_settings",
    "haircut_transactions",
    "haircut_transaction_items",
    "expenses",
  ]) {
    await query(
      "create temporary table " +
        table +
        " (like public." +
        table +
        " including defaults including identity including constraints including indexes)",
    );
  }
  // LIKE assigns a default name to the copied unique constraint. Match the migration.
  await query("alter table services rename constraint services_code_key to services_code_unique");
  await query(
    "alter table haircut_transactions add foreign key (operator_id) references users(id), add foreign key (barber_id) references barber_profiles(user_id)",
  );
  await query(
    "alter table barber_deductions add foreign key (barber_id) references worker_profiles(user_id), add foreign key (attendance_id) references attendance(id)",
  );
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
  await verifyTimeOff(manager, cashier);
  if (process.argv.includes("--time-off")) {
    await client.end();
    process.exit(0);
  }
  const first = await getWorker(manager.id);
  const second = await getWorker(office.id);
  assert.equal(first.workerInitials, second.workerInitials);
  assert.notEqual(first.workerNumber, second.workerNumber);
  for (const profile of [first, second]) {
    const id = formatWorkerId(profile.workerInitials, profile.workerNumber);
    assert.match(id, /^EHS-TM-[1-9]\d$/);
    assert.equal(normalizeWorkerId(id.toLowerCase()), id);
  }
  for (const invalid of ["EHS-TM-01", "EHS-TM-9", "EHS-TM-100"]) {
    assert.equal(normalizeWorkerId(invalid), undefined);
  }
  await save(manager, "enroll", true);
  assert.equal((await getWorker(manager.id)).workerNumber, first.workerNumber);
  console.log("Distinct two-digit Staff IDs for matching initials and enrollment retries passed");
  await query("update branch_memberships set started_at='2026-12-01T00:00:00Z'");
  selected = undefined;
  await verifyStaffFilters(manager, office, cashier, visitor);
  selected = home;
  assert.equal((await getWorker(cashier.id)).managerBarber, false);
  assert.deepEqual(ids(await getBarberProfiles()), [manager.id]);
  assert.deepEqual(await available(), [manager.id]);
  await save(manager, "edit", false);
  assert.deepEqual(await available(), []);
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
  await assert.rejects(getPosTotals(home), /redirect/);
  account = manager;
  assert.deepEqual(await available(), [manager.id, visitor.id].sort());
  await checkPosTotals(0, 0, 0n, 0n);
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
      arrivedAt: "2026-12-18T08:10",
      reason: "Forgot",
    }),
    undefined,
  );
  assert.deepEqual(await available(), [manager.id, visitor.id].sort());
  account = owner;
  assert.equal(await reviewAttendance(await arrivalId(cashier.id), "APPROVED"), undefined);
  const deductions = await query("select barber_id, amount_pesewas from barber_deductions");
  assert.equal(deductions.length, 4);
  assert.deepEqual(
    new Map(deductions.map((row) => [row.barber_id, row.amount_pesewas])),
    new Map([
      [visitor.id, 3000],
      [manager.id, 3000],
      [office.id, 3000],
      [cashier.id, 500],
    ]),
  );
  console.log(
    "One deduction per worker, including the manager who also provides barber services, passed",
  );
  account = cashier;
  assert.deepEqual(await available(), [manager.id, visitor.id].sort());
  await verifyCatalogue(manager, cashier, visitor);
  await verifySales(manager, cashier, visitor);
  await verifyHistory(manager, cashier, visitor);
  await verifyReports(manager, cashier, visitor, office);
  await verifyDeductions([manager, cashier, visitor, office]);
  await verifyCatalogueDeletion(manager);
  account = owner;
  assert.equal(await subscription("private-owner"), 200);
  assert.equal(await subscription("private-owner", "bad"), 400);
  assert.equal(await subscription("public-owner"), 403);
  account = manager;
  assert.equal(await subscription("private-owner"), 403);
  assert.equal(await subscription("private-branch-" + home), 200);
  assert.equal(await subscription("private-branch-" + other), 403);
  account = visitor;
  assert.equal(await subscription("private-account-" + visitor.id), 200);
  assert.equal(await subscription("private-account-" + manager.id), 403);
  assert.equal(await subscription("private-branch-" + home), 403);
  assert.equal(await subscription("private-branch-" + other), 403);
  account = { ...visitor, status: "SUSPENDED" };
  assert.equal(await subscription("private-account-" + visitor.id), 403);
  account = null;
  assert.equal(await subscription("private-owner"), 401);
  account = cashier;
  assert.equal(await subscription("private-branch-" + home), 200);
  await query(
    "update branch_memberships set ended_at='2026-12-18T08:55:00Z',ended_by=$1 where user_id=$2",
    [owner.id, cashier.id],
  );
  await assert.rejects(available(), /redirect/);
  assert.deepEqual(await getSalesSummary(), { unassigned: true });
  assert.equal(await subscription("private-branch-" + home), 403);
  console.log("Private subscriptions, revocation, signal scope and rollback checks passed");
  console.log(
    "Visiting barber, directory scope, pending cashier attendance and assignment restrictions passed",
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
  assert.match(await clockIn(), /already exists/);
  account = owner;
  assert.deepEqual(await available(), [manager.id]);
  await save(office, "edit", true);
  assert.deepEqual(await available(), [manager.id, office.id].sort());
  setSystemTime(new Date("2026-12-19T00:00:00Z"));
  assert.deepEqual(await available(), [manager.id, office.id].sort());
  assert.ok((await listAvailableBarbers(home)).every((row) => !row.clockedIn));
  account = office;
  assert.deepEqual(await available(), [manager.id, office.id].sort());
  console.log(
    "Inactive accounts and branches, owner exemption, duplicate check-in and midnight expiry passed",
  );
  await verifySalesBeforeClockIn(office);
  await verifyBankDetails();
  await verifyPayrollReport(manager, cashier);
} finally {
  setSystemTime();
  await client.end();
}
