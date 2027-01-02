import assert from "node:assert/strict";
import {
  decimalText,
  hundredths,
  initialSettings,
  levelValue,
  openingKinds,
  readAgreement,
  readOpeningBalance,
  readSettings,
  validDay,
} from "./src/app/(dashboard)/workers/compensation.ts";

for (let i = 0; i <= 10000; i++) assert.equal(hundredths(decimalText(i)), i);
for (const value of ["", "100.01", "1.005", "-1", "1e2", "123abc", "NaN"])
  assert.equal(hundredths(value), null);
assert.equal(validDay("2028-02-29"), true);
assert.equal(validDay("2026-02-29"), false);
assert.equal(readAgreement(new FormData(), true), undefined);

function terms(kind = "ENTRY") {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    compensation: kind,
    level: kind,
    levelValue: kind === "salary" ? "" : decimalText(levelValue(kind, initialSettings)),
    entryRate: "30",
    middleRate: "33",
    managerRate: "35",
    probationSalary: "2000",
    entryLeave: "80",
    middleLeave: "100",
    managerLeave: "120",
    salary: "1500",
    recovery: "100",
    effectiveDate: "2026-12-01",
  }))
    data.set(key, value);
  return data;
}
const test = terms();
assert.equal(readAgreement(test, true).commissionBps, 3000);
assert.equal(readAgreement(test, true).commissionFrequency, "MONTHLY");
assert.equal(readSettings(test).monthlyPayday, 0);
const staleForm = terms("ENTRY");
staleForm.set("commissionFrequency", "WEEKLY");
staleForm.set("monthlyPayday", "5");
assert.equal(readAgreement(staleForm, true).commissionFrequency, "MONTHLY");
assert.equal(readAgreement(staleForm, true).monthlyPayday, 0);
assert.equal(readAgreement(terms("MIDDLE"), true).commissionBps, 3300);
const managerLevel = terms("BRANCH_MANAGER");
assert.equal(typeof readAgreement(managerLevel, true), "string");
managerLevel.set("role", "MANAGER");
assert.equal(readAgreement(managerLevel, true).commissionBps, 3500);
assert.equal(typeof readAgreement(managerLevel, false), "string");
assert.equal(typeof readAgreement(test, false), "string");
test.set("entryRate", "0");
assert.equal(readSettings(test).entryBps, 0);
test.set("entryRate", "100.01");
assert.equal(typeof readSettings(test), "string");
test.set("entryRate", "30");
test.set("probationSalary", "0");
assert.equal(typeof readSettings(test), "string");
test.set("compensation", "commission");
test.set("commissionRate", "80");
assert.equal(typeof readAgreement(test, true), "string");
assert.equal(readAgreement(terms("salary"), false).commissionBps, null);
const split = terms("PROBATIONARY");
split.set("salaryFrequency", "DAILY");
assert.equal(readAgreement(split, true).salaryFrequency, "MONTHLY");
assert.equal(readAgreement(split, true).commissionBps, null);
const home = crypto.randomUUID(),
  other = crypto.randomUUID();
split.set("customShares", "on");
split.set("share-" + home, "60");
assert.equal(typeof readAgreement(split, true), "string");
split.set("share-" + other, "40");
assert.deepEqual(readAgreement(split, true).shares, { [home]: 6000, [other]: 4000 });
split.set("agreementVersion", crypto.randomUUID());
assert.equal(typeof readAgreement(split, true), "string");
split.set("compensationReason", "Review");
assert.equal(readAgreement(split, true).salaryPesewas, 200000);
for (const [field, bad] of Object.entries({
  levelValue: "0",
  recovery: "100.2",
  effectiveDate: "2026-02-29",
})) {
  const data = terms("PROBATIONARY");
  data.set(field, bad);
  assert.equal(typeof readAgreement(data, true), "string", field);
}
console.log(
  "Compensation precision, eligibility, settings, dates, reasons and branch shares passed.",
);

const { readRateChange, payLabel } = await import("./src/app/(dashboard)/workers/compensation.ts");
const locum = terms();
locum.set("compensation", "LOCUM");
locum.set("level", "LOCUM");
locum.set("role", "BARBER");
locum.set("locumPayment", "commission");
locum.set("locumCommission", "41.25");
const individual = readAgreement(locum, true);
assert.equal(individual.level, "LOCUM");
assert.equal(individual.commissionBps, 4125);
assert.equal(individual.salaryPesewas, null);
assert.equal(individual.locumLeave, null);
assert.equal(individual.commissionFrequency, "MONTHLY");
assert.equal(individual.monthlyPayday, 0);
assert.equal(payLabel(individual), "Locum Barber · 41.25% commission monthly");
locum.set("locumLeave", "76.50");
assert.equal(readAgreement(locum, true).locumLeave, null);
assert.equal(typeof readAgreement(locum, false), "string");
for (const [key, value] of [
  ["role", "MANAGER"],
  ["role", "CASHIER"],
  ["locumPayment", "choose"],
  ["locumCommission", "100.01"],
  ["locumCommission", ""],
]) {
  const original = locum.get(key);
  locum.set(key, value);
  assert.equal(typeof readAgreement(locum, true), "string", key);
  locum.set(key, original);
}
locum.set("locumPayment", "salary");
const fixed = readAgreement(locum, true);
assert.equal(fixed.salaryPesewas, 150000);
assert.equal(fixed.commissionBps, null);
assert.equal(fixed.locumLeave, null);
assert.equal(fixed.salaryFrequency, "MONTHLY");
locum.set("salary", "0");
assert.equal(typeof readAgreement(locum, true), "string");
locum.set("compensationReason", "Bulk test");
locum.append("worker", home + ":");
assert.equal(typeof readRateChange(locum), "string");
console.log("Locum pay types, unpaid leave, eligibility, validation and monthly terms passed.");
const form = terms();
form.set("compensationReason", "Quarterly review");
assert.equal(typeof readRateChange(form), "string");
form.append("worker", home + ":");
form.append("worker", other + ":" + home);
assert.deepEqual(readRateChange(form).workers, [
  { id: home, version: "" },
  { id: other, version: home },
]);
form.append("worker", home + ":");
assert.equal(typeof readRateChange(form), "string");
assert.equal(
  payLabel({ ...readAgreement(terms("salary"), false), commissionBps: 3725 }),
  "GHS 1500 monthly + 37.25% commission monthly",
);
console.log("Bulk selection, duplicate rejection and hybrid preview passed.");

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { PayrollForm } = await import("./src/app/(dashboard)/workers/payroll-form.tsx");
const { CompensationFields } =
  await import("./src/app/(dashboard)/workers/compensation-fields.tsx");
const settings = { ...readSettings(terms()), version: "" };
const props = {
  settings,
  today: "2026-12-26",
  saveAction: async () => assert.fail("Unexpected submit"),
};
const render = (component, fields) => renderToStaticMarkup(createElement(component, fields));
assert.match(render(PayrollForm, props), /Payroll settings/);
assert.match(render(PayrollForm, props), /Maximum recovery/);
assert.doesNotMatch(
  render(PayrollForm, props),
  /Weekly payday|Monthly payday|Commission frequency|Salary frequency/,
);
assert.match(render(PayrollForm, props), /name="probationSalary" value="2000"/);
assert.match(render(PayrollForm, { ...props, workers: [] }), /Enroll staff/);
const workers = [
  {
    id: home,
    name: "Barber",
    staffId: "EHS-AB-25",
    eligible: true,
    version: "",
    summary: "Setup required",
    scheduled: null,
  },
  {
    id: other,
    name: "Cashier",
    staffId: "EHS-CD-97",
    eligible: false,
    version: "",
    summary: "Setup required",
    scheduled: null,
  },
];
const markup = render(PayrollForm, { ...props, workers });
assert.match(markup, /Setup required/);
assert.doesNotMatch(markup, /name="commissionRate"/);
assert.match(markup, /Staff level/);
assert.equal((markup.match(/<input[^>]*disabled=""[^>]*type="checkbox"/g) ?? []).length, 1);
assert.match(
  render(CompensationFields, {
    ...props,
    provider: true,
    branches: [],
    pending: false,
    saved: readAgreement(terms("MIDDLE"), true),
  }),
  /Middle Level · 33% commission monthly/,
);
console.log(
  "Payroll settings, optional enrollment, bulk eligibility and agreement summaries rendered.",
);

// Keep display checks independent of Clerk and the database.
const { mock } = await import("bun:test");
mock.module("@/server/services/reports", () => ({
  getSalesSummary: () => assert.fail("Unexpected report read"),
  periods: {},
  percentageHundredths: () => assert.fail("Unexpected percentage calculation"),
}));
const { SalesTotals, SalesTable, formatPesewas } =
  await import("./src/app/(dashboard)/dashboard/sales-report.tsx");
const totals = { transactions: 2, services: 2, voids: 0, revenue: 4950n };
const summary = {
  totals,
  range: { from: "2026-12-01", to: "2026-12-01" },
  personal: true,
  branch: "All branches",
};
const gross = render(SalesTotals, { ...summary, grossCommission: 2476n });
assert.match(gross, /Gross commission/);
assert.ok(gross.includes(formatPesewas(2476n)));
assert.match(render(SalesTotals, { ...summary, grossCommission: 0n }), /Gross commission/);
assert.doesNotMatch(render(SalesTotals, summary), /Gross commission/);
const rows = [
  { ...totals, id: home, name: "Home" },
  { ...totals, id: other, name: "Other" },
];
const branchTable = render(SalesTable, {
  label: "Branch",
  filters: {},
  rows,
  commissions: new Map([[home, 0n]]),
});
assert.ok(branchTable.includes(formatPesewas(0n)));
assert.match(branchTable, /—/);
assert.doesNotMatch(render(SalesTable, { label: "Branch", filters: {}, rows }), /Gross commission/);
console.log(
  "Personal commission display, zero rates and branch rows without eligible sales passed.",
);

const owner = crypto.randomUUID();
let actor = owner;
mock.module("server-only", () => ({}));
mock.module("@/server/auth/require-active-user", () => ({
  requireActiveUser: async () => ({
    id: actor,
    role: actor === owner ? "SUPER_ADMIN" : "MANAGER",
  }),
  requireSuperAdmin: async () => {
    if (actor !== owner) throw Error("Owner required");
    return { id: actor, role: "SUPER_ADMIN" };
  },
}));
const payrollSignals = [];
mock.module("@/server/services/realtime", () => ({
  notifyChange: (change) => payrollSignals.push(change),
}));
const payroll = await import("./src/server/services/payroll.ts");
const { EarningsSummary, MonthlyEarnings } =
  await import("./src/app/(dashboard)/workers/period-earnings.tsx");
const { payPeriodFor, salaryAccruedThrough, salaryByBranch } = payroll;
const day = (s) => new Date(s + "T00:00:00Z");
const monthly = (s) => payPeriodFor(day(s), "MONTHLY", settings);
const april = monthly("2026-04-30");
const revision = (s, amount = 300000) => ({
  version: s,
  effectiveAt: day(s),
  endedAt: null,
  salaryFrequency: "MONTHLY",
  salaryPesewas: amount,
});
const initialSalary = revision("2026-04-01");
const raise = revision("2026-04-16", 600000);
assert.equal(salaryAccruedThrough(april, april.last, [revision("2026-04-16")]).accrued, 150000n);
assert.equal(salaryAccruedThrough(april, april.last, [raise, initialSalary]).accrued, 450000n);
assert.equal(
  salaryAccruedThrough(april, april.last, [{ ...initialSalary, endedAt: day("2026-04-15") }])
    .accrued,
  150000n,
);
assert.equal(salaryAccruedThrough(april, april.last, [revision("2026-04-30")]).accrued, 10000n);
assert.equal(
  salaryAccruedThrough(april, april.last, [revision("2026-04-16", null), initialSalary]).accrued,
  150000n,
);
const sameDay = { ...raise, effectiveAt: new Date("2026-04-16T14:30Z") };
assert.equal(
  salaryAccruedThrough(april, day("2026-04-16"), [sameDay, initialSalary]).accrued,
  160000n,
);
assert.equal(
  salaryAccruedThrough(april, sameDay.effectiveAt, [sameDay, initialSalary]).accrued,
  170000n,
);
const week = payPeriodFor(new Date("2027-01-03T23:59:59.999Z"), "WEEKLY", settings);
assert.deepEqual(week.start, day("2026-12-28"));
assert.deepEqual(week.end, day("2027-01-04"));
assert.deepEqual(week.payday, week.end);
assert.deepEqual(payPeriodFor(april.last, "DAILY", settings).end, day("2026-05-01"));
assert.deepEqual(
  payPeriodFor(day("2028-01-02"), "MONTHLY", { ...settings, monthlyPayday: 30 }).payday,
  day("2028-02-29"),
);
assert.equal(monthly("2028-02-29").days, 29);
for (const period of [
  april,
  week,
  monthly("2028-02-29"),
  monthly("2027-02-28"),
  monthly("2026-12-31"),
  payPeriodFor(april.last, "DAILY", settings),
]) {
  for (const amount of [1, 100000, Number.MAX_SAFE_INTEGER]) {
    const pay = [
      {
        ...initialSalary,
        salaryFrequency: period.frequency,
        effectiveAt: period.start,
        salaryPesewas: amount,
      },
    ];
    const { accrued, days } = salaryAccruedThrough(period, period.last, pay);
    assert.equal(days.length, period.days);
    assert.equal(accrued, BigInt(amount));
    let running = 0n;
    for (const entry of days) {
      running += entry.amount;
      assert.equal(salaryAccruedThrough(period, new Date(entry.day), pay).accrued, running);
    }
    assert.equal(running, accrued);
  }
}
const assigned = ["C", "B", "A"].map((code) => ({
  code,
  name: code,
  id: code,
  startedAt: april.start,
  endedAt: null,
}));
const salaryDays = salaryAccruedThrough(april, april.last, [revision("2026-04-01", 100000)]).days;
const equal = salaryByBranch(salaryDays, assigned, []);
assert.deepEqual(
  equal.branches.map((r) => [r.id, r.amount]),
  [
    ["A", 33334n],
    ["B", 33333n],
    ["C", 33333n],
  ],
);
assert.equal(salaryByBranch(salaryDays, [], []).unallocated, 100000n);
const transfer = salaryByBranch(
  salaryDays,
  [
    { ...assigned[0], endedAt: raise.effectiveAt },
    { ...assigned[1], startedAt: raise.effectiveAt },
  ],
  [],
);
assert.deepEqual(
  transfer.branches.map((r) => r.amount),
  [50000n, 50000n],
);
const changed = salaryAccruedThrough(april, april.last, [raise, initialSalary]);
const custom = salaryByBranch(changed.days, assigned, [
  { ...assigned[0], agreementId: raise.version, shareBps: 7500 },
  { ...assigned[1], agreementId: raise.version, shareBps: 2500 },
]);
assert.deepEqual(
  custom.branches.map((r) => r.amount),
  [50000n, 125000n, 275000n],
);
assert.equal(render(EarningsSummary, { periods: [] }), "");
console.log(
  "Ghana periods, leap days, exact salary accruals, revisions, transfers and branch rounding passed.",
);

const { calculateEarnings, reconcileEarnings } = payroll;
assert.equal(payroll.recoveryCapacity(9999n, 5000), 4999n);
assert.equal(payroll.recoveryCapacity(25000n, 0), 0n);
assert.equal(payroll.recoveryCapacity(25000n, 10000), 25000n);
assert.throws(() => payroll.recoveryCapacity(100n, 10001), /limit/);
const opening = new FormData();
opening.set("through", "2026-11-30");
opening.set("amount", "150.50");
opening.set("reason", "Previous unpaid balance");
const readOpening = () => readOpeningBalance(opening, "2026-12-01", "2026-12-26");
for (const kind of Object.keys(openingKinds)) {
  opening.set("openingKind", kind);
  assert.equal(readOpening().amount, 15050);
}
opening.set("through", "2026-12-01");
assert.match(readOpening(), /before/);
opening.set("through", "2026-11-30");
opening.set("reason", " ");
assert.match(readOpening(), /Explain/);
opening.set("amount", "-1");
assert.match(readOpening(), /positive/);
const pay = (component, gross, capacity = gross) => ({
  payday: "2026-12-07",
  key: component,
  component,
  gross,
  capacity,
});
const debt = (id, amount, kind = "MANUAL") => ({
  id,
  sourceId: id,
  amount,
  kind,
  date: "2026-12-01",
});
const monthlyCharges = [debt("deduction", 1000n), debt("advance", 500n, "ADVANCE")];
const currentMonth = payroll.monthlyEarnings(
  day("2027-01-02"),
  [
    { date: "2026-12-27", amount: 100n },
    { date: "2026-12-31", amount: 900n },
    { date: "2027-01-01", amount: 3000n },
    { date: "2027-01-02", amount: 2000n },
  ],
  payroll.calculatePaydays(
    [
      { ...pay("Commission", 5000n), payday: "2027-01-31" },
      { ...pay("Salary", 2000n), payday: "2027-01-31" },
      { ...pay("Bonus", 500n), payday: "2027-01-02" },
      { ...pay("Salary", 300n), key: "opening", payday: "2027-01-01" },
    ],
    monthlyCharges.map((c) => ({ ...c, date: "2027-01-02" })),
    () => 10000,
  ),
  monthlyCharges,
  [{ id: "opening" }],
);
assert.deepEqual(currentMonth, {
  today: "2027-01-02",
  payday: "2027-01-31",
  dailyCommission: 2000n,
  weeklyCommission: 5900n,
  commission: 5000n,
  salary: 2000n,
  gross: 7500n,
  deductions: 1000n,
  repayments: 500n,
  net: 6000n,
});
const { MonthlyPayroll } = await import("./src/app/(dashboard)/payroll/periods.tsx");
const personalMonth = render(MonthlyEarnings, { month: { ...currentMonth, monthEndPay: true } });
assert.match(personalMonth, /Payday/);
assert.ok(personalMonth.includes(formatPesewas(5900n)));
assert.ok(personalMonth.includes(formatPesewas(6000n)));
const adminMonth = render(MonthlyPayroll, {
  monthly: [
    { ...currentMonth, worker: workers[0] },
    { ...currentMonth, worker: workers[1] },
  ],
});
assert.ok(adminMonth.includes(formatPesewas(12000n)));
assert.ok(adminMonth.includes(formatPesewas(4000n)));
// A weekly payday in January can include December sales. The commission
// column follows the service date while the pay estimate follows the payday.
const weeklyMonth = payroll.monthlyEarnings(
  day("2027-01-04"),
  [
    { date: "2026-12-31", amount: 900n },
    { date: "2027-01-02", amount: 2000n },
    { date: "2027-01-04", amount: 1000n },
  ],
  payroll.calculatePaydays(
    [{ ...pay("Commission", 2900n), payday: "2027-01-04" }],
    monthlyCharges,
    () => 5000,
  ),
  monthlyCharges,
  [],
);
assert.equal(weeklyMonth.weeklyCommission, 1000n);
assert.equal(weeklyMonth.commission, 3000n);
assert.equal(weeklyMonth.gross, 2900n);
assert.equal(weeklyMonth.deductions, 1000n);
assert.equal(weeklyMonth.repayments, 450n);
assert.equal(weeklyMonth.net, 1450n);
assert.match(
  render(MonthlyEarnings, { month: { ...weeklyMonth, monthEndPay: false } }),
  /Month ends/,
);
console.log("Monthly dashboards, weekly rollover, recovery limits and advance repayments passed.");
const owed = debt("old", 15000n);
const firstPay = calculateEarnings([pay("Commission", 10000n)], [owed]);
assert.equal(firstPay.net, 0n);
assert.equal(firstPay.outstanding, 5000n);
assert.equal(firstPay.remaining[0].kind, "PRIOR");
assert.equal(owed.amount, 15000n);
const nextPay = calculateEarnings(
  [pay("Commission", 30000n)],
  [...firstPay.remaining, debt("new", 2000n)],
);
assert.equal(nextPay.net, 23000n);
assert.equal(nextPay.outstanding, 0n);
const mixedPaydays = calculateEarnings(
  [{ ...pay("Salary", 30000n), payday: "2026-12-31" }, pay("Commission", 10000n)],
  [owed, { ...debt("new", 2000n, "LATE"), date: "2026-12-08" }],
);
assert.deepEqual(
  mixedPaydays.periods.map((p) => p.net),
  [0n, 23000n],
);
assert.deepEqual(
  mixedPaydays.recoveries.map((r) => r.sourceId),
  ["old", "old", "new"],
);
assert.equal(mixedPaydays.outstanding, 0n);
const charges = ["ADVANCE", "OVERPAYMENT", "MANUAL", "LATE", "PRIOR"].map((kind) =>
  debt(kind, 1000n, kind),
);
const hybrid = calculateEarnings(
  [pay("Salary", 5000n, 2000n), pay("Commission", 3000n, 1500n)],
  charges,
);
assert.equal(hybrid.net, 4500n);
assert.equal(hybrid.outstanding, 1500n);
assert.deepEqual(
  hybrid.recoveries.map((r) => [r.key, r.sourceId, r.amount]),
  [
    ["Commission", "PRIOR", 1000n],
    ["Commission", "LATE", 500n],
    ["Salary", "LATE", 500n],
    ["Salary", "MANUAL", 1000n],
    ["Salary", "OVERPAYMENT", 500n],
  ],
);
assert.throws(() => calculateEarnings([], [owed, owed]), /twice/);
assert.throws(() => calculateEarnings([pay("Salary", 5n, 6n)], []), /recovery/);
assert.equal(calculateEarnings([pay("Commission", 5000n, 0n)], [owed]).net, 5000n);
const sharedLimit = payroll.calculatePaydays(
  [
    pay("Bonus", 4000n),
    pay("Salary", 3001n),
    pay("Commission", 1001n),
    { ...pay("Salary", 2000n), key: "later", payday: "2026-12-08" },
  ],
  [owed],
  (date) => (date === "2026-12-07" ? 5000 : 2500),
);
assert.deepEqual(
  sharedLimit.periods.map((p) => p.recovered),
  [1001n, 3000n, 0n, 500n],
);
assert.equal(sharedLimit.outstanding, 10499n);
assert.equal(payroll.calculatePaydays([pay("Bonus", 900n)], [owed], () => 5000).net, 450n);
const equalAdvance = {
  amount: 60000,
  start: "2027-01-31",
  frequency: "MONTHLY",
  plan: "EQUAL",
  instalments: 3,
  custom: null,
};
const scheduled = (schedule) => ({
  ...debt("advance", BigInt(schedule.amount), "ADVANCE"),
  date: schedule.start,
  schedule,
});
assert.deepEqual(
  ["2027-01-30", "2027-01-31", "2027-02-28", "2027-03-30", "2027-03-31"].map((d) =>
    payroll.dueRepayments(equalAdvance, d),
  ),
  [0n, 20000n, 40000n, 40000n, 60000n],
);
const threePays = ["2027-01-31", "2027-02-28", "2027-03-31"].map((payday, i) => ({
  ...pay("Salary", 50000n),
  key: String(i),
  payday,
}));
const scheduleRun = (terms, entries = threePays) =>
  payroll.calculatePaydays(entries, [scheduled(terms)], () => 10000);
assert.deepEqual(
  scheduleRun(equalAdvance).periods.map((p) => p.recovered),
  [20000n, 20000n, 20000n],
);
assert.deepEqual(
  scheduleRun({ ...equalAdvance, amount: 100 }).periods.map((p) => p.recovered),
  [34n, 33n, 33n],
);
assert.deepEqual(
  scheduleRun({ ...equalAdvance, plan: "CUSTOM", custom: 25000 }).periods.map((p) => p.recovered),
  [25000n, 25000n, 10000n],
);
const low = scheduleRun(equalAdvance, [{ ...threePays[0], gross: 5000n }, ...threePays.slice(1)]);
assert.deepEqual(
  low.periods.map((p) => p.recovered),
  [5000n, 35000n, 20000n],
);
assert.equal(low.outstanding, 0n);
assert.equal(
  scheduleRun({ ...equalAdvance, plan: "FULL" }).recoveries.reduce((sum, r) => sum + r.amount, 0n),
  60000n,
);
assert.equal(payroll.dueRepayments({ ...equalAdvance, frequency: "WEEKLY" }, "2027-02-06"), 20000n);
const cappedAdvance = payroll.calculatePaydays(
  [
    { ...threePays[0], component: "Bonus" },
    { ...threePays[0], key: "commission", component: "Commission", gross: 10000n },
  ],
  [scheduled(equalAdvance)],
  () => 2500,
);
assert.deepEqual(
  cappedAdvance.periods.map((r) => r.recovered),
  [10000n, 5000n],
);
assert.equal(cappedAdvance.outstanding, 45000n);
console.log(
  "Full, custom and equal repayments, shared cap, low pay, anchored months, remainder and principal limits passed.",
);
const paidSale = { sourceId: "sale", kind: "COMMISSION", amount: 4000n, period: "2026-12-01" };
const withheld = { sourceId: "old", kind: "DEDUCTION", amount: 10000n, period: "2026-12-01" };
const settled = [paidSale, withheld];
const corrected = reconcileEarnings(
  [{ ...paidSale, id: "replacement", amount: 3000n }],
  [owed],
  settled,
);
assert.equal(corrected.adjustments[0].amount, -1000n);
assert.equal(corrected.adjustments[0].replacementId, "replacement");
assert.equal(corrected.commissions.length, 0);
assert.equal(corrected.charges[0].amount, 5000n);
const voids = reconcileEarnings([], [], settled);
assert.deepEqual(
  voids.adjustments.map((item) => item.amount),
  [-4000n, 10000n],
);
assert.deepEqual(
  reconcileEarnings(
    [],
    [],
    [...settled, { ...paidSale, amount: -4000n }, { ...withheld, amount: -10000n }],
  ).adjustments,
  [],
);
assert.equal(reconcileEarnings([], [debt("old", 9000n)], settled).adjustments[1].amount, 1000n);
assert.equal(withheld.amount, 10000n);
console.log(
  "Recovery priority, carry-forward, capped hybrid earnings and correction differences passed.",
);

// Default to session-local tables. The opt-in race needs a private, disposable
// namespace because two PostgreSQL sessions cannot share temporary tables.
if (process.argv.includes("--database")) {
  const { Client } = await import("@neondatabase/serverless");
  const { drizzle } = await import("drizzle-orm/neon-serverless");
  const connectionString = process.env.DATABASE_URL_UNPOOLED;
  assert.equal(process.env.NODE_ENV, "development");
  assert.ok(connectionString && !new URL(connectionString).hostname.includes("-pooler."));
  const client = new Client({ connectionString });
  delete process.env.DATABASE_URL;
  const db = drizzle(client);
  const race = process.argv.includes("--concurrent");
  const namespace = race ? "payroll_test_" + crypto.randomUUID().replaceAll("-", "") : "pg_temp";
  let created = false;
  mock.module("@/db", () => ({ db }));
  mock.module("@/server/services/worker-pictures", () => ({
    getWorkerPictureUrl: () => undefined,
    deleteWorkerPicture: () => {},
    uploadWorkerPicture: () => undefined,
  }));
  mock.module("@/server/services/worker-access", () => ({
    issueWorkerAccessCode: () => assert.fail(),
  }));
  mock.module("next/cache", () => ({ revalidatePath: () => {} }));
  mock.module("next/navigation", () => ({
    redirect: (path) => {
      throw Error("redirect " + path);
    },
  }));
  const { saveWorker } = await import("./src/app/(dashboard)/workers/actions.ts");
  const { getWorker, deactivateWorker } = await import("./src/server/services/workers.ts");
  const { savePayroll } = await import("./src/app/(dashboard)/payroll/actions.ts");
  const query = async (s, values = []) => (await client.query(s, values)).rows;
  const today = new Date().toISOString().slice(0, 10);
  const future = new Date(Date.now() + 86400000 * 10).toISOString().slice(0, 10);
  const barber = crypto.randomUUID(),
    manager = crypto.randomUUID(),
    cashier = crypto.randomUUID();
  function workerData(id, kind) {
    const data = kind ? terms(kind) : new FormData();
    data.set("role", id === barber ? "BARBER" : id === manager ? "MANAGER" : "CASHIER");
    if (id === manager) data.set("managerBarber", "on");
    data.set("fullName", "Test " + data.get("role"));
    data.set("phoneNumber", "0241234567");
    data.append("branchIds", home);
    if (id !== cashier) data.append("branchIds", other);
    return data;
  }
  await client.connect();
  try {
    if (race) {
      await query("create schema " + namespace);
      created = true;
    }
    await query("set search_path to " + namespace + ", pg_catalog");
    for (const table of [
      "users",
      "worker_profiles",
      "barber_profiles",
      "branches",
      "branch_memberships",
      "audit_logs",
      "haircut_transactions",
      "barber_deductions",
    ]) {
      await query(
        (race ? "create unlogged table " : "create temporary table ") +
          table +
          " (like public." +
          table +
          " including defaults including identity including constraints including indexes)",
      );
    }
    const migration =
      (await Bun.file("drizzle/0026_staff_compensation.sql").text()) +
      "--> statement-breakpoint" +
      (await Bun.file("drizzle/0027_payroll_balances.sql").text()) +
      "--> statement-breakpoint" +
      (await Bun.file("drizzle/0028_payroll_periods.sql").text()) +
      "--> statement-breakpoint" +
      (await Bun.file("drizzle/0029_payroll_payments.sql").text()) +
      "--> statement-breakpoint" +
      (await Bun.file("drizzle/0030_payroll_bonuses_advances.sql").text()) +
      "--> statement-breakpoint" +
      (await Bun.file("drizzle/0031_payroll_notifications_payslips.sql").text()) +
      "--> statement-breakpoint" +
      (await Bun.file("drizzle/0033_staff_pay_levels.sql").text()) +
      "--> statement-breakpoint" +
      (await Bun.file("drizzle/0034_attendance_time_off.sql").text()) +
      "--> statement-breakpoint" +
      (await Bun.file("drizzle/0035_locum_barber_terms.sql").text()) +
      "--> statement-breakpoint" +
      (await Bun.file("drizzle/0036_remove_locum_leave_allowance.sql").text());
    for (const sql of migration.split("--> statement-breakpoint")) {
      assert.match(sql.trim(), /^(CREATE TABLE|ALTER TABLE|CREATE (UNIQUE )?INDEX)/);
      await query(
        sql
          .replace("CREATE TABLE", race ? "CREATE UNLOGGED TABLE" : "CREATE TEMPORARY TABLE")
          .replaceAll('"public".', namespace + "."),
      );
    }
    await query("insert into users(id,role,status) values ($1,'SUPER_ADMIN','ACTIVE')", [owner]);
    await query(
      "insert into branches (id,name,code,location,contact_number,attendance_latitude,attendance_longitude) values ($1,'Home','HOME','Test','123',0,0),($2,'Other','OTHER','Test','123',1,1)",
      [home, other],
    );
    const first = workerData(barber, "PROBATIONARY");
    first.set("customShares", "on");
    first.set("share-" + home, "60");
    first.set("share-" + other, "40");
    for (const [id, data] of [
      [barber, first],
      [manager, workerData(manager)],
      [cashier, workerData(cashier, "salary")],
    ]) {
      await assert.rejects(saveWorker(id, "enroll", data), {
        message: "redirect /workers/" + id + "?enrolled=1",
      });
    }
    const initial = (await getWorker(barber)).compensation.current;
    assert.equal(initial.level, "PROBATIONARY");
    assert.equal(initial.commissionBps, null);
    assert.equal(initial.salaryPesewas, 200000);
    assert.equal(initial.salaryFrequency, "MONTHLY");
    assert.equal(initial.monthlyPayday, 0);
    assert.deepEqual(initial.shares, { [home]: 6000, [other]: 4000 });
    assert.equal((await getWorker(manager)).compensation.current, undefined);
    assert.equal(await payroll.countMissingCompensation(), 1);
    assert.equal((await getWorker(cashier)).compensation.current.commissionBps, null);
    const dates = { workerId: cashier, start: "2026-12-01", through: "2026-12-10" };
    const deductions = () => payroll.listPayrollDeductions(dates);
    const [original] = await query(
      "insert into barber_deductions (barber_id,effective_date,reason,amount_pesewas,recorded_by) values ($1,'2026-12-01','Charge',15000,$2),($1,'2026-11-30','Prior',1000,$2),($1,'2026-12-11','Later',2500,$2) returning id",
      [cashier, owner],
    );
    assert.equal(calculateEarnings([pay("Salary", 10000n)], await deductions()).outstanding, 5000n);
    await query(
      "update barber_deductions set voided_at=now(),voided_by=$1,void_reason='Correction' where id=$2",
      [owner, original.id],
    );
    assert.deepEqual(await deductions(), []);
    await query(
      "insert into barber_deductions (barber_id,effective_date,reason,amount_pesewas,recorded_by,replaces_id) values ($1,'2026-12-01','Correction',9000,$2,$3)",
      [cashier, owner, original.id],
    );
    await query(
      "insert into barber_deductions (barber_id,effective_date,reason,amount_pesewas,attendance_id,start_time,minutes_late,rate_pesewas) values ($1,'2026-12-03','Late',250,gen_random_uuid(),'2026-12-03T08:00Z',5,50)",
      [cashier],
    );
    actor = manager;
    await assert.rejects(deductions(), /own deductions/);
    const selected = { from: "2026-12-01", to: "2026-12-10", workerId: cashier };
    assert.equal(await payroll.getMyEarnings(selected), null);
    actor = cashier;
    const salaryReport = await payroll.getMyEarnings({ ...selected, workerId: barber });
    assert.equal(salaryReport.salary, 48387n);
    assert.equal(salaryReport.gross, salaryReport.salary);
    assert.equal(salaryReport.deductions, 9250n);
    assert.equal(salaryReport.estimatedRecovery, 0n);
    assert.equal(salaryReport.activity.length, 2);
    assert.equal(salaryReport.activity[0].late, true);
    assert.equal(salaryReport.activity[1].reason, "Correction");
    assert.equal(salaryReport.preview.periods[0].allocation, null);
    const singleDay = await payroll.getMyEarnings({ ...selected, from: selected.to });
    const priorDays = await payroll.getMyEarnings({ ...selected, to: "2026-12-09" });
    assert.equal(singleDay.gross + priorDays.gross, salaryReport.gross);
    await assert.rejects(payroll.getMyEarnings({ ...selected, to: "2026-11-30" }), /valid/);
    const revised = await deductions();
    assert.equal(revised[0].sourceId, original.id);
    assert.equal(revised[1].kind, "LATE");
    assert.equal(calculateEarnings([pay("Salary", 10000n)], revised).net, 750n);
    actor = owner;
    assert.deepEqual(await payroll.getPeriodEarnings(manager), []);
    const [salaryOnly] = await payroll.getPeriodEarnings(cashier, day("2026-12-10"));
    assert.equal(salaryOnly.accrued, 48387n);
    assert.equal(salaryOnly.fullSalary, 150000n);
    assert.equal(salaryOnly.due, 0n);
    assert.equal(salaryOnly.recovered, 9250n);
    assert.equal(salaryOnly.net, 39137n);
    const previewCashier = () => payroll.getEarningsPreview(cashier, day("2026-12-10"));
    const beforeOpening = await previewCashier();
    const entry = new FormData();
    entry.set("agreementVersion", beforeOpening.version);
    entry.set("through", "2026-12-01");
    entry.set("openingKind", "PRIOR");
    entry.set("amount", "500.00");
    entry.set("reason", "Prior balance");
    const saveBalance = () => payroll.saveOpeningBalance(cashier, entry);
    await assert.rejects(saveBalance(), /before/);
    entry.set("through", "2026-11-30");
    actor = cashier;
    await assert.rejects(saveBalance(), /Owner/);
    await assert.rejects(previewCashier(), /own earnings/);
    actor = owner;
    await saveBalance();
    await saveBalance();
    assert.deepEqual(payrollSignals.at(-1), { accountIds: [cashier] });
    entry.set("amount", "501");
    await assert.rejects(saveBalance(), /already exists/);
    const afterOpening = await previewCashier();
    assert.equal(afterOpening.net, 0n);
    assert.equal(afterOpening.outstanding, 10863n);
    assert.equal(afterOpening.estimatedRecovery, 48387n);
    assert.equal(afterOpening.balances.length, 1);
    assert.equal(
      (await query("select * from audit_logs where action='PAYROLL_OPENING_RECORDED'")).length,
      1,
    );
    entry.set("openingKind", "SALARY");
    entry.set("amount", "120");
    await saveBalance();
    const withCredit = await previewCashier();
    assert.equal(withCredit.outstanding, 0n);
    assert.equal(withCredit.net, 1137n);
    assert.equal(withCredit.estimatedRecovery, 59250n);
    const markup = render(EarningsSummary, { periods: withCredit.periods, preview: withCredit });
    assert.match(markup, /Debt carried forward/);
    assert.ok(markup.includes(formatPesewas(1137n)));
    assert.doesNotMatch(markup, /Add opening balance/);
    assert.match(
      render(EarningsSummary, {
        periods: withCredit.periods,
        preview: withCredit,
        workerId: cashier,
      }),
      /Add opening balance/,
    );
    assert.equal((await query("select * from payroll_recoveries")).length, 0);
    const post = (amount = 12000n) =>
      db.transaction((tx) => payroll.recordPaydayRecoveries(tx, cashier, "2026-12-01", amount));
    actor = cashier;
    await assert.rejects(post(), /Owner/);
    actor = owner;
    await assert.rejects(post(11000n), /changed/);
    await query(
      "alter table audit_logs add constraint recovery_test check(action <> 'PAYROLL_RECOVERED') not valid",
    );
    await assert.rejects(post());
    assert.equal((await query("select * from payroll_recoveries")).length, 0);
    await query("alter table audit_logs drop constraint recovery_test");
    await post();
    await post();
    const afterPosting = await previewCashier();
    assert.equal(afterPosting.estimatedRecovery, 47250n);
    assert.equal(afterPosting.applied, 12000n);
    assert.equal(afterPosting.net, withCredit.net);
    assert.equal(
      (await query("select * from audit_logs where action='PAYROLL_RECOVERED'")).length,
      1,
    );
    assert.equal((await query("select * from payroll_recoveries")).length, 1);
    console.log(
      "Opening balance cutover, owner permissions, net preview, atomic recovery and retries passed.",
    );
    const [hybridSalary] = await payroll.getPeriodEarnings(barber, day("2026-12-10"));
    assert.deepEqual(
      new Map(hybridSalary.allocation.branches.map((b) => [b.id, b.amount])),
      new Map([
        [home, 38710n],
        [other, 25806n],
      ]),
    );
    assert.match(render(EarningsSummary, { periods: [hybridSalary] }), /Salary by branch/);
    const admin = terms();
    admin.set("middleRate", "37.25");
    await assert.rejects(savePayroll("defaults", admin), /redirect/);
    const { settings: defaults } = await payroll.getPayrollSettings();
    assert.equal(defaults.middleBps, 3725);
    assert.match((await savePayroll("defaults", admin)).error, /changed/);
    assert.equal((await getWorker(barber)).compensation.current.version, initial.version);
    const bulk = terms();
    bulk.set("defaultsVersion", defaults.version);
    bulk.set("effectiveDate", today);
    bulk.set("level", "PROBATIONARY");
    bulk.set("compensationReason", "Change test");
    bulk.append("worker", barber + ":" + initial.version);
    bulk.append("worker", manager + ":");
    bulk.append("worker", cashier + ":" + (await getWorker(cashier)).compensation.current.version);
    assert.match((await savePayroll("rates", bulk)).error, /salary/);
    assert.equal((await getWorker(barber)).compensation.current.version, initial.version);
    bulk.delete("worker");
    bulk.append("worker", barber + ":" + initial.version);
    bulk.append("worker", manager + ":");
    await assert.rejects(savePayroll("rates", bulk), /redirect/);
    assert.match((await savePayroll("rates", bulk)).error, /changed/);
    const current = (await getWorker(barber)).compensation.current;
    assert.equal(current.commissionBps, null);
    assert.equal(current.salaryPesewas, 200000);
    assert.equal(current.commissionFrequency, "MONTHLY");
    assert.equal(current.monthlyPayday, 0);
    assert.deepEqual(current.shares, initial.shares);
    assert.equal((await getWorker(manager)).compensation.current.commissionBps, null);
    assert.equal(await payroll.countMissingCompensation(), 0);
    assert.equal(
      (await query("select * from audit_logs where action='COMPENSATION_SAVED'")).length,
      4,
    );
    const managerEdit = workerData(manager, "BRANCH_MANAGER");
    managerEdit.set("agreementVersion", (await getWorker(manager)).compensation.current.version);
    managerEdit.set("compensationReason", "Now providing personal services");
    managerEdit.set("effectiveDate", today);
    managerEdit.set("recovery", "1");
    assert.match(
      (await saveWorker(manager, "edit", managerEdit)).fieldErrors.compensation,
      /changed/,
    );
    managerEdit.set("recovery", "100");
    await assert.rejects(saveWorker(manager, "edit", managerEdit), /redirect/);
    const managerTerms = (await getWorker(manager)).compensation.current;
    assert.equal(managerTerms.commissionBps, 3500);
    assert.equal(managerTerms.commissionFrequency, "MONTHLY");
    assert.equal(managerTerms.salaryPesewas, null);
    const edit = workerData(barber, "MIDDLE");
    edit.set("agreementVersion", current.version);
    edit.set("compensationReason", "New terms");
    assert.match((await saveWorker(barber, "edit", edit)).fieldErrors.compensation, /changed/);
    edit.set("levelValue", "37.25");
    assert.match((await saveWorker(barber, "edit", edit)).fieldErrors.compensation, /before today/);
    edit.set("effectiveDate", future);
    await assert.rejects(saveWorker(barber, "edit", edit), /redirect/);
    const history = (await getWorker(barber)).compensation;
    assert.equal(history.scheduled.commissionBps, 3725);
    bulk.delete("worker");
    bulk.append("worker", barber + ":" + history.scheduled.version);
    assert.match((await savePayroll("rates", bulk)).error, /scheduled/);
    assert.equal(history.current.version, current.version);
    assert.match((await saveWorker(barber, "edit", edit)).fieldErrors.compensation, /changed/);
    assert.equal((await payroll.getPayrollStaff()).length, 3);
    actor = manager;
    await assert.rejects(payroll.getPeriodEarnings(barber), /own earnings/);
    await assert.rejects(payroll.countMissingCompensation(), /Owner required/);
    await assert.rejects(payroll.getPayrollStaff(), /Owner required/);
    await assert.rejects(savePayroll("rates", bulk), /Owner required/);
    await assert.rejects(payroll.getPayrollSettings(), /Owner required/);
    await assert.rejects(saveWorker(barber, "edit", edit), /Owner required/);
    actor = owner;
    await query(
      "alter table audit_logs add constraint block_test check(action <> 'COMPENSATION_SAVED') not valid",
    );
    edit.set("agreementVersion", history.scheduled.version);
    edit.set("fullName", "Rollback test");
    assert.ok((await saveWorker(barber, "edit", edit)).error);
    const rolled = await getWorker(barber);
    assert.equal(rolled.fullName, "Test BARBER");
    assert.equal(rolled.compensation.scheduled.version, history.scheduled.version);
    await query("alter table audit_logs drop constraint block_test");
    assert.equal(await deactivateWorker(barber), "deactivated");
    const finalPeriods = await payroll.getPeriodEarnings(barber, new Date("2026-12-31T23:59:59Z"));
    assert.equal(finalPeriods[0].fullSalary, 200000n);
    const lastDay = new Date() < day("2027-01-01") ? new Date().getUTCDate() : 31;
    assert.equal(finalPeriods[0].accrued, (200000n * BigInt(lastDay) + 15n) / 31n);
    assert.equal(
      (
        await query(
          "select * from compensation_agreements where worker_id=$1 and ended_at is null and cancelled_at is null",
          [barber],
        )
      ).length,
      0,
    );
    assert.equal((await payroll.getPayrollStaff()).length, 2);
    const provider = crypto.randomUUID();
    const late = workerData(provider);
    late.set("role", "BARBER");
    await assert.rejects(saveWorker(provider, "enroll", late), /redirect/);
    const period = {
      workerId: provider,
      start: new Date("2025-12-01T00:00:00Z"),
      end: new Date("2025-12-04T00:00:00Z"),
    };
    const report = () => payroll.listCommissions(period);
    const insertSale = async (time, amount = 50000, branch = home, replaces = null) => {
      const [sale] = await query(
        "insert into haircut_transactions (submission_id,operator_id,branch_id,barber_id,service_time,total_pesewas,replaces_id) values (gen_random_uuid(),$1,$2,$3,$4,$5,$6) returning id",
        [cashier, branch, provider, time, amount, replaces],
      );
      return sale.id;
    };
    const rate = async (time, bps, cancelled = false) => {
      await query(
        "insert into compensation_agreements (worker_id,commission_bps,salary_pesewas,effective_at,recorded_by,recovery_bps,weekly_payday,monthly_payday,commission_frequency,salary_frequency,cancelled_at) values ($1,$2,$3,$4,$5,10000,1,0,'WEEKLY','MONTHLY',$6)",
        [provider, bps, bps === null ? 150000 : null, time, owner, cancelled ? new Date() : null],
      );
    };
    await insertSale("2025-12-01T07:59:59Z");
    await insertSale("2025-12-01T08:00:00Z");
    await insertSale("2025-12-02T23:59:59.999Z");
    const third = await insertSale("2025-12-03T00:00:00Z", 50000, other);
    await insertSale("2025-12-04T00:00:00Z");
    assert.equal((await report()).byBranch.size, 0);
    await rate("2025-12-01T08:00:00Z", 4000);
    await rate("2025-12-02T00:00:00Z", 8000, true);
    await rate("2025-12-03T00:00:00Z", 4500);
    await rate("2025-12-04T00:00:00Z", 5000);
    assert.deepEqual(await report(), {
      totalPesewas: 62500n,
      byBranch: new Map([
        [home, 40000n],
        [other, 22500n],
      ]),
    });
    await query(
      "update haircut_transactions set status='VOIDED',voided_at=now(),voided_by=$1,void_reason='Correction' where id=$2",
      [owner, third],
    );
    assert.equal((await report()).totalPesewas, 40000n);
    await insertSale("2025-12-03T00:00:00Z", 40000, other, third);
    assert.equal((await report()).totalPesewas, 58000n);
    const salesHistory = await payroll.listCommissionSources(period);
    assert.equal(salesHistory.length, 3);
    assert.equal(salesHistory[2].sourceId, third);
    const saleChange = reconcileEarnings(
      salesHistory,
      [],
      [{ ...paidSale, sourceId: third, amount: 22500n }],
    );
    assert.equal(saleChange.adjustments[0].amount, -4500n);
    assert.equal(saleChange.commissions.length, 2);
    actor = manager;
    await assert.rejects(payroll.listCommissionSources(period), /own commission/);
    await assert.rejects(report(), /own commission/);
    actor = provider;
    assert.equal((await report()).totalPesewas, 58000n);
    actor = owner;
    period.start = period.end;
    period.end = new Date("2025-12-05T00:00:00Z");
    await insertSale("2025-12-04T08:00:00Z", 2475);
    await insertSale("2025-12-04T08:01:00Z", 2475);
    await rate("2025-12-04T09:00:00Z", null);
    await insertSale("2025-12-04T09:00:00Z", 9000, other);
    assert.deepEqual(await report(), {
      totalPesewas: 25000n + 2n * 1238n,
      byBranch: new Map([[home, 27476n]]),
    });
    await rate("2025-12-04T10:00:00Z", 0);
    await insertSale("2025-12-04T10:00:00Z", 5000, other);
    assert.equal((await report()).byBranch.get(other), 0n);
    await rate("2025-12-04T11:00:00Z", 10000);
    await insertSale("2025-12-04T11:00:00Z", Number.MAX_SAFE_INTEGER);
    await insertSale("2025-12-04T12:00:00Z", 5000);
    await query(
      "update compensation_agreements set ended_at='2025-12-04T12:00:00Z' where worker_id=$1",
      [provider],
    );
    assert.equal((await report()).totalPesewas, 27476n + BigInt(Number.MAX_SAFE_INTEGER));
    await query(
      "update compensation_agreements set salary_pesewas=310000 where worker_id=$1 and effective_at='2025-12-01T08:00Z'",
      [provider],
    );
    const asOf = new Date("2025-12-02T23:59:59.999Z");
    actor = provider;
    const personal = await payroll.getPeriodEarnings(undefined, asOf);
    assert.equal(personal.length, 2);
    assert.equal(personal[0].accrued, 20000n);
    assert.equal(personal[0].allocation, null);
    assert.deepEqual(personal[0].payday, day("2025-12-31"));
    assert.equal(personal[1].accrued, 40000n);
    assert.deepEqual(personal[1].payday, day("2025-12-08"));
    assert.equal(personal[1].due, 0n);
    const preview = render(EarningsSummary, { periods: personal });
    assert.match(preview, /Monthly salary/);
    assert.match(preview, /Weekly commission/);
    assert.doesNotMatch(preview, /Salary by branch|Unallocated/);
    assert.ok(preview.includes(formatPesewas(40000n)));
    actor = owner;
    const [frozen, commission] = await payroll.getPeriodEarnings(provider, day("2025-12-31"));
    assert.equal(frozen.accrued, 20000n);
    assert.equal(frozen.due, frozen.accrued);
    assert.equal(frozen.allocation.unallocated, 20000n);
    assert.equal(commission.due, 58000n + 27476n + BigInt(Number.MAX_SAFE_INTEGER));
    await query("update compensation_agreements set ended_at=null where worker_id=$1", [provider]);
    await rate("2025-12-05T00:00:00Z", 5000);
    await query(
      "update compensation_agreements set commission_frequency='MONTHLY' where worker_id=$1 and effective_at='2025-12-05T00:00Z'",
      [provider],
    );
    await insertSale("2025-12-05T08:00:00Z", 5000);
    const rollover = await payroll.getPeriodEarnings(provider, day("2025-12-08"));
    const prior = rollover.find((p) => p.frequency === "WEEKLY");
    assert.equal(prior.previous, true);
    assert.equal(prior.due, commission.due + 5000n);
    const december = rollover.find(
      (p) => p.frequency === "MONTHLY" && p.component === "Commission",
    );
    assert.equal(december.accrued, 2500n);
    assert.equal(december.due, 0n);
    assert.match(render(EarningsSummary, { periods: rollover }), /Previous pay periods/);
    const [charge] = await query(
      "insert into barber_deductions (barber_id,effective_date,reason,amount_pesewas,recorded_by) values ($1,'2025-12-02','Charge',15000,$2) returning id",
      [provider, owner],
    );
    await db.transaction((tx) =>
      payroll.recordPaydayRecoveries(tx, provider, "2025-12-08", 15000n),
    );
    const held = await payroll.getEarningsPreview(provider, day("2025-12-08"));
    assert.equal(held.applied, 15000n);
    assert.equal(held.estimatedRecovery, 0n);
    await query(
      "update barber_deductions set voided_at=now(),voided_by=$1,void_reason='Correction' where id=$2",
      [owner, charge.id],
    );
    const refund = await payroll.getEarningsPreview(provider, day("2025-12-08"));
    assert.equal(refund.credit, 15000n);
    actor = provider;
    const scope = { from: "2025-12-01", to: "2025-12-03", workerId: cashier };
    const details = await payroll.getMyEarnings(scope);
    assert.equal(details.commission, 58000n);
    assert.equal(details.salary, 20000n);
    assert.equal(details.gross, 78000n);
    assert.deepEqual(
      details.branches.map((b) => [b.name, b.commission]),
      [
        ["Home", 40000n],
        ["Other", 18000n],
      ],
    );
    assert.equal(details.activity.length, 3);
    assert.equal(details.activity[0].rate, 4500);
    assert.equal(details.activity[0].total, 40000n);
    assert.equal(details.activity[0].amount, 18000n);
    assert.equal(details.preview.credit, 15000n);
    assert.equal(
      details.preview.periods.every((period) => period.allocation === null),
      true,
    );
    await query(
      "insert into haircut_transactions (submission_id,operator_id,branch_id,barber_id,service_time,total_pesewas) select gen_random_uuid(),$1,$2,$3,'2025-12-02T09:00:00Z',3000 from generate_series(1,20)",
      [owner, home, provider],
    );
    const firstPage = await payroll.getMyEarnings(scope);
    const secondPage = await payroll.getMyEarnings(scope, 2);
    assert.equal(firstPage.hasNext, true);
    assert.equal(secondPage.hasNext, false);
    assert.equal(firstPage.activity.length, 20);
    assert.equal(secondPage.activity.length, 3);
    assert.equal(firstPage.gross, secondPage.gross);
    assert.equal(firstPage.gross, 102000n);
    assert.equal(
      new Set([...firstPage.activity, ...secondPage.activity].map((row) => row.id)).size,
      23,
    );
    console.log(
      "Private earnings, forged worker filters, daily rounding, branch totals, corrected sales and pagination passed.",
    );
    assert.equal(refund.net, held.net + 15000n);
    actor = manager;
    await assert.rejects(payroll.getPayrollOverview(cashier), /Owner/);
    await assert.rejects(payroll.approvePayroll(cashier, today, ""), /Owner/);
    actor = owner;
    const { setSystemTime } = await import("bun:test");
    try {
      // 31 January 2027 is both Sunday and month-end. Reopen on Tuesday.
      const testWorker = crypto.randomUUID();
      setSystemTime(new Date("2027-01-31T23:55:00Z"));
      const trial = workerData(barber, "ENTRY");
      trial.set("effectiveDate", "2027-01-30");
      await assert.rejects(saveWorker(testWorker, "enroll", trial), /redirect/);
      await query(
        "update compensation_agreements set level=null,commission_bps=3725,salary_pesewas=310000,commission_frequency='WEEKLY',monthly_payday=0,weekly_payday=1 where worker_id=$1",
        [testWorker],
      );
      const addCharge = async (amount) =>
        query(
          "insert into barber_deductions (barber_id,effective_date,reason,amount_pesewas,recorded_by) values ($1,'2027-01-30','Uniform',$2,$3) returning id",
          [testWorker, amount, owner],
        );
      await addCharge(3000);
      const overview = async () => (await payroll.getPayrollOverview(testWorker)).rows;
      const preview = async () => (await overview()).find((r) => r.payday === "2027-01-31");
      const approve = (r) => payroll.approvePayroll(r.worker.id, r.payday, r.version);
      const records = async (table) =>
        query("select * from " + table + " where worker_id=$1", [testWorker]);
      const firstReview = await preview();
      assert.equal(firstReview.status, "In progress");
      assert.equal(firstReview.gross, 20000n);
      assert.equal(firstReview.net, 17000n);
      const [summary] = (await payroll.getPayrollOverview(testWorker)).monthly;
      assert.equal(summary.monthEndPay, false);
      assert.equal(summary.net, firstReview.net);
      assert.equal(summary.salary, firstReview.gross);
      assert.equal((await records("payroll_periods")).length, 0);
      await addCharge(1000);
      await assert.rejects(approve(firstReview), /changed/);
      const updated = await preview();
      await query(
        "alter table audit_logs add constraint approval_test check(action <> 'PAYROLL_APPROVED') not valid",
      );
      await assert.rejects(approve(updated));
      await query("alter table audit_logs drop constraint approval_test");
      assert.equal((await records("payroll_recoveries")).length, 0);
      assert.equal((await records("payroll_approvals")).length, 0);
      await approve(updated);
      await approve(updated);
      assert.deepEqual(payrollSignals.at(-1), { accountIds: [testWorker] });
      assert.equal((await records("payroll_approvals")).length, 1);
      assert.equal((await records("payroll_recoveries")).length, 2);
      setSystemTime(new Date("2027-02-02T01:00:00Z"));
      const catchup = await overview();
      assert.equal(catchup.find((r) => r.payday === "2027-02-28").gross, 22143n);
      assert.equal((await preview()).status, "Approved");
      assert.equal((await preview()).overdue, true);
      assert.equal((await preview()).net, 16000n);
      assert.equal((await records("payroll_periods")).length, 2);
      assert.equal((await records("payroll_approvals")).length, 1);
      assert.equal((await records("payroll_recoveries")).length, 2);
      const [extra] = await addCharge(500);
      const correction = await preview();
      assert.equal(correction.status, "Pending approval");
      assert.equal(correction.net, 15500n);
      await approve(correction);
      await query(
        "update barber_deductions set voided_at=now(),voided_by=$1,void_reason='Correction' where id=$2",
        [owner, extra.id],
      );
      const credit = await preview();
      await approve(credit);
      assert.equal((await preview()).revisions.length, 3);
      assert.equal(
        (await records("payroll_recoveries")).reduce(
          (total, r) => total + BigInt(r.amount_pesewas),
          0n,
        ),
        4000n,
      );
      await query(
        "insert into barber_deductions (barber_id,effective_date,reason,amount_pesewas,recorded_by) values ($1,'2027-02-01','Tools',30000,$2)",
        [testWorker, owner],
      );
      const feb = (await overview()).find((r) => r.payday === "2027-02-28");
      await approve(feb);
      assert.equal(feb.net, 0n);
      setSystemTime(new Date("2027-03-01T00:00:00Z"));
      const accrued = await payroll.getEarningsPreview(testWorker);
      assert.equal(accrued.applied, 26143n);
      assert.equal(accrued.estimatedRecovery, 7857n);
      const closed = (await overview()).find((r) => r.payday === "2027-02-28");
      assert.equal(closed.status, "Pending approval");
      assert.equal(closed.revisions[0].gross, 22143n);
      await approve(closed);
      const revised = (await overview()).find((r) => r.payday === "2027-02-28");
      assert.equal(revised.net, 280000n);
      assert.equal((await payroll.getEarningsPreview(testWorker)).applied, 34000n);
      assert.equal(revised.revisions.length, 2);
      assert.equal(revised.status, "Approved");
      const allStaff = await payroll.getPayrollOverview();
      const combined = allStaff.rows.filter((row) => row.worker.id === testWorker);
      assert.deepEqual(combined, await overview());
      assert.ok(allStaff.rows.some((row) => row.worker.id === barber && row.worker.inactive));
      const { PayrollPeriods } = await import("./src/app/(dashboard)/payroll/periods.tsx");
      const approvals = renderToStaticMarkup(
        await PayrollPeriods({
          filters: { worker: testWorker, status: "Approved", from: "2027-02-01" },
        }),
      );
      assert.match(approvals, /View statement/);
      assert.ok(approvals.includes(formatPesewas(280000n)));
      assert.doesNotMatch(approvals, /Review earnings and deductions/);
      const empty = renderToStaticMarkup(
        await PayrollPeriods({ filters: { from: "2027-03-02", to: "2027-03-01" } }),
      );
      assert.match(empty, /Choose valid paydays/);
      const employee = crypto.randomUUID();
      // Existing hybrid agreements must continue to settle after the level rollout.
      const agreement = workerData(barber, "ENTRY");
      agreement.set("effectiveDate", "2027-02-28");
      await assert.rejects(saveWorker(employee, "enroll", agreement), /redirect/);
      await query(
        "update compensation_agreements set level=null,commission_bps=4000,salary_pesewas=80000,salary_frequency='DAILY',commission_frequency='WEEKLY' where worker_id=$1",
        [employee],
      );
      const days = async () => (await payroll.getPayrollOverview(employee)).rows;
      const febDay = async () => (await days()).find((r) => r.payday === "2027-02-28");
      await approve(await febDay());
      async function paymentData(entries) {
        const { workers } = await payroll.getPayments();
        const data = new FormData();
        data.set("submissionId", crypto.randomUUID());
        data.set("date", "2027-03-01");
        data.set("method", "MOBILE_MONEY");
        data.set("reference", "Test reference");
        for (const [id, value] of entries) {
          data.append("worker", id);
          data.set("version-" + id, workers.find((w) => w.id === id).version);
          data.set("amount-" + id, value);
        }
        return data;
      }
      const payment = await paymentData([[employee, "500"]]);
      actor = manager;
      await assert.rejects(payroll.recordPayments(payment), /Owner/);
      actor = owner;
      const duplicate = await paymentData([[employee, "500"]]);
      await payroll.recordPayments(payment);
      await payroll.recordPayments(payment);
      await assert.rejects(payroll.recordPayments(duplicate), /changed/);
      assert.equal((await febDay()).outstanding, 30000n);
      assert.equal((await febDay()).status, "Partially paid");
      actor = employee;
      const personalPayments = await payroll.getPayments(true);
      assert.equal(personalPayments.history.length, 1);
      assert.equal(personalPayments.workers[0].balance, 30000n);
      const firstId = personalPayments.history[0].id;
      await assert.rejects(payroll.respondToPayment(firstId, "RECEIVED"), /unavailable/);
      await query("update users set status='ACTIVE' where id in ($1,$2)", [employee, testWorker]);
      actor = manager;
      await assert.rejects(payroll.respondToPayment(firstId, "RECEIVED"), /unavailable/);
      actor = employee;
      await assert.rejects(payroll.respondToPayment(firstId, "DISPUTED", " "), /reason/);
      await payroll.respondToPayment(firstId, "DISPUTED", "Wrong number");
      actor = owner;
      assert.equal((await febDay()).disputed, true);
      const { Payments } = await import("./src/app/(dashboard)/payroll/payments.tsx");
      const ownerMarkup = renderToStaticMarkup(await Payments({ filters: { worker: employee } }));
      assert.match(ownerMarkup, /Wrong number/);
      assert.match(ownerMarkup, /Record payments/);
      assert.match(ownerMarkup, /300.00/);
      assert.equal((await febDay()).outstanding, 30000n);
      await payroll.correctPayment(firstId, "Reversed");
      await payroll.correctPayment(firstId, "Reversed");
      assert.equal((await febDay()).outstanding, 80000n);
      await assert.rejects(
        payroll.recordPayments(
          await paymentData([
            [employee, "800.01"],
            [testWorker, "100"],
          ]),
        ),
        /exceeds/,
      );
      assert.equal((await records("payroll_payments")).length, 0);
      const bulk = await paymentData([
        [employee, "800"],
        [testWorker, "500"],
      ]);
      await query(
        "alter table audit_logs add constraint payment_test check(action <> 'PAYROLL_PAYMENT_RECORDED') not valid",
      );
      await assert.rejects(payroll.recordPayments(bulk));
      await query("alter table audit_logs drop constraint payment_test");
      await payroll.recordPayments(bulk);
      await payroll.recordPayments(bulk);
      assert.equal((await febDay()).status, "Paid");
      const paidRecords = await payroll.getPayments();
      const group = paidRecords.history.filter((p) => p.submissionId === bulk.get("submissionId"));
      assert.equal(group.length, 2);
      const workerPayment = group.find((p) => p.workerId === testWorker);
      assert.deepEqual(
        workerPayment.allocations.map((a) => a.amount),
        [16000n, 34000n],
      );
      actor = testWorker;
      await payroll.respondToPayment(workerPayment.id, "DISPUTED", "Missing payment");
      actor = owner;
      await payroll.resolveDispute(workerPayment.id, "Confirmed with provider");
      const corrected = await paymentData([[testWorker, "250"]]);
      await payroll.correctPayment(workerPayment.id, "Wrong amount", corrected);
      await payroll.correctPayment(workerPayment.id, "Wrong amount", corrected);
      assert.equal((await records("payroll_payments")).length, 2);
      actor = testWorker;
      const replacement = (await payroll.getPayments(true)).history.find(
        (r) => r.replacesId === workerPayment.id,
      );
      await payroll.respondToPayment(replacement.id, "RECEIVED");
      const staffMarkup = renderToStaticMarkup(await Payments({ personal: true }));
      assert.match(staffMarkup, /Received/);
      assert.doesNotMatch(staffMarkup, /Record payments|Manage payment|Wrong number/);
      actor = owner;
      const [settledSale] = await query(
        "insert into haircut_transactions (submission_id,operator_id,branch_id,barber_id,service_time,total_pesewas) values (gen_random_uuid(),$1,$2,$3,'2027-02-28T09:00Z',10000) returning id",
        [cashier, home, employee],
      );
      // Weekly commission and Monday's salary share the same payday.
      setSystemTime(new Date("2027-03-02T10:00Z"));
      const monday = async () => (await days()).find((r) => r.payday === "2027-03-01");
      assert.equal((await monday()).net, 84000n);
      await approve(await monday());
      await payroll.recordPayments(await paymentData([[employee, "840"]]));
      const frozen = (await monday()).statement;
      const oldSlipId = (await monday()).revisions[0].id;
      const paidSlip = await payroll.payrollDocuments({ slip: oldSlipId });
      await query(
        "update haircut_transactions set status='VOIDED',voided_by=$1,voided_at=now(),void_reason='Correction' where id=$2",
        [owner, settledSale.id],
      );
      assert.deepEqual((await monday()).statement, frozen);
      assert.deepEqual(await payroll.payrollDocuments({ slip: oldSlipId }), paidSlip);
      const adjustment = (await days()).find((r) => r.payday === "2027-03-02");
      assert.equal(adjustment.statement.adjustments.length, 1);
      assert.equal(adjustment.net, 76000n);
      await approve(adjustment);
      assert.equal((await days()).filter((r) => r.statement.adjustments?.length).length, 1);
      if (race) {
        const otherClient = new Client({ connectionString });
        const firstTransaction = db.transaction.bind(db);
        const second = drizzle(otherClient);
        await otherClient.connect();
        try {
          await otherClient.query("set search_path to " + namespace + ", pg_catalog");
          const left = await paymentData([[employee, "600"]]);
          const right = await paymentData([[employee, "600"]]);
          let calls = 0;
          db.transaction = (...args) =>
            calls++ === 0 ? firstTransaction(...args) : second.transaction(...args);
          const outcomes = await Promise.allSettled([
            payroll.recordPayments(left),
            payroll.recordPayments(right),
          ]);
          assert.equal(calls, 2);
          assert.equal(outcomes.filter((o) => o.status === "fulfilled").length, 1);
          const error = outcomes.find((o) => o.status === "rejected").reason;
          assert.ok(
            error.code === "40001" ||
              error.cause?.code === "40001" ||
              /Payroll changed/.test(error.message),
            error.message,
          );
        } finally {
          db.transaction = firstTransaction;
          await otherClient.end();
        }
        const tuesday = (await days()).find((r) => r.payday === "2027-03-02");
        assert.equal(tuesday.outstanding, 16000n);
        console.log("Two concurrent GHS 600 submissions against GHS 760 recorded one payment.");
      }
      const recipient = crypto.randomUUID();
      const configured = workerData(barber, "ENTRY");
      configured.set("effectiveDate", "2027-03-02");
      await assert.rejects(saveWorker(recipient, "enroll", configured), /redirect/);
      await query(
        "update compensation_agreements set level=null,commission_bps=4000,salary_pesewas=150000,salary_frequency='DAILY',commission_frequency='DAILY' where worker_id=$1",
        [recipient],
      );
      const grant = (amount) => {
        const form = new FormData();
        form.set("submissionId", crypto.randomUUID());
        form.set("workerId", recipient);
        form.set("amount", amount);
        form.set("date", "2027-03-02");
        return form;
      };
      const award = grant("200");
      await assert.rejects(payroll.awardBonus(award), /reason/);
      award.set("reason", "Sales target");
      const advance = grant("900");
      advance.set("start", "2027-03-01");
      advance.set("frequency", "DAILY");
      advance.set("plan", "EQUAL");
      advance.set("instalments", "3");
      await assert.rejects(payroll.issueAdvance(advance), /issue date/);
      advance.set("start", "2027-03-02");
      actor = manager;
      await assert.rejects(payroll.issueAdvance(advance), /Owner/);
      await assert.rejects(payroll.awardBonus(award), /Owner/);
      await assert.rejects(payroll.getPayrollEntries("advance"), /Owner/);
      actor = owner;
      await query(
        "alter table audit_logs add constraint bonus_test check(action <> 'PAYROLL_BONUS_AWARDED') not valid",
      );
      await assert.rejects(payroll.awardBonus(award));
      assert.equal((await query("select * from payroll_bonuses")).length, 0);
      await query("alter table audit_logs drop constraint bonus_test");
      await payroll.awardBonus(award);
      await payroll.awardBonus(award);
      await payroll.issueAdvance(advance);
      await payroll.issueAdvance(advance);
      assert.deepEqual(payrollSignals.at(-1), { accountIds: [recipient] });
      advance.set("amount", "901");
      await assert.rejects(payroll.issueAdvance(advance), /already submitted/);
      const previewGrant = () => payroll.getEarningsPreview(recipient);
      const opening = grant("20");
      opening.set("through", "2027-03-01");
      opening.set("agreementVersion", (await previewGrant()).version);
      opening.set("openingKind", "OVERPAYMENT");
      opening.set("reason", "Prior overpayment");
      await payroll.saveOpeningBalance(recipient, opening);
      await query(
        "insert into haircut_transactions (submission_id,operator_id,branch_id,barber_id,service_time,total_pesewas) values(gen_random_uuid(),$1,$2,$3,'2027-03-02T09:00Z',400000)",
        [cashier, home, recipient],
      );
      await query(
        "insert into barber_deductions (barber_id,effective_date,reason,amount_pesewas,recorded_by) values($1,'2027-03-02','Manual',18000,$2)",
        [recipient, owner],
      );
      const grantDays = async () => (await payroll.getPayrollOverview(recipient)).rows;
      const [example] = await grantDays();
      assert.equal(example.gross, 330000n);
      assert.equal(example.net, 280000n);
      assert.equal((await previewGrant()).advances[0].outstanding, 90000n);
      await approve(example);
      await approve(example);
      assert.equal((await previewGrant()).advances[0].outstanding, 60000n);
      const examplePayment = await paymentData([[recipient, "1000"]]);
      examplePayment.set("reference", "=1+1");
      await payroll.recordPayments(examplePayment);
      assert.equal((await grantDays())[0].outstanding, 180000n);
      actor = recipient;
      const bonusEarnings = await payroll.getMyEarnings({ from: "2027-03-02", to: "2027-03-02" });
      assert.equal(bonusEarnings.bonus, 20000n);
      assert.equal(bonusEarnings.gross, 330000n);
      assert.equal(bonusEarnings.preview.advances[0].recovered, 30000n);
      const personalHistory = render(EarningsSummary, {
        periods: bonusEarnings.preview.periods,
        preview: bonusEarnings.preview,
      });
      assert.match(personalHistory, /Sales target/);
      assert.match(personalHistory, /Repayment history/);
      const inbox = await payroll.listPayrollNotifications();
      assert.equal(inbox.items.filter((n) => n.message.includes("Bonus awarded")).length, 1);
      assert.equal(inbox.items.filter((n) => n.message.includes("Payslip approved")).length, 1);
      assert.ok(inbox.items.some((n) => n.message.includes("payment was recorded")));
      const notice = inbox.items[0];
      actor = manager;
      await payroll.readPayrollNotification(notice.id);
      assert.ok(!(await payroll.listPayrollNotifications()).items.some((n) => n.id === notice.id));
      actor = recipient;
      assert.equal((await payroll.listPayrollNotifications()).unread, inbox.unread);
      await payroll.readPayrollNotification(notice.id);
      assert.equal((await payroll.listPayrollNotifications()).unread, inbox.unread - 1);
      await payroll.readPayrollNotification("all");
      assert.equal((await payroll.listPayrollNotifications()).unread, 0);
      const { GET } = await import("./src/app/(dashboard)/payroll/export/route.ts");
      const requestDocument = (params) =>
        GET(new Request("https://test.invalid/payroll/export?" + params));
      assert.equal((await requestDocument("type=pdf&slip=" + oldSlipId)).status, 404);
      await assert.rejects(requestDocument("type=xlsx&month=2027-03"), /Owner/);
      await assert.rejects(requestDocument("type=pdf&month=2027-03"), /Owner/);
      const [myApproval] = await payroll.listMyPayslips();
      const [mySlip] = (await payroll.payrollDocuments({ slip: myApproval.id })).slips;
      assert.equal(mySlip.revenue, 400000n);
      assert.equal(mySlip.net, 280000n);
      assert.equal(mySlip.paid, 100000n);
      assert.equal(mySlip.outstanding, 180000n);
      const { Payslip } = await import("./src/app/(dashboard)/payroll/payslip.tsx");
      const printed = render(Payslip, { slip: mySlip });
      assert.match(printed, /data-payslip/);
      assert.match(printed, /Sales target/);
      assert.match(printed, /GHS 2,800.00/);
      const { PDFDocument, PDFArray, decodePDFRawStream } = await import("pdf-lib");
      async function verifyPDF(url, title, content) {
        const response = await requestDocument(url);
        assert.equal(response.headers.get("content-type"), "application/pdf");
        assert.match(response.headers.get("cache-control"), /no-store/);
        const doc = await PDFDocument.load(await response.arrayBuffer());
        assert.match(doc.getTitle(), title);
        const page = doc.getPages()[0];
        const streams = page.node.Contents();
        const stream = streams instanceof PDFArray ? streams.lookup(0) : streams;
        const operators = Buffer.from(decodePDFRawStream(stream).decode()).toString();
        assert.ok(operators.toLowerCase().includes(Buffer.from(content).toString("hex")));
      }
      await verifyPDF("type=pdf&slip=" + mySlip.id, /Payslip/, "GHS 2,800.00");
      actor = owner;
      await verifyPDF("type=pdf&month=2027-03", /Payroll summary/, "Approved paydays");
      const { default: ExcelJS } = await import("exceljs");
      const xlsx = await requestDocument("type=xlsx&month=2027-03");
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(Buffer.from(await xlsx.arrayBuffer()));
      assert.equal(book.worksheets.length, 4);
      const cells = book.getWorksheet("Payments").getColumn(5);
      const reference = cells.values.findIndex((value) => value === "=1+1");
      assert.ok(reference > 0);
      assert.equal(
        book.getWorksheet("Payments").getCell("E" + reference).type,
        ExcelJS.ValueType.String,
      );
      const sheet = book.getWorksheet("Earnings");
      const rowIndex = sheet.getColumn(1).values.findIndex((value) => value === mySlip.staffId);
      assert.equal(sheet.getCell("J" + rowIndex).value, 2800);
      assert.equal(sheet.getCell("L" + rowIndex).value, 1800);
      const report = await payroll.payrollDocuments({ month: "2027-03" });
      assert.equal(
        sheet.lastRow.getCell(10).value,
        Number(report.slips.reduce((total, r) => total + r.net, 0n)) / 100,
      );
      await payroll.getPayrollOverview();
      const reminders = await payroll.listPayrollNotifications();
      await payroll.getPayrollOverview();
      assert.equal((await payroll.listPayrollNotifications()).unread, reminders.unread);
      assert.ok(reminders.unread > 0);
      console.log(
        "Private notices, read state, deduplicated reminders, preserved payslips, print markup, PDF content and safe workbook totals passed.",
      );
      const { PayrollEntries } = await import("./src/app/(dashboard)/payroll/entries.tsx");
      assert.match(renderToStaticMarkup(await PayrollEntries({ kind: "bonus" })), /Sales target/);
      assert.match(
        renderToStaticMarkup(await PayrollEntries({ kind: "advance" })),
        /Repayment history/,
      );
      // The settled commission correction must take priority over the advance.
      const full = grant("800");
      full.set("workerId", employee);
      full.set("plan", "FULL");
      full.set("start", "2027-03-02");
      await payroll.issueAdvance(full);
      const withAdvance = (await days()).find((r) => r.payday === "2027-03-02");
      assert.equal(withAdvance.statement.adjustments[0].amount, "-4000");
      assert.equal(withAdvance.statement.recoveries.find((r) => r.advanceId).amount, "76000");
      assert.equal(withAdvance.net, 0n);
      setSystemTime(new Date("2027-03-04T12:00Z"));
      const remainingDays = await grantDays();
      await approve(remainingDays[1]);
      await approve((await grantDays())[0]);
      const finalAdvance = (await payroll.getPayrollEntries("advance")).advances.history.find(
        (a) => a.workerId === recipient,
      );
      assert.equal(finalAdvance.outstanding, 0n);
      assert.deepEqual(
        finalAdvance.repayments.map((r) => r.amount),
        [30000n, 30000n, 30000n],
      );
      console.log(
        "Bonus and advance privacy, idempotency, rollback, three posted repayments, GHS 2,800 net and GHS 1,800 outstanding passed.",
      );
      console.log(
        "Payment retries, stale balances, dispute privacy, rollback, replacement, oldest-first bulk and settled sale adjustments passed.",
      );
      console.log(
        "Period catch-up, retries, stale reviews, early approval, rollback and unpaid history passed.",
      );
    } finally {
      setSystemTime();
    }
    assert.equal(refund.periods.find((p) => p.frequency === "WEEKLY").net, prior.accrued - 15000n);
    console.log(
      "Hybrid periods, salary-only pay, scheduled gross due, final salary and private earnings passed.",
    );
    console.log(
      "Historical rates, exact half-up rounding, start and end boundaries, branch totals, voids, replacements and access passed.",
    );
    console.log(
      "Temporary payroll migration, enrollment, defaults, atomic bulk changes, stale edits, scheduled history, permissions, audit rollback and deactivation passed.",
    );
  } finally {
    try {
      if (created && /^payroll_test_[a-f0-9]{32}$/.test(namespace))
        await query("drop schema " + namespace + " cascade");
    } finally {
      await client.end();
    }
  }
}
