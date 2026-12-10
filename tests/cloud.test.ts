// Vercel (bulut) serveri: Upstash nusxasi bilan
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore
import { startMockUpstash } from './helpers/mock-upstash.mjs';

let H: (r: Request) => Promise<Response>;
let UP: { srv: { close(): void } };
const call = async (path: string, body?: unknown, tok?: string, method?: string) => {
  const r = await H(new Request('https://novoy-pos.vercel.app' + path, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', 'x-real-ip': '84.54.1.2', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }));
  return { status: r.status, ...(await r.json()) };
};
before(async () => {
  const up = await startMockUpstash(); UP = up;
  process.env.KV_REST_API_URL = up.url; process.env.KV_REST_API_TOKEN = 't';
  process.env.MEGAROOT_LOGIN = 'firdavs'; process.env.MEGAROOT_PASSWORD = 'Root12345'; process.env.MEGAROOT_PHONE = '901112233';
  H = (await import('../cloud/app.ts')).handle;
});
after(() => UP.srv.close());
let n = 0; const ev = (b: object, by: string) => ({ ...b, id: 'c' + ++n, ts: Date.now(), by });

test('bulut: root (env) → novvoyxona → xodim → yozuv → do‘kon ko‘rinishi → blok', async () => {
  assert.equal((await call('/api/health')).mode, 'cloud');
  const root = await call('/api/login', { phone: '90 111 22 33', password: 'Root12345' }); assert.equal(root.user.role, 'root');
  const t = await call('/api/root/tenants', { name: 'Bulut non', ownerPhone: '935550001', password: 'Admin123' }, root.token); assert.equal(t.status, 200);
  const a = await call('/api/login', { phone: '935550001', password: 'Admin123' });
  assert.equal((await call('/api/users', { role: 'worker', name: 'W', phone: '935550002', password: 'Pass123' }, a.token)).status, 200);
  const w = await call('/api/login', { phone: '935550002', password: 'Pass123' });
  let r = await call('/api/sync', { since: 0, events: [ev({ type: 'bread.upsert', breadId: 'p', name: 'Patir', price: 5000 }, a.user.id), ev({ type: 'shop.upsert', shopId: 's1', name: 'Do‘kon 1' }, a.user.id), ev({ type: 'shop.upsert', shopId: 's2', name: 'Do‘kon 2' }, a.user.id)] }, a.token);
  assert.ok(r.msgs.some((m: any) => m.t === 'events' && m.events.length === 3));
  r = await call('/api/sync', { since: 0, events: [ev({ type: 'bake.add', breadId: 'p', qty: 50 }, w.user.id), ev({ type: 'courier.load', courierId: 'x', items: [{ breadId: 'p', qty: 99 }] }, w.user.id)] }, w.token);
  assert.match(r.msgs.find((m: any) => m.t === 'reject').error, /sexda 50 ta bor/);
  assert.equal((await call('/api/users', { role: 'market', name: 'M', phone: '935550003', password: 'Pass123', shopId: 's1' }, a.token)).status, 200);
  const m = await call('/api/login', { phone: '935550003', password: 'Pass123' });
  r = await call('/api/sync', { since: 0 }, m.token);
  const evs = r.msgs.filter((x: any) => x.t === 'events').flatMap((x: any) => x.events);
  assert.ok(!evs.some((e: any) => e.type === 'bake.add' || e.shopId === 's2'));
  assert.equal(r.msgs.find((x: any) => x.t === 'avail').avail.p, 50);
  // mega root akkauntga kirib yozadi (to'liq huquq)
  const imp = await call('/api/root/impersonate/' + a.user.id, {}, root.token);
  r = await call('/api/sync', { since: 0, events: [ev({ type: 'cash.move', dir: 'in', amount: 1000, category: 'Boshqa', method: 'cash' }, a.user.id)] }, imp.token);
  assert.ok(!r.msgs.some((x: any) => x.t === 'reject'));
  // blok
  await call('/api/root/tenants/' + t.id, { paidUntil: Date.now() - 3 * 86400000 }, root.token, 'PATCH');
  r = await call('/api/sync', {}, w.token); assert.equal(r.msgs[0].t, 'blocked');
  assert.equal((await call('/api/login', { phone: '935550002', password: 'Pass123' })).status, 403);
  await call(`/api/root/tenants/${t.id}/pay`, { months: 1 }, root.token);
  assert.equal((await call('/api/login', { phone: '935550002', password: 'Pass123' })).status, 200);
  // do'kon o'zi ro'yxatdan o'tadi (novvoyxona kodi bilan) va filial qo'shadi
  const code = (await call('/api/tenant', undefined, a.token)).joinCode; assert.ok(code.length >= 4);
  assert.equal((await call('/api/register-shop', { code: 'XATO', name: 'X', phone: '935559999', password: 'Pass123' })).status, 400);
  const sh = await call('/api/register-shop', { code: code.toLowerCase(), name: 'Baraka market', phone: '935550010', password: 'Pass123', lat: 41.3, lng: 69.2 });
  assert.equal(sh.user.role, 'market'); assert.equal(sh.user.shopIds.length, 1);
  const br = await call('/api/my-shops', { name: 'Baraka 2' }, sh.token); assert.equal(br.user.shopIds.length, 2);
  const [s1, s2] = br.user.shopIds;
  r = await call('/api/sync', { since: 0, events: [ev({ type: 'order.create', orderId: 'm1', shopId: s2, items: [{ breadId: 'p', qty: 2 }] }, sh.user.id), ev({ type: 'order.create', orderId: 'm2', shopId: 's2', items: [{ breadId: 'p', qty: 1 }] }, sh.user.id)] }, sh.token);
  assert.equal(r.msgs.filter((x: any) => x.t === 'reject').length, 1); // boshqa do'konga — rad
  const sev = r.msgs.filter((x: any) => x.t === 'events' || x.t === 'snapshot').flatMap((x: any) => x.events);
  assert.ok(sev.some((e: any) => e.type === 'shop.upsert' && e.shopId === s1) && !sev.some((e: any) => e.shopId === 's1'));
  assert.equal((await call('/api/tenant', { joinCode: 'YANGI1' }, a.token, 'PATCH')).joinCode, 'YANGI1');
  // audit: real IP
  const au = await call('/api/root/audit', undefined, root.token);
  assert.ok(Object.values(au).some((x: any) => x?.ip === '84.54.1.2'));
});
