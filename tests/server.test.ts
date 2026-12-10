import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';

const PORT = 18000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'novoy-'));
let srv: ChildProcess; let reg: http.Server; const registered: any[] = [];
const REG_PORT = PORT + 1000;

async function api(p: string, body?: unknown, token?: string, method?: string) {
  const r = await fetch(BASE + p, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json(); return { status: r.status, ...j };
}
function ws(token: string) {
  const w = new WebSocket(`ws://127.0.0.1:${PORT}/ws?token=${token}`);
  const msgs: any[] = [];
  w.on('message', d => msgs.push(JSON.parse(d.toString())));
  const wait = (pred: (m: any) => boolean, ms = 4000) => new Promise<any>((ok, bad) => {
    const t0 = Date.now();
    const iv = setInterval(() => { const m = msgs.find(pred); if (m) { clearInterval(iv); ok(m); } else if (Date.now() - t0 > ms) { clearInterval(iv); bad(new Error('timeout: ' + JSON.stringify(msgs.map(x => x.t)))); } }, 20);
  });
  return { w, msgs, wait, send: (m: unknown) => w.send(JSON.stringify(m)), open: new Promise(ok => w.on('open', ok)) };
}
let n = 0; const ev = (b: any, by: string) => ({ ...b, id: 'ev' + ++n + Math.random(), ts: Date.now(), by });

before(async () => {
  reg = http.createServer((req, res) => { let b = ''; req.on('data', c => (b += c)); req.on('end', () => { if (req.headers['x-novoy-secret'] !== 'S3cret') { res.writeHead(401); return res.end('{"error":"bad"}'); } registered.push(JSON.parse(b)); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); }); }).listen(REG_PORT);
  srv = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PORT: String(PORT), NOVOY_DATA: DATA, TUNNEL: 'off', MEGAROOT_LOGIN: 'firdavs', MEGAROOT_PASSWORD: 'Root12345', PUBLIC_URL: 'https://novoy.example', REGISTRY_URL: `http://127.0.0.1:${REG_PORT}`, REGISTRY_SECRET: 'S3cret' }, stdio: 'pipe' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE + '/api/health'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
});
after(() => { srv.kill(); reg.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

const T: Record<string, any> = {};

test('server manzili Vercel (registry) ga yoziladi', async () => {
  for (let i = 0; i < 40 && !registered.length; i++) await new Promise(r => setTimeout(r, 100));
  assert.equal(registered[0]?.url, 'https://novoy.example');
  assert.ok(Array.isArray(registered[0].lan));
});

test('mega root kiradi, novvoyxona yaratadi; noto‘g‘ri parol rad etiladi', async () => {
  assert.equal((await api('/api/login', { phone: 'firdavs', password: 'xato' })).status, 401);
  const r = await api('/api/login', { phone: 'firdavs', password: 'Root12345' });
  assert.equal(r.user.role, 'root'); T.root = r.token;
  const t = await api('/api/root/tenants', { name: 'Shirin non', ownerName: 'Bahodir', ownerPhone: '90 111 22 33', password: 'Admin123', tariff: 'standart' }, T.root);
  assert.equal(t.status, 200); T.tid = t.id;
  const a = await api('/api/login', { phone: '+998 90 111 22 33', password: 'Admin123' });
  assert.equal(a.user.role, 'admin'); T.admin = a.token; T.adminId = a.user.id;
});

test('admin xodimlar yaratadi, rol telefon orqali aniqlanadi', async () => {
  for (const [role, phone] of [['worker', '901112244'], ['courier', '901112255']]) {
    const r = await api('/api/users', { role, name: role, phone, password: 'Pass123' }, T.admin); assert.equal(r.status, 200, JSON.stringify(r));
    const l = await api('/api/login', { phone, password: 'Pass123' }); assert.equal(l.user.role, role); T[role] = l.token; T[role + 'Id'] = l.user.id;
  }
  assert.equal((await api('/api/users', { role: 'admin', name: 'x', phone: '901112266', password: 'Pass123' }, T.admin)).status, 400);
});

test('real vaqt: admin yozuvi ishchiga yetadi, server tekshiradi va rad etadi', async () => {
  const A = ws(T.admin), W = ws(T.worker); await A.open; await W.open;
  await A.wait(m => m.t === 'hello'); A.send({ t: 'sync', since: 0, chatSince: 0 }); W.send({ t: 'sync', since: 0, chatSince: 0 });
  A.send({ t: 'event', e: ev({ type: 'bread.upsert', breadId: 'patir', name: 'Patir', price: 5000 }, T.adminId) });
  A.send({ t: 'event', e: ev({ type: 'shop.upsert', shopId: 'abror', name: 'Abror market' }, T.adminId) });
  await W.wait(m => m.t === 'events' && m.events.some((e: any) => e.type === 'shop.upsert'));
  W.send({ t: 'event', e: ev({ type: 'bake.add', breadId: 'patir', qty: 100 }, T.workerId) });
  await A.wait(m => m.t === 'events' && m.events.some((e: any) => e.type === 'bake.add'));
  const bad = ev({ type: 'courier.load', courierId: T.courierId, items: [{ breadId: 'patir', qty: 500 }] }, T.workerId);
  W.send({ t: 'event', e: bad });
  const rj = await W.wait(m => m.t === 'reject' && m.id === bad.id); assert.match(rj.error, /sexda 100 ta bor/);
  const noPerm = ev({ type: 'salary.pay', userId: T.workerId, amount: 1 }, T.workerId);
  W.send({ t: 'event', e: noPerm }); assert.equal((await W.wait(m => m.t === 'reject' && m.id === noPerm.id)).error, 'Ruxsat yo‘q');
  A.w.close(); W.w.close();
});

test('do‘kon faqat o‘zini ko‘radi, bron serverda tekshiriladi', async () => {
  const r = await api('/api/users', { role: 'market', name: 'Abror', phone: '901112277', password: 'Pass123', shopId: 'abror' }, T.admin); assert.equal(r.status, 200);
  const l = await api('/api/login', { phone: '901112277', password: 'Pass123' }); T.market = l.token; T.marketId = l.user.id;
  const A = ws(T.admin); await A.open; A.send({ t: 'event', e: ev({ type: 'shop.upsert', shopId: 'boshqa', name: 'Boshqa do‘kon' }, T.adminId) });
  const M = ws(T.market); await M.open; await M.wait(m => m.t === 'hello');
  M.send({ t: 'sync', since: 0, chatSince: 0 });
  const evs = await M.wait(m => m.t === 'events' || m.t === 'snapshot');
  const list = evs.events as any[];
  assert.ok(!list.some(e => e.type === 'bake.add'));
  assert.ok(!list.some(e => e.type === 'shop.upsert' && e.shopId === 'boshqa'));
  const av = await M.wait(m => m.t === 'avail'); assert.equal(av.avail.patir, 100);
  const o = ev({ type: 'order.create', orderId: 'o1', shopId: 'abror', items: [{ breadId: 'patir', qty: 101 }] }, T.marketId);
  M.send({ t: 'event', e: o }); assert.match((await M.wait(m => m.t === 'reject' && m.id === o.id)).error, /faqat 100 ta qoldi/);
  const o2 = ev({ type: 'order.create', orderId: 'o2', shopId: 'boshqa', items: [{ breadId: 'patir', qty: 1 }] }, T.marketId);
  M.send({ t: 'event', e: o2 }); assert.match((await M.wait(m => m.t === 'reject' && m.id === o2.id)).error, /o‘z do‘koningiz/);
  A.w.close(); M.w.close();
});

test('chat: ishchi ↔ admin; do‘kon jamoa chatiga yoza olmaydi', async () => {
  const A = ws(T.admin), W = ws(T.worker), M = ws(T.market); await Promise.all([A.open, W.open, M.open]);
  const dm = 'dm:' + [T.adminId, T.workerId].sort().join(':');
  W.send({ t: 'chat', m: { id: 'c1', chat: dm, text: 'Salom' } });
  assert.equal((await A.wait(m => m.t === 'chat' && m.msgs.some((x: any) => x.id === 'c1'))).msgs[0].text, 'Salom');
  M.send({ t: 'chat', m: { id: 'c2', chat: 'team:' + T.tid, text: 'x' } });
  await M.wait(m => m.t === 'chatReject' && m.id === 'c2');
  A.w.close(); W.w.close(); M.w.close();
});

test('to‘lanmasa blok: hamma chiqariladi; to‘lagach ochiladi', async () => {
  const W = ws(T.worker); await W.open; await W.wait(m => m.t === 'hello');
  const p = await api('/api/root/tenants/' + T.tid, { paidUntil: Date.now() - 3 * 86400000 }, T.root, 'PATCH'); assert.equal(p.billing.state, 'blocked');
  await W.wait(m => m.t === 'blocked');
  assert.equal((await api('/api/login', { phone: '901112244', password: 'Pass123' })).status, 403);
  const pay = await api(`/api/root/tenants/${T.tid}/pay`, { months: 1 }, T.root); assert.equal(pay.billing.state, 'active');
  assert.equal((await api('/api/login', { phone: '901112244', password: 'Pass123' })).status, 200);
});

test('mega root akkauntga “ko‘rish” rejimida kiradi — yozish taqiqlangan', async () => {
  const r = await api('/api/root/impersonate/' + T.adminId, {}, T.root); assert.equal(r.impersonated, true);
  const I = ws(r.token); await I.open; await I.wait(m => m.t === 'hello' && m.impersonated);
  const x = ev({ type: 'cash.move', dir: 'in', amount: 5, category: 'Boshqa', method: 'cash' }, T.adminId);
  I.send({ t: 'event', e: x }); assert.match((await I.wait(m => m.t === 'reject')).error, /Ko‘rish rejimida/);
  I.w.close();
});

test('qurilma holati (fon so‘rovi) admin → ishchi', async () => {
  const A = ws(T.admin), W = ws(T.worker); await Promise.all([A.open, W.open]); await W.wait(m => m.t === 'hello');
  W.w.on('message', d => { const m = JSON.parse(d.toString()); if (m.t === 'rpc') W.send({ t: 'rpcResult', id: m.id, result: { version: 'test', queued: 0 } }); });
  A.send({ t: 'rpc', id: 'r1', to: T.workerId, method: 'device.status' });
  assert.equal((await A.wait(m => m.t === 'rpcResult' && m.id === 'r1')).result.version, 'test');
  A.w.close(); W.w.close();
});
