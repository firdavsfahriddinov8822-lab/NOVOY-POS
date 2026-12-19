// NOVOY POS — Vercel (bulut) serveri. Noutbuk shart emas: hammasi Vercel funksiyasi + Upstash Redis.
// Real vaqt: ilova /api/sync ga har bir necha soniyada murojaat qiladi (yozuvlar, chat, GPS, qo'ng'iroq signallari bitta so'rovda).
import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { pipe, cmd, getJson, withLock, redisReady } from './redis.ts';
import { cleanEvent, orderLimit } from '../shared/guard.ts';
import { authorize, validate, viewFor, sanitize, canReverse, normalize, available, BizError, emptyState, apply, reduce, totalDebt, myShops, type Actor } from '../shared/reducer.ts';
import { billing, payExtend, DAY } from '../shared/billing.ts';
import { TARIFFS, type BizEvent, type BizState, type ChatMsg, type PublicUser, type Role, type Tariff, type Tenant, type AppRelease } from '../shared/types.ts';
import pkg from '../package.json' with { type: 'json' };

export const VERSION: string = pkg.version;
const ONLINE_MS = 45_000;
const SESSION_TTL = 90 * 86400;
const MAX_TAIL = 5000;

interface UserRec { id: string; phone: string; login?: string; name: string; role: Role; tenantId: string | null; pass: string; active: boolean; avatar?: string; shopId?: string; shopIds?: string[]; createdAt: number }
interface Session { token: string; userId: string; at: number; impersonatedBy?: string; tid?: string | null; role?: Role }
interface Main { users: UserRec[]; tenants: Tenant[]; releases: AppRelease[]; backups: Record<string, { at: number; size: number; parts: number }>; usersVer: number; rootEnv?: string }

class HttpError extends Error { code: number; constructor(code: number, msg: string) { super(msg); this.code = code; } }
const bad = (m: string) => new HttpError(400, m);

// ---------------- yordamchilar ----------------
const rid = (n = 16) => { const a = 'abcdefghijkmnopqrstuvwxyz23456789'; let s = ''; for (const x of randomBytes(n)) s += a[x % a.length]; return s; };
const hashPass = (p: string) => { const salt = randomBytes(16); return 'scrypt$' + salt.toString('hex') + '$' + scryptSync(p, salt, 32).toString('hex'); };
const checkPass = (p: string, h: string) => { const [, s, k] = h.split('$'); if (!s || !k) return false; return timingSafeEqual(scryptSync(p, Buffer.from(s, 'hex'), 32), Buffer.from(k, 'hex')); };
export const normPhone = (raw: string) => { const d = String(raw ?? '').replace(/\D/g, ''); return d.length === 9 ? '998' + d : d; };
const validPhone = (p: string) => /^998\d{9}$/.test(p);
const pub = (u: UserRec): PublicUser & { lastSeen?: number } => ({ id: u.id, phone: u.phone, name: u.name, role: u.role, tenantId: u.tenantId, active: u.active, avatar: u.avatar?.startsWith('/') ? ORIGIN + u.avatar : u.avatar, shopId: u.shopId, shopIds: u.role === 'market' ? myShops(u) : undefined, createdAt: u.createdAt });
const actorOf = (u: UserRec): Actor => ({ id: u.id, role: u.role, shopId: u.shopId, shopIds: u.shopIds });
const newCode = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (const x of randomBytes(6)) c += a[x % a.length]; return c; };
const json = (code: number, body: unknown) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS } });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' };

// ---------------- asosiy hujjat (akkauntlar, novvoyxonalar) ----------------
async function loadMain(): Promise<Main> {
  const m = (await getJson<Main>('main')) ?? { users: [], tenants: [], releases: [], backups: {}, usersVer: 1 };
  m.backups ??= {}; m.releases ??= []; m.usersVer ??= 1;
  if (m.tenants.some(t => !t.joinCode)) { await withLock('main', async () => { const f = (await getJson<Main>('main')) ?? m; for (const t of f.tenants) t.joinCode ??= newCode(); await cmd('SET', 'main', JSON.stringify(f)); m.tenants = f.tenants; }); }
  // Mega root Vercel muhit o'zgaruvchilaridan: MEGAROOT_LOGIN, MEGAROOT_PASSWORD, MEGAROOT_PHONE (ixtiyoriy)
  const L = (process.env.MEGAROOT_LOGIN ?? '').trim().toLowerCase(), P = process.env.MEGAROOT_PASSWORD ?? '';
  let rootChanged = '';
  if (L && P) {
    const sig = createHash('sha256').update(L + '\n' + P + '\n' + (process.env.MEGAROOT_PHONE ?? '')).digest('hex');
    if (m.rootEnv !== sig) {
      await withLock('main', async () => {
        const fresh = (await getJson<Main>('main')) ?? m;
        fresh.backups ??= {}; fresh.releases ??= []; fresh.usersVer ??= 1;
        let r = fresh.users.find(u => u.role === 'root');
        if (!r) { r = { id: 'u_root', phone: '', name: 'Mega root', role: 'root', tenantId: null, pass: '', active: true, createdAt: Date.now() }; fresh.users.push(r); }
        r.login = L; r.pass = hashPass(P); r.active = true;
        if (process.env.MEGAROOT_PHONE) r.phone = normPhone(process.env.MEGAROOT_PHONE);
        fresh.rootEnv = sig;
        await cmd('SET', 'main', JSON.stringify(fresh));
        Object.assign(m, fresh); rootChanged = r.id;
      });
    }
  }
  if (rootChanged) await dropSessions(rootChanged); // parol almashsa eski kirishlar yopiladi
  if (m.users.some(u => u.avatar?.startsWith('data:'))) await withLock('main', async () => { // eski rasmlar alohida kalitga
    const f = (await getJson<Main>('main')) ?? m;
    for (const u of f.users) if (u.avatar?.startsWith('data:')) u.avatar = await putAvatar(u.avatar);
    await cmd('SET', 'main', JSON.stringify(f)); m.users = f.users;
  });
  return m;
}
const AV = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/;
/** Rasm "main" hujjatida emas, o'z kalitida turadi; foydalanuvchida faqat manzil qoladi */
async function putAvatar(v: unknown, old?: string): Promise<string | undefined> {
  if (old?.startsWith('/api/avatar/')) { if (v === old || (typeof v === 'string' && v.endsWith(old))) return old; await cmd('DEL', 'av:' + old.slice(12)); }
  if (!v) return undefined;
  if (typeof v !== 'string' || v.length > 300_000 || !AV.test(v)) return undefined;
  const k = rid(20); await cmd('SET', 'av:' + k, v); return '/api/avatar/' + k;
}
async function saveMain(fn: (m: Main) => void | Promise<void>): Promise<Main> {
  return withLock('main', async () => {
    const m = await loadMain();
    await fn(m);
    await pipe([['SET', 'main', JSON.stringify(m)], ['INCR', 'mver']]);
    return m;
  });
}
let ORIGIN = ''; // rasm manzili uchun
let REQ: Request | null = null; // joriy so'rov (log uchun)
export function clientInfo(req: Request | null) {
  const h = (k: string) => req?.headers.get(k) ?? '';
  const ip = h('x-real-ip') || h('x-forwarded-for').split(',')[0].trim() || h('cf-connecting-ip') || '?';
  const city = [decodeURIComponent(h('x-vercel-ip-city') || ''), h('x-vercel-ip-country')].filter(Boolean).join(', ');
  const ua = h('user-agent');
  const dev = /Android/i.test(ua) ? 'Android' + (ua.match(/Android [\d.]+/)?.[0].replace('Android', '') ?? '') + (/wv\)/.test(ua) ? ' (ilova)' : ' (brauzer)') : /iPhone|iPad/.test(ua) ? 'iPhone' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ua.slice(0, 40);
  return { ip, city, dev };
}
const audit = (by: string, action: string, detail?: string, tenantId?: string) => pipe([['LPUSH', 'audit', JSON.stringify({ ts: Date.now(), by, action, detail, tenantId, ...clientInfo(REQ) })], ['LTRIM', 'audit', 0, 4999]]);

// ---------------- sessiyalar ----------------
async function newSession(userId: string, impersonatedBy?: string, tid?: string | null, role?: Role): Promise<Session> {
  const s: Session = { token: randomBytes(24).toString('base64url'), userId, at: Date.now(), impersonatedBy, tid: tid ?? null, role };
  await pipe([['SET', 'sess:' + s.token, JSON.stringify(s), 'EX', SESSION_TTL], ['SADD', 'usess:' + userId, s.token]]);
  return s;
}
async function dropSessions(userId: string, except?: string) {
  const toks = ((await cmd('SMEMBERS', 'usess:' + userId)) as string[]) ?? [];
  const del = toks.filter(t => t !== except);
  if (del.length) await pipe([...del.map(t => ['DEL', 'sess:' + t]), ...del.map(t => ['SREM', 'usess:' + userId, t])]);
}
function accessError(m: Main, u: UserRec): string | null {
  if (!u.active) return 'Akkaunt o‘chirilgan. Administratorga murojaat qiling.';
  if (u.role === 'root') return null;
  const t = m.tenants.find(x => x.id === u.tenantId);
  if (!t) return 'Novvoyxona topilmadi';
  const b = billing(t);
  if (b.state === 'blocked') return b.reason === 'manual' ? 'Novvoyxona bloklangan. NOVOY bilan bog‘laning.' : 'Obuna to‘lanmagan — novvoyxona bloklangan. To‘lovdan so‘ng avtomatik ochiladi.';
  return null;
}
async function auth(req: Request, m: Main) {
  const h = req.headers.get('authorization') ?? '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  const s = tok ? await getJson<Session>('sess:' + tok) : null;
  const u = s ? m.users.find(x => x.id === s.userId) : null;
  if (!s || !u || !u.active) throw new HttpError(401, 'Sessiya tugadi. Qayta kiring.');
  const err = accessError(m, u); if (err) throw new HttpError(403, err);
  return { s, u };
}
const need = (u: UserRec, ...r: Role[]) => { if (!r.includes(u.role)) throw new HttpError(403, 'Ruxsat yo‘q'); };
function loginPayload(m: Main, u: UserRec, token: string, impersonated = false) {
  const t = m.tenants.find(x => x.id === u.tenantId);
  return { token, user: pub(u), tenant: t ? { id: t.id, name: t.name, tariff: t.tariff } : null, billing: t ? billing(t) : null, impersonated };
}
const findByLogin = (m: Main, id: string) => { const raw = String(id ?? '').trim().toLowerCase(); const p = normPhone(raw); return m.users.find(u => (validPhone(p) && u.phone === p) || (u.login && u.login === raw)); };
const canManage = (a: UserRec, t: UserRec) => a.role === 'root' ? t.role !== 'root' || t.id === a.id : a.role === 'admin' && t.tenantId === a.tenantId && (t.role !== 'admin' || t.id === a.id);

// ---------------- chat va aloqa qoidalari ----------------
function canDm(x: UserRec, y: UserRec) {
  if (x.id === y.id || !x.tenantId || x.tenantId !== y.tenantId || !y.active) return false;
  const r = [x.role, y.role]; if (r.includes('admin')) return true;
  const staff = (q: string) => q === 'worker' || q === 'courier';
  return (staff(x.role) && staff(y.role)) || (r.includes('market') && r.includes('courier'));
}
function chatMembers(m: Main, chat: string): string[] {
  const [k, a, b] = chat.split(':');
  if (k === 'team') return m.users.filter(u => u.tenantId === a && u.active && ['admin', 'worker', 'courier'].includes(u.role)).map(u => u.id);
  if (k === 'support') return [...m.users.filter(u => u.tenantId === a && u.role === 'admin').map(u => u.id), ...m.users.filter(u => u.role === 'root').map(u => u.id)];
  if (k === 'dm') return [a, b];
  return [];
}
function canUseChat(m: Main, u: UserRec, chat: string) {
  const [k, a, b] = chat.split(':');
  if (k === 'team') return u.tenantId === a && ['admin', 'worker', 'courier'].includes(u.role);
  if (k === 'support') return u.role === 'root' || (u.tenantId === a && u.role === 'admin');
  if (k === 'dm') { if (!(u.id === a || u.id === b) || a >= b) return false; const x = m.users.find(z => z.id === a), y = m.users.find(z => z.id === b); return !!x && !!y && canDm(x, y); }
  return false;
}
const chatTenant = (m: Main, chat: string) => { const [k, a] = chat.split(':'); return k === 'team' || k === 'support' ? a : m.users.find(u => u.id === a)?.tenantId ?? null; };

// ---------------- novvoyxona jurnali (Redis) ----------------
// t:<id>:base {s,seq}  ·  t:<id>:state {s,seq}  ·  t:<id>:ev (zset, ball = seq)  ·  t:<id>:ids (hash id→seq)
async function loadState(tid: string): Promise<{ s: BizState; seq: number; baseSeq: number }> {
  const [st, bs] = await pipe([['GET', `t:${tid}:state`], ['GET', `t:${tid}:base`]]);
  const base = bs ? JSON.parse(bs as string) as { s: BizState; seq: number } : { s: emptyState(), seq: 0 };
  let cur = st ? JSON.parse(st as string) as { s: BizState; seq: number } : { s: base.s, seq: base.seq };
  normalize(base.s); normalize(cur.s);
  // yozilmay qolgan hodisalar bo'lsa — yetkazib olish
  const extra = ((await cmd('ZRANGEBYSCORE', `t:${tid}:ev`, `(${cur.seq}`, '+inf')) as string[]).map(x => JSON.parse(x) as BizEvent);
  if (extra.length) { if (extra.some(e => e.type === 'reverse')) { const all = ((await cmd('ZRANGEBYSCORE', `t:${tid}:ev`, `(${base.seq}`, '+inf')) as string[]).map(x => JSON.parse(x)); cur = { s: reduce(all, base.s), seq: all.at(-1)?.seq ?? base.seq }; } else { for (const e of extra) apply(cur.s, e); cur.seq = extra.at(-1)!.seq!; } }
  return { s: cur.s, seq: cur.seq, baseSeq: base.seq };
}
const trimLedger = (s: BizState) => { for (const k of Object.keys(s.shopLedger)) if (s.shopLedger[k].length > 400) s.shopLedger[k] = s.shopLedger[k].slice(-400); };

async function writeEvents(m: Main, u: UserRec, sess: Session | null, list: BizEvent[], system = false): Promise<unknown[]> {
  const out: unknown[] = [];
  const tid = u.tenantId; if (!tid || !list.length) return out;
  await withLock('t:' + tid, async () => {
    const cur = await loadState(tid);
    const known = (await pipe(list.map(e => ['HGET', `t:${tid}:ids`, String(e?.id)]))) as (string | null)[];
    const writes: (string | number)[][] = [];
    let needFull = false; const batch = new Map<string, BizEvent>();
    for (let i = 0; i < list.length; i++) {
      const raw = list[i];
      if (known[i] || batch.has(String(raw?.id))) continue; // allaqachon bor — sync qaytaradi
      let e: BizEvent;
      try { e = cleanEvent({ ...raw, by: u.id }); } catch (x) { out.push({ t: 'reject', id: raw?.id, error: (x as Error).message }); continue; }
      const now = Date.now(); if (e.ts > now + 5 * 60_000) e.ts = now;
      const err = system ? null : authorize(actorOf(u), e, cur.s) ?? (u.role === 'market' ? orderLimit(e, cur.s, now) : null); if (err) { out.push({ t: 'reject', id: e.id, error: err }); continue; }
      if (e.type === 'reverse') {
        const ts = (await cmd('HGET', `t:${tid}:ids`, e.eventId)) as string | null;
        const same = batch.get(e.eventId);
        const target = same ?? (ts ? ((await cmd('ZRANGEBYSCORE', `t:${tid}:ev`, ts, ts)) as string[]).map(x => JSON.parse(x) as BizEvent)[0] : null);
        if (!target || target.type === 'reverse') { out.push({ t: 'reject', id: e.id, error: 'Bu yozuvni bekor qilib bo‘lmaydi' }); continue; }
        const no = canReverse(actorOf(u), e, target, now, !!same); if (no) { out.push({ t: 'reject', id: e.id, error: no }); continue; }
      }
      try { validate(cur.s, e); } catch (x) {
        const offline = now - e.ts > 60_000;
        const factual = !['shop.locate', 'move.answer', 'move.ack', 'order.create', 'order.assign', 'order.cancel', 'reverse', 'bread.upsert', 'material.upsert', 'shop.upsert'].includes(e.type);
        if (!(x instanceof BizError) || !(offline && factual)) { out.push({ t: 'reject', id: e.id, error: (x as Error).message }); continue; }
        e.late = (x as Error).message;
      }
      if (!e.late && now - e.ts > 72 * 3600_000) e.late = '72 soatdan keyin yuborilgan';
      e.seq = ++cur.seq; batch.set(e.id, e);
            if (e.type === 'reverse') needFull = true; else apply(cur.s, e);
      writes.push(['ZADD', `t:${tid}:ev`, e.seq, JSON.stringify(e)], ['HSET', `t:${tid}:ids`, e.id, e.seq]);
    }
    if (!writes.length) return;
    await pipe(writes);
    if (needFull) { const all = ((await cmd('ZRANGEBYSCORE', `t:${tid}:ev`, '-inf', '+inf')) as string[]).map(x => JSON.parse(x)); const base = (await getJson<{ s: BizState; seq: number }>(`t:${tid}:base`)) ?? { s: emptyState(), seq: 0 }; cur.s = reduce(all.filter((x: BizEvent) => x.seq! > base.seq), base.s); }
    trimLedger(cur.s);
    await pipe([['SET', `t:${tid}:state`, JSON.stringify({ s: cur.s, seq: cur.seq })], ['INCR', `ver:${tid}`]]);
    // siqish: juda ko'p hodisa bo'lsa eskilarini base'ga yig'ish
    if (cur.seq - cur.baseSeq > MAX_TAIL) {
      const old = ((await cmd('ZRANGEBYSCORE', `t:${tid}:ev`, `(${cur.baseSeq}`, cur.baseSeq + 2000)) as string[]).map(x => JSON.parse(x) as BizEvent);
      const base = (await getJson<{ s: BizState; seq: number }>(`t:${tid}:base`)) ?? { s: emptyState(), seq: 0 };
      const nb = { s: reduce(old, base.s), seq: old.at(-1)!.seq! }; trimLedger(nb.s);
      await pipe([['SET', `t:${tid}:base`, JSON.stringify(nb)], ['ZREMRANGEBYSCORE', `t:${tid}:ev`, '-inf', nb.seq], ...old.map(e => ['HDEL', `t:${tid}:ids`, e.id])]);
    }
  });
  return out;
}

/** Akkaunt yopilsa, u bergan ochiq zakazlar bekor bo'ladi — non bo'shaydi */
async function cancelOrders(m: Main, u: UserRec) {
  if (u.role !== 'market' || !u.tenantId) return;
  const { s } = await loadState(u.tenantId);
  const list = Object.values(s.orders).filter(o => o.by === u.id && (o.status === 'new' || o.status === 'assigned'))
    .map(o => ({ type: 'order.cancel', orderId: o.id, reason: 'Akkaunt yopildi', id: 'ban_' + rid(12), ts: Date.now(), by: u.id }) as BizEvent);
  if (list.length) await writeEvents(m, u, null, list, true);
}

// ---------------- /api/sync ----------------
interface SyncBody { app?: string; since?: number; chatSince?: number; locSince?: number; relAt?: number; usersVer?: number; events?: BizEvent[]; chats?: ChatMsg[]; signals?: any[] }
interface Vers { v?: number; lv?: number; mv?: number; sv?: number }
/** Arzon tekshiruv: hech narsa o'zgarmagan bo'lsa 3 ta Redis buyrug'i bilan javob (Upstash/Vercel limitlarini tejash) */
export async function quickSync(req: Request): Promise<Response | null> {
  const h = req.headers.get('authorization') ?? '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!tok) return null;
  const b = (await req.clone().json().catch(() => ({}))) as SyncBody & { vers?: Vers; alive?: boolean; full?: boolean };
  if (b.full || b.events?.length || b.chats?.length || b.signals?.length || !b.vers) return null;
  const sess = await cmd('GET', 'sess:' + tok);
  if (!sess) return null;
  const s = JSON.parse(sess as string) as Session;
  if (s.tid === undefined) return null;
  const tid = s.tid ?? '__';
  const [vals, blen] = await pipe([['MGET', 'mver', 'ver:support', `ver:${tid}`, `lver:${tid}`], ['LLEN', 'box:' + s.userId], ...(b.alive ? [['HSET', 'seen', s.userId, Date.now()]] : [])]);
  const [mv, sv, v, lv] = (vals as (string | null)[]).map(x => Number(x) || 0);
  const vers = { mv, sv, v, lv };
  const k = b.vers;
  const seesLocs = s.role === 'admin' || s.role === 'worker' || s.role === 'market';
  if ((blen as number) > 0 || mv !== k.mv || v !== k.v || (seesLocs && lv !== k.lv) || (!s.tid && sv !== k.sv)) return null;
  return json(200, { msgs: [], vers, quiet: true });
}
async function readVers(tid: string | null): Promise<Vers> {
  const [mv, sv, v, lv] = ((await cmd('MGET', 'mver', 'ver:support', `ver:${tid ?? '__'}`, `lver:${tid ?? '__'}`)) as (string | null)[]).map(x => Number(x) || 0);
  return { mv, sv, v, lv };
}
async function sync(req: Request, m: Main) {
  const h = req.headers.get('authorization') ?? '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  const s = tok ? await getJson<Session>('sess:' + tok) : null;
  const u = s ? m.users.find(x => x.id === s.userId) : null;
  if (!s || !u || !u.active) return json(200, { msgs: [{ t: 'auth', error: 'Sessiya tugadi. Qayta kiring.' }] });
  const err = accessError(m, u);
  if (err) return json(200, { msgs: [{ t: 'blocked', reason: err }] });
  const b = (await req.json().catch(() => ({}))) as SyncBody;
  const msgs: unknown[] = [];
  const now = Date.now();
  const t = m.tenants.find(x => x.id === u.tenantId);
  const tid = u.tenantId;

  // 1) kiruvchi: yozuvlar
  if (b.events?.length && tid) msgs.push(...(await writeEvents(m, u, s, b.events.slice(0, 200))));
  // 2) chat
  for (const c of (b.chats ?? []).slice(0, 30)) {
    if (!c || typeof c.chat !== 'string' || !canUseChat(m, u, c.chat)) { msgs.push({ t: 'chatReject', id: c?.id, error: 'Bu chatga yozib bo‘lmaydi' }); continue; }
    const ctid = chatTenant(m, c.chat); if (!ctid) continue;
    if (await cmd('HGET', `t:${ctid}:chatids`, String(c.id))) continue;
    if ((c.image?.length ?? 0) + (c.audio?.length ?? 0) > 900_000) { msgs.push({ t: 'chatReject', id: c.id, error: 'Fayl juda katta' }); continue; }
    const seq = (await cmd('INCR', `t:${ctid}:chatseq`)) as number;
    const msg: ChatMsg = { id: String(c.id || rid()), chat: c.chat, from: u.id, ts: now, text: typeof c.text === 'string' ? c.text.slice(0, 4000) : undefined, image: /^data:image\//.test(String(c.image)) ? String(c.image) : undefined, audio: /^data:audio\//.test(String(c.audio)) ? String(c.audio) : undefined, audioSec: c.audioSec, seq };
    const w: (string | number)[][] = [['ZADD', `t:${ctid}:chat`, seq, JSON.stringify(msg)], ['HSET', `t:${ctid}:chatids`, msg.id, seq], ['ZREMRANGEBYRANK', `t:${ctid}:chat`, 0, -3001]];
    w.push(['INCR', `ver:${ctid}`]);
    if (c.chat.startsWith('support:')) w.push(['ZADD', 'support', now, JSON.stringify(msg)], ['ZREMRANGEBYRANK', 'support', 0, -3001], ['INCR', 'ver:support']);
    await pipe(w);
  }
  // 3) signallar: GPS, qo'ng'iroq, fon so'rovi
  const seenAll = (await cmd('HGETALL', 'seen')) as string[] | null;
  const seen: Record<string, number> = {}; for (let i = 0; seenAll && i < seenAll.length; i += 2) seen[seenAll[i]] = Number(seenAll[i + 1]);
  const isOn = (id: string) => now - (seen[id] ?? 0) < ONLINE_MS;
  const outW: (string | number)[][] = [];
  const toBox = (id: string, msg: unknown) => outW.push(['RPUSH', 'box:' + id, JSON.stringify(msg)], ['EXPIRE', 'box:' + id, 120]);
  for (const g of (b.signals ?? []).slice(0, 100)) {
    if (g?.t === 'loc' && u.role === 'courier' && tid && Number.isFinite(+g.lat) && Number.isFinite(+g.lng)) outW.push(['HSET', `t:${tid}:locs`, u.id, JSON.stringify({ lat: +g.lat, lng: +g.lng, acc: +g.acc || undefined, speed: +g.speed || undefined, ts: now })], ['INCR', `lver:${tid}`]);
    else if (g?.t === 'call') {
      const target = m.users.find(x => x.id === g.to);
      if (!target || !canDm(u, target)) msgs.push({ t: 'call', from: g.to, data: { type: 'unavailable', reason: 'Ruxsat yo‘q' } });
      else if (!isOn(target.id) && g.data?.type === 'offer') msgs.push({ t: 'call', from: g.to, data: { type: 'unavailable', reason: 'Tarmoqda emas' } });
      else toBox(target.id, { t: 'call', from: u.id, data: g.data });
    } else if (g?.t === 'rpc') {
      const target = m.users.find(x => x.id === g.to);
      if (!target || !(u.role === 'root' || (u.role === 'admin' && target.tenantId === u.tenantId))) msgs.push({ t: 'rpcResult', id: g.id, error: 'Ruxsat yo‘q' });
      else if (!isOn(target.id)) msgs.push({ t: 'rpcResult', id: g.id, error: 'Qurilma oflayn' });
      else { toBox(target.id, { t: 'rpc', id: g.id, from: u.id, method: g.method, params: g.params }); outW.push(['SET', 'rpc:' + g.id, u.id, 'EX', 60]); }
    } else if (g?.t === 'rpcResult') {
      const to = (await cmd('GET', 'rpc:' + g.id)) as string | null;
      if (to) toBox(to, { t: 'rpcResult', id: g.id, result: g.result, error: g.error });
    }
  }
  if (typeof b.app === 'string' && /^[\d.]{1,12}$/.test(b.app)) outW.push(['HSET', 'appv', u.id, b.app]);
  outW.push(['HSET', 'seen', u.id, now], ['LRANGE', 'box:' + u.id, 0, -1], ['DEL', 'box:' + u.id]);
  const res = await pipe(outW);
  for (const x of (res[res.length - 2] as string[]) ?? []) msgs.push(JSON.parse(x));
  seen[u.id] = now;

  // 4) chiquvchi: yozuvlar, chat, holat
  if (u.role === 'root') {
    const sup = ((await cmd('ZRANGEBYSCORE', 'support', `(${b.chatSince ?? 0}`, '+inf')) as string[]).map(x => JSON.parse(x) as ChatMsg);
    if (sup.length) msgs.push({ t: 'chat', msgs: sup, tsCursor: true });
  } else if (tid) {
    const a = actorOf(u);
    const cur = await loadState(tid);
    const since = Number(b.since) || 0;
    if (since < cur.baseSeq || since > cur.seq) {
      const base = (await getJson<{ s: BizState; seq: number }>(`t:${tid}:base`)) ?? { s: emptyState(), seq: 0 };
      const tail = ((await cmd('ZRANGEBYSCORE', `t:${tid}:ev`, `(${base.seq}`, '+inf')) as string[]).map(x => JSON.parse(x) as BizEvent);
      msgs.push({ t: 'snapshot', base: sanitize(base.s, a), baseSeq: base.seq, events: tail.map(e => viewFor(a, e, cur.s)).filter(Boolean) });
    } else if (since < cur.seq) {
      const ev = ((await cmd('ZRANGEBYSCORE', `t:${tid}:ev`, `(${since}`, '+inf')) as string[]).map(x => JSON.parse(x) as BizEvent);
      msgs.push({ t: 'events', events: ev.map(e => viewFor(a, e, cur.s)).filter(Boolean), upTo: cur.seq });
    }
    const ch = ((await cmd('ZRANGEBYSCORE', `t:${tid}:chat`, `(${Number(b.chatSince) || 0}`, '+inf')) as string[]).map(x => JSON.parse(x) as ChatMsg);
    const mine = ch.filter(x => chatMembers(m, x.chat).includes(u.id));
    if (mine.length) msgs.push({ t: 'chat', msgs: mine });
    if (ch.length) msgs.push({ t: 'chatCursor', seq: ch.at(-1)!.seq });
    if (u.role === 'market') { const avail: Record<string, number> = {}; for (const id of Object.keys(cur.s.breads)) avail[id] = available(cur.s, id); msgs.push({ t: 'avail', avail }); }
    // joylashuvlar
    const locs = (await cmd('HGETALL', `t:${tid}:locs`)) as string[] | null;
    for (let i = 0; locs && i < locs.length; i += 2) {
      const cid = locs[i], p = JSON.parse(locs[i + 1]);
      if (p.ts <= (Number(b.locSince) || 0)) continue;
      const okView = u.role === 'admin' || u.role === 'worker' || (u.role === 'market' && Object.values(cur.s.orders).some(o => myShops(u).includes(o.shopId) && o.courierId === cid && (o.status === 'new' || o.status === 'assigned')));
      if (okView) msgs.push({ t: 'loc', userId: cid, ...p });
    }
  }
  const online = m.users.filter(x => (u.role === 'root' || x.tenantId === tid) && isOn(x.id)).map(x => x.id);
  msgs.push({ t: 'presence', online });
  if (t) msgs.push({ t: 'billing', billing: billing(t) });
  const rel = m.releases.at(-1); if (rel && rel.at !== b.relAt) msgs.push({ t: 'release', release: rel });
  if (b.usersVer !== m.usersVer) msgs.push({ t: 'users', usersVer: m.usersVer });
  return json(200, { msgs, vers: await readVers(tid), serverTime: now, user: pub(u), tenant: t ? { id: t.id, name: t.name, tariff: t.tariff } : null, impersonated: !!s.impersonatedBy });
}

// ---------------- marshrutlar ----------------
const LOGIN_WINDOW = 900;
/** Hisoblagich: muddat faqat birinchi urinishda qo'yiladi */
const hit = async (key: string, sec: number) => (await pipe([['SET', key, 0, 'EX', sec, 'NX'], ['INCR', key]]))[1] as number;
const loginKey = (req: Request, phone: string) => 'lt:' + (req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0] || '?').trim() + '|' + String(phone).trim().toLowerCase();

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  REQ = req;
  const url = new URL(req.url); ORIGIN = url.origin;
  const p = url.pathname.replace(/\/+$/, '') || '/'; const M = req.method;
  try {
    if (p === '/api/health') return json(200, { ok: true, app: 'novoy', mode: 'cloud', version: VERSION, time: Date.now(), storage: redisReady() ? 'redis' : 'none' });
    if (!redisReady()) return json(503, { error: 'Vercel’da Upstash Redis ulanmagan (Storage → Upstash Redis → Connect)' });
    if (p === '/api/sync' && M === 'POST') { const q = await quickSync(req); if (q) return q; }
    const av = p.match(/^\/api\/avatar\/([a-z0-9]{10,40})$/);
    if (av) {
      const d = String((await cmd('GET', 'av:' + av[1])) ?? '').match(AV); if (!d) throw new HttpError(404, 'Topilmadi');
      return new Response(Buffer.from(d[2], 'base64'), { headers: { 'content-type': 'image/' + d[1], 'x-content-type-options': 'nosniff', ...CORS, 'cache-control': 'public, max-age=31536000, immutable' } });
    }
    const m = await loadMain();
    let x: RegExpMatchArray | null;
    if (p === '/api/releases/latest') return json(200, m.releases.at(-1) ?? null);
    if (p === '/api/setup' && M === 'GET') return json(200, { needsSetup: !m.users.some(y => y.role === 'root') });
    if (p === '/api/setup' && M === 'POST') {
      // Birinchi ishga tushirish: Mega root hali yo'q bo'lsa — bir marta yaratiladi
      const b = await req.json().catch(() => ({}));
      const login = String(b.login ?? '').trim().toLowerCase(), phone = normPhone(b.phone ?? ''), pw = String(b.password ?? '');
      if (!/^[a-z0-9_.-]{3,30}$/.test(login)) throw bad('Login: kamida 3 ta lotin harf yoki raqam');
      if (phone && !validPhone(phone)) throw bad('Telefon raqamni to‘liq kiriting');
      if (pw.length < 8) throw bad('Parol kamida 8 belgi');
      let root!: UserRec;
      const mm = await saveMain(x => {
        if (x.users.some(y => y.role === 'root')) throw new HttpError(409, 'Mega root allaqachon yaratilgan');
        root = { id: 'u_root', phone, login, name: 'Mega root', role: 'root', tenantId: null, pass: hashPass(pw), active: true, createdAt: Date.now() };
        x.users.push(root); x.usersVer++;
      });
      const ses = await newSession(root.id, undefined, null, 'root');
      await audit(root.id, 'setup', 'Mega root yaratildi');
      return json(200, loginPayload(mm, root, ses.token));
    }
    if ((x = p.match(/^\/api\/app\/([\w.-]+)$/))) {
      const meta = await cmd('HGET', 'files', x[1]);
      if (!meta) throw new HttpError(404, 'Fayl topilmadi');
      const v = JSON.parse(meta as string) as { size: number; parts: number; map: number[] };
      const keys: string[] = []; for (let i = 0; i < v.parts; i++) for (let j = 0; j < v.map[i]; j++) keys.push(`file:${x[1]}:${i}:${j}`);
      let k = 0;
      const stream = new ReadableStream({ async pull(c) { if (k >= keys.length) return c.close(); const d = await cmd('GET', keys[k++]); c.enqueue(new Uint8Array(Buffer.from(String(d ?? ''), 'base64'))); } });
      return new Response(stream, { headers: { 'content-type': x[1].endsWith('.apk') ? 'application/vnd.android.package-archive' : 'application/zip', 'content-length': String(v.size), 'content-disposition': `attachment; filename="${x[1]}"`, ...CORS } });
    }
    if (p === '/api/sync' && M === 'POST') return await sync(req, m);
    if (p === '/api/login' && M === 'POST') {
      const b = await req.json().catch(() => ({}));
      const u = findByLogin(m, b.phone);
      const key = loginKey(req, u?.id ?? normPhone(b.phone).slice(0, 40));
      const tries = await hit(key, LOGIN_WINDOW); // avval sanaladi, keyin parol tekshiriladi
      if (tries > 5) { const ttl = Number(await cmd('TTL', key)); throw new HttpError(429, `Ko‘p urinish. ${Math.max(ttl, 1)} soniyadan so‘ng qayta urinib ko‘ring.`); }
      if (!u || !checkPass(String(b.password ?? ''), u.pass)) {
        const n = tries;
        await audit(u?.id ?? '-', 'login.fail', `${String(b.phone).slice(0, 40)}${u ? '' : ' (topilmadi)'}`, u?.tenantId ?? undefined);
        const left = 5 - n;
        throw new HttpError(401, (u ? 'Parol noto‘g‘ri' : 'Bunday telefon raqam yoki login topilmadi') + (left > 0 ? ` (yana ${left} ta urinish)` : ''));
      }
      await cmd('DEL', key);
      const err = accessError(m, u); if (err) throw new HttpError(403, err);
      const s = await newSession(u.id, undefined, u.tenantId, u.role); await audit(u.id, 'login', u.role, u.tenantId ?? undefined);
      return json(200, loginPayload(m, u, s.token));
    }

    if (p === '/api/register-shop' && M === 'POST') {
      const b = await req.json().catch(() => ({}));
      const ipKey = 'rs:' + clientInfo(req).ip;
      const n = await hit(ipKey, 3600);
      if (n > 10) throw new HttpError(429, 'Juda ko‘p urinish. Birozdan so‘ng qayta urinib ko‘ring.');
      const code = String(b.code ?? '').trim().toUpperCase();
      const t = m.tenants.find(y => (y.joinCode ?? '').toUpperCase() === code && code);
      if (!t) throw bad('Novvoyxona kodi noto‘g‘ri. Kodni novvoyxonadan (admin) so‘rang.');
      if (billing(t).state === 'blocked') throw bad('Bu novvoyxona hozir bloklangan');
      const phone = normPhone(b.phone);
      if (!validPhone(phone)) throw bad('Telefon raqamni to‘liq kiriting');
      if (!String(b.name ?? '').trim()) throw bad('Do‘kon nomini kiriting');
      if (String(b.password ?? '').length < 6) throw bad('Parol kamida 6 belgi');
      const shopId = 'shop_' + rid(10); let nu!: UserRec;
      const mm = await saveMain(x => {
        if (x.users.some(y => y.phone === phone)) throw bad('Bu raqam allaqachon ro‘yxatdan o‘tgan — “Kirish” orqali kiring');
        nu = { id: 'u_' + rid(12), phone, name: String(b.name).trim().slice(0, 60), role: 'market', tenantId: t.id, pass: hashPass(String(b.password)), active: true, shopId, shopIds: [shopId], createdAt: Date.now() };
        x.users.push(nu); x.usersVer++;
      });
      const lat = Number(b.lat), lng = Number(b.lng);
      await writeEvents(mm, nu, null, [{ type: 'shop.upsert', shopId, name: nu.name, phone, address: String(b.address ?? '').slice(0, 120) || undefined, lat: Number.isFinite(lat) ? lat : undefined, lng: Number.isFinite(lng) ? lng : undefined, id: 'reg_' + rid(10), ts: Date.now(), by: nu.id } as BizEvent], true);
      const sess = await newSession(nu.id, undefined, t.id, 'market');
      await audit(nu.id, 'shop.register', `${nu.name} ${phone}`, t.id);
      return json(200, loginPayload(mm, nu, sess.token));
    }

    const { u, s } = await auth(req, m);
    if (p === '/api/tenant' && M === 'GET') { need(u, 'admin'); const t = m.tenants.find(y => y.id === u.tenantId)!; return json(200, { joinCode: t.joinCode ?? '' }); }
    if (p === '/api/tenant' && M === 'PATCH') {
      need(u, 'admin');
      const b = await req.json();
      const code = String(b.joinCode ?? '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
      if (code.length < 4) throw bad('Kod kamida 4 belgi (harf/raqam)');
      await saveMain(mm => { if (mm.tenants.some(t => t.id !== u.tenantId && (t.joinCode ?? '').toUpperCase() === code)) throw bad('Bu kod band, boshqasini yozing'); mm.tenants.find(t => t.id === u.tenantId)!.joinCode = code; });
      await audit(u.id, 'tenant.code', code, u.tenantId ?? undefined);
      return json(200, { joinCode: code });
    }
    if (p === '/api/my-shops' && M === 'POST') {
      need(u, 'market');
      const b = await req.json();
      if (!String(b.name ?? '').trim()) throw bad('Filial nomini kiriting');
      if (myShops(u).length >= 4) throw bad('Ko‘pi bilan 4 ta filial');
      const shopId = 'shop_' + rid(10);
      const mm = await saveMain(x => { const me = x.users.find(y => y.id === u.id)!; me.shopIds = [...myShops(me), shopId]; x.usersVer++; });
      const me = mm.users.find(y => y.id === u.id)!;
      const lat = Number(b.lat), lng = Number(b.lng);
      await writeEvents(mm, me, s, [{ type: 'shop.upsert', shopId, name: String(b.name).trim().slice(0, 60), phone: u.phone, address: String(b.address ?? '').slice(0, 120) || undefined, lat: Number.isFinite(lat) ? lat : undefined, lng: Number.isFinite(lng) ? lng : undefined, id: 'br_' + rid(10), ts: Date.now(), by: u.id } as BizEvent], true);
      await audit(u.id, 'shop.branch', String(b.name), u.tenantId ?? undefined);
      return json(200, { user: pub(me) });
    }
    if (p === '/api/me' && M === 'GET') return json(200, loginPayload(m, u, s.token, !!s.impersonatedBy));
    if (p === '/api/me' && M === 'PATCH') {
      const b = await req.json();
      const nm = await saveMain(async mm => {
        const me = mm.users.find(y => y.id === u.id)!;
        if (b.name !== undefined) { if (!String(b.name).trim()) throw bad('Ismni kiriting'); me.name = String(b.name).trim().slice(0, 60); }
        if (b.avatar !== undefined) me.avatar = await putAvatar(b.avatar, me.avatar);
        if (b.newPassword) { if (!checkPass(String(b.oldPassword ?? ''), me.pass)) throw bad('Eski parol noto‘g‘ri'); if (String(b.newPassword).length < 6) throw bad('Parol kamida 6 belgi'); me.pass = hashPass(String(b.newPassword)); }
        mm.usersVer++;
      });
      if (b.newPassword) await dropSessions(u.id, s.token);
      return json(200, { user: pub(nm.users.find(y => y.id === u.id)!) });
    }
    if (p === '/api/logout' && M === 'POST') { await audit(u.id, 'logout', s.impersonatedBy ? 'ko‘rish rejimi' : '', u.tenantId ?? undefined); await pipe([['DEL', 'sess:' + s.token], ['SREM', 'usess:' + u.id, s.token]]); return json(200, { ok: true }); }

    if (p === '/api/users' && M === 'GET') {
      const va = ((await cmd('HGETALL', 'appv')) as string[] | null) ?? [], vers: Record<string, string> = {}; for (let i = 0; i < va.length; i += 2) vers[va[i]] = va[i + 1];
      const seenAll = (await cmd('HGETALL', 'seen')) as string[] | null; const seen: Record<string, number> = {};
      for (let i = 0; seenAll && i < seenAll.length; i += 2) seen[seenAll[i]] = Number(seenAll[i + 1]);
      let list: UserRec[];
      if (u.role === 'root') list = m.users.filter(y => y.role === 'admin');
      else if (u.role === 'admin') list = m.users.filter(y => y.tenantId === u.tenantId && y.id !== u.id);
      else list = m.users.filter(y => y.tenantId === u.tenantId && y.id !== u.id && (canDm(u, y) || y.role === 'courier' || y.role === 'admin'));
      const show = u.role === 'admin' || u.role === 'root';
      return json(200, list.map(y => ({ ...pub(y), lastSeen: seen[y.id], app: vers[y.id], phone: show || y.role === 'admin' || y.role === 'courier' ? y.phone : '', avatar: show || y.role === 'admin' ? pub(y).avatar : undefined, online: Date.now() - (seen[y.id] ?? 0) < ONLINE_MS, canChat: u.role === 'root' ? true : canDm(u, y) })));
    }
    if (p === '/api/users' && M === 'POST') {
      need(u, 'admin', 'root');
      const b = await req.json();
      let created!: UserRec;
      await saveMain(mm => {
        const tid = u.role === 'root' ? String(b.tenantId) : u.tenantId!;
        const t = mm.tenants.find(y => y.id === tid); if (!t) throw bad('Novvoyxona topilmadi');
        const role = String(b.role) as Role;
        if (!['worker', 'courier', 'market', ...(u.role === 'root' ? ['admin'] : [])].includes(role)) throw bad('Rol noto‘g‘ri');
        if (role === 'market' && !b.shopId && u.role === 'root') b.shopId = '-';
        const phone = normPhone(b.phone);
        if (!validPhone(phone)) throw bad('Telefon raqamni to‘liq kiriting');
        if (mm.users.some(y => y.phone === phone)) throw bad('Bu raqam allaqachon ro‘yxatdan o‘tgan');
        if (String(b.password ?? '').length < 6) throw bad('Parol kamida 6 belgi');
        if (!String(b.name ?? '').trim()) throw bad('Ismni kiriting');
        if (role === 'market' && !b.shopId) throw bad('Do‘konni tanlang (avval “Do‘konlar” bo‘limida yarating)');
        const limit = TARIFFS[t.tariff]?.users ?? 1000;
        if (u.role !== 'root' && role !== 'market' && mm.users.filter(y => y.tenantId === tid && y.active && y.role !== 'market').length >= limit) throw bad(`Tarif chegarasi: ${limit} ta foydalanuvchi. Tarifni oshiring.`);
        created = { id: 'u_' + rid(12), phone, name: String(b.name).trim(), role, tenantId: tid, pass: hashPass(String(b.password)), active: true, shopId: role === 'market' ? String(b.shopId) : undefined, shopIds: role === 'market' ? [String(b.shopId)] : undefined, createdAt: Date.now() };
        mm.users.push(created); mm.usersVer++;
      });
      await audit(u.id, 'user.create', `${created.role} ${created.phone}`, created.tenantId ?? undefined);
      return json(200, { user: pub(created) });
    }
    if ((x = p.match(/^\/api\/users\/([\w-]+)$/)) && M === 'PATCH') {
      const b = await req.json(); let target!: UserRec; let kick = false;
      await saveMain(async mm => {
        target = mm.users.find(y => y.id === x![1])!;
        const actor = mm.users.find(y => y.id === u.id)!;
        if (!target || !canManage(actor, target)) throw new HttpError(403, 'Ruxsat yo‘q');
        if (b.name !== undefined) target.name = String(b.name).trim() || target.name;
        if (b.phone !== undefined) { const ph = normPhone(b.phone); if (!validPhone(ph)) throw bad('Telefon raqamni to‘liq kiriting'); if (mm.users.some(y => y.phone === ph && y.id !== target.id)) throw bad('Bu raqam band'); target.phone = ph; }
        if (b.password) { if (String(b.password).length < 6) throw bad('Parol kamida 6 belgi'); target.pass = hashPass(String(b.password)); kick = true; }
        if (b.active !== undefined) { target.active = !!b.active; if (!target.active) kick = true; }
        if (b.avatar !== undefined) target.avatar = await putAvatar(b.avatar, target.avatar);
        if (b.shopId !== undefined && target.role === 'market') { target.shopId = String(b.shopId); if (!myShops(target).includes(target.shopId)) target.shopIds = [...myShops(target), target.shopId].slice(-4); }
        if (b.role !== undefined && actor.role === 'root' && ['admin', 'worker', 'courier', 'market'].includes(b.role) && target.role !== 'root') { target.role = b.role; kick = true; }
        if (b.tenantId !== undefined && actor.role === 'root' && mm.tenants.some(t => t.id === b.tenantId)) { target.tenantId = b.tenantId; kick = true; }
        mm.usersVer++;
      });
      if (kick) await dropSessions(target.id);
      if (b.active === false) await cancelOrders(m, target);
      await audit(u.id, 'user.update', `${target.phone} ${Object.keys(b).filter(k => k !== 'password' && k !== 'avatar').join(',')}${b.password ? ',parol' : ''}`, target.tenantId ?? undefined);
      return json(200, { user: pub(target) });
    }

    // shifrlangan zaxira (bo'laklarga bo'lib saqlanadi)
    if (p === '/api/backup' && M === 'PUT') {
      need(u, 'admin');
      const buf = Buffer.from(await req.arrayBuffer());
      if (buf.length > 4_000_000) throw new HttpError(413, 'Zaxira juda katta (4 MB dan oshmasin) — “Faylga saqlash” dan foydalaning');
      const CH = 700_000, parts = Math.ceil(buf.length / CH) || 1;
      const w: (string | number)[][] = [];
      for (let i = 0; i < parts; i++) w.push(['SET', `bk:${u.tenantId}:${i}`, buf.subarray(i * CH, (i + 1) * CH).toString('base64')]);
      for (let i = 0; i < w.length; i++) await pipe([w[i]]);
      const info = { at: Date.now(), size: buf.length, parts };
      await saveMain(mm => { mm.backups[u.tenantId!] = info; });
      return json(200, info);
    }
    if (p === '/api/backup' && M === 'GET') {
      need(u, 'admin');
      const info = m.backups[u.tenantId!]; if (!info) throw new HttpError(404, 'Zaxira yo‘q');
      const parts = await pipe(Array.from({ length: info.parts }, (_, i) => ['GET', `bk:${u.tenantId}:${i}`]));
      return new Response(Buffer.concat(parts.map(pp => Buffer.from(String(pp ?? ''), 'base64'))), { headers: { 'content-type': 'application/octet-stream', ...CORS } });
    }
    if (p === '/api/locs') { need(u, 'admin', 'worker'); const l = (await cmd('HGETALL', `t:${u.tenantId}:locs`)) as string[] | null; const o: Record<string, unknown> = {}; for (let i = 0; l && i < l.length; i += 2) o[l[i]] = JSON.parse(l[i + 1]); return json(200, o); }

    // ---------------- mega root ----------------
    if (p.startsWith('/api/root/')) {
      need(u, 'root');
      const seenAll = (await cmd('HGETALL', 'seen')) as string[] | null; const seen: Record<string, number> = {};
      for (let i = 0; seenAll && i < seenAll.length; i += 2) seen[seenAll[i]] = Number(seenAll[i + 1]);
      const on = (id: string) => Date.now() - (seen[id] ?? 0) < ONLINE_MS;
      const summary = async (mm: Main, tid: string) => {
        const t = mm.tenants.find(y => y.id === tid)!;
        const users = mm.users.filter(y => y.tenantId === tid);
        const st = await loadState(tid); const owner = mm.users.find(y => y.id === t.ownerId);
        const today = new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
        return { ...t, billing: billing(t), owner: owner ? pub(owner) : null, users: users.map(y => ({ ...pub(y), online: on(y.id) })), online: users.filter(y => on(y.id)).length, stats: { events: st.seq, debt: totalDebt(st.s), breads: Object.keys(st.s.breads).length, shops: Object.keys(st.s.shops).length, lastEvent: Math.max(0, ...users.map(y => seen[y.id] ?? 0)) || undefined, today: st.s.daily[today] ?? null }, backup: mm.backups[tid] ?? null };
      };
      if (p === '/api/root/overview') {
        const tenants = await Promise.all(m.tenants.map(t => summary(m, t.id)));
        const now = Date.now();
        return json(200, {
          tenants,
          totals: { tenants: tenants.length, users: m.users.filter(y => y.role !== 'root').length, online: m.users.filter(y => y.role !== 'root' && on(y.id)).length, connections: 0, blocked: tenants.filter(t => t.billing.state === 'blocked').length, due: tenants.filter(t => t.billing.state === 'warning' || t.billing.state === 'grace').length, mrr: tenants.filter(t => t.billing.state !== 'blocked').reduce((a, t) => a + (TARIFFS[t.tariff as Tariff]?.price ?? 0), 0), paidThisMonth: m.tenants.flatMap(t => t.payments).filter(y => now - y.at < 30 * DAY).reduce((a, y) => a + y.amount, 0) },
          server: { mode: 'cloud', version: VERSION, uptime: 0, lan: [], tunnel: { mode: 'cloud', url: url.origin, state: 'online', registry: 'ok' }, config: { registryUrl: url.origin, hasSecret: true, tunnel: false } },
        });
      }
      if (p === '/api/root/tenants' && M === 'POST') {
        const b = await req.json(); let tid = '';
        await saveMain(mm => {
          const phone = normPhone(b.ownerPhone);
          if (!String(b.name ?? '').trim()) throw bad('Novvoyxona nomini kiriting');
          if (!validPhone(phone)) throw bad('Egasining raqamini to‘liq kiriting');
          if (mm.users.some(y => y.phone === phone)) throw bad('Bu raqam allaqachon ro‘yxatdan o‘tgan');
          if (String(b.password ?? '').length < 6) throw bad('Parol kamida 6 belgi');
          const ownerId = 'u_' + rid(12); tid = 't_' + rid(10);
          mm.tenants.push({ id: tid, joinCode: newCode(), name: String(b.name).trim(), address: String(b.address ?? ''), ownerId, tariff: b.tariff in TARIFFS ? b.tariff : 'standart', paidUntil: Date.now() + Number(b.trialDays ?? 7) * DAY, manualBlock: false, createdAt: Date.now(), payments: [] });
          mm.users.push({ id: ownerId, phone, name: String(b.ownerName || 'Egasi').trim(), role: 'admin', tenantId: tid, pass: hashPass(String(b.password)), active: true, createdAt: Date.now() });
          mm.usersVer++;
        });
        const mm = await loadMain(); await audit(u.id, 'tenant.create', String(b.name), tid);
        return json(200, await summary(mm, tid));
      }
      if ((x = p.match(/^\/api\/root\/tenants\/([\w-]+)$/)) && M === 'PATCH') {
        const b = await req.json();
        const mm = await saveMain(mm => {
          const t = mm.tenants.find(y => y.id === x![1]); if (!t) throw new HttpError(404, 'Topilmadi');
          if (b.name !== undefined) t.name = String(b.name).trim() || t.name;
          if (b.address !== undefined) t.address = String(b.address);
          if (b.note !== undefined) t.note = String(b.note);
          if (b.tariff !== undefined && b.tariff in TARIFFS) t.tariff = b.tariff;
          if (b.paidUntil !== undefined) t.paidUntil = Number(b.paidUntil);
          if (b.manualBlock !== undefined) t.manualBlock = !!b.manualBlock;
        });
        await audit(u.id, 'tenant.update', Object.keys(b).join(','), x[1]);
        return json(200, await summary(mm, x[1]));
      }
      if ((x = p.match(/^\/api\/root\/tenants\/([\w-]+)\/pay$/)) && M === 'POST') {
        const b = await req.json(); let info = '';
        const mm = await saveMain(mm => {
          const t = mm.tenants.find(y => y.id === x![1]); if (!t) throw new HttpError(404, 'Topilmadi');
          const months = Math.max(1, Math.min(24, Number(b.months) || 1));
          const amount = Number(b.amount ?? TARIFFS[t.tariff].price * months);
          t.paidUntil = payExtend(t, months); t.manualBlock = false;
          t.payments.push({ at: Date.now(), amount, months, until: t.paidUntil, note: b.note });
          info = `${months} oy, ${amount} so‘m`;
        });
        await audit(u.id, 'tenant.pay', info, x[1]);
        return json(200, await summary(mm, x[1]));
      }
      if ((x = p.match(/^\/api\/root\/impersonate\/([\w-]+)$/)) && M === 'POST') {
        const target = m.users.find(y => y.id === x![1]); if (!target || target.role === 'root') throw bad('Topilmadi');
        const ns = await newSession(target.id, u.id, target.tenantId, target.role); await audit(u.id, 'impersonate', target.phone, target.tenantId ?? undefined);
        return json(200, loginPayload(m, target, ns.token, true));
      }
      if ((x = p.match(/^\/api\/root\/users\/([\w-]+)$/)) && M === 'DELETE') {
        let gone!: UserRec;
        await saveMain(mm => { const i = mm.users.findIndex(y => y.id === x![1]); if (i < 0 || mm.users[i].role === 'root') throw bad('Topilmadi'); gone = mm.users[i]; mm.users.splice(i, 1); mm.usersVer++; });
        await dropSessions(gone.id); await cancelOrders(m, gone); await audit(u.id, 'user.delete', `${gone.name} ${gone.phone}`, gone.tenantId ?? undefined);
        return json(200, { ok: true });
      }
      if ((x = p.match(/^\/api\/root\/tenants\/([\w-]+)$/)) && M === 'DELETE') {
        const tid = x[1]; let name = ''; const ids: string[] = [];
        await saveMain(mm => { const t = mm.tenants.find(y => y.id === tid); if (!t) throw new HttpError(404, 'Topilmadi'); name = t.name; mm.tenants = mm.tenants.filter(y => y.id !== tid); for (const y of mm.users) if (y.tenantId === tid) ids.push(y.id); mm.users = mm.users.filter(y => y.tenantId !== tid); delete mm.backups[tid]; mm.usersVer++; });
        for (const id of ids) await dropSessions(id);
        await pipe([`state`, `base`, `ev`, `ids`, `chat`, `chatids`, `chatseq`, `locs`].map(k => ['DEL', `t:${tid}:${k}`]));
        await audit(u.id, 'tenant.delete', name, tid);
        return json(200, { ok: true });
      }
      if (p === '/api/root/upload' && M === 'PUT') {
        // fayl bo'laklab yuklanadi: ?name=bundle-3.0.1.zip&part=0&parts=3
        const name = String(url.searchParams.get('name') ?? '').replace(/[^\w.-]/g, '');
        const part = Number(url.searchParams.get('part') ?? 0), parts = Number(url.searchParams.get('parts') ?? 1);
        if (!/\.(zip|apk)$/.test(name) || !(parts >= 1 && parts <= 40) || !(part >= 0 && part < parts)) throw bad('Fayl nomi yoki bo‘lak noto‘g‘ri');
        const buf = Buffer.from(await req.arrayBuffer());
        const CH = 512 * 1024; const sub = Math.ceil(buf.length / CH);
        for (let i = 0; i < sub; i++) await cmd('SET', `file:${name}:${part}:${i}`, buf.subarray(i * CH, (i + 1) * CH).toString('base64'));
        await cmd('HSET', `filepart:${name}`, part, JSON.stringify({ sub, size: buf.length }));
        const got = ((await cmd('HGETALL', `filepart:${name}`)) as string[]).length / 2;
        if (got === parts) {
          let size = 0; const map: number[] = [];
          const all = (await cmd('HGETALL', `filepart:${name}`)) as string[];
          for (let i = 0; i < all.length; i += 2) { const v = JSON.parse(all[i + 1]); map[Number(all[i])] = v.sub; size += v.size; }
          await pipe([['HSET', 'files', name, JSON.stringify({ name, size, parts, map, at: Date.now() })], ['DEL', `filepart:${name}`]]);
          await audit(u.id, 'upload', `${name} (${Math.round(size / 1024)} KB)`);
          return json(200, { done: true, name, size });
        }
        return json(200, { done: false, got });
      }
      if (p === '/api/root/audit') {
        const rows = ((await cmd('LRANGE', 'audit', 0, 799)) as string[]).map(r => JSON.parse(r));
        return json(200, rows.map(a => ({ ...a, who: m.users.find(y => y.id === a.by)?.name ?? a.by, tenant: m.tenants.find(t => t.id === a.tenantId)?.name })));
      }
      if (p === '/api/root/config' && M === 'POST') return json(200, { tunnel: { mode: 'cloud' } });
      if (p === '/api/root/tunnel/restart') return json(200, { ok: true });
      if (p === '/api/root/releases' && M === 'GET') {
        const f = (await cmd('HGETALL', 'files')) as string[] | null; const files: { file: string; size: number }[] = [];
        for (let i = 0; f && i < f.length; i += 2) { const v = JSON.parse(f[i + 1]); files.push({ file: v.name, size: v.size }); }
        return json(200, { releases: m.releases.slice().reverse(), bundles: files, current: VERSION });
      }
      if (p === '/api/root/releases' && M === 'POST') {
        const b = await req.json();
        const version = String(b.version ?? '').trim();
        if (!/^\d+\.\d+\.\d+$/.test(version)) throw bad('Versiya formati: 3.0.1');
        const hasZip = !!(await cmd('HGET', 'files', `bundle-${version}.zip`)), hasApk = !!(await cmd('HGET', 'files', 'novoy-pos.apk'));
        const bundleUrl = hasZip ? `/api/app/bundle-${version}.zip` : version === VERSION ? `/app/bundle-${version}.zip` : undefined;
        const apkUrl = b.apkUrl ? String(b.apkUrl) : hasApk ? '/api/app/novoy-pos.apk' : undefined;
        if (!bundleUrl && !apkUrl) throw bad(`bundle-${version}.zip yuklanmagan. Avval noutbukda “npm run release”, keyin shu yerda faylni yuklang.`);
        const r: AppRelease = { version, notes: String(b.notes ?? '').slice(0, 2000), at: Date.now(), force: !!b.force, bundleUrl, apkUrl };
        await saveMain(mm => { mm.releases.push(r); });
        await audit(u.id, 'release', version);
        return json(200, r);
      }
    }
    throw new HttpError(404, 'Topilmadi');
  } catch (e) {
    const code = e instanceof HttpError ? e.code : 500;
    if (code === 500) console.error(e);
    return json(code, { error: code === 500 ? 'Serverda xato: ' + (e as Error).message : (e as Error).message });
  }
}
