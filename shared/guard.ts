// Yozuv shakli: server ham, ilova ham ishlatadi. Buzuq yozuv oflayn bo'lsa ham o'tmaydi.
import type { BizEvent, BizState, Line, EventType } from './types.ts';
import { dayKey } from './types.ts';
import { BizError } from './reducer.ts';

type Kind = 'id' | 'num' | 'str' | 'n0' | 'pos' | 'int' | 'bool' | 'date' | 'lat' | 'lng' | 'method' | 'qty' | 'qty0' | 'lines' | 'lines0' | 'mats' | 'prices' | 'settings' | 'color' | 'at' | readonly string[];
type Spec = Record<string, Kind>; // nomi "?" bilan tugasa — ixtiyoriy

const MAX = 1e10, MAX_QTY = 100_000;
const SPEC: Record<EventType, Spec> = {
  'settings.set': { settings: 'settings' },
  'bread.upsert': { breadId: 'id', name: 'str', price: 'n0', 'cost?': 'n0', 'minStock?': 'n0', 'color?': 'color', 'pieceRate?': 'n0', 'recipe?': 'mats', 'archived?': 'bool' },
  'material.upsert': { materialId: 'id', name: 'str', unit: 'str', 'minStock?': 'n0', 'archived?': 'bool' },
  'shop.upsert': { shopId: 'id', name: 'str', 'phone?': 'str', 'address?': 'str', 'lat?': 'lat', 'lng?': 'lng', 'prices?': 'prices', 'courierId?': 'id', 'archived?': 'bool' },
  'material.in': { materialId: 'id', qty: 'pos', total: 'n0', paid: 'n0', method: 'method', 'supplier?': 'str' },
  'bake.add': { breadId: 'id', qty: 'int', 'materials?': 'mats', 'bakerId?': 'id' },
  'stock.out': { 'breadId?': 'id', 'materialId?': 'id', qty: 'pos', reason: 'str' },
  'courier.load': { courierId: 'id', items: 'qty' },
  'courier.unload': { courierId: 'id', items: 'qty' },
  'shop.locate': { shopId: 'id', lat: 'lat', lng: 'lng' },
  'move.offer': { moveId: 'id', dir: ['load', 'unload'], courierId: 'id', items: 'qty' },
  'move.answer': { moveId: 'id', items: 'qty0', 'dup?': 'bool' },
  'move.ack': { moveId: 'id', ok: 'bool' },
  'order.create': { orderId: 'id', shopId: 'id', items: 'qty', 'note?': 'str', 'forDate?': 'date' },
  'order.assign': { orderId: 'id', courierId: 'id' },
  'order.cancel': { orderId: 'id', 'reason?': 'str' },
  'delivery.complete': { shopId: 'id', 'orderId?': 'id', items: 'lines0', 'returned?': 'lines0', paid: 'n0', method: 'method', 'note?': 'str', 'nogps?': 'bool', 'v?': 'n0', 'at?': 'at', 'how?': ['auto', 'manual'] },
  'sale.create': { items: 'lines', paid: 'n0', method: 'method', 'customer?': 'str', 'discount?': 'n0' },
  'cash.move': { dir: ['in', 'out'], amount: 'pos', category: 'str', method: 'method', 'note?': 'str' },
  'debt.pay': { target: ['shop', 'customer', 'supplier'], key: 'str', amount: 'pos', method: 'method', 'note?': 'str' },
  'cash.handover': { from: 'id', amount: 'pos' },
  'salary.pay': { userId: 'id', amount: 'pos', 'note?': 'str' },
  'shift.close': { expected: 'num', counted: 'n0', 'note?': 'str' },
  'reverse': { eventId: 'id', reason: 'str' },
};
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);
const bad = (f: string): never => { throw new BizError(`Noto‘g‘ri yozuv (${f})`); };
const fin = (v: unknown, f: string) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX ? v : bad(f));
const str = (v: unknown, f: string) => (typeof v === 'string' && v.length <= 200 && !FORBIDDEN.has(v.trim()) ? v : bad(f));
const id = (v: unknown, f: string) => (typeof v === 'string' && /^[\w.:-]{1,80}$/.test(v) && !FORBIDDEN.has(v) ? v : bad(f));
const obj = (v: unknown, f: string): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : bad(f));
const arr = (v: unknown, f: string, max = 30): unknown[] => (Array.isArray(v) && v.length <= max ? v : bad(f));
const whole = (v: unknown, f: string) => { const n = fin(v, f); return Number.isInteger(n) && n > 0 && n <= MAX_QTY ? n : bad('Non soni'); };

function val(k: Kind, v: unknown, f: string): unknown {
  if (typeof k !== 'string') return k.includes(v as string) ? v : bad(f);
  switch (k) {
    case 'id': return id(v, f);
    case 'str': return str(v, f);
    case 'num': return fin(v, f);
    case 'n0': return (fin(v, f) >= 0 ? v : bad(f));
    case 'pos': return (fin(v, f) > 0 ? v : bad(f));
    case 'int': return whole(v, f);
    case 'bool': return typeof v === 'boolean' ? v : bad(f);
    case 'date': return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : bad(f);
    case 'lat': return Math.abs(fin(v, f)) <= 90 ? v : bad(f);
    case 'lng': return Math.abs(fin(v, f)) <= 180 ? v : bad(f);
    case 'method': return ['cash', 'card', 'click', 'payme', 'debt'].includes(v as string) ? v : bad(f);
    case 'at': { const o = obj(v, f); return { lat: val('lat', o.lat, f), lng: val('lng', o.lng, f), ...(o.acc === undefined ? {} : { acc: val('n0', o.acc, f) }) }; }
    case 'color': return typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : bad(f);
    case 'qty': case 'qty0': {
      const m = new Map<string, number>();
      for (const x of arr(v, f)) { const o = obj(x, f); const b = id(o.breadId, f); m.set(b, (m.get(b) ?? 0) + whole(o.qty, f)); }
      if (k === 'qty' && !m.size) throw new BizError('Non sonini kiriting');
      return [...m].map(([breadId, qty]) => ({ breadId, qty }));
    }
    case 'lines': case 'lines0': {
      const m = new Map<string, Line>();
      for (const x of arr(v, f)) {
        const o = obj(x, f); const breadId = id(o.breadId, f), qty = whole(o.qty, f), price = val('n0', o.price, f) as number;
        const key = breadId + '|' + price, p = m.get(key); if (p) p.qty += qty; else m.set(key, { breadId, qty, price });
      }
      if (k === 'lines' && !m.size) throw new BizError('Savat bo‘sh');
      return [...m.values()];
    }
    case 'mats': return arr(v, f, 60).map(x => { const o = obj(x, f); return { materialId: id(o.materialId, f), qty: val('n0', o.qty, f) }; });
    case 'prices': { const o = obj(v, f), r: Record<string, number> = {}; const ks = Object.keys(o); if (ks.length > 300) bad(f); for (const b of ks) r[id(b, f)] = val('n0', o[b], f) as number; return r; }
    case 'settings': {
      const o = obj(v, f), r: Record<string, unknown> = {};
      const s: Spec = { name: 'str', phone: 'str', address: 'str', lat: 'lat', lng: 'lng', allowNegative: 'bool', vehicle: 'str', capacity: 'n0', receiptFooter: 'str', flow: 'bool' };
      for (const n of Object.keys(s)) if (o[n] !== undefined && o[n] !== null) r[n] = val(s[n], o[n], n);
      return r;
    }
  }
  return bad(f);
}

/** Faqat ma'lum maydonlarni, to'g'ri turda qaytaradi. Aks holda BizError. */
export function cleanEvent(raw: unknown): BizEvent {
  const o = obj(raw, 'yozuv');
  const type = o.type as EventType;
  if (typeof type !== 'string' || !Object.hasOwn(SPEC, type)) bad('tur');
  const e: Record<string, unknown> = { type, id: id(o.id, 'id'), ts: o.ts, by: id(o.by, 'by') };
  if (typeof o.ts !== 'number' || !Number.isFinite(o.ts) || o.ts < 0) bad('vaqt');
  for (const [n, k] of Object.entries(SPEC[type])) {
    const opt = n.endsWith('?'), f = opt ? n.slice(0, -1) : n, v = o[f];
    if (v === undefined || v === null) { if (!opt) bad(f); continue; }
    e[f] = val(k, v, f);
  }
  const x = e as unknown as BizEvent;
  if (x.type === 'sale.create' && (x.discount ?? 0) > x.items.reduce((a, i) => a + i.qty * i.price, 0)) throw new BizError('Chegirma summadan katta');
  if (x.type === 'material.in' && x.paid > x.total) throw new BizError('To‘langan summa narxdan oshmasin');
  return x;
}

// ---------- Do'kon zakazlari limiti ----------
const H = 3600_000;
export const ORDER_CAP_NEW = 200, ORDER_OPEN = 3, ORDER_DAY = 20, ORDER_AHEAD = 7;
/** Do'kon bitta zakazda nechta non so'ray oladi */
export const orderCap = (s: BizState, shopId: string) =>
  (s.shopLedger[shopId] ?? []).filter(r => r.debit > 0).length >= 3 ? Math.max(s.settings.capacity || 600, ORDER_CAP_NEW) : ORDER_CAP_NEW;

export function orderLimit(e: BizEvent, s: BizState, now = Date.now()): string | null {
  if (e.type !== 'order.create') return null;
  if (now - e.ts > 12 * H) return 'Zakaz eskirgan, qaytadan yuboring';
  const all = Object.values(s.orders);
  const cap = orderCap(s, e.shopId), n = e.items.reduce((a, i) => a + i.qty, 0);
  if (n > cap) return `Bitta zakazda ${cap} tagacha non. Ko‘proq kerak bo‘lsa, novvoyxonaga qo‘ng‘iroq qiling`;
  if (all.filter(o => o.shopId === e.shopId && (o.status === 'new' || o.status === 'assigned')).length >= ORDER_OPEN) return `Sizda ${ORDER_OPEN} ta ochiq zakaz bor. Avval ular yetib kelsin`;
  if (all.filter(o => o.by === e.by && o.createdAt > now - 24 * H).length >= ORDER_DAY) return 'Bugun juda ko‘p zakaz berildi';
  if (e.forDate && (e.forDate > dayKey(now + ORDER_AHEAD * 24 * H) || e.forDate < dayKey(now - 24 * H))) return `Zakaz ${ORDER_AHEAD} kun oldingacha beriladi`;
  return null;
}
