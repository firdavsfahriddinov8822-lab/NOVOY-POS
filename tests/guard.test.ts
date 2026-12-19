import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanEvent, orderLimit } from '../shared/guard.ts';
import { reduce, validate, available, priceOk, normalize, emptyState, viewFor, sanitize, authorize, canReverse } from '../shared/reducer.ts';
import { dayKey, type BizEvent } from '../shared/types.ts';

let n = 0;
const ev = (b: object, by = 'a', ts = Date.now()) => ({ ...b, id: 'g' + ++n, ts, by, seq: n }) as BizEvent;
const L = (qty: unknown, price: unknown = 5000) => [{ breadId: 'p', qty, price }];
const base = () => [ev({ type: 'bread.upsert', breadId: 'p', name: 'Patir', price: 5000, cost: 2000, pieceRate: 300, recipe: [] }), ev({ type: 'shop.upsert', shopId: 's', name: 'S', prices: {} }), ev({ type: 'bake.add', breadId: 'p', qty: 500 })];

test('buzuq yozuvlar har doim rad', () => {
  const D = { type: 'delivery.complete', shopId: 's', paid: 0, method: 'debt' };
  for (const b of [{ ...D, items: L(-10) }, { ...D, items: L(1.5) }, { ...D, items: L('5') }, { ...D, items: L(1, -1) }, { ...D, items: L(1), paid: -5 },
    { type: 'debt.pay', target: 'shop', key: 's', amount: -30000, method: 'cash' }, { type: 'cash.move', dir: 'in', amount: 'abc', category: 'x', method: 'cash' },
    { type: 'cash.move', dir: 'in', amount: Infinity, category: 'x', method: 'cash' }, { type: 'courier.load', courierId: '__proto__', items: [{ breadId: 'p', qty: 1 }] },
    { type: 'sale.create', items: L(1), paid: 0, method: 'cash', discount: 6000 }, { type: 'order.create', orderId: 'o', shopId: 's', items: [{ breadId: 'p', qty: 1 }], forDate: true },
    { type: 'order.create', orderId: 'o', shopId: 's', items: [{ breadId: 'p', qty: 1 }], note: 'x'.repeat(201) }, { type: 'order.create', orderId: 'o', shopId: 's', items: [{ breadId: 'p', qty: 1 }], note: { a: 1 } }, { type: 'nomalum' }])
    assert.throws(() => cleanEvent(ev(b)), Error, JSON.stringify(b));
});
test('toza yozuv o‘tadi: noma’lum maydon olinadi, takror qatorlar qo‘shiladi', () => {
  const e = cleanEvent({ ...ev({ type: 'order.create', orderId: 'o', shopId: 's', items: [{ breadId: 'p', qty: 2 }, { breadId: 'p', qty: 3 }], hack: 1 }), late: 'x' }) as any;
  assert.deepEqual(e.items, [{ breadId: 'p', qty: 5 }]); assert.equal(e.hack, undefined); assert.equal(e.late, undefined);
  for (const x of base()) cleanEvent(x);
});
test('narx: ro‘yxatdan boshqa rad, yaqinda o‘zgargani o‘tadi, eskisi yo‘q', () => {
  const now = Date.now(), s = reduce([...base(), ev({ type: 'bread.upsert', breadId: 'p', name: 'Patir', price: 6000 }, 'a', now - 3600_000)]);
  assert.ok(priceOk(s, undefined, 'p', 6000)); assert.ok(priceOk(s, undefined, 'p', 5000)); assert.ok(!priceOk(s, undefined, 'p', 1)); assert.ok(!priceOk(s, undefined, 'p', 5000, now + 100 * 3600_000));
  assert.throws(() => validate(s, ev({ type: 'sale.create', items: L(1, 1), paid: 1, method: 'cash' })), /narx/);
});
test('zakaz limiti va eskirgan bron', () => {
  const O = (q: number, x = {}, ts = Date.now()) => ev({ type: 'order.create', orderId: 'o' + n, shopId: 's', items: [{ breadId: 'p', qty: q }], ...x }, 'm', ts);
  const s = reduce(base());
  assert.equal(orderLimit(O(200), s), null); assert.match(orderLimit(O(201), s)!, /200 tagacha/);
  assert.match(orderLimit(O(1, { forDate: '2099-01-01' }), s)!, /kun/); assert.match(orderLimit(O(1, {}, 0), s)!, /eskirgan/);
  assert.match(orderLimit(O(1), reduce([...base(), O(1), O(1), O(1)]))!, /3 ta ochiq/);
  const old = Date.now() - 3 * 86400_000;
  assert.equal(available(reduce([...base(), O(400, {}, old)]), 'p'), 500);
  assert.equal(available(reduce([...base(), O(400)]), 'p'), 100);
});
test('eski holat yangi maydonsiz ham ishlaydi', () => {
  const s = emptyState() as any; delete s.priceLog;
  assert.deepEqual(reduce([], s).priceLog, {}); assert.deepEqual(normalize(s).priceLog, {});
});
test('rol ko‘rinishi', () => {
  const [b] = base(); const c = { id: 'c', role: 'courier' as const };
  assert.equal((viewFor(c, b) as any).cost, undefined); assert.equal(viewFor(c, ev({ type: 'salary.pay', userId: 'w', amount: 5 })), null);
  const s = reduce([...base()]); s.salaryEarned.w = 9; assert.deepEqual(sanitize(s, c).salaryEarned, {});
  assert.ok(authorize({ id: 'a', role: 'worker' }, ev({ type: 'debt.pay', target: 'supplier', key: 'x', amount: 1, method: 'cash' }), s));
});
test('xodim o‘z yozuvini 2 daqiqa ichida bekor qiladi', () => {
  const now = Date.now(), t = ev({ type: 'bake.add', breadId: 'p', qty: 1 }, 'w', now - 60_000), r = (ts: number) => ev({ type: 'reverse', eventId: t.id, reason: 'x' }, 'w', ts), w = { id: 'w', role: 'worker' as const };
  assert.equal(canReverse(w, r(now), t, now), null); assert.ok(canReverse({ ...w, id: 'z' }, r(now), t, now)); assert.ok(canReverse(w, r(now), t, now + 9e5)); assert.equal(canReverse(w, r(now), t, now + 9e5, true), null);
  assert.equal(dayKey(now).length, 10);
});
