// YIG‘ILGAN FAYL — o‘zgartirmang. Manba: cloud/*.ts (npm run cloud)

// cloud/app.ts
import { scryptSync, randomBytes, timingSafeEqual, createHash } from "node:crypto";

// cloud/redis.ts
var pick = (...suffixes) => {
  for (const sfx of suffixes) {
    if (process.env[sfx]) return process.env[sfx];
    const k = Object.keys(process.env).find((x) => x.endsWith("_" + sfx) && !x.includes("READ_ONLY"));
    if (k && process.env[k]) return process.env[k];
  }
  return "";
};
var URL_ = () => pick("KV_REST_API_URL", "UPSTASH_REDIS_REST_URL");
var TOKEN = () => pick("KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN");
var redisReady = () => !!(URL_() && TOKEN());
async function pipe(cmds) {
  if (!cmds.length) return [];
  const r = await fetch(URL_().replace(/\/$/, "") + "/pipeline", {
    method: "POST",
    headers: { authorization: "Bearer " + TOKEN(), "content-type": "application/json" },
    body: JSON.stringify(cmds.map((c) => c.map(String)))
  });
  if (!r.ok) throw new Error("Redis: HTTP " + r.status + " " + (await r.text()).slice(0, 200));
  const j = await r.json();
  return j.map((x) => {
    if (x.error) throw new Error("Redis: " + x.error);
    return x.result;
  });
}
var cmd = async (...c) => (await pipe([c]))[0];
var getJson = async (k) => {
  const v = await cmd("GET", k);
  return v ? JSON.parse(v) : null;
};
async function withLock(key, fn) {
  const id = Math.random().toString(36).slice(2);
  for (let i = 0; i < 60; i++) {
    if (await cmd("SET", "lock:" + key, id, "NX", "PX", 1e4)) {
      try {
        return await fn();
      } finally {
        const cur = await cmd("GET", "lock:" + key);
        if (cur === id) await cmd("DEL", "lock:" + key);
      }
    }
    await new Promise((r) => setTimeout(r, 80 + Math.random() * 120));
  }
  throw new Error("Server band, qayta urinib ko\u2018ring");
}

// shared/types.ts
var PAY_LABEL = { cash: "Naqd", card: "Karta", click: "Click", payme: "Payme", debt: "Qarzga" };
var TARIFFS = {
  start: { label: "Start", price: 15e4, users: 5 },
  standart: { label: "Standart", price: 3e5, users: 20 },
  premium: { label: "Premium", price: 6e5, users: 1e3 }
};
var TZ = 5 * 36e5;
var dayKey = (ts) => new Date(ts + TZ).toISOString().slice(0, 10);

// shared/reducer.ts
var defaultSettings = () => ({
  name: "Novvoyxona",
  phone: "",
  address: "",
  allowNegative: false,
  vehicle: "Damas",
  capacity: 600,
  receiptFooter: "Xaridingiz uchun rahmat!"
});
function emptyState() {
  return {
    settings: defaultSettings(),
    breads: {},
    materials: {},
    shops: {},
    stock: {},
    mstock: {},
    courierStock: {},
    orders: {},
    shopDebt: {},
    customerDebt: {},
    supplierDebt: {},
    money: { cash: 0, card: 0, click: 0, payme: 0 },
    cashByUser: {},
    salaryEarned: {},
    salaryPaid: {},
    daily: {},
    shopLedger: {},
    reversed: {},
    lastSeq: 0,
    count: 0
  };
}
var cloneState = (s) => structuredClone(s);
var add = (m, k, v) => {
  m[k] = Math.round(((m[k] ?? 0) + v) * 1e3) / 1e3;
  if (m[k] === 0) delete m[k];
};
var total = (l) => l.reduce((a, i) => a + i.qty * i.price, 0);
var qty = (l) => l.reduce((a, i) => a + i.qty, 0);
var emptyDay = () => ({ sales: 0, collected: 0, toDebt: 0, expenses: 0, income: 0, baked: 0, sold: 0, delivered: 0, returned: 0, cogs: 0, writeoff: 0 });
function breadCost(s, breadId) {
  const b = s.breads[breadId];
  if (!b) return 0;
  if (b.recipe?.length) return Math.round(b.recipe.reduce((a, r) => a + r.qty * (s.materials[r.materialId]?.avgPrice ?? 0), 0));
  return b.cost ?? 0;
}
function reserved(s, breadId) {
  let r = 0;
  const today = dayKey(Date.now());
  for (const o of Object.values(s.orders)) if ((o.status === "new" || o.status === "assigned") && !(o.forDate && o.forDate > today)) {
    for (const i of o.items) if (i.breadId === breadId) r += i.qty;
  }
  return r;
}
function available(s, breadId) {
  let t = s.stock[breadId] ?? 0;
  for (const cs of Object.values(s.courierStock)) t += cs[breadId] ?? 0;
  return Math.max(0, t - reserved(s, breadId));
}
var totalDebt = (s) => Object.values(s.shopDebt).reduce((a, b) => a + b, 0) + Object.values(s.customerDebt).reduce((a, b) => a + b, 0);
var BizError = class extends Error {
};
function validate(s, e) {
  const need2 = (c, m) => {
    if (!c) throw new BizError(m);
  };
  const pos = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;
  const nn = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0;
  const neg = s.settings.allowNegative;
  const bname = (id) => s.breads[id]?.name ?? "Non";
  const hasStock = (id, q) => neg || (s.stock[id] ?? 0) >= q;
  switch (e.type) {
    case "settings.set":
      break;
    case "bread.upsert":
      need2(e.name?.trim(), "Non nomini kiriting");
      need2(nn(e.price), "Narx noto\u2018g\u2018ri");
      break;
    case "material.upsert":
      need2(e.name?.trim(), "Nomini kiriting");
      need2(e.unit?.trim(), "O\u2018lchov birligini tanlang");
      break;
    case "shop.upsert":
      need2(e.name?.trim(), "Do\u2018kon nomini kiriting");
      break;
    case "material.in":
      need2(s.materials[e.materialId], "Xom ashyo topilmadi");
      need2(pos(e.qty), "Miqdor noto\u2018g\u2018ri");
      need2(nn(e.total) && nn(e.paid), "Summa noto\u2018g\u2018ri");
      need2(e.paid <= e.total, "To\u2018langan summa narxdan oshmasin");
      break;
    case "bake.add":
      need2(s.breads[e.breadId], "Non turi topilmadi");
      need2(pos(e.qty), "Qancha non pishganini kiriting");
      for (const m of e.materials ?? []) need2(neg || (s.mstock[m.materialId] ?? 0) >= m.qty, `${s.materials[m.materialId]?.name ?? "Xom ashyo"}: omborda yetarli emas`);
      break;
    case "stock.out":
      need2(pos(e.qty), "Miqdor noto\u2018g\u2018ri");
      need2(e.reason?.trim(), "Sababini yozing");
      if (e.breadId) need2(hasStock(e.breadId, e.qty), `${bname(e.breadId)}: sexda yetarli emas`);
      else need2(e.materialId && (neg || (s.mstock[e.materialId] ?? 0) >= e.qty), "Omborda yetarli emas");
      break;
    case "courier.load":
      need2(e.items.length && e.items.every((i) => pos(i.qty)), "Non turi va sonini kiriting");
      for (const i of e.items) need2(hasStock(i.breadId, i.qty), `${bname(i.breadId)}: sexda ${s.stock[i.breadId] ?? 0} ta bor`);
      break;
    case "courier.unload":
      need2(e.items.length && e.items.every((i) => pos(i.qty)), "Non turi va sonini kiriting");
      for (const i of e.items) need2((s.courierStock[e.courierId]?.[i.breadId] ?? 0) >= i.qty, `${bname(i.breadId)}: mashinada bunchalik yo\u2018q`);
      break;
    case "order.create":
      need2(!s.orders[e.orderId], "Buyurtma allaqachon bor");
      need2(s.shops[e.shopId], "Do\u2018kon topilmadi");
      need2(e.items.length && e.items.every((i) => pos(i.qty)), "Non sonini kiriting");
      if (!e.forDate || e.forDate <= dayKey(e.ts)) for (const i of e.items) {
        const av = available(s, i.breadId);
        need2(av >= i.qty, `${bname(i.breadId)}: faqat ${av} ta qoldi`);
      }
      break;
    case "order.assign":
      need2(["new", "assigned"].includes(s.orders[e.orderId]?.status ?? ""), "Buyurtma holati noto\u2018g\u2018ri");
      break;
    case "order.cancel":
      need2(["new", "assigned"].includes(s.orders[e.orderId]?.status ?? ""), "Bu buyurtmani bekor qilib bo\u2018lmaydi");
      break;
    case "delivery.complete": {
      need2(s.shops[e.shopId], "Do\u2018kon topilmadi");
      if (e.orderId) need2(["new", "assigned"].includes(s.orders[e.orderId]?.status ?? ""), "Buyurtma allaqachon yopilgan");
      need2(e.items.length || e.returned?.length, "Non sonini kiriting");
      const cs = s.courierStock[e.by] ?? {};
      for (const i of e.items) need2(pos(i.qty) && nn(i.price), "Miqdor noto\u2018g\u2018ri");
      for (const i of e.items) need2(neg || (cs[i.breadId] ?? 0) + (s.stock[i.breadId] ?? 0) >= i.qty, `${bname(i.breadId)}: mashinada yetarli emas`);
      need2(nn(e.paid), "To\u2018lov noto\u2018g\u2018ri");
      const owe = (s.shopDebt[e.shopId] ?? 0) + total(e.items) - total(e.returned ?? []);
      need2(e.paid <= Math.max(owe, 0) + 0.5, "To\u2018lov qarzdan ko\u2018p bo\u2018lishi mumkin emas");
      break;
    }
    case "sale.create":
      need2(e.items.length, "Savat bo\u2018sh");
      for (const i of e.items) {
        need2(pos(i.qty), "Miqdor noto\u2018g\u2018ri");
        need2(hasStock(i.breadId, i.qty), `${bname(i.breadId)}: sexda yetarli emas`);
      }
      need2(nn(e.paid), "To\u2018lov noto\u2018g\u2018ri");
      if (e.paid < total(e.items) - (e.discount ?? 0)) need2(e.customer?.trim(), "Qarzga yoki qisman sotishda mijoz ismini yozing");
      break;
    case "cash.move":
      need2(pos(e.amount), "Summani kiriting");
      need2(e.category?.trim(), "Turini tanlang");
      break;
    case "debt.pay":
      need2(pos(e.amount), "Summani kiriting");
      need2(e.key, "Kimligini tanlang");
      break;
    case "salary.pay":
      need2(pos(e.amount), "Summani kiriting");
      break;
    case "cash.handover":
      need2(pos(e.amount), "Summani kiriting");
      need2(e.from !== e.by, "O\u2018zingizdan qabul qilib bo\u2018lmaydi");
      break;
    case "shift.close":
      need2(nn(e.counted), "Sanalgan pulni kiriting");
      break;
    case "reverse":
      need2(e.reason?.trim(), "Sababini yozing");
      need2(!s.reversed[e.eventId], "Allaqachon bekor qilingan");
      break;
  }
}
function money(s, m, v, by) {
  if (m === "debt") return;
  s.money[m] = Math.round((s.money[m] + v) * 100) / 100;
  if (m === "cash") add(s.cashByUser, by, v);
}
function apply(s, e) {
  if (e.seq && e.seq > s.lastSeq) s.lastSeq = e.seq;
  s.count++;
  if (s.reversed[e.id]) return s;
  const d = () => s.daily[dayKey(e.ts)] ??= emptyDay();
  const led = (shop, label, debit, credit) => (s.shopLedger[shop] ??= []).push({ id: e.id, ts: e.ts, label, debit, credit, by: e.by });
  switch (e.type) {
    case "settings.set":
      s.settings = { ...s.settings, ...e.settings };
      break;
    case "bread.upsert": {
      const old = s.breads[e.breadId];
      s.breads[e.breadId] = { id: e.breadId, name: e.name.trim(), price: e.price, cost: e.cost, minStock: e.minStock ?? old?.minStock ?? 0, color: e.color ?? old?.color ?? "#c47a1e", pieceRate: e.pieceRate ?? old?.pieceRate ?? 0, recipe: e.recipe ?? old?.recipe ?? [], archived: e.archived };
      break;
    }
    case "material.upsert": {
      const old = s.materials[e.materialId];
      s.materials[e.materialId] = { id: e.materialId, name: e.name.trim(), unit: e.unit, minStock: e.minStock ?? 0, avgPrice: old?.avgPrice ?? 0, archived: e.archived };
      break;
    }
    case "shop.upsert": {
      const old = s.shops[e.shopId];
      s.shops[e.shopId] = { id: e.shopId, name: e.name.trim(), phone: e.phone, address: e.address, lat: e.lat ?? old?.lat, lng: e.lng ?? old?.lng, prices: e.prices ?? old?.prices ?? {}, courierId: e.courierId, archived: e.archived };
      break;
    }
    case "material.in": {
      const m = s.materials[e.materialId];
      const have = Math.max(s.mstock[e.materialId] ?? 0, 0);
      if (m) m.avgPrice = Math.round((m.avgPrice * have + e.total) / (have + e.qty));
      add(s.mstock, e.materialId, e.qty);
      money(s, e.method, -e.paid, e.by);
      if (e.total > e.paid) add(s.supplierDebt, e.supplier?.trim() || "Noma\u2019lum", e.total - e.paid);
      if (e.paid > 0) d().expenses += e.paid;
      break;
    }
    case "bake.add": {
      add(s.stock, e.breadId, e.qty);
      d().baked += e.qty;
      const mats = e.materials?.length ? e.materials : (s.breads[e.breadId]?.recipe ?? []).map((r) => ({ materialId: r.materialId, qty: Math.round(r.qty * e.qty * 1e3) / 1e3 }));
      for (const m of mats) add(s.mstock, m.materialId, -m.qty);
      const rate = s.breads[e.breadId]?.pieceRate ?? 0;
      if (rate > 0) add(s.salaryEarned, e.bakerId ?? e.by, rate * e.qty);
      break;
    }
    case "stock.out":
      if (e.breadId) {
        add(s.stock, e.breadId, -e.qty);
        d().writeoff += e.qty;
      } else if (e.materialId) add(s.mstock, e.materialId, -e.qty);
      break;
    case "courier.load": {
      const cs = s.courierStock[e.courierId] ??= {};
      for (const i of e.items) {
        add(s.stock, i.breadId, -i.qty);
        add(cs, i.breadId, i.qty);
      }
      break;
    }
    case "courier.unload": {
      const cs = s.courierStock[e.courierId] ??= {};
      for (const i of e.items) {
        add(cs, i.breadId, -i.qty);
        add(s.stock, i.breadId, i.qty);
      }
      break;
    }
    case "order.create":
      s.orders[e.orderId] = { id: e.orderId, shopId: e.shopId, items: e.items, note: e.note, forDate: e.forDate, status: "new", createdAt: e.ts, by: e.by, courierId: s.shops[e.shopId]?.courierId };
      break;
    case "order.assign": {
      const o = s.orders[e.orderId];
      if (o) {
        o.status = "assigned";
        o.courierId = e.courierId;
      }
      break;
    }
    case "order.cancel": {
      const o = s.orders[e.orderId];
      if (o) o.status = "cancelled";
      break;
    }
    case "delivery.complete": {
      const cs = s.courierStock[e.by] ??= {};
      for (const i of e.items) {
        const fromCar = Math.min(Math.max(cs[i.breadId] ?? 0, 0), i.qty);
        if (fromCar) add(cs, i.breadId, -fromCar);
        if (i.qty - fromCar) add(s.stock, i.breadId, -(i.qty - fromCar));
      }
      for (const i of e.returned ?? []) add(cs, i.breadId, i.qty);
      const sum = total(e.items), ret = total(e.returned ?? []);
      add(s.shopDebt, e.shopId, sum - ret - e.paid);
      money(s, e.method === "debt" ? "cash" : e.method, e.paid, e.by);
      const dd = d();
      dd.sales += sum - ret;
      dd.collected += e.paid;
      dd.delivered += qty(e.items);
      dd.returned += qty(e.returned ?? []);
      dd.toDebt += Math.max(sum - ret - e.paid, 0);
      dd.cogs += e.items.reduce((a, i) => a + i.qty * breadCost(s, i.breadId), 0);
      if (sum) led(e.shopId, `Yetkazildi: ${qty(e.items)} ta non`, sum, 0);
      if (ret) led(e.shopId, `Qaytdi: ${qty(e.returned)} ta non`, 0, ret);
      if (e.paid) led(e.shopId, `To\u2018lov (${PAY_LABEL[e.method]})`, 0, e.paid);
      if (e.orderId && s.orders[e.orderId]) {
        const o = s.orders[e.orderId];
        o.status = "delivered";
        o.deliveredAt = e.ts;
        o.total = sum;
        o.paid = e.paid;
        o.courierId ??= e.by;
      }
      break;
    }
    case "sale.create": {
      for (const i of e.items) add(s.stock, i.breadId, -i.qty);
      const sum = total(e.items) - (e.discount ?? 0);
      const paid = Math.min(e.paid, sum);
      money(s, e.method === "debt" ? "cash" : e.method, paid, e.by);
      if (sum > paid) add(s.customerDebt, e.customer.trim(), sum - paid);
      const dd = d();
      dd.sales += sum;
      dd.collected += paid;
      dd.toDebt += sum - paid;
      dd.sold += qty(e.items);
      dd.cogs += e.items.reduce((a, i) => a + i.qty * breadCost(s, i.breadId), 0);
      break;
    }
    case "cash.move":
      money(s, e.method, e.dir === "in" ? e.amount : -e.amount, e.by);
      if (e.dir === "in") d().income += e.amount;
      else d().expenses += e.amount;
      break;
    case "debt.pay":
      if (e.target === "supplier") {
        add(s.supplierDebt, e.key, -e.amount);
        money(s, e.method, -e.amount, e.by);
        d().expenses += e.amount;
        break;
      }
      money(s, e.method, e.amount, e.by);
      d().collected += e.amount;
      if (e.target === "shop") {
        add(s.shopDebt, e.key, -e.amount);
        led(e.key, `Qarz to\u2018lovi (${PAY_LABEL[e.method]})`, 0, e.amount);
      } else add(s.customerDebt, e.key, -e.amount);
      break;
    case "salary.pay":
      add(s.salaryPaid, e.userId, e.amount);
      money(s, "cash", -e.amount, e.by);
      d().expenses += e.amount;
      break;
    case "cash.handover":
      add(s.cashByUser, e.from, -e.amount);
      add(s.cashByUser, e.by, e.amount);
      break;
    case "shift.close":
      break;
    case "reverse":
      break;
  }
  return s;
}
function reduce(events, base) {
  const s = base ? cloneState(base) : emptyState();
  for (const e of events) if (e.type === "reverse") s.reversed[e.eventId] = e.reason;
  for (const e of events) apply(s, e);
  return s;
}
var ALL = ["settings.set", "bread.upsert", "material.upsert", "shop.upsert", "material.in", "bake.add", "stock.out", "courier.load", "courier.unload", "order.create", "order.assign", "order.cancel", "delivery.complete", "sale.create", "cash.move", "debt.pay", "salary.pay", "cash.handover", "shift.close", "reverse"];
var CAN = {
  root: [],
  admin: ALL,
  worker: ["material.in", "bake.add", "stock.out", "courier.load", "courier.unload", "order.create", "order.assign", "sale.create", "cash.move", "debt.pay", "shift.close"],
  courier: ["courier.load", "courier.unload", "delivery.complete", "debt.pay", "cash.move", "shift.close"],
  market: ["order.create", "order.cancel"]
};
var myShops = (a) => a.shopIds?.length ? a.shopIds : a.shopId ? [a.shopId] : [];
function authorize(a, e, s) {
  if (!CAN[a.role].includes(e.type)) return "Ruxsat yo\u2018q";
  if (e.by !== a.id) return "Noto\u2018g\u2018ri muallif";
  if (a.role === "market") {
    const mine = myShops(a);
    if (e.type === "order.create" && !mine.includes(e.shopId)) return "Faqat o\u2018z do\u2018koningiz uchun";
    if (e.type === "order.cancel") {
      const o = s.orders[e.orderId];
      if (!o || !mine.includes(o.shopId) || o.status !== "new") return "Bekor qilib bo\u2018lmaydi";
    }
  }
  if (a.role === "courier" && (e.type === "courier.load" || e.type === "courier.unload") && e.courierId !== a.id) return "Faqat o\u2018z mashinangiz";
  if (a.role === "courier" && e.type === "debt.pay" && e.target !== "shop") return "Ruxsat yo\u2018q";
  return null;
}
function visibleTo(a, e, s) {
  if (a.role !== "market") return true;
  const mine = myShops(a);
  switch (e.type) {
    case "bread.upsert":
    case "settings.set":
      return true;
    case "shop.upsert":
      return mine.includes(e.shopId);
    case "order.create":
    case "delivery.complete":
      return mine.includes(e.shopId);
    case "order.assign":
    case "order.cancel":
      return mine.includes(s?.orders[e.orderId]?.shopId ?? "-");
    case "debt.pay":
      return e.target === "shop" && mine.includes(e.key);
    default:
      return false;
  }
}

// shared/billing.ts
var DAY = 864e5;
var WARN_DAYS = 3;
var GRACE_DAYS = 2;
function addMonths(ts, months) {
  const d = new Date(ts);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime();
}
function billing(t, now = Date.now()) {
  const graceEndsAt = t.paidUntil + GRACE_DAYS * DAY;
  const daysLeft = Math.ceil((t.paidUntil - now) / DAY);
  if (t.manualBlock) return { state: "blocked", paidUntil: t.paidUntil, daysLeft, graceEndsAt, reason: "manual" };
  if (now >= graceEndsAt) return { state: "blocked", paidUntil: t.paidUntil, daysLeft, graceEndsAt, reason: "unpaid" };
  if (now >= t.paidUntil) return { state: "grace", paidUntil: t.paidUntil, daysLeft, graceEndsAt, reason: "unpaid" };
  if (t.paidUntil - now <= WARN_DAYS * DAY) return { state: "warning", paidUntil: t.paidUntil, daysLeft, graceEndsAt };
  return { state: "active", paidUntil: t.paidUntil, daysLeft, graceEndsAt };
}
function payExtend(t, months, now = Date.now()) {
  return addMonths(Math.max(now, t.paidUntil), months);
}

// package.json
var package_default = {
  name: "novoy-pos",
  version: "3.0.0",
  private: true,
  type: "module",
  scripts: {
    dev: "vite",
    build: "vite build && npm run cloud",
    start: "node server/index.ts",
    test: 'node --test "tests/*.test.ts"',
    apk: "npm run build && npx cap sync android",
    release: "node scripts/release.mjs",
    root: "node scripts/root.mjs",
    cloud: 'esbuild cloud/entry.ts --bundle --platform=node --format=esm --target=node20 --outfile=api/novoy.js --banner:js="// YIG\u2018ILGAN FAYL \u2014 o\u2018zgartirmang. Manba: cloud/*.ts (npm run cloud)"'
  },
  engines: {
    node: ">=22.18"
  },
  dependencies: {
    ws: "^8.23.2"
  },
  devDependencies: {
    "@capacitor-community/background-geolocation": "^1.3.2",
    "@capacitor/android": "^7.6.11",
    "@capacitor/app": "^7.1.2",
    "@capacitor/cli": "^7.6.11",
    "@capacitor/core": "^7.6.11",
    "@capacitor/geolocation": "^7.1.8",
    "@capgo/capacitor-updater": "^7.53.0",
    "@fontsource-variable/manrope": "^5.3.2",
    "@tailwindcss/vite": "^4.3.5",
    "@types/leaflet": "^1.9.23",
    "@types/node": "^26.6.12",
    "@types/react": "^19.3.3",
    "@types/react-dom": "^19.3.0",
    "@types/ws": "^8.18.2",
    "@vitejs/plugin-react": "^4.7.0",
    daisyui: "^5.8.3",
    esbuild: "^0.28.2",
    fflate: "^0.8.4",
    leaflet: "1.9",
    "lucide-react": "^1.89.0",
    react: "^19.3.1",
    "react-dom": "^19.3.1",
    tailwindcss: "^4.3.5",
    typescript: "^5.9.3",
    vite: "^6.4.6"
  }
};

// cloud/app.ts
var VERSION = package_default.version;
var ONLINE_MS = 45e3;
var SESSION_TTL = 90 * 86400;
var MAX_TAIL = 5e3;
var HttpError = class extends Error {
  code;
  constructor(code, msg) {
    super(msg);
    this.code = code;
  }
};
var bad = (m) => new HttpError(400, m);
var rid = (n = 16) => {
  const a = "abcdefghijkmnopqrstuvwxyz23456789";
  let s = "";
  for (const x of randomBytes(n)) s += a[x % a.length];
  return s;
};
var hashPass = (p) => {
  const salt = randomBytes(16);
  return "scrypt$" + salt.toString("hex") + "$" + scryptSync(p, salt, 32).toString("hex");
};
var checkPass = (p, h) => {
  const [, s, k] = h.split("$");
  if (!s || !k) return false;
  return timingSafeEqual(scryptSync(p, Buffer.from(s, "hex"), 32), Buffer.from(k, "hex"));
};
var normPhone = (raw) => {
  const d = String(raw ?? "").replace(/\D/g, "");
  return d.length === 9 ? "998" + d : d;
};
var validPhone = (p) => /^998\d{9}$/.test(p);
var pub = (u) => ({ id: u.id, phone: u.phone, name: u.name, role: u.role, tenantId: u.tenantId, active: u.active, avatar: u.avatar, shopId: u.shopId, shopIds: u.role === "market" ? myShops(u) : void 0, createdAt: u.createdAt });
var actorOf = (u) => ({ id: u.id, role: u.role, shopId: u.shopId, shopIds: u.shopIds });
var newCode = () => {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let c = "";
  for (const x of randomBytes(6)) c += a[x % a.length];
  return c;
};
var json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS } });
var CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS" };
async function loadMain() {
  const m = await getJson("main") ?? { users: [], tenants: [], releases: [], backups: {}, usersVer: 1 };
  m.backups ??= {};
  m.releases ??= [];
  m.usersVer ??= 1;
  if (m.tenants.some((t) => !t.joinCode)) {
    await withLock("main", async () => {
      const f = await getJson("main") ?? m;
      for (const t of f.tenants) t.joinCode ??= newCode();
      await cmd("SET", "main", JSON.stringify(f));
      m.tenants = f.tenants;
    });
  }
  const L = (process.env.MEGAROOT_LOGIN ?? "").trim().toLowerCase(), P = process.env.MEGAROOT_PASSWORD ?? "";
  if (L && P) {
    const sig = createHash("sha256").update(L + "\n" + P + "\n" + (process.env.MEGAROOT_PHONE ?? "")).digest("hex");
    if (m.rootEnv !== sig) {
      await withLock("main", async () => {
        const fresh = await getJson("main") ?? m;
        fresh.backups ??= {};
        fresh.releases ??= [];
        fresh.usersVer ??= 1;
        let r = fresh.users.find((u) => u.role === "root");
        if (!r) {
          r = { id: "u_root", phone: "", name: "Mega root", role: "root", tenantId: null, pass: "", active: true, createdAt: Date.now() };
          fresh.users.push(r);
        }
        r.login = L;
        r.pass = hashPass(P);
        r.active = true;
        if (process.env.MEGAROOT_PHONE) r.phone = normPhone(process.env.MEGAROOT_PHONE);
        fresh.rootEnv = sig;
        await cmd("SET", "main", JSON.stringify(fresh));
        Object.assign(m, fresh);
      });
    }
  }
  return m;
}
async function saveMain(fn) {
  return withLock("main", async () => {
    const m = await loadMain();
    await fn(m);
    await pipe([["SET", "main", JSON.stringify(m)], ["INCR", "mver"]]);
    return m;
  });
}
var REQ = null;
function clientInfo(req) {
  const h = (k) => req?.headers.get(k) ?? "";
  const ip = h("x-real-ip") || h("x-forwarded-for").split(",")[0].trim() || h("cf-connecting-ip") || "?";
  const city = [decodeURIComponent(h("x-vercel-ip-city") || ""), h("x-vercel-ip-country")].filter(Boolean).join(", ");
  const ua = h("user-agent");
  const dev = /Android/i.test(ua) ? "Android" + (ua.match(/Android [\d.]+/)?.[0].replace("Android", "") ?? "") + (/wv\)/.test(ua) ? " (ilova)" : " (brauzer)") : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : ua.slice(0, 40);
  return { ip, city, dev };
}
var audit = (by, action, detail, tenantId) => pipe([["LPUSH", "audit", JSON.stringify({ ts: Date.now(), by, action, detail, tenantId, ...clientInfo(REQ) })], ["LTRIM", "audit", 0, 4999]]);
async function newSession(userId, impersonatedBy, tid, role) {
  const s = { token: randomBytes(24).toString("base64url"), userId, at: Date.now(), impersonatedBy, tid: tid ?? null, role };
  await pipe([["SET", "sess:" + s.token, JSON.stringify(s), "EX", SESSION_TTL], ["SADD", "usess:" + userId, s.token]]);
  return s;
}
async function dropSessions(userId, except) {
  const toks = await cmd("SMEMBERS", "usess:" + userId) ?? [];
  const del = toks.filter((t) => t !== except);
  if (del.length) await pipe([...del.map((t) => ["DEL", "sess:" + t]), ...del.map((t) => ["SREM", "usess:" + userId, t])]);
}
function accessError(m, u) {
  if (!u.active) return "Akkaunt o\u2018chirilgan. Administratorga murojaat qiling.";
  if (u.role === "root") return null;
  const t = m.tenants.find((x) => x.id === u.tenantId);
  if (!t) return "Novvoyxona topilmadi";
  const b = billing(t);
  if (b.state === "blocked") return b.reason === "manual" ? "Novvoyxona bloklangan. NOVOY bilan bog\u2018laning." : "Obuna to\u2018lanmagan \u2014 novvoyxona bloklangan. To\u2018lovdan so\u2018ng avtomatik ochiladi.";
  return null;
}
async function auth(req, m) {
  const h = req.headers.get("authorization") ?? "";
  const tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  const s = tok ? await getJson("sess:" + tok) : null;
  const u = s ? m.users.find((x) => x.id === s.userId) : null;
  if (!s || !u || !u.active) throw new HttpError(401, "Sessiya tugadi. Qayta kiring.");
  const err = accessError(m, u);
  if (err) throw new HttpError(403, err);
  return { s, u };
}
var need = (u, ...r) => {
  if (!r.includes(u.role)) throw new HttpError(403, "Ruxsat yo\u2018q");
};
function loginPayload(m, u, token, impersonated = false) {
  const t = m.tenants.find((x) => x.id === u.tenantId);
  return { token, user: pub(u), tenant: t ? { id: t.id, name: t.name, tariff: t.tariff } : null, billing: t ? billing(t) : null, impersonated };
}
var findByLogin = (m, id) => {
  const raw = String(id ?? "").trim().toLowerCase();
  const p = normPhone(raw);
  return m.users.find((u) => validPhone(p) && u.phone === p || u.login && u.login === raw);
};
var canManage = (a, t) => a.role === "root" ? t.role !== "root" || t.id === a.id : a.role === "admin" && t.tenantId === a.tenantId && (t.role !== "admin" || t.id === a.id);
function canDm(x, y) {
  if (x.id === y.id || !x.tenantId || x.tenantId !== y.tenantId || !y.active) return false;
  const r = [x.role, y.role];
  if (r.includes("admin")) return true;
  const staff = (q) => q === "worker" || q === "courier";
  return staff(x.role) && staff(y.role) || r.includes("market") && r.includes("courier");
}
function chatMembers(m, chat) {
  const [k, a, b] = chat.split(":");
  if (k === "team") return m.users.filter((u) => u.tenantId === a && u.active && ["admin", "worker", "courier"].includes(u.role)).map((u) => u.id);
  if (k === "support") return [...m.users.filter((u) => u.tenantId === a && u.role === "admin").map((u) => u.id), ...m.users.filter((u) => u.role === "root").map((u) => u.id)];
  if (k === "dm") return [a, b];
  return [];
}
function canUseChat(m, u, chat) {
  const [k, a, b] = chat.split(":");
  if (k === "team") return u.tenantId === a && ["admin", "worker", "courier"].includes(u.role);
  if (k === "support") return u.role === "root" || u.tenantId === a && u.role === "admin";
  if (k === "dm") {
    if (!(u.id === a || u.id === b) || a >= b) return false;
    const x = m.users.find((z) => z.id === a), y = m.users.find((z) => z.id === b);
    return !!x && !!y && canDm(x, y);
  }
  return false;
}
var chatTenant = (m, chat) => {
  const [k, a] = chat.split(":");
  return k === "team" || k === "support" ? a : m.users.find((u) => u.id === a)?.tenantId ?? null;
};
function sanitize(s, a) {
  if (a.role !== "market") return s;
  const mine = myShops(a);
  const o = emptyState();
  o.settings = { ...o.settings, name: s.settings.name, phone: s.settings.phone };
  o.breads = Object.fromEntries(Object.entries(s.breads).map(([k, b]) => [k, { ...b, cost: void 0, recipe: [], pieceRate: 0 }]));
  for (const id of mine) {
    if (s.shops[id]) o.shops[id] = s.shops[id];
    if (s.shopDebt[id]) o.shopDebt[id] = s.shopDebt[id];
    if (s.shopLedger[id]) o.shopLedger[id] = s.shopLedger[id];
  }
  o.orders = Object.fromEntries(Object.entries(s.orders).filter(([, x]) => mine.includes(x.shopId)));
  o.lastSeq = s.lastSeq;
  return o;
}
async function loadState(tid) {
  const [st, bs] = await pipe([["GET", `t:${tid}:state`], ["GET", `t:${tid}:base`]]);
  const base = bs ? JSON.parse(bs) : { s: emptyState(), seq: 0 };
  let cur = st ? JSON.parse(st) : { s: base.s, seq: base.seq };
  const extra = (await cmd("ZRANGEBYSCORE", `t:${tid}:ev`, `(${cur.seq}`, "+inf")).map((x) => JSON.parse(x));
  if (extra.length) {
    if (extra.some((e) => e.type === "reverse")) {
      const all = (await cmd("ZRANGEBYSCORE", `t:${tid}:ev`, `(${base.seq}`, "+inf")).map((x) => JSON.parse(x));
      cur = { s: reduce(all, base.s), seq: all.at(-1)?.seq ?? base.seq };
    } else {
      for (const e of extra) apply(cur.s, e);
      cur.seq = extra.at(-1).seq;
    }
  }
  return { s: cur.s, seq: cur.seq, baseSeq: base.seq };
}
var trimLedger = (s) => {
  for (const k of Object.keys(s.shopLedger)) if (s.shopLedger[k].length > 400) s.shopLedger[k] = s.shopLedger[k].slice(-400);
};
async function writeEvents(m, u, sess, list, system = false) {
  const out = [];
  const tid = u.tenantId;
  if (!tid || !list.length) return out;
  await withLock("t:" + tid, async () => {
    const cur = await loadState(tid);
    const known = await pipe(list.map((e) => ["HGET", `t:${tid}:ids`, String(e?.id)]));
    const writes = [];
    let needFull = false;
    for (let i = 0; i < list.length; i++) {
      const raw = list[i];
      if (known[i]) continue;
      const e = { ...raw, by: u.id };
      delete e.seq;
      if (typeof e.id !== "string" || !e.id || typeof e.type !== "string") {
        out.push({ t: "reject", id: raw?.id, error: "Noto\u2018g\u2018ri yozuv" });
        continue;
      }
      const now = Date.now();
      if (!Number.isFinite(e.ts) || e.ts > now + 5 * 6e4) e.ts = now;
      const err = system ? null : authorize(actorOf(u), e, cur.s);
      if (err) {
        out.push({ t: "reject", id: e.id, error: err });
        continue;
      }
      if (e.type === "reverse") {
        const ts = await cmd("HGET", `t:${tid}:ids`, e.eventId);
        const target = ts ? (await cmd("ZRANGEBYSCORE", `t:${tid}:ev`, ts, ts)).map((x) => JSON.parse(x))[0] : null;
        if (!target || target.type === "reverse") {
          out.push({ t: "reject", id: e.id, error: "Bu yozuvni bekor qilib bo\u2018lmaydi" });
          continue;
        }
        if (now - target.ts > 7 * DAY) {
          out.push({ t: "reject", id: e.id, error: "7 kundan eski yozuvni bekor qilib bo\u2018lmaydi" });
          continue;
        }
      }
      try {
        validate(cur.s, e);
      } catch (x) {
        const offline = now - e.ts > 6e4;
        const factual = !["order.create", "order.assign", "order.cancel", "reverse", "bread.upsert", "material.upsert", "shop.upsert"].includes(e.type);
        if (!(x instanceof BizError) || !(offline && factual)) {
          out.push({ t: "reject", id: e.id, error: x.message });
          continue;
        }
      }
      e.seq = ++cur.seq;
      if (e.type === "reverse") needFull = true;
      else apply(cur.s, e);
      writes.push(["ZADD", `t:${tid}:ev`, e.seq, JSON.stringify(e)], ["HSET", `t:${tid}:ids`, e.id, e.seq]);
    }
    if (!writes.length) return;
    await pipe(writes);
    if (needFull) {
      const all = (await cmd("ZRANGEBYSCORE", `t:${tid}:ev`, "-inf", "+inf")).map((x) => JSON.parse(x));
      const base = await getJson(`t:${tid}:base`) ?? { s: emptyState(), seq: 0 };
      cur.s = reduce(all.filter((x) => x.seq > base.seq), base.s);
    }
    trimLedger(cur.s);
    await pipe([["SET", `t:${tid}:state`, JSON.stringify({ s: cur.s, seq: cur.seq })], ["INCR", `ver:${tid}`]]);
    if (cur.seq - cur.baseSeq > MAX_TAIL) {
      const old = (await cmd("ZRANGEBYSCORE", `t:${tid}:ev`, `(${cur.baseSeq}`, cur.baseSeq + 2e3)).map((x) => JSON.parse(x));
      const base = await getJson(`t:${tid}:base`) ?? { s: emptyState(), seq: 0 };
      const nb = { s: reduce(old, base.s), seq: old.at(-1).seq };
      trimLedger(nb.s);
      await pipe([["SET", `t:${tid}:base`, JSON.stringify(nb)], ["ZREMRANGEBYSCORE", `t:${tid}:ev`, "-inf", nb.seq], ...old.map((e) => ["HDEL", `t:${tid}:ids`, e.id])]);
    }
  });
  return out;
}
async function quickSync(req) {
  const h = req.headers.get("authorization") ?? "";
  const tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!tok) return null;
  const b = await req.clone().json().catch(() => ({}));
  if (b.full || b.events?.length || b.chats?.length || b.signals?.length || !b.vers) return null;
  const sess = await cmd("GET", "sess:" + tok);
  if (!sess) return null;
  const s = JSON.parse(sess);
  if (s.tid === void 0) return null;
  const tid = s.tid ?? "__";
  const [vals, blen] = await pipe([["MGET", "mver", "ver:support", `ver:${tid}`, `lver:${tid}`], ["LLEN", "box:" + s.userId], ...b.alive ? [["HSET", "seen", s.userId, Date.now()]] : []]);
  const [mv, sv, v, lv] = vals.map((x) => Number(x) || 0);
  const vers = { mv, sv, v, lv };
  const k = b.vers;
  const seesLocs = s.role === "admin" || s.role === "worker" || s.role === "market";
  if (blen > 0 || mv !== k.mv || v !== k.v || seesLocs && lv !== k.lv || !s.tid && sv !== k.sv) return null;
  return json(200, { msgs: [], vers, quiet: true });
}
async function readVers(tid) {
  const [mv, sv, v, lv] = (await cmd("MGET", "mver", "ver:support", `ver:${tid ?? "__"}`, `lver:${tid ?? "__"}`)).map((x) => Number(x) || 0);
  return { mv, sv, v, lv };
}
async function sync(req, m) {
  const h = req.headers.get("authorization") ?? "";
  const tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  const s = tok ? await getJson("sess:" + tok) : null;
  const u = s ? m.users.find((x) => x.id === s.userId) : null;
  if (!s || !u || !u.active) return json(200, { msgs: [{ t: "auth", error: "Sessiya tugadi. Qayta kiring." }] });
  const err = accessError(m, u);
  if (err) return json(200, { msgs: [{ t: "blocked", reason: err }] });
  const b = await req.json().catch(() => ({}));
  const msgs = [];
  const now = Date.now();
  const t = m.tenants.find((x) => x.id === u.tenantId);
  const tid = u.tenantId;
  if (b.events?.length && tid) msgs.push(...await writeEvents(m, u, s, b.events.slice(0, 200)));
  for (const c of (b.chats ?? []).slice(0, 30)) {
    if (!c || typeof c.chat !== "string" || !canUseChat(m, u, c.chat)) {
      msgs.push({ t: "chatReject", id: c?.id, error: "Bu chatga yozib bo\u2018lmaydi" });
      continue;
    }
    const ctid = chatTenant(m, c.chat);
    if (!ctid) continue;
    if (await cmd("HGET", `t:${ctid}:chatids`, String(c.id))) continue;
    if ((c.image?.length ?? 0) + (c.audio?.length ?? 0) > 9e5) {
      msgs.push({ t: "chatReject", id: c.id, error: "Fayl juda katta" });
      continue;
    }
    const seq = await cmd("INCR", `t:${ctid}:chatseq`);
    const msg = { id: String(c.id || rid()), chat: c.chat, from: u.id, ts: now, text: c.text?.slice(0, 4e3), image: c.image, audio: c.audio, audioSec: c.audioSec, seq };
    const w = [["ZADD", `t:${ctid}:chat`, seq, JSON.stringify(msg)], ["HSET", `t:${ctid}:chatids`, msg.id, seq], ["ZREMRANGEBYRANK", `t:${ctid}:chat`, 0, -3001]];
    w.push(["INCR", `ver:${ctid}`]);
    if (c.chat.startsWith("support:")) w.push(["ZADD", "support", now, JSON.stringify(msg)], ["ZREMRANGEBYRANK", "support", 0, -3001], ["INCR", "ver:support"]);
    await pipe(w);
  }
  const seenAll = await cmd("HGETALL", "seen");
  const seen = {};
  for (let i = 0; seenAll && i < seenAll.length; i += 2) seen[seenAll[i]] = Number(seenAll[i + 1]);
  const isOn = (id) => now - (seen[id] ?? 0) < ONLINE_MS;
  const outW = [];
  const toBox = (id, msg) => outW.push(["RPUSH", "box:" + id, JSON.stringify(msg)], ["EXPIRE", "box:" + id, 120]);
  for (const g of (b.signals ?? []).slice(0, 100)) {
    if (g?.t === "loc" && u.role === "courier" && tid && Number.isFinite(+g.lat) && Number.isFinite(+g.lng)) outW.push(["HSET", `t:${tid}:locs`, u.id, JSON.stringify({ lat: +g.lat, lng: +g.lng, acc: +g.acc || void 0, speed: +g.speed || void 0, ts: now })], ["INCR", `lver:${tid}`]);
    else if (g?.t === "call") {
      const target = m.users.find((x) => x.id === g.to);
      if (!target || !canDm(u, target)) msgs.push({ t: "call", from: g.to, data: { type: "unavailable", reason: "Ruxsat yo\u2018q" } });
      else if (!isOn(target.id) && g.data?.type === "offer") msgs.push({ t: "call", from: g.to, data: { type: "unavailable", reason: "Tarmoqda emas" } });
      else toBox(target.id, { t: "call", from: u.id, data: g.data });
    } else if (g?.t === "rpc") {
      const target = m.users.find((x) => x.id === g.to);
      if (!target || !(u.role === "root" || u.role === "admin" && target.tenantId === u.tenantId)) msgs.push({ t: "rpcResult", id: g.id, error: "Ruxsat yo\u2018q" });
      else if (!isOn(target.id)) msgs.push({ t: "rpcResult", id: g.id, error: "Qurilma oflayn" });
      else {
        toBox(target.id, { t: "rpc", id: g.id, from: u.id, method: g.method, params: g.params });
        outW.push(["SET", "rpc:" + g.id, u.id, "EX", 60]);
      }
    } else if (g?.t === "rpcResult") {
      const to = await cmd("GET", "rpc:" + g.id);
      if (to) toBox(to, { t: "rpcResult", id: g.id, result: g.result, error: g.error });
    }
  }
  outW.push(["HSET", "seen", u.id, now], ["LRANGE", "box:" + u.id, 0, -1], ["DEL", "box:" + u.id]);
  const res = await pipe(outW);
  for (const x of res[res.length - 2] ?? []) msgs.push(JSON.parse(x));
  seen[u.id] = now;
  if (u.role === "root") {
    const sup = (await cmd("ZRANGEBYSCORE", "support", `(${b.chatSince ?? 0}`, "+inf")).map((x) => JSON.parse(x));
    if (sup.length) msgs.push({ t: "chat", msgs: sup, tsCursor: true });
  } else if (tid) {
    const a = actorOf(u);
    const cur = await loadState(tid);
    const since = Number(b.since) || 0;
    if (since < cur.baseSeq || since > cur.seq) {
      const base = await getJson(`t:${tid}:base`) ?? { s: emptyState(), seq: 0 };
      const tail = (await cmd("ZRANGEBYSCORE", `t:${tid}:ev`, `(${base.seq}`, "+inf")).map((x) => JSON.parse(x));
      msgs.push({ t: "snapshot", base: sanitize(base.s, a), baseSeq: base.seq, events: tail.filter((e) => visibleTo(a, e, cur.s)) });
    } else if (since < cur.seq) {
      const ev = (await cmd("ZRANGEBYSCORE", `t:${tid}:ev`, `(${since}`, "+inf")).map((x) => JSON.parse(x));
      msgs.push({ t: "events", events: ev.filter((e) => visibleTo(a, e, cur.s)), upTo: cur.seq });
    }
    const ch = (await cmd("ZRANGEBYSCORE", `t:${tid}:chat`, `(${Number(b.chatSince) || 0}`, "+inf")).map((x) => JSON.parse(x));
    const mine = ch.filter((x) => chatMembers(m, x.chat).includes(u.id));
    if (mine.length) msgs.push({ t: "chat", msgs: mine });
    if (ch.length) msgs.push({ t: "chatCursor", seq: ch.at(-1).seq });
    if (u.role === "market") {
      const avail = {};
      for (const id of Object.keys(cur.s.breads)) avail[id] = available(cur.s, id);
      msgs.push({ t: "avail", avail });
    }
    const locs = await cmd("HGETALL", `t:${tid}:locs`);
    for (let i = 0; locs && i < locs.length; i += 2) {
      const cid = locs[i], p = JSON.parse(locs[i + 1]);
      if (p.ts <= (Number(b.locSince) || 0)) continue;
      const okView = u.role === "admin" || u.role === "worker" || u.role === "market" && Object.values(cur.s.orders).some((o) => myShops(u).includes(o.shopId) && o.courierId === cid && (o.status === "new" || o.status === "assigned"));
      if (okView) msgs.push({ t: "loc", userId: cid, ...p });
    }
  }
  const online = m.users.filter((x) => (u.role === "root" || x.tenantId === tid) && isOn(x.id)).map((x) => x.id);
  msgs.push({ t: "presence", online });
  if (t) msgs.push({ t: "billing", billing: billing(t) });
  const rel = m.releases.at(-1);
  if (rel && rel.at !== b.relAt) msgs.push({ t: "release", release: rel });
  if (b.usersVer !== m.usersVer) msgs.push({ t: "users", usersVer: m.usersVer });
  return json(200, { msgs, vers: await readVers(tid), serverTime: now, user: pub(u), tenant: t ? { id: t.id, name: t.name, tariff: t.tariff } : null, impersonated: !!s.impersonatedBy });
}
var loginKey = (req, phone) => "lt:" + (req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || "?").trim() + "|" + String(phone).trim().toLowerCase();
async function handle(req) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  REQ = req;
  const url = new URL(req.url);
  const p = url.pathname.replace(/\/+$/, "") || "/";
  const M = req.method;
  try {
    if (p === "/api/health") return json(200, { ok: true, app: "novoy", mode: "cloud", version: VERSION, time: Date.now(), storage: redisReady() ? "redis" : "none" });
    if (!redisReady()) return json(503, { error: "Vercel\u2019da Upstash Redis ulanmagan (Storage \u2192 Upstash Redis \u2192 Connect)" });
    if (p === "/api/sync" && M === "POST") {
      const q = await quickSync(req);
      if (q) return q;
    }
    const m = await loadMain();
    let x;
    if (p === "/api/releases/latest") return json(200, m.releases.at(-1) ?? null);
    if (p === "/api/setup" && M === "GET") return json(200, { needsSetup: !m.users.some((y) => y.role === "root") });
    if (p === "/api/setup" && M === "POST") {
      const b = await req.json().catch(() => ({}));
      const login = String(b.login ?? "").trim().toLowerCase(), phone = normPhone(b.phone ?? ""), pw = String(b.password ?? "");
      if (!/^[a-z0-9_.-]{3,30}$/.test(login)) throw bad("Login: kamida 3 ta lotin harf yoki raqam");
      if (phone && !validPhone(phone)) throw bad("Telefon raqamni to\u2018liq kiriting");
      if (pw.length < 8) throw bad("Parol kamida 8 belgi");
      let root;
      const mm = await saveMain((x2) => {
        if (x2.users.some((y) => y.role === "root")) throw new HttpError(409, "Mega root allaqachon yaratilgan");
        root = { id: "u_root", phone, login, name: "Mega root", role: "root", tenantId: null, pass: hashPass(pw), active: true, createdAt: Date.now() };
        x2.users.push(root);
        x2.usersVer++;
      });
      const ses = await newSession(root.id, void 0, null, "root");
      await audit(root.id, "setup", "Mega root yaratildi");
      return json(200, loginPayload(mm, root, ses.token));
    }
    if (x = p.match(/^\/api\/app\/([\w.-]+)$/)) {
      const meta = await cmd("HGET", "files", x[1]);
      if (!meta) throw new HttpError(404, "Fayl topilmadi");
      const v = JSON.parse(meta);
      const keys = [];
      for (let i = 0; i < v.parts; i++) for (let j = 0; j < v.map[i]; j++) keys.push(`file:${x[1]}:${i}:${j}`);
      let k = 0;
      const stream = new ReadableStream({ async pull(c) {
        if (k >= keys.length) return c.close();
        const d = await cmd("GET", keys[k++]);
        c.enqueue(new Uint8Array(Buffer.from(String(d ?? ""), "base64")));
      } });
      return new Response(stream, { headers: { "content-type": x[1].endsWith(".apk") ? "application/vnd.android.package-archive" : "application/zip", "content-length": String(v.size), "content-disposition": `attachment; filename="${x[1]}"`, ...CORS } });
    }
    if (p === "/api/sync" && M === "POST") return await sync(req, m);
    if (p === "/api/login" && M === "POST") {
      const b = await req.json().catch(() => ({}));
      const key = loginKey(req, b.phone);
      const tries = Number(await cmd("GET", key)) || 0;
      if (tries >= 5) {
        const ttl = Number(await cmd("TTL", key));
        throw new HttpError(429, `Ko\u2018p urinish. ${Math.max(ttl, 1)} soniyadan so\u2018ng qayta urinib ko\u2018ring.`);
      }
      const u2 = findByLogin(m, b.phone);
      if (!u2 || !checkPass(String(b.password ?? ""), u2.pass)) {
        const n = (await pipe([["INCR", key], ["EXPIRE", key, 60]]))[0];
        await audit(u2?.id ?? "-", "login.fail", `${String(b.phone).slice(0, 40)}${u2 ? "" : " (topilmadi)"}`, u2?.tenantId ?? void 0);
        const left = 5 - n;
        throw new HttpError(401, (u2 ? "Parol noto\u2018g\u2018ri" : "Bunday telefon raqam yoki login topilmadi") + (left > 0 ? ` (yana ${left} ta urinish)` : ""));
      }
      await cmd("DEL", key);
      const err = accessError(m, u2);
      if (err) throw new HttpError(403, err);
      const s2 = await newSession(u2.id, void 0, u2.tenantId, u2.role);
      await audit(u2.id, "login", u2.role, u2.tenantId ?? void 0);
      return json(200, loginPayload(m, u2, s2.token));
    }
    if (p === "/api/register-shop" && M === "POST") {
      const b = await req.json().catch(() => ({}));
      const ipKey = "rs:" + clientInfo(req).ip;
      const n = (await pipe([["INCR", ipKey], ["EXPIRE", ipKey, 3600]]))[0];
      if (n > 10) throw new HttpError(429, "Juda ko\u2018p urinish. Birozdan so\u2018ng qayta urinib ko\u2018ring.");
      const code = String(b.code ?? "").trim().toUpperCase();
      const t = m.tenants.find((y) => (y.joinCode ?? "").toUpperCase() === code && code);
      if (!t) throw bad("Novvoyxona kodi noto\u2018g\u2018ri. Kodni novvoyxonadan (admin) so\u2018rang.");
      if (billing(t).state === "blocked") throw bad("Bu novvoyxona hozir bloklangan");
      const phone = normPhone(b.phone);
      if (!validPhone(phone)) throw bad("Telefon raqamni to\u2018liq kiriting");
      if (!String(b.name ?? "").trim()) throw bad("Do\u2018kon nomini kiriting");
      if (String(b.password ?? "").length < 6) throw bad("Parol kamida 6 belgi");
      const shopId = "shop_" + rid(10);
      let nu;
      const mm = await saveMain((x2) => {
        if (x2.users.some((y) => y.phone === phone)) throw bad("Bu raqam allaqachon ro\u2018yxatdan o\u2018tgan \u2014 \u201CKirish\u201D orqali kiring");
        nu = { id: "u_" + rid(12), phone, name: String(b.name).trim().slice(0, 60), role: "market", tenantId: t.id, pass: hashPass(String(b.password)), active: true, shopId, shopIds: [shopId], createdAt: Date.now() };
        x2.users.push(nu);
        x2.usersVer++;
      });
      const lat = Number(b.lat), lng = Number(b.lng);
      await writeEvents(mm, nu, null, [{ type: "shop.upsert", shopId, name: nu.name, phone, address: String(b.address ?? "").slice(0, 120) || void 0, lat: Number.isFinite(lat) ? lat : void 0, lng: Number.isFinite(lng) ? lng : void 0, id: "reg_" + rid(10), ts: Date.now(), by: nu.id }], true);
      const sess = await newSession(nu.id, void 0, t.id, "market");
      await audit(nu.id, "shop.register", `${nu.name} ${phone}`, t.id);
      return json(200, loginPayload(mm, nu, sess.token));
    }
    const { u, s } = await auth(req, m);
    if (p === "/api/tenant" && M === "GET") {
      need(u, "admin");
      const t = m.tenants.find((y) => y.id === u.tenantId);
      return json(200, { joinCode: t.joinCode ?? "" });
    }
    if (p === "/api/tenant" && M === "PATCH") {
      need(u, "admin");
      const b = await req.json();
      const code = String(b.joinCode ?? "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
      if (code.length < 4) throw bad("Kod kamida 4 belgi (harf/raqam)");
      await saveMain((mm) => {
        if (mm.tenants.some((t) => t.id !== u.tenantId && (t.joinCode ?? "").toUpperCase() === code)) throw bad("Bu kod band, boshqasini yozing");
        mm.tenants.find((t) => t.id === u.tenantId).joinCode = code;
      });
      await audit(u.id, "tenant.code", code, u.tenantId ?? void 0);
      return json(200, { joinCode: code });
    }
    if (p === "/api/my-shops" && M === "POST") {
      need(u, "market");
      const b = await req.json();
      if (!String(b.name ?? "").trim()) throw bad("Filial nomini kiriting");
      if (myShops(u).length >= 4) throw bad("Ko\u2018pi bilan 4 ta filial");
      const shopId = "shop_" + rid(10);
      const mm = await saveMain((x2) => {
        const me2 = x2.users.find((y) => y.id === u.id);
        me2.shopIds = [...myShops(me2), shopId];
        x2.usersVer++;
      });
      const me = mm.users.find((y) => y.id === u.id);
      const lat = Number(b.lat), lng = Number(b.lng);
      await writeEvents(mm, me, s, [{ type: "shop.upsert", shopId, name: String(b.name).trim().slice(0, 60), phone: u.phone, address: String(b.address ?? "").slice(0, 120) || void 0, lat: Number.isFinite(lat) ? lat : void 0, lng: Number.isFinite(lng) ? lng : void 0, id: "br_" + rid(10), ts: Date.now(), by: u.id }], true);
      await audit(u.id, "shop.branch", String(b.name), u.tenantId ?? void 0);
      return json(200, { user: pub(me) });
    }
    if (p === "/api/me" && M === "GET") return json(200, loginPayload(m, u, s.token, !!s.impersonatedBy));
    if (p === "/api/me" && M === "PATCH") {
      const b = await req.json();
      const nm = await saveMain(async (mm) => {
        const me = mm.users.find((y) => y.id === u.id);
        if (b.name !== void 0) {
          if (!String(b.name).trim()) throw bad("Ismni kiriting");
          me.name = String(b.name).trim().slice(0, 60);
        }
        if (b.avatar !== void 0) me.avatar = b.avatar ? String(b.avatar).slice(0, 3e5) : void 0;
        if (b.newPassword) {
          if (!checkPass(String(b.oldPassword ?? ""), me.pass)) throw bad("Eski parol noto\u2018g\u2018ri");
          if (String(b.newPassword).length < 6) throw bad("Parol kamida 6 belgi");
          me.pass = hashPass(String(b.newPassword));
        }
        mm.usersVer++;
      });
      if (b.newPassword) await dropSessions(u.id, s.token);
      return json(200, { user: pub(nm.users.find((y) => y.id === u.id)) });
    }
    if (p === "/api/logout" && M === "POST") {
      await audit(u.id, "logout", s.impersonatedBy ? "ko\u2018rish rejimi" : "", u.tenantId ?? void 0);
      await pipe([["DEL", "sess:" + s.token], ["SREM", "usess:" + u.id, s.token]]);
      return json(200, { ok: true });
    }
    if (p === "/api/users" && M === "GET") {
      const seenAll = await cmd("HGETALL", "seen");
      const seen = {};
      for (let i = 0; seenAll && i < seenAll.length; i += 2) seen[seenAll[i]] = Number(seenAll[i + 1]);
      let list;
      if (u.role === "root") list = m.users.filter((y) => y.role === "admin");
      else if (u.role === "admin") list = m.users.filter((y) => y.tenantId === u.tenantId && y.id !== u.id);
      else list = m.users.filter((y) => y.tenantId === u.tenantId && y.id !== u.id && (canDm(u, y) || y.role === "courier" || y.role === "admin"));
      const show = u.role === "admin" || u.role === "root";
      return json(200, list.map((y) => ({ ...pub(y), lastSeen: seen[y.id], phone: show || y.role === "admin" || y.role === "courier" ? y.phone : "", avatar: show || y.role === "admin" ? y.avatar : void 0, online: Date.now() - (seen[y.id] ?? 0) < ONLINE_MS, canChat: u.role === "root" ? true : canDm(u, y) })));
    }
    if (p === "/api/users" && M === "POST") {
      need(u, "admin", "root");
      const b = await req.json();
      let created;
      await saveMain((mm) => {
        const tid = u.role === "root" ? String(b.tenantId) : u.tenantId;
        const t = mm.tenants.find((y) => y.id === tid);
        if (!t) throw bad("Novvoyxona topilmadi");
        const role = String(b.role);
        if (!["worker", "courier", "market", ...u.role === "root" ? ["admin"] : []].includes(role)) throw bad("Rol noto\u2018g\u2018ri");
        if (role === "market" && !b.shopId && u.role === "root") b.shopId = "-";
        const phone = normPhone(b.phone);
        if (!validPhone(phone)) throw bad("Telefon raqamni to\u2018liq kiriting");
        if (mm.users.some((y) => y.phone === phone)) throw bad("Bu raqam allaqachon ro\u2018yxatdan o\u2018tgan");
        if (String(b.password ?? "").length < 6) throw bad("Parol kamida 6 belgi");
        if (!String(b.name ?? "").trim()) throw bad("Ismni kiriting");
        if (role === "market" && !b.shopId) throw bad("Do\u2018konni tanlang (avval \u201CDo\u2018konlar\u201D bo\u2018limida yarating)");
        const limit = TARIFFS[t.tariff]?.users ?? 1e3;
        if (u.role !== "root" && mm.users.filter((y) => y.tenantId === tid && y.active).length >= limit) throw bad(`Tarif chegarasi: ${limit} ta foydalanuvchi. Tarifni oshiring.`);
        created = { id: "u_" + rid(12), phone, name: String(b.name).trim(), role, tenantId: tid, pass: hashPass(String(b.password)), active: true, shopId: role === "market" ? String(b.shopId) : void 0, shopIds: role === "market" ? [String(b.shopId)] : void 0, createdAt: Date.now() };
        mm.users.push(created);
        mm.usersVer++;
      });
      await audit(u.id, "user.create", `${created.role} ${created.phone}`, created.tenantId ?? void 0);
      return json(200, { user: pub(created) });
    }
    if ((x = p.match(/^\/api\/users\/([\w-]+)$/)) && M === "PATCH") {
      const b = await req.json();
      let target;
      let kick = false;
      await saveMain((mm) => {
        target = mm.users.find((y) => y.id === x[1]);
        const actor = mm.users.find((y) => y.id === u.id);
        if (!target || !canManage(actor, target)) throw new HttpError(403, "Ruxsat yo\u2018q");
        if (b.name !== void 0) target.name = String(b.name).trim() || target.name;
        if (b.phone !== void 0) {
          const ph = normPhone(b.phone);
          if (!validPhone(ph)) throw bad("Telefon raqamni to\u2018liq kiriting");
          if (mm.users.some((y) => y.phone === ph && y.id !== target.id)) throw bad("Bu raqam band");
          target.phone = ph;
        }
        if (b.password) {
          if (String(b.password).length < 6) throw bad("Parol kamida 6 belgi");
          target.pass = hashPass(String(b.password));
          kick = true;
        }
        if (b.active !== void 0) {
          target.active = !!b.active;
          if (!target.active) kick = true;
        }
        if (b.avatar !== void 0) target.avatar = b.avatar || void 0;
        if (b.shopId !== void 0 && target.role === "market") {
          target.shopId = String(b.shopId);
          if (!myShops(target).includes(target.shopId)) target.shopIds = [...myShops(target), target.shopId].slice(-4);
        }
        if (b.role !== void 0 && actor.role === "root" && ["admin", "worker", "courier", "market"].includes(b.role) && target.role !== "root") {
          target.role = b.role;
          kick = true;
        }
        if (b.tenantId !== void 0 && actor.role === "root" && mm.tenants.some((t) => t.id === b.tenantId)) {
          target.tenantId = b.tenantId;
          kick = true;
        }
        mm.usersVer++;
      });
      if (kick) await dropSessions(target.id);
      await audit(u.id, "user.update", `${target.phone} ${Object.keys(b).filter((k) => k !== "password" && k !== "avatar").join(",")}${b.password ? ",parol" : ""}`, target.tenantId ?? void 0);
      return json(200, { user: pub(target) });
    }
    if (p === "/api/backup" && M === "PUT") {
      need(u, "admin");
      const buf = Buffer.from(await req.arrayBuffer());
      if (buf.length > 4e6) throw new HttpError(413, "Zaxira juda katta (4 MB dan oshmasin) \u2014 \u201CFaylga saqlash\u201D dan foydalaning");
      const CH = 7e5, parts = Math.ceil(buf.length / CH) || 1;
      const w = [];
      for (let i = 0; i < parts; i++) w.push(["SET", `bk:${u.tenantId}:${i}`, buf.subarray(i * CH, (i + 1) * CH).toString("base64")]);
      for (let i = 0; i < w.length; i++) await pipe([w[i]]);
      const info = { at: Date.now(), size: buf.length, parts };
      await saveMain((mm) => {
        mm.backups[u.tenantId] = info;
      });
      return json(200, info);
    }
    if (p === "/api/backup" && M === "GET") {
      need(u, "admin");
      const info = m.backups[u.tenantId];
      if (!info) throw new HttpError(404, "Zaxira yo\u2018q");
      const parts = await pipe(Array.from({ length: info.parts }, (_, i) => ["GET", `bk:${u.tenantId}:${i}`]));
      return new Response(Buffer.concat(parts.map((pp) => Buffer.from(String(pp ?? ""), "base64"))), { headers: { "content-type": "application/octet-stream", ...CORS } });
    }
    if (p === "/api/locs") {
      need(u, "admin", "worker");
      const l = await cmd("HGETALL", `t:${u.tenantId}:locs`);
      const o = {};
      for (let i = 0; l && i < l.length; i += 2) o[l[i]] = JSON.parse(l[i + 1]);
      return json(200, o);
    }
    if (p.startsWith("/api/root/")) {
      need(u, "root");
      const seenAll = await cmd("HGETALL", "seen");
      const seen = {};
      for (let i = 0; seenAll && i < seenAll.length; i += 2) seen[seenAll[i]] = Number(seenAll[i + 1]);
      const on = (id) => Date.now() - (seen[id] ?? 0) < ONLINE_MS;
      const summary = async (mm, tid) => {
        const t = mm.tenants.find((y) => y.id === tid);
        const users = mm.users.filter((y) => y.tenantId === tid);
        const st = await loadState(tid);
        const owner = mm.users.find((y) => y.id === t.ownerId);
        const today = new Date(Date.now() + 5 * 36e5).toISOString().slice(0, 10);
        return { ...t, billing: billing(t), owner: owner ? pub(owner) : null, users: users.map((y) => ({ ...pub(y), online: on(y.id) })), online: users.filter((y) => on(y.id)).length, stats: { events: st.seq, debt: totalDebt(st.s), breads: Object.keys(st.s.breads).length, shops: Object.keys(st.s.shops).length, lastEvent: Math.max(0, ...users.map((y) => seen[y.id] ?? 0)) || void 0, today: st.s.daily[today] ?? null }, backup: mm.backups[tid] ?? null };
      };
      if (p === "/api/root/overview") {
        const tenants = await Promise.all(m.tenants.map((t) => summary(m, t.id)));
        const now = Date.now();
        return json(200, {
          tenants,
          totals: { tenants: tenants.length, users: m.users.filter((y) => y.role !== "root").length, online: m.users.filter((y) => y.role !== "root" && on(y.id)).length, connections: 0, blocked: tenants.filter((t) => t.billing.state === "blocked").length, due: tenants.filter((t) => t.billing.state === "warning" || t.billing.state === "grace").length, mrr: tenants.filter((t) => t.billing.state !== "blocked").reduce((a, t) => a + (TARIFFS[t.tariff]?.price ?? 0), 0), paidThisMonth: m.tenants.flatMap((t) => t.payments).filter((y) => now - y.at < 30 * DAY).reduce((a, y) => a + y.amount, 0) },
          server: { mode: "cloud", version: VERSION, uptime: 0, lan: [], tunnel: { mode: "cloud", url: url.origin, state: "online", registry: "ok" }, config: { registryUrl: url.origin, hasSecret: true, tunnel: false } }
        });
      }
      if (p === "/api/root/tenants" && M === "POST") {
        const b = await req.json();
        let tid = "";
        await saveMain((mm2) => {
          const phone = normPhone(b.ownerPhone);
          if (!String(b.name ?? "").trim()) throw bad("Novvoyxona nomini kiriting");
          if (!validPhone(phone)) throw bad("Egasining raqamini to\u2018liq kiriting");
          if (mm2.users.some((y) => y.phone === phone)) throw bad("Bu raqam allaqachon ro\u2018yxatdan o\u2018tgan");
          if (String(b.password ?? "").length < 6) throw bad("Parol kamida 6 belgi");
          const ownerId = "u_" + rid(12);
          tid = "t_" + rid(10);
          mm2.tenants.push({ id: tid, joinCode: newCode(), name: String(b.name).trim(), address: String(b.address ?? ""), ownerId, tariff: b.tariff in TARIFFS ? b.tariff : "standart", paidUntil: Date.now() + Number(b.trialDays ?? 7) * DAY, manualBlock: false, createdAt: Date.now(), payments: [] });
          mm2.users.push({ id: ownerId, phone, name: String(b.ownerName || "Egasi").trim(), role: "admin", tenantId: tid, pass: hashPass(String(b.password)), active: true, createdAt: Date.now() });
          mm2.usersVer++;
        });
        const mm = await loadMain();
        await audit(u.id, "tenant.create", String(b.name), tid);
        return json(200, await summary(mm, tid));
      }
      if ((x = p.match(/^\/api\/root\/tenants\/([\w-]+)$/)) && M === "PATCH") {
        const b = await req.json();
        const mm = await saveMain((mm2) => {
          const t = mm2.tenants.find((y) => y.id === x[1]);
          if (!t) throw new HttpError(404, "Topilmadi");
          if (b.name !== void 0) t.name = String(b.name).trim() || t.name;
          if (b.address !== void 0) t.address = String(b.address);
          if (b.note !== void 0) t.note = String(b.note);
          if (b.tariff !== void 0 && b.tariff in TARIFFS) t.tariff = b.tariff;
          if (b.paidUntil !== void 0) t.paidUntil = Number(b.paidUntil);
          if (b.manualBlock !== void 0) t.manualBlock = !!b.manualBlock;
        });
        await audit(u.id, "tenant.update", Object.keys(b).join(","), x[1]);
        return json(200, await summary(mm, x[1]));
      }
      if ((x = p.match(/^\/api\/root\/tenants\/([\w-]+)\/pay$/)) && M === "POST") {
        const b = await req.json();
        let info = "";
        const mm = await saveMain((mm2) => {
          const t = mm2.tenants.find((y) => y.id === x[1]);
          if (!t) throw new HttpError(404, "Topilmadi");
          const months = Math.max(1, Math.min(24, Number(b.months) || 1));
          const amount = Number(b.amount ?? TARIFFS[t.tariff].price * months);
          t.paidUntil = payExtend(t, months);
          t.manualBlock = false;
          t.payments.push({ at: Date.now(), amount, months, until: t.paidUntil, note: b.note });
          info = `${months} oy, ${amount} so\u2018m`;
        });
        await audit(u.id, "tenant.pay", info, x[1]);
        return json(200, await summary(mm, x[1]));
      }
      if ((x = p.match(/^\/api\/root\/impersonate\/([\w-]+)$/)) && M === "POST") {
        const target = m.users.find((y) => y.id === x[1]);
        if (!target || target.role === "root") throw bad("Topilmadi");
        const ns = await newSession(target.id, u.id, target.tenantId, target.role);
        await audit(u.id, "impersonate", target.phone, target.tenantId ?? void 0);
        return json(200, loginPayload(m, target, ns.token, true));
      }
      if ((x = p.match(/^\/api\/root\/users\/([\w-]+)$/)) && M === "DELETE") {
        let gone;
        await saveMain((mm) => {
          const i = mm.users.findIndex((y) => y.id === x[1]);
          if (i < 0 || mm.users[i].role === "root") throw bad("Topilmadi");
          gone = mm.users[i];
          mm.users.splice(i, 1);
          mm.usersVer++;
        });
        await dropSessions(gone.id);
        await audit(u.id, "user.delete", `${gone.name} ${gone.phone}`, gone.tenantId ?? void 0);
        return json(200, { ok: true });
      }
      if ((x = p.match(/^\/api\/root\/tenants\/([\w-]+)$/)) && M === "DELETE") {
        const tid = x[1];
        let name = "";
        const ids = [];
        await saveMain((mm) => {
          const t = mm.tenants.find((y) => y.id === tid);
          if (!t) throw new HttpError(404, "Topilmadi");
          name = t.name;
          mm.tenants = mm.tenants.filter((y) => y.id !== tid);
          for (const y of mm.users) if (y.tenantId === tid) ids.push(y.id);
          mm.users = mm.users.filter((y) => y.tenantId !== tid);
          delete mm.backups[tid];
          mm.usersVer++;
        });
        for (const id of ids) await dropSessions(id);
        await pipe([`state`, `base`, `ev`, `ids`, `chat`, `chatids`, `chatseq`, `locs`].map((k) => ["DEL", `t:${tid}:${k}`]));
        await audit(u.id, "tenant.delete", name, tid);
        return json(200, { ok: true });
      }
      if (p === "/api/root/upload" && M === "PUT") {
        const name = String(url.searchParams.get("name") ?? "").replace(/[^\w.-]/g, "");
        const part = Number(url.searchParams.get("part") ?? 0), parts = Number(url.searchParams.get("parts") ?? 1);
        if (!/\.(zip|apk)$/.test(name) || !(parts >= 1 && parts <= 40) || !(part >= 0 && part < parts)) throw bad("Fayl nomi yoki bo\u2018lak noto\u2018g\u2018ri");
        const buf = Buffer.from(await req.arrayBuffer());
        const CH = 512 * 1024;
        const sub = Math.ceil(buf.length / CH);
        for (let i = 0; i < sub; i++) await cmd("SET", `file:${name}:${part}:${i}`, buf.subarray(i * CH, (i + 1) * CH).toString("base64"));
        await cmd("HSET", `filepart:${name}`, part, JSON.stringify({ sub, size: buf.length }));
        const got = (await cmd("HGETALL", `filepart:${name}`)).length / 2;
        if (got === parts) {
          let size = 0;
          const map = [];
          const all = await cmd("HGETALL", `filepart:${name}`);
          for (let i = 0; i < all.length; i += 2) {
            const v = JSON.parse(all[i + 1]);
            map[Number(all[i])] = v.sub;
            size += v.size;
          }
          await pipe([["HSET", "files", name, JSON.stringify({ name, size, parts, map, at: Date.now() })], ["DEL", `filepart:${name}`]]);
          await audit(u.id, "upload", `${name} (${Math.round(size / 1024)} KB)`);
          return json(200, { done: true, name, size });
        }
        return json(200, { done: false, got });
      }
      if (p === "/api/root/audit") {
        const rows = (await cmd("LRANGE", "audit", 0, 799)).map((r) => JSON.parse(r));
        return json(200, rows.map((a) => ({ ...a, who: m.users.find((y) => y.id === a.by)?.name ?? a.by, tenant: m.tenants.find((t) => t.id === a.tenantId)?.name })));
      }
      if (p === "/api/root/config" && M === "POST") return json(200, { tunnel: { mode: "cloud" } });
      if (p === "/api/root/tunnel/restart") return json(200, { ok: true });
      if (p === "/api/root/releases" && M === "GET") {
        const f = await cmd("HGETALL", "files");
        const files = [];
        for (let i = 0; f && i < f.length; i += 2) {
          const v = JSON.parse(f[i + 1]);
          files.push({ file: v.name, size: v.size });
        }
        return json(200, { releases: m.releases.slice().reverse(), bundles: files, current: VERSION });
      }
      if (p === "/api/root/releases" && M === "POST") {
        const b = await req.json();
        const version = String(b.version ?? "").trim();
        if (!/^\d+\.\d+\.\d+$/.test(version)) throw bad("Versiya formati: 3.0.1");
        const hasZip = !!await cmd("HGET", "files", `bundle-${version}.zip`), hasApk = !!await cmd("HGET", "files", "novoy-pos.apk");
        const bundleUrl = hasZip ? `/api/app/bundle-${version}.zip` : version === VERSION ? `/app/bundle-${version}.zip` : void 0;
        const apkUrl = b.apkUrl ? String(b.apkUrl) : hasApk ? "/api/app/novoy-pos.apk" : void 0;
        if (!bundleUrl && !apkUrl) throw bad(`bundle-${version}.zip yuklanmagan. Avval noutbukda \u201Cnpm run release\u201D, keyin shu yerda faylni yuklang.`);
        const r = { version, notes: String(b.notes ?? "").slice(0, 2e3), at: Date.now(), force: !!b.force, bundleUrl, apkUrl };
        await saveMain((mm) => {
          mm.releases.push(r);
        });
        await audit(u.id, "release", version);
        return json(200, r);
      }
    }
    throw new HttpError(404, "Topilmadi");
  } catch (e) {
    const code = e instanceof HttpError ? e.code : 500;
    if (code === 500) console.error(e);
    return json(code, { error: code === 500 ? "Serverda xato: " + e.message : e.message });
  }
}

// cloud/entry.ts
var run = (req) => {
  const u = new URL(req.url);
  const p = u.searchParams.get("__p");
  if (p !== null) {
    u.pathname = "/api/" + p;
    u.searchParams.delete("__p");
    req = new Request(u, req);
  }
  return handle(req);
};
var GET = run;
var POST = run;
var PUT = run;
var PATCH = run;
var DELETE = run;
var OPTIONS = run;
var maxDuration = 30;
export {
  DELETE,
  GET,
  OPTIONS,
  PATCH,
  POST,
  PUT,
  maxDuration
};
