import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reduce, validate, authorize, held, freeStock, canAck, canAnswer, emptyState, viewFor } from '../shared/reducer.ts';
import { cleanEvent } from '../shared/guard.ts';
import type { BizEvent } from '../shared/types.ts';

let n = 0;
const ev = (b: object, by = 'a') => cleanEvent({ ...b, id: 'm' + ++n, ts: Date.now() - 1000 + n, by }) as BizEvent;
const Q = (qty: number) => [{ breadId: 'p', qty }];
const offer = (id: string, qty: number, by = 'w', dir = 'load') => ev({ type: 'move.offer', moveId: id, dir, courierId: 'c', items: Q(qty) }, by);
const ans = (id: string, qty: number, by = 'c', x = {}) => ev({ type: 'move.answer', moveId: id, items: qty ? Q(qty) : [], ...x }, by);
const base = () => [ev({ type: 'settings.set', settings: { flow: true } }), ev({ type: 'bread.upsert', breadId: 'p', name: 'Patir', price: 5000 }), ev({ type: 'shop.upsert', shopId: 's', name: 'S' }), ev({ type: 'bake.add', breadId: 'p', qty: 300 }, 'w')];
const car = (s: any) => s.courierStock.c?.p ?? 0;
const W = { id: 'w', role: 'worker' as const }, C = { id: 'c', role: 'courier' as const }, A = { id: 'a', role: 'admin' as const };

test('berdim → kutadi va band; oldim → o‘tadi', () => {
  const o = offer('1', 200); let s = reduce([...base(), o]);
  assert.equal(s.stock.p, 300); assert.equal(car(s), 0); assert.equal(held(s, 'load', 'p'), 200); assert.equal(freeStock(s, 'p'), 100);
  assert.throws(() => validate(s, ev({ type: 'sale.create', items: [{ breadId: 'p', qty: 101, price: 5000 }], paid: 0, method: 'cash', customer: 'x' }, 'w')), /yetarli emas/);
  assert.equal(authorize(W, ans('1', 200, 'w'), s), 'Yukni faqat oluvchi tasdiqlaydi'); assert.equal(authorize({ ...C, id: 'c2' }, ans('1', 200, 'c2'), s), 'Yukni faqat oluvchi tasdiqlaydi');
  assert.ok(canAnswer(s.moves['1'], C)); s = reduce([...base(), o, ans('1', 200)]);
  assert.equal(s.stock.p, 100); assert.equal(car(s), 200); assert.equal(held(s, 'load', 'p'), 0);
  assert.throws(() => validate(s, ans('1', 200)), /allaqachon/);
});
test('son boshqa: olingani o‘tadi, qolgani beruvchida; olmadim ham yoziladi', () => {
  let s = reduce([...base(), offer('1', 200), ans('1', 190)]); assert.equal(s.stock.p, 110); assert.equal(car(s), 190);
  s = reduce([...base(), offer('1', 200), ans('1', 0)]); assert.equal(s.stock.p, 300); assert.equal(freeStock(s, 'p'), 300);
});
test('oluvchi o‘zi yozsa darhol o‘tadi, beruvchi javob beradi; takror yuk ikki marta o‘tmaydi', () => {
  const self = offer('1', 200, 'c'); let s = reduce([...base(), self]); assert.equal(car(s), 200);
  assert.ok(canAck(s.moves['1'], W)); assert.ok(!canAck(s.moves['1'], C));
  s = reduce([...base(), self, offer('2', 100), ans('2', 0, 'c', { dup: true })]); assert.equal(car(s), 200); assert.equal(s.stock.p, 100); assert.equal(s.moves['2'].status, 'dup');
  assert.equal(reduce([...base(), self, ev({ type: 'move.ack', moveId: '1', ok: false }, 'w')]).moves['1'].ok, false);
});
test('qaytarish: dastavchik yozsa sex tasdiqlaydi', () => {
  const L = [...base(), offer('1', 200, 'c')], o = offer('2', 50, 'c', 'unload'); let s = reduce([...L, o]);
  assert.equal(car(s), 200); assert.ok(canAnswer(s.moves['2'], W)); assert.ok(!canAnswer(s.moves['2'], C));
  s = reduce([...L, o, ans('2', 50, 'w')]); assert.equal(car(s), 150); assert.equal(s.stock.p, 150);
  assert.throws(() => validate(s, offer('3', 151, 'c', 'unload')), /mashinada/);
});
test('bekor qilish: javob berilgan yukni xodim bekor qila olmaydi, hisob qaytadi', () => {
  const o = offer('1', 200), a = ans('1', 200), s = reduce([...base(), o, a]); const r = (id: string, by: string) => ev({ type: 'reverse', eventId: id, reason: 'x' }, by);
  assert.match(authorize(W, r(o.id, 'w'), s)!, /egasidan/); assert.equal(authorize(A, r(o.id, 'a'), s), null);
  let t = reduce([...base(), o, a, r(o.id, 'a')]); assert.equal(t.stock.p, 300); assert.equal(car(t), 0);
  t = reduce([...base(), o, a, r(a.id, 'c')]); assert.equal(t.moves['1'].status, 'wait'); assert.equal(car(t), 0);
});
test('yangi yetkazish sexdan yashirincha olmaydi, eskisi o‘zgarmaydi', () => {
  const D = (v?: number) => ev({ type: 'delivery.complete', shopId: 's', items: [{ breadId: 'p', qty: 10, price: 5000 }], paid: 0, method: 'debt', v }, 'c');
  assert.throws(() => validate(reduce(base()), D(2)), /mashinada/);
  assert.equal(reduce([...base(), D()]).stock.p, 290); const s = reduce([...base(), D(2)]); assert.equal(s.stock.p, 300); assert.equal(car(s), -10);
  assert.throws(() => validate(reduce(base()), ev({ type: 'courier.load', courierId: 'c', items: Q(1) }, 'w')), /yangilang/);
  const old = emptyState() as any; delete old.moves; assert.equal(car(reduce([...base(), offer('1', 5, 'c')], old)), 5);
});
test('do‘kon joyi: dastavchik faqat bo‘shini to‘ldiradi; do‘konga dastavchik joyi ko‘rinmaydi', () => {
  const loc = (by: string) => ev({ type: 'shop.locate', shopId: 's', lat: 41.3, lng: 69.2 }, by); const s = reduce(base());
  assert.equal(authorize(C, loc('c'), s), null); const t = reduce([...base(), loc('c')]); assert.equal(t.shops.s.lat, 41.3);
  assert.match(authorize(C, loc('c'), t)!, /egasi/); assert.equal(authorize(A, loc('a'), t), null); assert.ok(authorize(W, loc('w'), s));
  assert.throws(() => ev({ type: 'shop.locate', shopId: 's', lat: 99, lng: 69 }));
  const d = ev({ type: 'delivery.complete', shopId: 's', items: [{ breadId: 'p', qty: 1, price: 5000 }], paid: 0, method: 'debt', at: { lat: 41, lng: 69, acc: 5 }, how: 'auto' }, 'c') as any;
  assert.equal(d.at.lat, 41); assert.equal((viewFor({ id: 'm', role: 'market', shopId: 's' }, d, t) as any).at, undefined);
});
