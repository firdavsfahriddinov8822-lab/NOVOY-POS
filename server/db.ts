// Fayl asosidagi ombor: hammasi xotirada, diskka atomar yoziladi (data/ papka).
import fs from 'node:fs';
import path from 'node:path';
import type { BizEvent, BizState, ChatMsg, Role, Tenant, AppRelease, Tariff } from '../shared/types.ts';
import { emptyState, reduce, apply, cloneState } from '../shared/reducer.ts';

export const DATA = path.resolve(process.env.NOVOY_DATA ?? 'data');
export const RETENTION_DAYS = Number(process.env.RETENTION_DAYS ?? 30);

export interface UserRec {
  id: string; phone: string; login?: string; name: string; role: Role; tenantId: string | null;
  pass: string; active: boolean; avatar?: string; shopId?: string; createdAt: number; lastSeen?: number;
}
export interface Session { token: string; userId: string; at: number; impersonatedBy?: string; device?: string }
export interface AuditRow { ts: number; by: string; action: string; detail?: string; tenantId?: string }
export interface Config {
  registryUrl: string; registrySecret: string; tunnel: boolean; publicUrl?: string;
}
interface Main {
  users: UserRec[]; tenants: Tenant[]; sessions: Session[]; audit: AuditRow[];
  config: Config; releases: AppRelease[]; backups: Record<string, { at: number; size: number }>;
}

fs.mkdirSync(path.join(DATA, 'tenants'), { recursive: true });
fs.mkdirSync(path.join(DATA, 'app'), { recursive: true });

function readJson<T>(file: string, def: T): T {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) as T; } catch { return def; }
}
function writeAtomic(file: string, data: string) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

const MAIN_FILE = path.join(DATA, 'db.json');
export const db: Main = readJson<Main>(MAIN_FILE, {
  users: [], tenants: [], sessions: [], audit: [], releases: [], backups: {},
  config: { registryUrl: process.env.REGISTRY_URL ?? '', registrySecret: process.env.REGISTRY_SECRET ?? '', tunnel: process.env.TUNNEL !== 'off' },
});
db.backups ??= {}; db.releases ??= [];
// scripts/setup-vercel.ps1 yozadigan fayl
try {
  const local = JSON.parse(fs.readFileSync(path.resolve('novoy.local.json'), 'utf8'));
  if (local.registryUrl) db.config.registryUrl = local.registryUrl;
  if (local.registrySecret) db.config.registrySecret = local.registrySecret;
} catch { /* yo'q */ }
if (process.env.REGISTRY_URL) db.config.registryUrl = process.env.REGISTRY_URL;
if (process.env.REGISTRY_SECRET) db.config.registrySecret = process.env.REGISTRY_SECRET;

let mainTimer: NodeJS.Timeout | null = null;
export function saveMain(now = false) {
  if (mainTimer) clearTimeout(mainTimer);
  const go = () => { mainTimer = null; writeAtomic(MAIN_FILE, JSON.stringify(db)); };
  if (now) go(); else mainTimer = setTimeout(go, 150);
}
export function audit(by: string, action: string, detail?: string, tenantId?: string) {
  db.audit.push({ ts: Date.now(), by, action, detail, tenantId });
  if (db.audit.length > 3000) db.audit.splice(0, db.audit.length - 3000);
  saveMain();
}

// ---------- Novvoyxona (tenant) jurnali ----------
export interface TenantLog {
  base: BizState;        // retentiondan eski hodisalar shu yerga yig'ilgan
  baseSeq: number;
  tail: BizEvent[];      // oxirgi N kunlik hodisalar
  state: BizState;       // joriy holat (base + tail)
  seq: number;
  ids: Set<string>;
  chat: ChatMsg[];
  chatSeq: number;
}
const logs = new Map<string, TenantLog>();
const tdir = (id: string) => path.join(DATA, 'tenants', id);

export function tenantLog(id: string): TenantLog {
  let l = logs.get(id);
  if (l) return l;
  fs.mkdirSync(tdir(id), { recursive: true });
  const snap = readJson<{ base: BizState; baseSeq: number } | null>(path.join(tdir(id), 'snapshot.json'), null);
  const base = snap?.base ?? emptyState();
  const tail: BizEvent[] = readLines<BizEvent>(path.join(tdir(id), 'events.jsonl'));
  const chat: ChatMsg[] = readLines<ChatMsg>(path.join(tdir(id), 'chat.jsonl'));
  l = {
    base, baseSeq: snap?.baseSeq ?? 0, tail, state: reduce(tail, base),
    seq: tail.at(-1)?.seq ?? snap?.baseSeq ?? 0, ids: new Set(tail.map(e => e.id)),
    chat, chatSeq: chat.at(-1)?.seq ?? 0,
  };
  logs.set(id, l);
  return l;
}
function readLines<T>(file: string): T[] {
  try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x) as T); } catch { return []; }
}
export function appendEvent(tenantId: string, e: BizEvent) {
  const l = tenantLog(tenantId);
  l.tail.push(e); l.ids.add(e.id);
  if (e.type === 'reverse') l.state = reduce(l.tail, l.base); else apply(l.state, e);
  fs.appendFileSync(path.join(tdir(tenantId), 'events.jsonl'), JSON.stringify(e) + '\n');
}
export function appendChat(tenantId: string, m: ChatMsg) {
  const l = tenantLog(tenantId);
  l.chat.push(m);
  fs.appendFileSync(path.join(tdir(tenantId), 'chat.jsonl'), JSON.stringify(m) + '\n');
}

/** Eski hodisalarni snapshotga yig'ish (server faqat joriy hisob + oxirgi N kunni saqlaydi). */
export function compact(tenantId: string, now = Date.now()) {
  if (!RETENTION_DAYS) return;
  const l = tenantLog(tenantId);
  const cut = now - RETENTION_DAYS * 86_400_000;
  const idx = l.tail.findIndex(e => e.ts >= cut);
  const n = idx === -1 ? l.tail.length : idx;
  if (n > 0) {
    const old = l.tail.slice(0, n);
    // teskari yozuv nishoni eski bo'lsa ham to'g'ri hisoblanishi uchun base qayta yig'iladi
    l.base = reduce(old, l.base);
    l.baseSeq = old.at(-1)!.seq!;
    l.tail = l.tail.slice(n);
    l.ids = new Set(l.tail.map(e => e.id));
    writeAtomic(path.join(tdir(tenantId), 'snapshot.json'), JSON.stringify({ base: l.base, baseSeq: l.baseSeq }));
    writeAtomic(path.join(tdir(tenantId), 'events.jsonl'), l.tail.map(e => JSON.stringify(e)).join('\n') + (l.tail.length ? '\n' : ''));
  }
  const ci = l.chat.findIndex(m => m.ts >= cut);
  const cn = ci === -1 ? l.chat.length : ci;
  if (cn > 0) {
    l.chat = l.chat.slice(cn);
    writeAtomic(path.join(tdir(tenantId), 'chat.jsonl'), l.chat.map(m => JSON.stringify(m)).join('\n') + (l.chat.length ? '\n' : ''));
  }
}
export const stateCopy = (tenantId: string) => cloneState(tenantLog(tenantId).state);

export function backupPath(tenantId: string) { return path.join(tdir(tenantId), 'backup.bin'); }

export function newTenant(p: { name: string; address: string; ownerId: string; tariff: Tariff; paidUntil: number }): Tenant {
  const t: Tenant = { id: 't_' + rid(10), name: p.name, address: p.address, ownerId: p.ownerId, tariff: p.tariff, paidUntil: p.paidUntil, manualBlock: false, createdAt: Date.now(), payments: [] };
  db.tenants.push(t); saveMain();
  return t;
}

export function rid(n = 16): string {
  const a = 'abcdefghijkmnopqrstuvwxyz23456789';
  let s = ''; const b = crypto.getRandomValues(new Uint8Array(n));
  for (const x of b) s += a[x % a.length];
  return s;
}
