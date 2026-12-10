import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage, Server } from 'node:http';
import { db, tenantLog, appendEvent, appendChat, saveMain, rid, type UserRec, type Session } from './db.ts';
import { sessionUser, accessError, pub, tenantOf } from './auth.ts';
import { authorize, validate, visibleTo, available, BizError, emptyState, type Actor } from '../shared/reducer.ts';
import { billing } from '../shared/billing.ts';
import type { BizEvent, BizState, ChatMsg } from '../shared/types.ts';

interface Client { ws: WebSocket; u: UserRec; s: Session; actor: Actor; alive: boolean }
const clients = new Set<Client>();
const locs = new Map<string, { lat: number; lng: number; acc?: number; speed?: number; ts: number }>();
const pendingRpc = new Map<string, { from: Client; timer: NodeJS.Timeout }>();

const send = (c: Client, m: unknown) => { if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(m)); };
const actorOf = (u: UserRec): Actor => ({ id: u.id, role: u.role, shopId: u.shopId });
export const isOnline = (userId: string) => [...clients].some(c => c.u.id === userId);
export const onlineIds = () => [...new Set([...clients].map(c => c.u.id))];

/** Do'kon uchun qisqartirilgan holat (boshqa do'konlar ko'rinmaydi). */
export function sanitize(s: BizState, a: Actor): BizState {
  if (a.role !== 'market') return s;
  const shopId = a.shopId ?? '-';
  const o = emptyState();
  o.settings = { ...emptyState().settings, name: s.settings.name, phone: s.settings.phone };
  o.breads = Object.fromEntries(Object.entries(s.breads).map(([k, b]) => [k, { ...b, cost: undefined, recipe: [], pieceRate: 0, price: s.shops[shopId]?.prices?.[k] || b.price }]));
  if (s.shops[shopId]) o.shops[shopId] = s.shops[shopId];
  o.orders = Object.fromEntries(Object.entries(s.orders).filter(([, x]) => x.shopId === shopId));
  if (s.shopDebt[shopId]) o.shopDebt[shopId] = s.shopDebt[shopId];
  if (s.shopLedger[shopId]) o.shopLedger[shopId] = s.shopLedger[shopId];
  o.lastSeq = s.lastSeq;
  return o;
}

// ---------------- Chat qoidalari ----------------
export function chatMembers(chat: string): string[] {
  const [kind, a, b] = chat.split(':');
  if (kind === 'team') return db.users.filter(u => u.tenantId === a && u.active && ['admin', 'worker', 'courier'].includes(u.role)).map(u => u.id);
  if (kind === 'support') return [...db.users.filter(u => u.tenantId === a && u.role === 'admin').map(u => u.id), ...db.users.filter(u => u.role === 'root').map(u => u.id)];
  if (kind === 'dm') return [a, b];
  return [];
}
export function canDm(x: UserRec, y: UserRec): boolean {
  if (x.id === y.id || !x.tenantId || x.tenantId !== y.tenantId || !y.active) return false;
  const r = [x.role, y.role];
  if (r.includes('admin')) return true;
  const staff = (q: string) => q === 'worker' || q === 'courier';
  if (staff(x.role) && staff(y.role)) return true;
  if (r.includes('market') && r.includes('courier')) return true;
  return false;
}
function canUseChat(u: UserRec, chat: string): boolean {
  const [kind, a, b] = chat.split(':');
  if (kind === 'team') return u.tenantId === a && ['admin', 'worker', 'courier'].includes(u.role);
  if (kind === 'support') return u.role === 'root' || (u.tenantId === a && u.role === 'admin');
  if (kind === 'dm') {
    if (!(u.id === a || u.id === b) || a >= b) return false;
    const x = db.users.find(z => z.id === a), y = db.users.find(z => z.id === b);
    return !!x && !!y && canDm(x, y);
  }
  return false;
}
const chatTenant = (chat: string): string | null => {
  const [kind, a] = chat.split(':');
  if (kind === 'team' || kind === 'support') return a;
  return db.users.find(u => u.id === a)?.tenantId ?? null;
};

// ---------------- Yuborish yordamchilari ----------------
function forTenant(tenantId: string, fn: (c: Client) => unknown) {
  for (const c of clients) if (c.u.tenantId === tenantId) { const m = fn(c); if (m) send(c, m); }
}
function presence(tenantId: string | null) {
  const msg = { t: 'presence', online: onlineIds() };
  for (const c of clients) if (c.u.role === 'root' || (tenantId && c.u.tenantId === tenantId)) send(c, msg);
}
function availMsg(tenantId: string) {
  const s = tenantLog(tenantId).state;
  const avail: Record<string, number> = {};
  for (const id of Object.keys(s.breads)) avail[id] = available(s, id);
  return { t: 'avail', avail };
}
function locTargets(tenantId: string, courierId: string): (c: Client) => boolean {
  const s = tenantLog(tenantId).state;
  return (c: Client) => {
    if (c.u.tenantId !== tenantId) return false;
    if (c.u.role === 'admin' || c.u.role === 'worker') return true;
    if (c.u.role === 'market') return Object.values(s.orders).some(o => o.shopId === c.u.shopId && o.courierId === courierId && (o.status === 'new' || o.status === 'assigned'));
    return false;
  };
}

export function kickUser(userId: string, reason: string) {
  for (const c of clients) if (c.u.id === userId) { send(c, { t: 'blocked', reason }); c.ws.close(4001, 'blocked'); }
}
export function kickTenant(tenantId: string, reason: string) {
  for (const c of clients) if (c.u.tenantId === tenantId) { send(c, { t: 'blocked', reason }); c.ws.close(4001, 'blocked'); }
}
export function pushRelease() {
  const r = db.releases.at(-1);
  if (r) for (const c of clients) send(c, { t: 'release', release: r });
}
export function pushBilling(tenantId: string) {
  const t = db.tenants.find(x => x.id === tenantId); if (!t) return;
  const b = billing(t);
  forTenant(tenantId, () => ({ t: 'billing', billing: b }));
}
export function pushUsers(tenantId: string) { forTenant(tenantId, () => ({ t: 'users' })); }

// ---------------- Xabarlarni qayta ishlash ----------------
function handleEvent(c: Client, raw: BizEvent) {
  const tid = c.u.tenantId;
  if (!tid) return send(c, { t: 'reject', id: raw?.id, error: 'Ruxsat yo‘q' });
  const l = tenantLog(tid);
  const e = { ...raw, by: c.u.id } as BizEvent; delete (e as { seq?: number }).seq;
  if (typeof e.id !== 'string' || !e.id || typeof e.type !== 'string') return send(c, { t: 'reject', id: raw?.id, error: 'Noto‘g‘ri yozuv' });
  if (l.ids.has(e.id)) { const ex = l.tail.find(x => x.id === e.id); return send(c, { t: 'events', events: ex ? [ex] : [] }); }
  if (c.s.impersonatedBy) return send(c, { t: 'reject', id: e.id, error: 'Ko‘rish rejimida yozib bo‘lmaydi' });
  const now = Date.now();
  if (!Number.isFinite(e.ts) || e.ts > now + 5 * 60_000) e.ts = now;
  const err = authorize(c.actor, e, l.state);
  if (err) return send(c, { t: 'reject', id: e.id, error: err });
  if (e.type === 'reverse') {
    const target = l.tail.find(x => x.id === e.eventId);
    if (!target || target.type === 'reverse') return send(c, { t: 'reject', id: e.id, error: 'Bu yozuvni bekor qilib bo‘lmaydi' });
    if (now - target.ts > 7 * 86_400_000) return send(c, { t: 'reject', id: e.id, error: '7 kundan eski yozuvni bekor qilib bo‘lmaydi' });
  }
  try { validate(l.state, e); } catch (x) {
    // Oflayn bajarilgan haqiqiy amal (yetkazish, savdo...) — qoldiq salbiy bo'lsa ham qabul qilinadi
    const offline = now - e.ts > 60_000;
    const factual = !['order.create', 'order.assign', 'order.cancel', 'reverse', 'bread.upsert', 'material.upsert', 'shop.upsert'].includes(e.type);
    if (!(x instanceof BizError) || !(offline && factual)) return send(c, { t: 'reject', id: e.id, error: (x as Error).message });
  }
  e.seq = ++l.seq;
  appendEvent(tid, e);
  forTenant(tid, k => visibleTo(k.actor, e, l.state) ? { t: 'events', events: [e] } : null);
  const am = availMsg(tid);
  forTenant(tid, k => k.u.role === 'market' ? am : null);
}

function handleChat(c: Client, m: ChatMsg) {
  if (!m || typeof m.chat !== 'string' || !canUseChat(c.u, m.chat)) return send(c, { t: 'chatReject', id: m?.id, error: 'Bu chatga yozib bo‘lmaydi' });
  const tid = chatTenant(m.chat); if (!tid) return;
  const l = tenantLog(tid);
  if (l.chat.some(x => x.id === m.id)) return;
  const size = (m.image?.length ?? 0) + (m.audio?.length ?? 0);
  if (size > 6_000_000) return send(c, { t: 'chatReject', id: m.id, error: 'Fayl juda katta' });
  const msg: ChatMsg = { id: String(m.id || rid()), chat: m.chat, from: c.u.id, ts: Date.now(), text: m.text?.slice(0, 4000), image: m.image, audio: m.audio, audioSec: m.audioSec, seq: ++l.chatSeq };
  appendChat(tid, msg);
  const members = new Set(chatMembers(m.chat));
  for (const k of clients) if (members.has(k.u.id)) send(k, { t: 'chat', msgs: [msg] });
}

function sync(c: Client, since: number, chatSince: number) {
  if (c.u.role === 'root') {
    const msgs: ChatMsg[] = [];
    for (const t of db.tenants) msgs.push(...tenantLog(t.id).chat.filter(m => m.chat.startsWith('support:')));
    send(c, { t: 'chat', msgs, full: true });
    return;
  }
  const tid = c.u.tenantId!; const l = tenantLog(tid);
  if (since < l.baseSeq || since > l.seq) {
    send(c, { t: 'snapshot', base: sanitize(l.base, c.actor), baseSeq: l.baseSeq, events: l.tail.filter(e => visibleTo(c.actor, e, l.state)) });
  } else {
    const ev = l.tail.filter(e => e.seq! > since && visibleTo(c.actor, e, l.state));
    send(c, { t: 'events', events: ev, upTo: l.seq });
  }
  const mine = l.chat.filter(m => m.seq! > chatSince && chatMembers(m.chat).includes(c.u.id));
  send(c, { t: 'chat', msgs: mine });
  if (c.u.role === 'market') send(c, availMsg(tid));
  // joylashuvlar
  for (const [uid, p] of locs) {
    const cu = db.users.find(u => u.id === uid);
    if (cu?.tenantId === tid && locTargets(tid, uid)(c)) send(c, { t: 'loc', userId: uid, ...p });
  }
}

function onMessage(c: Client, data: string) {
  let m: Record<string, any>;
  try { m = JSON.parse(data); } catch { return; }
  switch (m.t) {
    case 'ping': return send(c, { t: 'pong', ts: Date.now() });
    case 'sync': return sync(c, Number(m.since) || 0, Number(m.chatSince) || 0);
    case 'event': return handleEvent(c, m.e);
    case 'chat': return handleChat(c, m.m);
    case 'loc': {
      if (c.u.role !== 'courier' || !c.u.tenantId) return;
      const p = { lat: +m.lat, lng: +m.lng, acc: +m.acc || undefined, speed: +m.speed || undefined, ts: Date.now() };
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return;
      locs.set(c.u.id, p);
      const ok = locTargets(c.u.tenantId, c.u.id);
      for (const k of clients) if (ok(k)) send(k, { t: 'loc', userId: c.u.id, ...p });
      return;
    }
    case 'rpc': {
      const target = db.users.find(u => u.id === m.to);
      const allowed = target && (c.u.role === 'root' || (c.u.role === 'admin' && target.tenantId === c.u.tenantId));
      if (!allowed) return send(c, { t: 'rpcResult', id: m.id, error: 'Ruxsat yo‘q' });
      const tc = [...clients].find(k => k.u.id === target.id);
      if (!tc) return send(c, { t: 'rpcResult', id: m.id, error: 'Qurilma oflayn' });
      const id = String(m.id);
      pendingRpc.set(id, { from: c, timer: setTimeout(() => { pendingRpc.delete(id); send(c, { t: 'rpcResult', id, error: 'Javob yo‘q' }); }, 12_000) });
      return send(tc, { t: 'rpc', id, from: c.u.id, method: m.method, params: m.params });
    }
    case 'rpcResult': {
      const p = pendingRpc.get(String(m.id)); if (!p) return;
      clearTimeout(p.timer); pendingRpc.delete(String(m.id));
      return send(p.from, { t: 'rpcResult', id: m.id, result: m.result, error: m.error });
    }
    case 'call': {
      const target = db.users.find(u => u.id === m.to);
      if (!target || !canDm(c.u, target)) return send(c, { t: 'call', from: m.to, data: { type: 'unavailable', reason: 'Ruxsat yo‘q' } });
      const tcs = [...clients].filter(k => k.u.id === target.id);
      if (!tcs.length) return send(c, { t: 'call', from: m.to, data: { type: 'unavailable', reason: 'Tarmoqda emas' } });
      for (const k of tcs) send(k, { t: 'call', from: c.u.id, data: m.data });
      return;
    }
  }
}

export function attachHub(server: Server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 * 1024 });
  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const su = sessionUser(url.searchParams.get('token'));
    if (!su) { ws.send(JSON.stringify({ t: 'auth', error: 'Sessiya tugadi. Qayta kiring.' })); return ws.close(4000, 'auth'); }
    const err = accessError(su.u);
    if (err) { ws.send(JSON.stringify({ t: 'blocked', reason: err })); return ws.close(4001, 'blocked'); }
    const c: Client = { ws, u: su.u, s: su.s, actor: actorOf(su.u), alive: true };
    clients.add(c);
    su.u.lastSeen = Date.now(); saveMain();
    const t = tenantOf(su.u);
    send(c, {
      t: 'hello', user: pub(su.u), tenant: t ? { id: t.id, name: t.name, tariff: t.tariff } : null,
      billing: t ? billing(t) : null, release: db.releases.at(-1) ?? null, serverTime: Date.now(),
      impersonated: !!su.s.impersonatedBy, online: onlineIds(),
    });
    presence(su.u.tenantId);
    ws.on('message', d => onMessage(c, d.toString()));
    ws.on('pong', () => { c.alive = true; });
    ws.on('close', () => {
      clients.delete(c); c.u.lastSeen = Date.now(); saveMain(); presence(c.u.tenantId);
      if (c.u.role === 'courier' && !isOnline(c.u.id)) { /* oxirgi joylashuv saqlanib qoladi */ }
    });
  });
  // tirikligini tekshirish + to'lov bloki
  setInterval(() => {
    for (const c of clients) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false; c.ws.ping();
      // sessiya hali bormi, akkaunt bloklanmadimi
      const fresh = db.users.find(u => u.id === c.u.id);
      if (!fresh || !db.sessions.some(s => s.token === c.s.token)) { send(c, { t: 'auth', error: 'Sessiya yopildi' }); c.ws.close(4000); continue; }
      c.u = fresh; c.actor = actorOf(fresh);
      const err = accessError(fresh);
      if (err) { send(c, { t: 'blocked', reason: err }); c.ws.close(4001, 'blocked'); }
    }
  }, 30_000);
  return wss;
}

export const lastLocs = () => locs;
export const clientCount = () => clients.size;
