import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, saveMain, audit, newTenant, tenantLog, backupPath, rid, DATA, type UserRec } from './db.ts';
import { hashPass, checkPass, normPhone, validPhone, pub, newSession, sessionUser, accessError, tenantOf, findByLogin, dropSessions } from './auth.ts';
import { billing, payExtend, DAY } from '../shared/billing.ts';
import { TARIFFS, type Role, type Tariff } from '../shared/types.ts';
import { isOnline, onlineIds, kickUser, cancelOrders, appVers, kickTenant, pushRelease, pushBilling, pushUsers, canDm, lastLocs, clientCount } from './hub.ts';
import { status as tunnel, register, restartTunnel, lanIps } from './tunnel.ts';
import { totalDebt } from '../shared/reducer.ts';

export const VERSION: string = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const STARTED = Date.now();

class HttpError extends Error { code: number; constructor(code: number, msg: string) { super(msg); this.code = code; } }
const bad = (m: string) => new HttpError(400, m);

function cors(res: ServerResponse) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'content-type, authorization');
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
}
function json(res: ServerResponse, code: number, body: unknown) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
async function body<T = any>(req: IncomingMessage, limit = 2_000_000): Promise<T> {
  const chunks: Buffer[] = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new HttpError(413, 'Fayl juda katta'); chunks.push(c as Buffer); }
  if (!n) return {} as T;
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw bad('Noto‘g‘ri so‘rov'); }
}
async function rawBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new HttpError(413, 'Fayl juda katta'); chunks.push(c as Buffer); }
  return Buffer.concat(chunks);
}

function auth(req: IncomingMessage) {
  const h = req.headers.authorization ?? '';
  const su = sessionUser(h.startsWith('Bearer ') ? h.slice(7) : null);
  if (!su) throw new HttpError(401, 'Sessiya tugadi. Qayta kiring.');
  const err = accessError(su.u);
  if (err) throw new HttpError(403, err);
  return su;
}
const need = (u: UserRec, ...roles: Role[]) => { if (!roles.includes(u.role)) throw new HttpError(403, 'Ruxsat yo‘q'); };

function loginPayload(u: UserRec, token: string, impersonated = false) {
  const t = tenantOf(u);
  return { token, user: pub(u), tenant: t ? { id: t.id, name: t.name, tariff: t.tariff } : null, billing: t ? billing(t) : null, impersonated };
}

/** Admin yoki root foydalanuvchini boshqara oladimi */
function canManage(actor: UserRec, target: UserRec) {
  if (actor.role === 'root') return target.role !== 'root' || target.id === actor.id;
  return actor.role === 'admin' && target.tenantId === actor.tenantId && (target.role !== 'admin' || target.id === actor.id);
}

function tenantSummary(tid: string) {
  const t = db.tenants.find(x => x.id === tid)!;
  const users = db.users.filter(u => u.tenantId === tid);
  const l = tenantLog(tid); const s = l.state;
  const owner = db.users.find(u => u.id === t.ownerId);
  const lastEvent = l.tail.at(-1)?.ts;
  return {
    ...t, billing: billing(t), owner: owner ? pub(owner) : null,
    users: users.map(u => ({ ...pub(u), online: isOnline(u.id) })),
    online: users.filter(u => isOnline(u.id)).length,
    stats: { events: l.seq, debt: totalDebt(s), breads: Object.keys(s.breads).length, shops: Object.keys(s.shops).length, lastEvent, today: s.daily[new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)] ?? null },
    backup: db.backups[tid] ?? null,
  };
}

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.apk': 'application/vnd.android.package-archive', '.zip': 'application/zip', '.mp3': 'audio/mpeg' };
function serveFile(res: ServerResponse, file: string, cache = false) {
  const ext = path.extname(file);
  res.writeHead(200, { 'content-type': MIME[ext] ?? 'application/octet-stream', 'cache-control': cache ? 'public, max-age=31536000, immutable' : 'no-cache', 'content-length': fs.statSync(file).size });
  fs.createReadStream(file).pipe(res);
}

const loginTries = new Map<string, { n: number; until: number }>();

export async function handle(req: IncomingMessage, res: ServerResponse) {
  cors(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url ?? '/', 'http://x');
  const p = url.pathname; const M = req.method ?? 'GET';
  try {
    if (!p.startsWith('/api/')) return statics(res, p);
    let m: RegExpMatchArray | null;

    // ------------ ochiq ------------
    if (p === '/api/health') return json(res, 200, { ok: true, app: 'novoy', version: VERSION, time: Date.now(), uptime: Date.now() - STARTED });
    if (p === '/api/releases/latest') return json(res, 200, db.releases.at(-1) ?? null);
    if (p === '/api/login' && M === 'POST') {
      const b = await body(req);
      // Tunnel orqali kelganda haqiqiy IP Cloudflare sarlavhasida bo'ladi
      const loop = /^(::1|127\.|::ffff:127\.)/.test(String(req.socket.remoteAddress));
      const ip = (loop && (req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim())) || req.socket.remoteAddress;
      const key = String(ip) + '|' + (findByLogin(b.phone)?.id ?? normPhone(b.phone).slice(0, 40));
      if (loginTries.size > 5000) for (const [k, v] of loginTries) if (v.until < Date.now()) loginTries.delete(k);
      const lt = loginTries.get(key);
      if (lt && lt.until > Date.now()) throw new HttpError(429, `Ko‘p urinish. ${Math.ceil((lt.until - Date.now()) / 1000)} soniyadan so‘ng qayta urinib ko‘ring.`);
      const u = findByLogin(b.phone);
      if (!u || !checkPass(String(b.password ?? ''), u.pass)) {
        const n = (lt?.n ?? 0) + 1; loginTries.set(key, { n, until: n >= 5 ? Date.now() + 60_000 * Math.min(n - 4, 10) : 0 });
        const left = 5 - n;
        throw new HttpError(401, (u ? 'Parol noto‘g‘ri' : 'Bunday telefon raqam yoki login topilmadi') + (left > 0 ? ` (yana ${left} ta urinish)` : ''));
      }
      loginTries.delete(key);
      const err = accessError(u); if (err) throw new HttpError(403, err);
      const s = newSession(u.id);
      audit(u.id, 'login', u.role, u.tenantId ?? undefined);
      return json(res, 200, loginPayload(u, s.token));
    }

    const { u, s } = auth(req);

    // ------------ o'zi ------------
    if (p === '/api/me' && M === 'GET') return json(res, 200, loginPayload(u, s.token, !!s.impersonatedBy));
    if (p === '/api/me' && M === 'PATCH') {
      const b = await body(req, 3_000_000);
      if (b.name !== undefined) { if (!String(b.name).trim()) throw bad('Ismni kiriting'); u.name = String(b.name).trim().slice(0, 60); }
      if (b.avatar !== undefined) u.avatar = b.avatar ? String(b.avatar).slice(0, 400_000) : undefined;
      if (b.newPassword) {
        if (!checkPass(String(b.oldPassword ?? ''), u.pass)) throw bad('Eski parol noto‘g‘ri');
        if (String(b.newPassword).length < 6) throw bad('Parol kamida 6 belgi');
        u.pass = hashPass(String(b.newPassword));
        db.sessions = db.sessions.filter(x => x.userId !== u.id || x.token === s.token);
      }
      saveMain(); if (u.tenantId) pushUsers(u.tenantId);
      return json(res, 200, { user: pub(u) });
    }
    if (p === '/api/logout' && M === 'POST') { db.sessions = db.sessions.filter(x => x.token !== s.token); saveMain(); return json(res, 200, { ok: true }); }

    // ------------ kontaktlar / xodimlar ------------
    if (p === '/api/users' && M === 'GET') {
      let list: UserRec[];
      if (u.role === 'root') list = db.users.filter(x => x.role === 'admin');
      else if (u.role === 'admin') list = db.users.filter(x => x.tenantId === u.tenantId && x.id !== u.id);
      else list = db.users.filter(x => x.tenantId === u.tenantId && x.id !== u.id && (canDm(u, x) || x.role === 'courier' || x.role === 'admin'));
      const showPhone = u.role === 'admin' || u.role === 'root';
      return json(res, 200, list.map(x => ({ ...pub(x), phone: showPhone ? x.phone : (x.role === 'admin' || x.role === 'courier' ? x.phone : ''), avatar: showPhone || x.role === 'admin' ? x.avatar : undefined, online: isOnline(x.id), app: appVers.get(x.id), canChat: u.role === 'root' ? true : canDm(u, x) })));
    }
    if (p === '/api/users' && M === 'POST') {
      need(u, 'admin', 'root');
      const b = await body(req);
      const tid = u.role === 'root' ? String(b.tenantId) : u.tenantId!;
      const t = db.tenants.find(x => x.id === tid); if (!t) throw bad('Novvoyxona topilmadi');
      const role = String(b.role) as Role;
      if (!['worker', 'courier', 'market', ...(u.role === 'root' ? ['admin'] : [])].includes(role)) throw bad('Rol noto‘g‘ri');
      const phone = normPhone(b.phone);
      if (!validPhone(phone)) throw bad('Telefon raqamni to‘liq kiriting');
      if (db.users.some(x => x.phone === phone)) throw bad('Bu raqam allaqachon ro‘yxatdan o‘tgan');
      if (String(b.password ?? '').length < 6) throw bad('Parol kamida 6 belgi');
      if (!String(b.name ?? '').trim()) throw bad('Ismni kiriting');
      if (role === 'market' && !b.shopId) throw bad('Do‘konni tanlang (avval “Do‘konlar” bo‘limida yarating)');
      const limit = TARIFFS[t.tariff]?.users ?? 1000;
      if (role !== 'market' && db.users.filter(x => x.tenantId === tid && x.active && x.role !== 'market').length >= limit) throw bad(`Tarif chegarasi: ${limit} ta foydalanuvchi. Tarifni oshiring.`);
      const nu: UserRec = { id: 'u_' + rid(12), phone, name: String(b.name).trim(), role, tenantId: tid, pass: hashPass(String(b.password)), active: true, shopId: role === 'market' ? String(b.shopId) : undefined, createdAt: Date.now() };
      db.users.push(nu); saveMain(); audit(u.id, 'user.create', `${role} ${phone}`, tid); pushUsers(tid);
      return json(res, 200, { user: pub(nu) });
    }
    if ((m = p.match(/^\/api\/users\/([\w-]+)$/)) && M === 'PATCH') {
      const target = db.users.find(x => x.id === m![1]); if (!target || !canManage(u, target)) throw new HttpError(403, 'Ruxsat yo‘q');
      const b = await body(req, 3_000_000);
      if (b.name !== undefined) target.name = String(b.name).trim() || target.name;
      if (b.phone !== undefined) {
        const ph = normPhone(b.phone); if (!validPhone(ph)) throw bad('Telefon raqamni to‘liq kiriting');
        if (db.users.some(x => x.phone === ph && x.id !== target.id)) throw bad('Bu raqam band');
        target.phone = ph;
      }
      if (b.password) { if (String(b.password).length < 6) throw bad('Parol kamida 6 belgi'); target.pass = hashPass(String(b.password)); dropSessions(target.id); kickUser(target.id, 'Parol o‘zgartirildi. Qayta kiring.'); }
      if (b.active !== undefined) { target.active = !!b.active; if (!target.active) { cancelOrders(target); dropSessions(target.id); kickUser(target.id, 'Akkaunt o‘chirildi'); } }
      if (b.avatar !== undefined) target.avatar = b.avatar || undefined;
      if (b.shopId !== undefined && target.role === 'market') target.shopId = String(b.shopId);
      saveMain(); audit(u.id, 'user.update', `${target.phone} ${Object.keys(b).filter(k => k !== 'password' && k !== 'avatar').join(',')}${b.password ? ',parol' : ''}`, target.tenantId ?? undefined);
      if (target.tenantId) pushUsers(target.tenantId);
      return json(res, 200, { user: pub(target) });
    }

    // ------------ zaxira (shifrlangan, kalit faqat egasida) ------------
    if (p === '/api/backup' && M === 'PUT') {
      need(u, 'admin');
      const buf = await rawBody(req, 60_000_000);
      fs.writeFileSync(backupPath(u.tenantId!), buf);
      db.backups[u.tenantId!] = { at: Date.now(), size: buf.length }; saveMain();
      return json(res, 200, db.backups[u.tenantId!]);
    }
    if (p === '/api/backup' && M === 'GET') {
      need(u, 'admin');
      const f = backupPath(u.tenantId!);
      if (!fs.existsSync(f)) throw new HttpError(404, 'Zaxira yo‘q');
      return serveFile(res, f);
    }

    // ------------ mega root ------------
    if (p.startsWith('/api/root/')) {
      need(u, 'root');
      if (p === '/api/root/overview') {
        const tenants = db.tenants.map(t => tenantSummary(t.id));
        const now = Date.now();
        return json(res, 200, {
          tenants,
          totals: {
            tenants: tenants.length, users: db.users.filter(x => x.role !== 'root').length, online: onlineIds().length, connections: clientCount(),
            blocked: tenants.filter(t => t.billing.state === 'blocked').length,
            due: tenants.filter(t => t.billing.state === 'warning' || t.billing.state === 'grace').length,
            mrr: tenants.filter(t => t.billing.state !== 'blocked').reduce((a, t) => a + (TARIFFS[t.tariff as Tariff]?.price ?? 0), 0),
            paidThisMonth: db.tenants.flatMap(t => t.payments).filter(x => now - x.at < 30 * DAY).reduce((a, x) => a + x.amount, 0),
          },
          server: { version: VERSION, uptime: now - STARTED, tunnel, lan: lanIps(), config: { registryUrl: db.config.registryUrl, hasSecret: !!db.config.registrySecret, tunnel: db.config.tunnel } },
        });
      }
      if (p === '/api/root/tenants' && M === 'POST') {
        const b = await body(req);
        const phone = normPhone(b.ownerPhone);
        if (!String(b.name ?? '').trim()) throw bad('Novvoyxona nomini kiriting');
        if (!validPhone(phone)) throw bad('Egasining raqamini to‘liq kiriting');
        if (db.users.some(x => x.phone === phone)) throw bad('Bu raqam allaqachon ro‘yxatdan o‘tgan');
        if (String(b.password ?? '').length < 6) throw bad('Parol kamida 6 belgi');
        const tariff: Tariff = (b.tariff in TARIFFS ? b.tariff : 'standart');
        const ownerId = 'u_' + rid(12);
        const trialDays = Number(b.trialDays ?? 7);
        const t = newTenant({ name: String(b.name).trim(), address: String(b.address ?? ''), ownerId, tariff, paidUntil: Date.now() + trialDays * DAY });
        db.users.push({ id: ownerId, phone, name: String(b.ownerName || 'Egasi').trim(), role: 'admin', tenantId: t.id, pass: hashPass(String(b.password)), active: true, createdAt: Date.now() });
        saveMain(); audit(u.id, 'tenant.create', `${t.name} ${phone}`, t.id);
        return json(res, 200, tenantSummary(t.id));
      }
      if ((m = p.match(/^\/api\/root\/tenants\/([\w-]+)$/)) && M === 'PATCH') {
        const t = db.tenants.find(x => x.id === m![1]); if (!t) throw new HttpError(404, 'Topilmadi');
        const b = await body(req);
        if (b.name !== undefined) t.name = String(b.name).trim() || t.name;
        if (b.address !== undefined) t.address = String(b.address);
        if (b.note !== undefined) t.note = String(b.note);
        if (b.tariff !== undefined && b.tariff in TARIFFS) t.tariff = b.tariff;
        if (b.paidUntil !== undefined) t.paidUntil = Number(b.paidUntil);
        if (b.manualBlock !== undefined) t.manualBlock = !!b.manualBlock;
        saveMain(); audit(u.id, 'tenant.update', Object.keys(b).join(','), t.id);
        const st = billing(t);
        if (st.state === 'blocked') kickTenant(t.id, accessError(db.users.find(x => x.id === t.ownerId)!) ?? 'Bloklandi'); else pushBilling(t.id);
        return json(res, 200, tenantSummary(t.id));
      }
      if ((m = p.match(/^\/api\/root\/tenants\/([\w-]+)\/pay$/)) && M === 'POST') {
        const t = db.tenants.find(x => x.id === m![1]); if (!t) throw new HttpError(404, 'Topilmadi');
        const b = await body(req);
        const months = Math.max(1, Math.min(24, Number(b.months) || 1));
        const amount = Number(b.amount ?? TARIFFS[t.tariff].price * months);
        t.paidUntil = payExtend(t, months); t.manualBlock = false;
        t.payments.push({ at: Date.now(), amount, months, until: t.paidUntil, note: b.note });
        saveMain(); audit(u.id, 'tenant.pay', `${months} oy, ${amount} so‘m`, t.id); pushBilling(t.id);
        return json(res, 200, tenantSummary(t.id));
      }
      if ((m = p.match(/^\/api\/root\/impersonate\/([\w-]+)$/)) && M === 'POST') {
        const target = db.users.find(x => x.id === m![1]); if (!target || target.role === 'root') throw bad('Topilmadi');
        const ns = newSession(target.id, u.id);
        audit(u.id, 'impersonate', target.phone, target.tenantId ?? undefined);
        return json(res, 200, loginPayload(target, ns.token, true));
      }
      if (p === '/api/root/audit') return json(res, 200, db.audit.slice(-800).reverse().map(a => ({ ...a, who: db.users.find(x => x.id === a.by)?.name ?? a.by, tenant: db.tenants.find(t => t.id === a.tenantId)?.name })));
      if (p === '/api/root/config' && M === 'POST') {
        const b = await body(req);
        if (b.registryUrl !== undefined) db.config.registryUrl = String(b.registryUrl).trim().replace(/\/$/, '');
        if (b.registrySecret) db.config.registrySecret = String(b.registrySecret).trim();
        if (b.tunnel !== undefined) db.config.tunnel = !!b.tunnel;
        saveMain(true); audit(u.id, 'config', 'registry');
        await register();
        return json(res, 200, { tunnel });
      }
      if (p === '/api/root/tunnel/restart' && M === 'POST') { restartTunnel(); return json(res, 200, { ok: true }); }
      if (p === '/api/root/releases' && M === 'GET') {
        const bundles = fs.readdirSync(path.join(DATA, 'app')).filter(f => f.endsWith('.zip') || f.endsWith('.apk')).map(f => ({ file: f, size: fs.statSync(path.join(DATA, 'app', f)).size }));
        return json(res, 200, { releases: db.releases.slice().reverse(), bundles, current: VERSION });
      }
      if (p === '/api/root/releases' && M === 'POST') {
        const b = await body(req);
        const version = String(b.version ?? '').trim();
        if (!/^\d+\.\d+\.\d+$/.test(version)) throw bad('Versiya formati: 3.0.1');
        const bundle = `bundle-${version}.zip`;
        const hasBundle = fs.existsSync(path.join(DATA, 'app', bundle));
        const hasApk = fs.existsSync(path.join(DATA, 'app', 'novoy-pos.apk'));
        const r = { version, notes: String(b.notes ?? '').slice(0, 2000), at: Date.now(), force: !!b.force, bundleUrl: hasBundle ? `/app/${bundle}` : undefined, apkUrl: b.apkUrl ? String(b.apkUrl) : hasApk ? '/app/novoy-pos.apk' : undefined };
        if (!r.bundleUrl && !r.apkUrl) throw bad('Serverda yangilanish paketi yo‘q — avval: npm run release');
        db.releases.push(r); saveMain(); audit(u.id, 'release', version); pushRelease();
        return json(res, 200, r);
      }
    }
    if (p === '/api/locs') { need(u, 'admin', 'worker'); return json(res, 200, Object.fromEntries([...lastLocs()].filter(([id]) => db.users.find(x => x.id === id)?.tenantId === u.tenantId))); }
    throw new HttpError(404, 'Topilmadi');
  } catch (e) {
    const code = e instanceof HttpError ? e.code : 500;
    if (code === 500) console.error(e);
    if (!res.headersSent) json(res, code, { error: code === 500 ? 'Serverda xato' : (e as Error).message });
  }
}

function statics(res: ServerResponse, p: string) {
  if (p.startsWith('/app/')) {
    const f = path.join(DATA, 'app', path.basename(p));
    if (fs.existsSync(f)) return serveFile(res, f);
    res.writeHead(404); return res.end('Topilmadi');
  }
  if (p === '/novoy-pos.apk') { const f = path.join(DATA, 'app', 'novoy-pos.apk'); if (fs.existsSync(f)) return serveFile(res, f); }
  let f = path.join(DIST, path.normalize(decodeURIComponent(p)).replace(/^([/\\])+/, ''));
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('NOVOY server ishlayapti. Ilova yig‘ilmagan: npm run build'); }
  serveFile(res, f, p.startsWith('/assets/'));
}
