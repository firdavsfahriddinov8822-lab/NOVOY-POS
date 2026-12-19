import type { Bread, BizEvent, BizState, DayStat, Line, Move, Order, PayMethod, Settings, Role, EventType } from './types.ts';
import { dayKey, PAY_LABEL, TZ } from './types.ts';

export const defaultSettings = (): Settings => ({
  name: 'Novvoyxona', phone: '', address: '', allowNegative: false, vehicle: 'Damas', capacity: 600, receiptFooter: 'Xaridingiz uchun rahmat!',
});

export function emptyState(): BizState {
  return {
    settings: defaultSettings(), breads: {}, materials: {}, shops: {}, stock: {}, mstock: {}, courierStock: {}, orders: {},
    shopDebt: {}, customerDebt: {}, supplierDebt: {}, money: { cash: 0, card: 0, click: 0, payme: 0 }, cashByUser: {},
    salaryEarned: {}, salaryPaid: {}, daily: {}, shopLedger: {}, reversed: {}, moves: {}, priceLog: {}, lastSeq: 0, count: 0,
  };
}

/** Eski saqlangan holatda yangi maydonlar yo'q — bo'sh qiymat bilan to'ldiriladi */
export function normalize(s: BizState): BizState {
  const d = emptyState() as unknown as Record<string, unknown>, o = s as unknown as Record<string, unknown>;
  for (const k of Object.keys(d)) if (o[k] === undefined || o[k] === null) o[k] = d[k];
  return s;
}
export const cloneState = (s: BizState): BizState => normalize(structuredClone(s));
const add = (m: Record<string, number>, k: string, v: number) => { m[k] = Math.round(((m[k] ?? 0) + v) * 1000) / 1000; if (m[k] === 0) delete m[k]; };
const total = (l: Line[]) => l.reduce((a, i) => a + i.qty * i.price, 0);
const qty = (l: { qty: number }[]) => l.reduce((a, i) => a + i.qty, 0);
const emptyDay = (): DayStat => ({ sales: 0, collected: 0, toDebt: 0, expenses: 0, income: 0, baked: 0, sold: 0, delivered: 0, returned: 0, cogs: 0, writeoff: 0 });

export function breadCost(s: BizState, breadId: string): number {
  const b = s.breads[breadId]; if (!b) return 0;
  if (b.recipe?.length) return Math.round(b.recipe.reduce((a, r) => a + r.qty * (s.materials[r.materialId]?.avgPrice ?? 0), 0));
  return b.cost ?? 0;
}
export function priceFor(s: BizState, shopId: string | undefined, breadId: string): number {
  return (shopId && s.shops[shopId]?.prices?.[breadId]) || s.breads[breadId]?.price || 0;
}
const PRICE_GRACE = 72 * 3600_000;
/** Narx hozirgi ro'yxatga yoki oxirgi 72 soatda amal qilgan narxga to'g'ri keladimi */
export function priceOk(s: BizState, shopId: string | undefined, breadId: string, price: number, now = Date.now()): boolean {
  if (price === priceFor(s, shopId, breadId)) return true;
  const recent = (k: string) => (s.priceLog[k] ?? []).some(([p, until]) => p === price && until > now - PRICE_GRACE);
  return recent(breadId) || (!!shopId && recent(shopId + '|' + breadId));
}
const logPrice = (s: BizState, k: string, price: number, ts: number) => { s.priceLog[k] = [...(s.priceLog[k] ?? []), [price, ts] as [number, number]].slice(-8); };

/** Bron yetkazish kuni tugagach 12 soatdan keyin bo'shaydi */
const holds = (o: Order, now: number) => now < Date.parse(o.forDate ?? dayKey(o.createdAt)) - TZ + 36 * 3600_000;

/** Oluvchi hali tasdiqlamagan non: beruvchida turadi, lekin boshqaga sotilmaydi. 24 soatdan keyin bo'shaydi. */
export function held(s: BizState, dir: 'load' | 'unload', breadId: string, courierId?: string, now = Date.now()): number {
  let r = 0;
  for (const m of Object.values(s.moves)) if (m.status === 'wait' && m.dir === dir && now - m.at < 86_400_000 && (!courierId || m.courierId === courierId)) for (const i of m.items) if (i.breadId === breadId) r += i.qty;
  return r;
}
/** Sexda boshqaga berish mumkin bo'lgan son */
export const freeStock = (s: BizState, breadId: string) => (s.stock[breadId] ?? 0) - held(s, 'load', breadId);
export const freeCar = (s: BizState, courierId: string, breadId: string) => (s.courierStock[courierId]?.[breadId] ?? 0) - held(s, 'unload', breadId, courierId);
/** Yozuvni oluvchining o'zi yozganmi (u holda darhol o'tadi) */
const byReceiver = (e: { dir: 'load' | 'unload'; courierId: string; by: string }) => (e.dir === 'load') === (e.by === e.courierId);
/** Shu odam yukni tasdiqlay oladimi */
export const canAnswer = (m: Move, a: Actor) => m.status === 'wait' && a.id !== m.by && (m.dir === 'load' ? a.id === m.courierId : a.role === 'worker' || a.role === 'admin');
/** Oluvchi o'zi yozgan yukka beruvchi javob berishi kerakmi */
export const canAck = (m: Move, a: Actor) => m.status === 'done' && !!m.self && m.ok === undefined && a.id !== m.by && (m.dir === 'unload' ? a.id === m.courierId : a.role === 'worker' || a.role === 'admin');
export const moveDiff = (m: Move) => (m.got ? qty(m.items) - qty(m.got) : 0);

export function reserved(s: BizState, breadId: string): number {
  let r = 0;
  const now = Date.now(), today = dayKey(now);
  for (const o of Object.values(s.orders)) if ((o.status === 'new' || o.status === 'assigned') && !(o.forDate && o.forDate > today) && holds(o, now)) for (const i of o.items) if (i.breadId === breadId) r += i.qty;
  return r;
}
/** Do'konlar buyurtma qila oladigan miqdor: sex + mashinalar − bron */
export function available(s: BizState, breadId: string): number {
  let t = s.stock[breadId] ?? 0;
  for (const cs of Object.values(s.courierStock)) t += cs[breadId] ?? 0;
  return Math.max(0, t - reserved(s, breadId));
}
export const totalDebt = (s: BizState) => Object.values(s.shopDebt).reduce((a, b) => a + b, 0) + Object.values(s.customerDebt).reduce((a, b) => a + b, 0);

export class BizError extends Error {}

export function validate(s: BizState, e: BizEvent): void {
  const need = (c: unknown, m: string) => { if (!c) throw new BizError(m); };
  const pos = (n: number) => typeof n === 'number' && Number.isFinite(n) && n > 0;
  const nn = (n: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const neg = s.settings.allowNegative;
  const bname = (id: string) => s.breads[id]?.name ?? 'Non';
  const hasStock = (id: string, q: number) => neg || freeStock(s, id) >= q;
  const noFlow = () => need(!s.settings.flow, 'Ilovani yangilang: non berishni endi ikki tomon tasdiqlaydi');
  switch (e.type) {
    case 'settings.set': break;
    case 'bread.upsert': need(e.name?.trim(), 'Non nomini kiriting'); need(nn(e.price), 'Narx noto‘g‘ri'); break;
    case 'material.upsert': need(e.name?.trim(), 'Nomini kiriting'); need(e.unit?.trim(), 'O‘lchov birligini tanlang'); break;
    case 'shop.upsert': need(e.name?.trim(), 'Do‘kon nomini kiriting'); break;
    case 'shop.locate': need(s.shops[e.shopId], 'Do‘kon topilmadi'); break;
    case 'material.in': need(s.materials[e.materialId], 'Xom ashyo topilmadi'); need(pos(e.qty), 'Miqdor noto‘g‘ri'); need(nn(e.total) && nn(e.paid), 'Summa noto‘g‘ri'); need(e.paid <= e.total, 'To‘langan summa narxdan oshmasin'); break;
    case 'bake.add':
      need(s.breads[e.breadId], 'Non turi topilmadi'); need(pos(e.qty), 'Qancha non pishganini kiriting');
      for (const m of e.materials ?? []) need(neg || (s.mstock[m.materialId] ?? 0) >= m.qty, `${s.materials[m.materialId]?.name ?? 'Xom ashyo'}: omborda yetarli emas`);
      break;
    case 'stock.out':
      need(pos(e.qty), 'Miqdor noto‘g‘ri'); need(e.reason?.trim(), 'Sababini yozing');
      if (e.breadId) need(hasStock(e.breadId, e.qty), `${bname(e.breadId)}: sexda yetarli emas`);
      else need(e.materialId && (neg || (s.mstock[e.materialId] ?? 0) >= e.qty), 'Omborda yetarli emas');
      break;
    case 'courier.load':
      noFlow(); need(e.items.length && e.items.every(i => pos(i.qty)), 'Non turi va sonini kiriting');
      for (const i of e.items) need(hasStock(i.breadId, i.qty), `${bname(i.breadId)}: sexda ${s.stock[i.breadId] ?? 0} ta bor`);
      break;
    case 'courier.unload':
      noFlow(); need(e.items.length && e.items.every(i => pos(i.qty)), 'Non turi va sonini kiriting');
      for (const i of e.items) need((s.courierStock[e.courierId]?.[i.breadId] ?? 0) >= i.qty, `${bname(i.breadId)}: mashinada bunchalik yo‘q`);
      break;
    case 'move.offer':
      need(!s.moves[e.moveId], 'Bu yuk allaqachon yozilgan'); need(e.items.length, 'Non turi va sonini kiriting');
      for (const i of e.items) {
        need(s.breads[i.breadId], 'Non turi topilmadi');
        // dastavchik o'zi olgan nonni yozsa to'silmaydi: son uning bo'yniga tushadi, ishchi tasdiqlaydi
        if (e.dir === 'load' && !byReceiver(e)) need(hasStock(i.breadId, i.qty), `${bname(i.breadId)}: sexda ${Math.max(freeStock(s, i.breadId), 0)} ta bor`);
        if (e.dir === 'unload') need(neg || freeCar(s, e.courierId, i.breadId) >= i.qty, `${bname(i.breadId)}: mashinada bunchalik yo‘q`);
      }
      break;
    case 'move.answer': need(s.moves[e.moveId], 'Yuk topilmadi yoki bekor qilingan'); need(s.moves[e.moveId].status === 'wait', 'Bu yuk allaqachon tasdiqlangan'); for (const i of e.items) need(s.breads[i.breadId], 'Non turi topilmadi'); break;
    case 'move.ack': need(s.moves[e.moveId]?.self, 'Yuk topilmadi'); need(s.moves[e.moveId].ok === undefined, 'Javob berilgan'); break;
    case 'order.create':
      need(!s.orders[e.orderId], 'Buyurtma allaqachon bor'); need(s.shops[e.shopId] && !s.shops[e.shopId].archived, 'Do‘kon topilmadi');
      for (const i of e.items) need(s.breads[i.breadId], 'Non turi topilmadi');
      need(e.items.length && e.items.every(i => pos(i.qty)), 'Non sonini kiriting');
      if (!e.forDate || e.forDate <= dayKey(Date.now())) for (const i of e.items) { const av = available(s, i.breadId); need(av >= i.qty, `${bname(i.breadId)}: faqat ${av} ta qoldi`); }
      break;
    case 'order.assign': need(['new', 'assigned'].includes(s.orders[e.orderId]?.status ?? ''), 'Buyurtma holati noto‘g‘ri'); break;
    case 'order.cancel': need(['new', 'assigned'].includes(s.orders[e.orderId]?.status ?? ''), 'Bu buyurtmani bekor qilib bo‘lmaydi'); break;
    case 'delivery.complete': {
      need(s.shops[e.shopId], 'Do‘kon topilmadi');
      if (e.orderId) need(['new', 'assigned'].includes(s.orders[e.orderId]?.status ?? ''), 'Buyurtma allaqachon yopilgan');
      need(e.items.length || e.returned?.length, 'Non sonini kiriting');
      const cs = s.courierStock[e.by] ?? {};
      for (const i of e.items) need(pos(i.qty) && nn(i.price), 'Miqdor noto‘g‘ri');
      for (const i of e.items) need(neg || (cs[i.breadId] ?? 0) + (e.v === 2 ? 0 : s.stock[i.breadId] ?? 0) >= i.qty, `${bname(i.breadId)}: mashinada yetarli emas`);
      for (const i of [...e.items, ...(e.returned ?? [])]) need(priceOk(s, e.shopId, i.breadId, i.price), `${bname(i.breadId)}: narx ro‘yxatdagidan boshqa`);
      need(nn(e.paid), 'To‘lov noto‘g‘ri');
      const owe = (s.shopDebt[e.shopId] ?? 0) + total(e.items) - total(e.returned ?? []);
      need(e.paid <= Math.max(owe, 0) + 0.5, 'To‘lov qarzdan ko‘p bo‘lishi mumkin emas');
      break;
    }
    case 'sale.create':
      need(e.items.length, 'Savat bo‘sh');
      for (const i of e.items) { need(pos(i.qty), 'Miqdor noto‘g‘ri'); need(hasStock(i.breadId, i.qty), `${bname(i.breadId)}: sexda yetarli emas`); need(priceOk(s, undefined, i.breadId, i.price), `${bname(i.breadId)}: narx ro‘yxatdagidan boshqa`); }
      need(nn(e.paid), 'To‘lov noto‘g‘ri');
      if (e.paid < total(e.items) - (e.discount ?? 0)) need(e.customer?.trim(), 'Qarzga yoki qisman sotishda mijoz ismini yozing');
      break;
    case 'cash.move': need(pos(e.amount), 'Summani kiriting'); need(e.category?.trim(), 'Turini tanlang'); break;
    case 'debt.pay': need(pos(e.amount), 'Summani kiriting'); need(e.key, 'Kimligini tanlang'); break;
    case 'salary.pay': need(pos(e.amount), 'Summani kiriting'); break;
    case 'cash.handover': need(pos(e.amount), 'Summani kiriting'); need(e.from !== e.by, 'O‘zingizdan qabul qilib bo‘lmaydi'); break;
    case 'shift.close': need(nn(e.counted), 'Sanalgan pulni kiriting'); break;
    case 'reverse': need(e.reason?.trim(), 'Sababini yozing'); need(!s.reversed[e.eventId], 'Allaqachon bekor qilingan'); break;
  }
}

function money(s: BizState, m: PayMethod, v: number, by: string) {
  if (m === 'debt') return;
  s.money[m] = Math.round((s.money[m] + v) * 100) / 100;
  if (m === 'cash') add(s.cashByUser, by, v);
}

function shift(s: BizState, dir: 'load' | 'unload', courierId: string, items: { breadId: string; qty: number }[]) {
  const cs = (s.courierStock[courierId] ??= {}), k = dir === 'load' ? 1 : -1;
  for (const i of items) { add(s.stock, i.breadId, -k * i.qty); add(cs, i.breadId, k * i.qty); }
}

export function apply(s: BizState, e: BizEvent): BizState {
  if (e.seq && e.seq > s.lastSeq) s.lastSeq = e.seq;
  s.count++;
  if (s.reversed[e.id]) return s;
  const d = () => (s.daily[dayKey(e.ts)] ??= emptyDay());
  const led = (shop: string, label: string, debit: number, credit: number) => (s.shopLedger[shop] ??= []).push({ id: e.id, ts: e.ts, label, debit, credit, by: e.by });
  switch (e.type) {
    case 'settings.set': s.settings = { ...s.settings, ...e.settings }; break;
    case 'bread.upsert': {
      const old = s.breads[e.breadId];
      if (old && old.price !== e.price) logPrice(s, e.breadId, old.price, e.ts);
      s.breads[e.breadId] = { id: e.breadId, name: e.name.trim(), price: e.price, cost: e.cost, minStock: e.minStock ?? old?.minStock ?? 0, color: e.color ?? old?.color ?? '#c47a1e', pieceRate: e.pieceRate ?? old?.pieceRate ?? 0, recipe: e.recipe ?? old?.recipe ?? [], archived: e.archived };
      break;
    }
    case 'material.upsert': {
      const old = s.materials[e.materialId];
      s.materials[e.materialId] = { id: e.materialId, name: e.name.trim(), unit: e.unit, minStock: e.minStock ?? 0, avgPrice: old?.avgPrice ?? 0, archived: e.archived };
      break;
    }
    case 'shop.upsert': {
      const old = s.shops[e.shopId];
      if (old && e.prices) for (const b of new Set([...Object.keys(old.prices), ...Object.keys(e.prices)])) if ((old.prices[b] || 0) !== (e.prices[b] || 0)) logPrice(s, e.shopId + '|' + b, priceFor(s, e.shopId, b), e.ts);
      s.shops[e.shopId] = { id: e.shopId, name: e.name.trim(), phone: e.phone, address: e.address, lat: e.lat ?? old?.lat, lng: e.lng ?? old?.lng, prices: e.prices ?? old?.prices ?? {}, courierId: e.courierId, archived: e.archived };
      break;
    }
    case 'shop.locate': { const x = s.shops[e.shopId]; if (x) s.shops[e.shopId] = { ...x, lat: e.lat, lng: e.lng }; break; }
    case 'material.in': {
      const m = s.materials[e.materialId]; const have = Math.max(s.mstock[e.materialId] ?? 0, 0);
      if (m) m.avgPrice = Math.round(((m.avgPrice * have) + e.total) / (have + e.qty));
      add(s.mstock, e.materialId, e.qty);
      money(s, e.method, -e.paid, e.by);
      if (e.total > e.paid) add(s.supplierDebt, e.supplier?.trim() || 'Noma’lum', e.total - e.paid);
      if (e.paid > 0) d().expenses += e.paid;
      break;
    }
    case 'bake.add': {
      add(s.stock, e.breadId, e.qty); d().baked += e.qty;
      const mats = e.materials?.length ? e.materials : (s.breads[e.breadId]?.recipe ?? []).map(r => ({ materialId: r.materialId, qty: Math.round(r.qty * e.qty * 1000) / 1000 }));
      for (const m of mats) add(s.mstock, m.materialId, -m.qty);
      const rate = s.breads[e.breadId]?.pieceRate ?? 0;
      if (rate > 0) add(s.salaryEarned, e.bakerId ?? e.by, rate * e.qty);
      break;
    }
    case 'stock.out':
      if (e.breadId) { add(s.stock, e.breadId, -e.qty); d().writeoff += e.qty; } else if (e.materialId) add(s.mstock, e.materialId, -e.qty);
      break;
    case 'courier.load': { const cs = (s.courierStock[e.courierId] ??= {}); for (const i of e.items) { add(s.stock, i.breadId, -i.qty); add(cs, i.breadId, i.qty); } break; }
    case 'courier.unload': { const cs = (s.courierStock[e.courierId] ??= {}); for (const i of e.items) { add(cs, i.breadId, -i.qty); add(s.stock, i.breadId, i.qty); } break; }
    case 'move.offer': {
      for (const [k, m] of Object.entries(s.moves)) if (e.ts - m.at > 7 * 86_400_000) delete s.moves[k];
      const self = byReceiver(e);
      s.moves[e.moveId] = { id: e.moveId, ev: e.id, dir: e.dir, courierId: e.courierId, items: e.items, by: e.by, at: e.ts, status: self ? 'done' : 'wait', ...(self ? { self, got: e.items, gotBy: e.by } : {}) };
      if (self) shift(s, e.dir, e.courierId, e.items);
      break;
    }
    case 'move.answer': {
      const m = s.moves[e.moveId]; if (!m || m.status !== 'wait') break;
      m.status = e.dup ? 'dup' : 'done'; m.gotBy = e.by; if (e.dup) break;
      m.got = e.items; shift(s, m.dir, m.courierId, e.items);
      break;
    }
    case 'move.ack': { const m = s.moves[e.moveId]; if (m) m.ok = e.ok; break; }
    case 'order.create': s.orders[e.orderId] = { id: e.orderId, shopId: e.shopId, items: e.items, note: e.note, forDate: e.forDate, status: 'new', createdAt: e.ts, by: e.by, courierId: s.shops[e.shopId]?.courierId }; break;
    case 'order.assign': { const o = s.orders[e.orderId]; if (o) { o.status = 'assigned'; o.courierId = e.courierId; } break; }
    case 'order.cancel': { const o = s.orders[e.orderId]; if (o) o.status = 'cancelled'; break; }
    case 'delivery.complete': {
      const cs = (s.courierStock[e.by] ??= {});
      for (const i of e.items) { const fromCar = e.v === 2 ? i.qty : Math.min(Math.max(cs[i.breadId] ?? 0, 0), i.qty); if (fromCar) add(cs, i.breadId, -fromCar); if (i.qty - fromCar) add(s.stock, i.breadId, -(i.qty - fromCar)); }
      for (const i of e.returned ?? []) add(cs, i.breadId, i.qty);
      const sum = total(e.items), ret = total(e.returned ?? []);
      add(s.shopDebt, e.shopId, sum - ret - e.paid);
      money(s, e.method === 'debt' ? 'cash' : e.method, e.paid, e.by);
      const dd = d(); dd.sales += sum - ret; dd.collected += e.paid; dd.delivered += qty(e.items); dd.returned += qty(e.returned ?? []); dd.toDebt += Math.max(sum - ret - e.paid, 0);
      dd.cogs += e.items.reduce((a, i) => a + i.qty * breadCost(s, i.breadId), 0);
      if (sum) led(e.shopId, `Yetkazildi: ${qty(e.items)} ta non`, sum, 0);
      if (ret) led(e.shopId, `Qaytdi: ${qty(e.returned!)} ta non`, 0, ret);
      if (e.paid) led(e.shopId, `To‘lov (${PAY_LABEL[e.method]})`, 0, e.paid);
      if (e.orderId && s.orders[e.orderId]) { const o = s.orders[e.orderId]; o.status = 'delivered'; o.deliveredAt = e.ts; o.total = sum; o.paid = e.paid; o.courierId ??= e.by; }
      break;
    }
    case 'sale.create': {
      for (const i of e.items) add(s.stock, i.breadId, -i.qty);
      const sum = total(e.items) - (e.discount ?? 0); const paid = Math.min(e.paid, sum);
      money(s, e.method === 'debt' ? 'cash' : e.method, paid, e.by);
      if (sum > paid) add(s.customerDebt, e.customer!.trim(), sum - paid);
      const dd = d(); dd.sales += sum; dd.collected += paid; dd.toDebt += sum - paid; dd.sold += qty(e.items);
      dd.cogs += e.items.reduce((a, i) => a + i.qty * breadCost(s, i.breadId), 0);
      break;
    }
    case 'cash.move':
      money(s, e.method, e.dir === 'in' ? e.amount : -e.amount, e.by);
      if (e.dir === 'in') d().income += e.amount; else d().expenses += e.amount;
      break;
    case 'debt.pay':
      if (e.target === 'supplier') { add(s.supplierDebt, e.key, -e.amount); money(s, e.method, -e.amount, e.by); d().expenses += e.amount; break; }
      money(s, e.method, e.amount, e.by); d().collected += e.amount;
      if (e.target === 'shop') { add(s.shopDebt, e.key, -e.amount); led(e.key, `Qarz to‘lovi (${PAY_LABEL[e.method]})`, 0, e.amount); }
      else add(s.customerDebt, e.key, -e.amount);
      break;
    case 'salary.pay': add(s.salaryPaid, e.userId, e.amount); money(s, 'cash', -e.amount, e.by); d().expenses += e.amount; break;
    case 'cash.handover': add(s.cashByUser, e.from, -e.amount); add(s.cashByUser, e.by, e.amount); break;
    case 'shift.close': break;
    case 'reverse': break; // reduce() da qayta hisoblanadi
  }
  return s;
}

/** To'liq qayta hisoblash (teskari yozuvlarni hisobga oladi). */
export function reduce(events: BizEvent[], base?: BizState): BizState {
  const s = base ? cloneState(base) : emptyState();
  for (const e of events) if (e.type === 'reverse') s.reversed[e.eventId] = e.reason;
  for (const e of events) apply(s, e);
  return s;
}

// ---------- Ruxsatlar ----------
const ALL: EventType[] = ['shop.locate', 'settings.set', 'bread.upsert', 'material.upsert', 'shop.upsert', 'material.in', 'bake.add', 'stock.out', 'courier.load', 'courier.unload', 'move.offer', 'move.answer', 'move.ack', 'order.create', 'order.assign', 'order.cancel', 'delivery.complete', 'sale.create', 'cash.move', 'debt.pay', 'salary.pay', 'cash.handover', 'shift.close', 'reverse'];
export const CAN: Record<Role, EventType[]> = {
  root: [],
  admin: ALL,
  worker: ['reverse', 'move.offer', 'move.answer', 'move.ack', 'material.in', 'bake.add', 'stock.out', 'courier.load', 'courier.unload', 'order.create', 'order.assign', 'sale.create', 'cash.move', 'debt.pay', 'shift.close'],
  courier: ['shop.locate', 'reverse', 'move.offer', 'move.answer', 'move.ack', 'courier.load', 'courier.unload', 'delivery.complete', 'debt.pay', 'cash.move', 'shift.close'],
  market: ['order.create', 'order.cancel'],
};

export interface Actor { id: string; role: Role; shopId?: string; shopIds?: string[] }
/** Do'kon akkauntiga tegishli do'konlar (filiallar) */
export const myShops = (a: Actor): string[] => (a.shopIds?.length ? a.shopIds : a.shopId ? [a.shopId] : []);
export function authorize(a: Actor, e: BizEvent, s: BizState): string | null {
  if (!CAN[a.role].includes(e.type)) return 'Ruxsat yo‘q';
  if (e.by !== a.id) return 'Noto‘g‘ri muallif';
  if (a.role === 'market') {
    const mine = myShops(a);
    if (e.type === 'order.create' && !mine.includes(e.shopId)) return 'Faqat o‘z do‘koningiz uchun';
    if (e.type === 'order.cancel') { const o = s.orders[e.orderId]; if (!o || !mine.includes(o.shopId) || o.status !== 'new') return 'Bekor qilib bo‘lmaydi'; }
  }
  if (a.role === 'courier' && (e.type === 'courier.load' || e.type === 'courier.unload' || e.type === 'move.offer') && e.courierId !== a.id) return 'Faqat o‘z mashinangiz';
  if (e.type === 'shop.locate' && a.role === 'courier' && s.shops[e.shopId]?.lat) return 'Do‘kon joyini faqat egasi o‘zgartiradi';
  if (e.type === 'move.answer') { const m = s.moves[e.moveId]; if (m?.status === 'wait' && !canAnswer(m, a)) return 'Yukni faqat oluvchi tasdiqlaydi'; }
  if (e.type === 'move.ack') { const m = s.moves[e.moveId]; if (m && m.ok === undefined && !canAck(m, a)) return 'Ruxsat yo‘q'; }
  if (e.type === 'reverse' && a.role !== 'admin') for (const m of Object.values(s.moves)) if (m.ev === e.eventId && (m.self ? m.ok !== undefined : m.status !== 'wait')) return 'Ikkinchi tomon javob bergan. Bekor qilishni egasidan so‘rang';
  if (a.role === 'courier' && e.type === 'debt.pay' && e.target !== 'shop') return 'Ruxsat yo‘q';
  if (a.role === 'worker' && e.type === 'debt.pay' && e.target === 'supplier') return 'Yetkazib beruvchiga faqat egasi to‘laydi';
  return null;
}

/** Xodim faqat o'z yozuvini 2 daqiqa ichida bekor qiladi. sameBatch — oflayn bo'lib, ikkalasi birga kelgan. */
export const UNDO_MS = 120_000;
export function canReverse(a: Actor, e: BizEvent, target: BizEvent, now: number, sameBatch = false): string | null {
  if (a.role === 'admin') return now - target.ts > 7 * 86_400_000 ? '7 kundan eski yozuvni bekor qilib bo‘lmaydi' : null;
  if (target.by !== a.id) return 'Faqat o‘z yozuvingizni bekor qila olasiz';
  if (e.ts < target.ts || e.ts - target.ts > UNDO_MS || (!sameBatch && now - target.ts > UNDO_MS + 60_000)) return '2 daqiqa o‘tdi. Bekor qilishni egasidan so‘rang';
  return null;
}

const bare = (b: Bread): Bread => ({ ...b, cost: undefined, recipe: [], pieceRate: 0 });
/** Rolga ko'ra yozuvning ko'rinadigan nusxasi (yoki null) */
export function viewFor(a: Actor, e: BizEvent, s?: BizState): BizEvent | null {
  if (!visibleTo(a, e, s)) return null;
  if (a.role === 'courier' && e.type === 'salary.pay' && e.userId !== a.id) return null;
  if (a.role === 'market' && e.type === 'delivery.complete') { const { at: _a, how: _h, nogps: _n, ...rest } = e; return rest as BizEvent; }
  if ((a.role === 'market' || a.role === 'courier') && e.type === 'bread.upsert') { const { cost: _c, recipe: _r, pieceRate: _p, ...rest } = e; return rest as BizEvent; }
  return e;
}
/** Rolga ko'ra holat nusxasi (snapshot uchun) */
export function sanitize(s: BizState, a: Actor): BizState {
  if (a.role === 'courier') {
    const own = (m: Record<string, number>) => (m[a.id] ? { [a.id]: m[a.id] } : {});
    return { ...s, breads: Object.fromEntries(Object.entries(s.breads).map(([k, b]) => [k, bare(b)])), salaryEarned: own(s.salaryEarned), salaryPaid: own(s.salaryPaid) };
  }
  if (a.role !== 'market') return s;
  const mine = myShops(a), o = emptyState();
  o.settings = { ...o.settings, name: s.settings.name, phone: s.settings.phone };
  o.breads = Object.fromEntries(Object.entries(s.breads).map(([k, b]) => [k, bare(b)]));
  for (const id of mine) { if (s.shops[id]) o.shops[id] = s.shops[id]; if (s.shopDebt[id]) o.shopDebt[id] = s.shopDebt[id]; if (s.shopLedger[id]) o.shopLedger[id] = s.shopLedger[id]; }
  o.orders = Object.fromEntries(Object.entries(s.orders).filter(([, x]) => mine.includes(x.shopId)));
  o.lastSeq = s.lastSeq; return o;
}

/** Do'kon (market) faqat o'ziga tegishli hodisalarni ko'radi. */
export function visibleTo(a: Actor, e: BizEvent, s?: BizState): boolean {
  if (a.role !== 'market') return true;
  const mine = myShops(a);
  switch (e.type) {
    case 'bread.upsert': case 'settings.set': return true;
    case 'shop.upsert': case 'shop.locate': return mine.includes(e.shopId);
    case 'order.create': case 'delivery.complete': return mine.includes(e.shopId);
    case 'order.assign': case 'order.cancel': return mine.includes(s?.orders[e.orderId]?.shopId ?? '-');
    case 'debt.pay': return e.target === 'shop' && mine.includes(e.key);
    default: return false;
  }
}
