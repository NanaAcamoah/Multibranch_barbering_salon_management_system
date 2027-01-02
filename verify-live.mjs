import { mock, setSystemTime } from "bun:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

Object.assign(process.env, {
  PUSHER_APP_ID: "1234",
  PUSHER_APP_SECRET: "fixture",
  NEXT_PUBLIC_PUSHER_APP_KEY: "test",
  NEXT_PUBLIC_PUSHER_APP_CLUSTER: "eu",
});
mock.module("server-only", () => ({}));
const tasks = [];
mock.module("next/server", () => ({ after: (fn) => tasks.push(fn) }));
const clients = [];
class Events extends EventEmitter {
  bind(event, listener) {
    this.on(event, listener);
  }
  unbind(event, listener) {
    this.off(event, listener);
  }
  unbind_all() {
    this.removeAllListeners();
  }
}
class Connection {
  connection = new Events();
  rooms = new Map();
  constructor(key, options) {
    assert.equal(key, "test");
    assert.equal(options.channelAuthorization.endpoint, "/api/pusher/auth");
    clients.push(this);
  }
  subscribe(name) {
    if (!this.rooms.has(name)) this.rooms.set(name, new Events());
    return this.rooms.get(name);
  }
  channel(name) {
    return this.rooms.get(name);
  }
  unsubscribe(name) {
    this.rooms.delete(name);
  }
  disconnect() {
    this.closed = true;
  }
  state(current) {
    this.connection.state = current;
    this.connection.emit("state_change", { current });
  }
  authorize(name, ok = true) {
    const channel = this.channel(name);
    channel.subscribed = ok;
    channel.emit(ok ? "pusher:subscription_succeeded" : "pusher:subscription_error");
  }
}
mock.module("pusher-js", () => ({ default: Connection }));
let fail = false;
let published = 0;
mock.module("pusher", () => ({
  default: class {
    async trigger(channels, event, payload) {
      published++;
      if (fail) throw new Error("Simulated outage");
      for (const client of clients) {
        for (const name of channels) {
          const room = client.channel(name);
          if (room?.subscribed) room.emit(event, payload);
        }
      }
    }
  },
}));
mock.module("next/navigation", () => ({ useRouter: () => ({}) }));
const { notifyChange, liveChannels } = await import("./src/server/services/realtime.ts");
const { watchLiveUpdates } = await import("./src/components/layout/live-updates.tsx");

const timers = new Map();
let sequence = 0;
let now = Date.parse("2026-12-19T18:00Z");
setSystemTime(new Date(now));
function advance(ms) {
  const end = now + ms;
  for (;;) {
    const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (!next || next[1].at > end) break;
    timers.delete(next[0]);
    now = next[1].at;
    setSystemTime(new Date(now));
    next[1].fn();
  }
  now = end;
  setSystemTime(new Date(now));
}
globalThis.window = Object.assign(new EventTarget(), {
  location: { pathname: "/pos" },
  setTimeout(fn, delay) {
    timers.set(++sequence, { at: now + delay, fn });
    return sequence;
  },
  clearTimeout(id) {
    timers.delete(id);
  },
});
globalThis.document = Object.assign(new EventTarget(), {
  hidden: false,
  querySelector: () => null,
});
const flush = () => new Promise((resolve) => setImmediate(resolve));
const channels = liveChannels({ id: "manager", role: "MANAGER" }, [{ id: "home" }]);
assert.deepEqual(channels, ["private-account-manager", "private-branch-home"]);
assert.deepEqual(liveChannels({ id: "visitor", role: "BARBER" }, [{ id: "other" }]), [
  "private-account-visitor",
]);
const reads = [0, 0, 0];
const versions = [0, 0, 0];
let version = 0;
const stops = [channels, ["private-account-visitor"], ["private-account-other"]].map((scope, i) =>
  watchLiveUpdates(scope, () => {
    reads[i]++;
    versions[i] = version;
  }),
);
await flush();
assert.equal(clients.length, 3);
for (const c of clients) {
  c.state("connected");
  for (const name of c.rooms.keys()) c.authorize(name);
}
advance(250);
assert.deepEqual(reads, [1, 1, 1]);
version++;
const send = async () => {
  notifyChange({ branchIds: ["home"], accountIds: ["visitor"] });
  await tasks.shift()();
};
await send();
await send();
assert.equal(published, 2);
advance(250);
assert.deepEqual(reads, [2, 2, 1]);
assert.deepEqual(versions, [1, 1, 0]);
stops[2]();
fail = true;
version++;
await send();
advance(299000);
assert.deepEqual(versions, [1, 1, 0]);
advance(1500);
assert.deepEqual(versions, [2, 2, 0]);
fail = false;
clients[0].state("disconnected");
version++;
// Connection retries must not keep pushing the fallback deadline forward.
advance(5000);
clients[0].state("connecting");
advance(5000);
clients[0].state("unavailable");
advance(5250);
assert.equal(versions[0], 3);
clients[0].state("connected");
clients[0].authorize(channels[0]);
clients[0].authorize(channels[1], false);
advance(250);
version++;
advance(15250);
assert.equal(versions[0], 4);
clients[0].authorize(channels[1]);
version++;
advance(250);
assert.equal(versions[0], 5);
document.hidden = true;
document.dispatchEvent(new Event("visibilitychange"));
version++;
await send();
advance(310000);
assert.equal(versions[0], 5);
document.hidden = false;
document.dispatchEvent(new Event("visibilitychange"));
window.dispatchEvent(new Event("focus"));
advance(250);
assert.equal(versions[0], 6);
document.querySelector = () => ({});
window.location.pathname = "/workers/test/edit";
version++;
await send();
advance(250);
assert.equal(versions[0], 6);
window.location.pathname = "/pos";
await send();
advance(250);
assert.equal(versions[0], 7);
document.querySelector = () => null;
stops[0]();
stops[1]();
assert.ok(clients.every((client) => client.closed && client.rooms.size === 0));
assert.equal(timers.size, 0);
now = Date.parse("2026-12-19T23:59:59Z");
setSystemTime(new Date(now));
let fallback = 0;
const stop = watchLiveUpdates([], () => fallback++);
advance(1250);
assert.equal(fallback, 1);
advance(14000);
assert.equal(fallback, 2);
stop();
assert.equal(timers.size, 0);
setSystemTime();
console.log(
  "Two authorized devices refreshed, unrelated account isolated, publication failure, reconnect, denial, fallback, focus, midnight, duplicate signals and cleanup passed",
);

const timerWindow = globalThis.window;
delete globalThis.window;
delete globalThis.document;
const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
mock.module("@/server/services/reports", () => ({
  periods: {},
  getSalesSummary: () => assert.fail("Use the supplied sales rows"),
  percentageHundredths: () => assert.fail("No financial calculations in the sales table"),
}));
const { SalesTable } = await import("./src/app/(dashboard)/dashboard/sales-report.tsx");
{
  const rows = Array.from({ length: 41 }, (_, index) => ({
    id: String(index),
    name: "Worker" + String(index).padStart(2, "0"),
    transactions: 41 - index,
    services: index === 17 ? 100 : 1,
    revenue: BigInt(index),
    voids: 0,
  }));
  const table = (label, filters, data = rows) =>
    renderToStaticMarkup(React.createElement(SalesTable, { label, filters, rows: data }));
  const filters = {
    view: "performance",
    period: "custom",
    from: "2026-01-01",
    to: "2026-12-31",
    compare: "custom",
    compareFrom: "2025-01-01",
    compareTo: "2025-12-31",
    page: "3",
  };
  const last = table("Barber", filters);
  assert.deepEqual(last.match(/Worker\d+/g), ["Worker00"]);
  assert.match(
    last,
    /compareFrom=2025-01-01.*compareTo=2025-12-31.*from=2026-01-01.*to=2026-12-31/,
  );
  assert.match(last, /sort=services&amp;page=1/);
  // A live refresh can remove the last page. Keep the nearest available page visible.
  const refreshed = table("Barber", filters, rows.slice(0, 40));
  assert.match(refreshed, /Page 2 of 2/);
  assert.equal(refreshed.match(/Worker\d+/g).length, 20);
  for (const [sort, first] of [
    ["transactions", "Worker00"],
    ["services", "Worker17"],
    ["name", "Worker00"],
    ["revenue", "Worker40"],
  ]) {
    assert.equal(table("Barber", { sort }).match(/Worker\d+/)[0], first);
  }
  const day = table("Day", { period: "month", dayPage: "2", weekPage: "3" });
  assert.match(day, /period=month.*dayPage=3.*weekPage=3/);
  assert.equal(day.match(/Worker\d+/)[0], "Worker20");
  assert.doesNotMatch(day, /Highest revenue/);
  console.log("Report sorting, comparison links, independent pages and live page changes passed");
}

// Re-render the client form with the same hook state, as a router refresh does.
const hooks = [];
let cursor;
let cleanup;
mock.module("react", () => ({
  ...React,
  useEffect(effect) {
    cleanup = effect();
  },
  useState(initial) {
    const i = cursor++;
    if (i >= hooks.length) hooks[i] = initial;
    return [
      hooks[i],
      (value) => {
        hooks[i] = typeof value === "function" ? value(hooks[i]) : value;
      },
    ];
  },
  useRef(value) {
    const i = cursor++;
    return (hooks[i] ??= { current: value });
  },
  useTransition: () => [false, () => assert.fail("A stale review was submitted")],
}));
mock.module("./src/app/(dashboard)/pos/actions.ts", () => ({ submitSale: () => assert.fail() }));
let mobile = false;
mock.module("@/hooks/use-mobile", () => ({ useIsMobile: () => mobile }));
const { PosForm } = await import("./src/app/(dashboard)/pos/pos-form.tsx");
const barber = { id: "provider", fullName: "Test", saleCount: 0, clockedIn: false };
const service = {
  id: "cut",
  name: "Cut",
  categoryId: "cat",
  categoryName: "Hair",
  pricePesewas: 3000,
};
function render(services = [service], barbers = [barber]) {
  cursor = 0;
  const tree = PosForm({
    nextId: crypto.randomUUID(),
    branch: { id: "home", name: "Home", code: "H" },
    services,
    barbers,
  });
  const nodes = [];
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node?.props) return;
    nodes.push(node);
    if (["BarberPicker", "BarberDetails", "SaleLines", "ServiceCard"].includes(node.type?.name)) {
      visit(node.type(node.props));
    }
    visit(node.props.children);
  }
  visit(tree);
  const find = (predicate) => nodes.find(predicate)?.props;
  find.all = (predicate) => nodes.filter(predicate).map((node) => node.props);
  return find;
}
const choose = (find, id) => find((node) => node.key === id).children.props.onClick();
const team = Array.from({ length: 50 }, (_, i) => ({
  ...barber,
  id: "staff-" + i,
  fullName: "Barber " + i,
  clockedIn: i === 49,
}));
const catalogue = Array.from({ length: 200 }, (_, i) => ({
  ...service,
  id: "service-" + i,
  code: "CUT" + i,
  categoryId: i % 2 ? "cat" : "other",
  categoryName: i % 2 ? "Hair" : "General",
  popularRank: i === 45 ? 1 : i === 4 ? 2 : undefined,
}));
const pos = () => render(catalogue, team);
const cards = () =>
  pos()
    .all((node) => node.props.service)
    .map((props) => props.service.id);
const searchPos = (name, value) =>
  pos()((node) => node.props.name === name).onChange({ target: { value } });
const click = (label) => pos()((node) => node.props["aria-label"] === label).onClick();
assert.equal(pos().all((node) => node.props.person)[0].person.id, "staff-49");
searchPos("barber-search", "BARBER 32");
assert.equal(pos().all((node) => node.props.person).length, 1);
choose(pos(), "staff-32");
assert.deepEqual(cards(), ["service-45", "service-4"]);
pos()((node) => node.props["aria-label"]?.startsWith("Add Cut (CUT45), Hair")).onClick();
searchPos("search", "cut199");
assert.deepEqual(cards(), ["service-199"]);
searchPos("search", "");
assert.equal(cards().length, 12);
click("Next page of services");
assert.equal(cards()[0], "service-12");
pos()((node) => node.key === "cat").onClick();
assert.equal(cards()[0], "service-1");
mobile = true;
assert.equal(cards().length, 6);
searchPos("barber-search", "");
choose(pos(), "staff-3");
assert.equal(pos()((node) => node.props.selected).selected.id, "staff-3");
const toggle = () => pos()((node) => node.props["aria-controls"] === "sale-details");
toggle().onClick();
assert.equal(toggle()["aria-expanded"], true);
click("Add one Cut (CUT45)");
const draft = () => pos()((node) => node.props.items).items;
assert.equal(draft()[0].quantity, 2);
click("Remove one Cut (CUT45)");
click("Remove one Cut (CUT45)");
assert.deepEqual(draft(), []);
mobile = false;
hooks.length = 0;
console.log(
  "Barber search, popular ranking, catalogue search, pagination, mobile cart and quantities passed",
);
choose(render(), "provider");
render()((node) => node.props.service?.id === "cut").change(1);
assert.equal(render()((node) => node.props.children === "Review sale").disabled, true);
render()((node) => node.props.name === "paymentMethod" && node.props.value === "CASH").onChange();
render()((node) => node.props.open === false && node.props.onOpenChange).onOpenChange(true);
const quantity = (find) => find((node) => node.props.service?.id === "cut").quantity;
const button = (find) => find((node) => node.props.children === "Record sale");
const beforeClockIn = render();
assert.equal(
  beforeClockIn((node) => node.props.children === "Clock-in unconfirmed"),
  undefined,
);
assert.equal(
  beforeClockIn((node) => node.props.children === "Clocked in"),
  undefined,
);
assert.equal(button(beforeClockIn).disabled, false);
const refreshed = render([service], [{ ...barber, saleCount: 2, clockedIn: true }]);
assert.ok(refreshed((node) => node.props.children === "Clocked in"));
assert.equal(quantity(refreshed), 1);
assert.equal(button(refreshed).disabled, false);
for (const view of [
  render([{ ...service, pricePesewas: 4000 }]),
  render([]),
  render([service], []),
]) {
  assert.equal(button(view).disabled, true);
  button(view).onClick();
}
assert.equal(quantity(render()), 1);
console.log("Draft quantities, open review and stale price, service and barber checks passed");

mock.module("./src/app/(dashboard)/expenses/actions.ts", () => ({
  saveExpense: () => assert.fail(),
  findExpenseTitles: () => assert.fail(),
}));
const { ExpenseFilterForm } = await import("./src/app/(dashboard)/expenses/expense-form.tsx");
globalThis.window = timerWindow;
hooks.length = 0;
cursor = 0;
const filters = { from: "2026-12-01", to: "2026-12-20", page: "3" };
const filterForm = ExpenseFilterForm({ live: true, cashier: false, filters }).props;
const [searchField, dates, controls] = filterForm.children;
const search = searchField.props.children[1].props;
const inputs = [search, ...dates.map((date) => date.props.children[1].props)];
const values = Object.fromEntries(inputs.map((input) => [input.name, input.defaultValue]));
const submissions = [];
filterForm.ref.current = {
  requestSubmit() {
    filterForm.onSubmit();
    submissions.push({ ...values });
  },
  reset() {
    values.search = "";
  },
};
function typeSearch(value) {
  values.search = value;
  search.onChange();
}
assert.equal(filterForm.replace, true);
assert.equal(filterForm.scroll, false);
typeSearch("el");
advance(200);
typeSearch("electric");
advance(299);
assert.equal(submissions.length, 0);
advance(1);
assert.deepEqual(submissions, [{ search: "electric", from: filters.from, to: filters.to }]);
typeSearch("");
advance(300);
assert.deepEqual(submissions[1], { search: "", from: filters.from, to: filters.to });
typeSearch("soap");
filterForm.ref.current.requestSubmit();
advance(300);
assert.equal(submissions.length, 3);
typeSearch("pending");
controls.props.children[1].props.children.props.onNavigate();
advance(300);
assert.equal(submissions.length, 3);
typeSearch("leaving");
cleanup();
assert.equal(timers.size, 0);
delete globalThis.window;
setSystemTime();
console.log(
  "Admin expense search delay, date filters, page reset, clearing and cancellation passed",
);
