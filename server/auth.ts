import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { db, saveMain, type UserRec, type Session } from './db.ts';
import type { PublicUser } from '../shared/types.ts';
import { billing } from '../shared/billing.ts';

export function hashPass(p: string): string {
  const salt = randomBytes(16);
  return 'scrypt$' + salt.toString('hex') + '$' + scryptSync(p, salt, 32).toString('hex');
}
export function checkPass(p: string, h: string): boolean {
  const [, s, k] = h.split('$');
  if (!s || !k) return false;
  const a = scryptSync(p, Buffer.from(s, 'hex'), 32);
  return timingSafeEqual(a, Buffer.from(k, 'hex'));
}

/** 90 123 45 67 / +998901234567 / 901234567 → 998901234567 */
export function normPhone(raw: string): string {
  const d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 9) return '998' + d;
  if (d.length === 12 && d.startsWith('998')) return d;
  return d;
}
export const validPhone = (p: string) => /^998\d{9}$/.test(p);

export function pub(u: UserRec): PublicUser {
  return { id: u.id, phone: u.phone, name: u.name, role: u.role, tenantId: u.tenantId, active: u.active, avatar: u.avatar, shopId: u.shopId, createdAt: u.createdAt, lastSeen: u.lastSeen };
}

export function newSession(userId: string, impersonatedBy?: string): Session {
  const s: Session = { token: randomBytes(24).toString('base64url'), userId, at: Date.now(), impersonatedBy };
  db.sessions.push(s);
  // eski sessiyalarni tozalash (90 kun)
  const cut = Date.now() - 90 * 86_400_000;
  db.sessions = db.sessions.filter(x => x.at > cut);
  saveMain();
  return s;
}
export function sessionUser(token: string | null | undefined): { s: Session; u: UserRec } | null {
  if (!token) return null;
  const s = db.sessions.find(x => x.token === token);
  if (!s) return null;
  const u = db.users.find(x => x.id === s.userId);
  if (!u || !u.active) return null;
  return { s, u };
}
export function dropSessions(userId: string) {
  db.sessions = db.sessions.filter(s => s.userId !== userId);
  saveMain();
}

export function tenantOf(u: UserRec) { return u.tenantId ? db.tenants.find(t => t.id === u.tenantId) ?? null : null; }

/** Foydalanuvchi kira oladimi? (to'lov bloki) */
export function accessError(u: UserRec): string | null {
  if (!u.active) return 'Akkaunt o‘chirilgan. Administratorga murojaat qiling.';
  if (u.role === 'root') return null;
  const t = tenantOf(u);
  if (!t) return 'Novvoyxona topilmadi';
  const b = billing(t);
  if (b.state === 'blocked') return b.reason === 'manual' ? 'Novvoyxona bloklangan. NOVOY bilan bog‘laning.' : 'Obuna to‘lanmagan — novvoyxona bloklangan. To‘lovdan so‘ng avtomatik ochiladi.';
  return null;
}

export function ensureRoot() {
  if (db.users.some(u => u.role === 'root')) {
    if (process.env.MEGAROOT_PASSWORD) {
      const r = db.users.find(u => u.role === 'root')!;
      if (process.env.MEGAROOT_LOGIN) r.login = process.env.MEGAROOT_LOGIN.toLowerCase();
      r.pass = hashPass(process.env.MEGAROOT_PASSWORD); saveMain(true);
      console.log(`\n  ★ Mega root paroli yangilandi →  login: ${r.login}`);
    }
    const r = db.users.find(u => u.role === 'root')!;
    console.log(`\n  Mega root login: ${r.login ?? r.phone}   (parolni unutdingizmi? → npm run root)`);
    return;
  }
  const login = (process.env.MEGAROOT_LOGIN ?? 'root').toLowerCase();
  const pw = process.env.MEGAROOT_PASSWORD ?? randomBytes(6).toString('base64url');
  db.users.push({ id: 'u_root', phone: normPhone(process.env.MEGAROOT_PHONE ?? ''), login, name: 'Mega root', role: 'root', tenantId: null, pass: hashPass(pw), active: true, createdAt: Date.now() });
  saveMain(true);
  console.log(`\n  ★ Mega root yaratildi →  login: ${login}   parol: ${pw}\n    (parolni o‘zgartirish: $env:MEGAROOT_PASSWORD="..." bilan qayta ishga tushiring)\n`);
}

export function findByLogin(id: string): UserRec | undefined {
  const raw = String(id ?? '').trim().toLowerCase();
  const p = normPhone(raw);
  return db.users.find(u => (validPhone(p) && u.phone === p) || (u.login && u.login === raw));
}
