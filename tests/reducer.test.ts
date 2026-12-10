import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reduce, validate, available, authorize, visibleTo, BizError, emptyState, apply } from '../shared/reducer.ts';
import { billing, payExtend, addMonths, DAY } from '../shared/billing.ts';
import type { BizEvent, EventBody } from '../shared/types.ts';

let n = 0;
const ev = (b: EventBody, by = 'admin', ts = Date.now()): BizEvent => ({ ...b, id: 'e' + ++n, ts, by, seq: n } as BizEvent);
const base = () => [
  ev({ type: 'material.upsert', materialId: 'un', name: 'Un', unit: 'kg' }),
  ev({ type: 'bread.upsert', breadId: 'patir', name: 'Patir', price: 5000, recipe: [{ materialId: 'un', qty: 0.2 }], pieceRate: 300 }),
  ev({ type: 'bread.upsert', breadId: 'obi', name: 'Obi non', price: 4000 }),
  ev({ type: 'shop.upsert', shopId: 'abror', name: 'Abror market', prices: { patir: 4500 } }),
  ev({ type: 'material.in', materialId: 'un', qty: 100, total: 600000, paid: 400000, method: 'cash', supplier: 'Un kombinati' }),
  ev({ type: 'bake.add', breadId: 'patir', qty: 500, bakerId: 'w1' }),
  ev({ type: 'bake.add', breadId: 'obi', qty: 200 }),
];

test('pishirish: qoldiq, retsept sarfi, ishbay, yetkazib beruvchi qarzi', () => {
  const s = reduce(base());
  assert.equal(s.stock.patir, 500);
  assert.equal(s.mstock.un ?? 0, 0);       // 500 × 0.2 = 100 kg
  assert.equal(s.salaryEarned.w1, 150000);
  assert.equal(s.supplierDebt['Un kombinati'], 200000);
  assert.equal(s.materials.un.avgPrice, 6000);
});

test('dastavka: maxsus narx, qaytgan non, qarz va bron', () => {
  const evs = [...base(),
    ev({ type: 'courier.load', courierId: 'c1', items: [{ breadId: 'patir', qty: 300 }] }),
    ev({ type: 'order.create', orderId: 'o1', shopId: 'abror', items: [{ breadId: 'patir', qty: 400 }] }, 'm1'),
  ];
  let s = reduce(evs);
  assert.equal(s.stock.patir, 200);
  assert.equal(available(s, 'patir'), 100); // 200 sex + 300 mashina − 400 bron
  assert.throws(() => validate(s, ev({ type: 'order.create', orderId: 'o2', shopId: 'abror', items: [{ breadId: 'patir', qty: 101 }] }, 'm2')), /faqat 100 ta qoldi/);
  const d = ev({ type: 'delivery.complete', shopId: 'abror', orderId: 'o1', items: [{ breadId: 'patir', qty: 300, price: 4500 }], returned: [{ breadId: 'patir', qty: 10, price: 4500 }], paid: 1000000, method: 'cash' }, 'c1');
  validate(s, d); s = apply(s, d);
  assert.equal(s.shopDebt.abror, 300 * 4500 - 10 * 4500 - 1000000);
  assert.equal(s.courierStock.c1.patir, 10); // qaytgan non mashinaga
  assert.equal(s.orders.o1.status, 'delivered');
  assert.equal(s.cashByUser.c1, 1000000);
  assert.throws(() => validate(s, ev({ type: 'delivery.complete', shopId: 'abror', items: [{ breadId: 'patir', qty: 1, price: 4500 }], paid: 999999999, method: 'cash' }, 'c1')), /qarzdan ko/);
});

test('kassa: qarzga sotish mijoz ismini talab qiladi, chegirma', () => {
  const s = reduce(base());
  assert.throws(() => validate(s, ev({ type: 'sale.create', items: [{ breadId: 'obi', qty: 2, price: 4000 }], paid: 5000, method: 'cash' }, 'w1')), BizError);
  const s2 = reduce([...base(), ev({ type: 'sale.create', items: [{ breadId: 'obi', qty: 3, price: 4000 }], paid: 5000, method: 'cash', customer: 'Akmal aka', discount: 2000 }, 'w1')]);
  assert.equal(s2.customerDebt['Akmal aka'], 5000);
  assert.equal(s2.stock.obi, 197);
  assert.throws(() => validate(s2, ev({ type: 'sale.create', items: [{ breadId: 'obi', qty: 1000, price: 4000 }], paid: 4000000, method: 'cash' }, 'w1')), /yetarli emas/);
});

test('teskari yozuv hammasini qayta hisoblaydi', () => {
  const evs = base();
  const bakeId = evs[5].id;
  const s = reduce([...evs, ev({ type: 'reverse', eventId: bakeId, reason: 'xato' })]);
  assert.equal(s.stock.patir ?? 0, 0);
  assert.equal(s.mstock.un, 100);
  assert.equal(s.salaryEarned.w1 ?? 0, 0);
});

test('ruxsatlar va do‘kon ko‘rinishi', () => {
  const s = reduce(base());
  const mk = { id: 'm1', role: 'market' as const, shopId: 'abror' };
  assert.equal(authorize(mk, ev({ type: 'order.create', orderId: 'x', shopId: 'abror', items: [] }, 'm1'), s), null);
  assert.ok(authorize(mk, ev({ type: 'order.create', orderId: 'y', shopId: 'boshqa', items: [] }, 'm1'), s));
  assert.ok(authorize(mk, ev({ type: 'bake.add', breadId: 'patir', qty: 1 }, 'm1'), s));
  assert.ok(authorize({ id: 'c1', role: 'courier' }, ev({ type: 'courier.load', courierId: 'c2', items: [] }, 'c1'), s));
  assert.equal(visibleTo(mk, ev({ type: 'shop.upsert', shopId: 'boshqa', name: 'B' }), s), false);
  assert.equal(visibleTo(mk, ev({ type: 'sale.create', items: [], paid: 0, method: 'cash' }), s), false);
  assert.equal(visibleTo(mk, ev({ type: 'bread.upsert', breadId: 'z', name: 'Z', price: 1 }), s), true);
});

test('obuna: ogohlantirish, muhlat, blok, to‘lov', () => {
  const now = Date.UTC(2026, 11, 10);
  assert.equal(billing({ paidUntil: now + 10 * DAY, manualBlock: false }, now).state, 'active');
  assert.equal(billing({ paidUntil: now + 2 * DAY, manualBlock: false }, now).state, 'warning');
  assert.equal(billing({ paidUntil: now - 1 * DAY, manualBlock: false }, now).state, 'grace');
  assert.equal(billing({ paidUntil: now - 3 * DAY, manualBlock: false }, now).state, 'blocked');
  assert.equal(billing({ paidUntil: now + 99 * DAY, manualBlock: true }, now).state, 'blocked');
  assert.equal(payExtend({ paidUntil: now - 5 * DAY }, 1, now), addMonths(now, 1));
  assert.equal(new Date(addMonths(Date.UTC(2026, 0, 31), 1)).getUTCDate(), 28);
});
