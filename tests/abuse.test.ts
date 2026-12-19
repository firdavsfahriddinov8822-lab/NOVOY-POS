// Firibgarlik va bot hujumlari: bulut serveri (soxta baza bilan)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore
import { startMockUpstash } from './helpers/mock-upstash.mjs';
let H: (r: Request) => Promise<Response>, up: any, n = 0;
const raw = (p: string, body?: unknown, tok?: string, method?: string) => H(new Request('https://x.test' + p, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', 'x-real-ip': '10.0.0.9', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }));
const call = async (p: string, b?: unknown, t?: string, m?: string) => { const r = await raw(p, b, t, m); return { status: r.status, ...(await r.json()) } as any; };
const U: Record<string, any> = {};
const send = async (who: string, list: object[], ago = 0) => { const evs = list.map(b => ({ id: 'x' + ++n, ts: Date.now() - ago, by: U[who].user.id, ...b })); const r = await call('/api/sync', { since: 0, events: evs }, U[who].token); return { ids: evs.map(e => e.id), rej: r.msgs.filter((m: any) => m.t === 'reject').map((m: any) => m.error) as string[], msgs: r.msgs }; };
const events = async (who = 'admin') => (await call('/api/sync', { since: 0 }, U[who].token)).msgs.flatMap((m: any) => m.events ?? []) as any[];
const state = async () => (await import('../shared/reducer.ts')).reduce(await events());
const L = (qty: number, price = 5000) => [{ breadId: 'p', qty, price }];
const O = (id: string, qty: number, x = {}) => ({ type: 'order.create', orderId: id, shopId: U.market.user.shopIds[0], items: [{ breadId: 'p', qty }], ...x });
before(async () => {
  up = await startMockUpstash();
  Object.assign(process.env, { KV_REST_API_URL: up.url, KV_REST_API_TOKEN: 't', MEGAROOT_LOGIN: 'root', MEGAROOT_PASSWORD: 'Root12345', MEGAROOT_PHONE: '901112233' });
  H = (await import('../cloud/app.ts')).handle;
  U.root = await call('/api/login', { phone: '901112233', password: 'Root12345' });
  await call('/api/root/tenants', { name: 'T', ownerPhone: '935550001', password: 'Pass123', tariff: 'start' }, U.root.token);
  U.admin = await call('/api/login', { phone: '935550001', password: 'Pass123' });
  for (const [role, phone] of [['worker', '935550002'], ['courier', '935550003']]) { await call('/api/users', { role, name: role, phone, password: 'Pass123' }, U.admin.token); U[role] = await call('/api/login', { phone, password: 'Pass123' }); }
  const { joinCode } = await call('/api/tenant', undefined, U.admin.token);
  U.market = await call('/api/register-shop', { code: joinCode, name: 'Soxta', phone: '935550010', password: 'Pass123' });
  await send('admin', [{ type: 'bread.upsert', breadId: 'p', name: 'Patir', price: 5000, cost: 2000, pieceRate: 300 }, { type: 'shop.upsert', shopId: 's1', name: 'S1' }, { type: 'bake.add', breadId: 'p', qty: 500 }]);
});
after(() => up.srv.close());

test('soat orqada bo‘lsa ham buzuq yozuv o‘tmaydi, kassa buzilmaydi', async () => {
  for (const b of [{ type: 'delivery.complete', shopId: 's1', items: L(-10), paid: 0, method: 'debt' }, { type: 'debt.pay', target: 'shop', key: 's1', amount: -30000, method: 'cash' }]) assert.equal((await send('courier', [b], 120_000)).rej.length, 1);
  assert.equal((await send('worker', [{ type: 'cash.move', dir: 'in', amount: 'abc', category: 'x', method: 'cash' }], 120_000)).rej.length, 1);
  assert.equal((await state()).money.cash, 0);
});
test('narx: onlayn rad, oflayn qabul qilinib belgilanadi; belgini mijoz qo‘ya olmaydi', async () => {
  const sale = { type: 'sale.create', items: L(1, 1), paid: 1, method: 'cash' };
  assert.match((await send('worker', [sale])).rej[0], /narx/);
  const r = await send('worker', [{ ...sale, late: 'ok' }], 120_000); assert.equal(r.rej.length, 0);
  assert.match((await events()).find(e => e.id === r.ids[0]).late, /narx/);
  const old = await send('worker', [{ type: 'sale.create', items: L(1), paid: 5000, method: 'cash' }], 80 * 3600_000);
  assert.match((await events()).find(e => e.id === old.ids[0]).late, /72/);
});
test('o‘z yozuvini bekor qilish: oflayn birga kelsa ham; birovnikini emas', async () => {
  const before = (await state()).stock.p;
  const r = await send('worker', [{ id: 'u1', type: 'bake.add', breadId: 'p', qty: 50 }, { type: 'reverse', eventId: 'u1', reason: 'xato' }], 3600_000);
  assert.deepEqual(r.rej, []); assert.equal((await state()).stock.p, before);
  const b = await send('worker', [{ type: 'bake.add', breadId: 'p', qty: 5 }]);
  assert.equal((await send('courier', [{ type: 'reverse', eventId: b.ids[0], reason: 'x' }])).rej.length, 1);
  assert.equal((await send('worker', [{ type: 'reverse', eventId: b.ids[0], reason: 'x' }])).rej.length, 0);
});
test('bitta soxta do‘kon hamma nonni band qila olmaydi, yopilsa non bo‘shaydi', async () => {
  const { available } = await import('../shared/reducer.ts');
  const free = available(await state(), 'p');
  assert.equal((await send('market', [O('a', 500), O('b', 99999, { forDate: true }), O('c', 1, { ts: 0 }), O('d', 1, { note: 'x'.repeat(4e6) })])).rej.length, 4);
  const r = await send('market', [O('e', 100), O('f', 10), O('g', 10), O('h', 10)]); assert.equal(r.rej.length, 1);
  assert.equal(available(await state(), 'p'), free - 120);
  assert.equal((await events('market')).find(e => e.type === 'bread.upsert').cost, undefined);
  await call('/api/users/' + U.market.user.id, { active: false }, U.admin.token, 'PATCH');
  assert.equal(available(await state(), 'p'), free);
});
test('parol: raqam yozilishi va parallel urinish hisobni aylanib o‘tmaydi', async () => {
  const v = ['935550002', '93 555 00 02', '93-555-00-02', '+998935550002', '998 93 5550002'];
  const r = await Promise.all(Array.from({ length: 20 }, (_, i) => call('/api/login', { phone: v[i % 5] + (i % 2 ? ' ' : ''), password: 'xato' })));
  assert.ok(r.filter(x => x.status === 401).length <= 5); assert.equal((await call('/api/login', { phone: '935550002', password: 'Pass123' })).status, 429);
});
test('do‘konlar tarif o‘rnini egallamaydi', async () => {
  const { joinCode } = await call('/api/tenant', undefined, U.admin.token);
  for (let i = 0; i < 5; i++) assert.equal((await call('/api/register-shop', { code: joinCode, name: 'D' + i, phone: '93555002' + i, password: 'Pass123' })).status, 200);
  assert.equal((await call('/api/users', { role: 'worker', name: 'W2', phone: '935550044', password: 'Pass123' }, U.admin.token)).status, 200);
});
test('rasm alohida saqlanadi va ochiladi', async () => {
  const r = await call('/api/me', { avatar: 'data:image/png;base64,' + Buffer.from('rasm').toString('base64') }, U.admin.token, 'PATCH');
  const u = new URL(r.user.avatar); const img = await raw(u.pathname); assert.equal(await img.text(), 'rasm'); assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal((await call('/api/me', { name: 'Ega' }, U.admin.token, 'PATCH')).user.avatar, r.user.avatar);
});
test('root paroli almashsa eski kirish yopiladi', async () => {
  process.env.MEGAROOT_PASSWORD = 'Yangi12345'; await call('/api/releases/latest');
  assert.equal((await call('/api/me', undefined, U.root.token)).status, 401);
});
