// Avtomatik internet manzil: Cloudflare Tunnel (bepul, domen va router sozlash shart emas)
// Server yoqilganda cloudflared'ni o'zi yuklab oladi, tunnel ochadi va manzilni Vercel'ga yozadi.
// Ilova Vercel'dan manzilni oladi → foydalanuvchidan IP/domen so'ralmaydi.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { db, DATA } from './db.ts';

export interface TunnelStatus {
  mode: 'off' | 'tunnel' | 'public';
  url: string | null;
  state: 'idle' | 'downloading' | 'starting' | 'online' | 'error';
  error?: string;
  registry: 'none' | 'ok' | 'error';
  registryError?: string;
  registeredAt?: number;
  since?: number;
}
export const status: TunnelStatus = { mode: 'off', url: null, state: 'idle', registry: 'none' };

let proc: ChildProcess | null = null;
let port = 8787;
let version = '0';
let restartDelay = 5000;
let healthFails = 0;
let stopped = false;

export function lanIps(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) for (const i of list ?? []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  return out;
}

function binName() {
  const p = process.platform, a = process.arch === 'arm64' ? 'arm64' : process.arch === 'arm' ? 'arm' : 'amd64';
  if (p === 'win32') return { file: 'cloudflared.exe', url: `cloudflared-windows-${a === 'arm64' ? 'amd64' : a}.exe`, tgz: false };
  if (p === 'darwin') return { file: 'cloudflared', url: `cloudflared-darwin-${a}.tgz`, tgz: true };
  return { file: 'cloudflared', url: `cloudflared-linux-${a}`, tgz: false };
}

function onPath(): string | null {
  const exe = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    const f = path.join(dir, exe);
    if (dir && fs.existsSync(f)) return f;
  }
  return null;
}

async function ensureBinary(): Promise<string> {
  if (process.env.CLOUDFLARED_PATH) return process.env.CLOUDFLARED_PATH;
  const found = onPath(); if (found) return found;
  const b = binName();
  const dir = path.join(DATA, 'bin'); fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, b.file);
  if (fs.existsSync(target) && fs.statSync(target).size > 1_000_000) return target;
  status.state = 'downloading';
  console.log('  ↓ cloudflared yuklanmoqda (bir marta, ~40 MB)…');
  const res = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/${b.url}`, { redirect: 'follow' });
  if (!res.ok) throw new Error(`cloudflared yuklab bo‘lmadi (HTTP ${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (b.tgz) {
    const tgz = target + '.tgz'; fs.writeFileSync(tgz, buf);
    await new Promise<void>((ok, bad) => spawn('tar', ['-xzf', tgz, '-C', dir]).on('exit', c => (c === 0 ? ok() : bad(new Error('tar xato')))));
    fs.rmSync(tgz);
  } else fs.writeFileSync(target, buf);
  if (process.platform !== 'win32') fs.chmodSync(target, 0o755);
  return target;
}

export async function register(): Promise<void> {
  const { registryUrl, registrySecret } = db.config;
  if (!registryUrl) { status.registry = 'none'; return; }
  if (!status.url) return;
  try {
    const r = await fetch(registryUrl.replace(/\/$/, '') + '/api/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-novoy-secret': registrySecret },
      body: JSON.stringify({ url: status.url, lan: lanIps().map(ip => `http://${ip}:${port}`), version, at: Date.now() }),
      signal: AbortSignal.timeout(15_000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
    status.registry = 'ok'; status.registryError = undefined; status.registeredAt = Date.now();
    console.log(`  ✓ Manzil Vercel'ga yozildi: ${registryUrl}`);
  } catch (e) {
    status.registry = 'error'; status.registryError = (e as Error).message;
    console.log(`  ✗ Vercel'ga yozib bo‘lmadi: ${status.registryError}`);
  }
}

const NAMED = process.env.CLOUDFLARE_TUNNEL_TOKEN; // doimiy domen uchun (ixtiyoriy)
async function startTunnel() {
  if (stopped) return;
  try {
    const bin = await ensureBinary();
    status.state = 'starting'; status.error = undefined;
    const proto = process.env.TUNNEL_PROTOCOL ? ['--protocol', process.env.TUNNEL_PROTOCOL] : [];
    const args = NAMED ? ['tunnel', '--no-autoupdate', ...proto, 'run', '--token', NAMED] : ['tunnel', '--no-autoupdate', ...proto, '--url', `http://127.0.0.1:${port}`];
    proc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const started = Date.now();
    let lastErr = ''; let limited = false;
    const onData = (d: Buffer) => {
      const txt = d.toString();
      for (const line of txt.split('\n')) if (/ERR|failed/i.test(line)) lastErr = line.replace(/^\S+\s+ERR\s*/, '').slice(0, 200);
      if (/status 429/.test(txt)) limited = true;
      if (NAMED && /Registered tunnel connection/i.test(txt) && status.state !== 'online') {
        status.state = 'online'; status.since = Date.now(); healthFails = 0; setTimeout(register, 1000);
      }
      const m = txt.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (!NAMED && m && m[0] !== status.url) {
        status.url = m[0]; status.state = 'online'; status.since = Date.now(); healthFails = 0;
        console.log(`\n  🌐 Internet manzil: ${status.url}\n`);
        setTimeout(register, 4000); // DNS tarqalishi uchun
      }
    };
    proc.stdout!.on('data', onData); proc.stderr!.on('data', onData);
    proc.on('exit', code => {
      proc = null;
      if (stopped) return;
      status.state = 'error'; status.error = lastErr || `cloudflared to‘xtadi (kod ${code})`;
      // 2 daqiqadan ko'p ishlagan bo'lsa — tez qayta urinamiz, aks holda kechikish oshib boradi
      if (Date.now() - started > 120_000) restartDelay = 5000;
      else restartDelay = Math.min(restartDelay * 2, 5 * 60_000);
      if (limited) { restartDelay = 5 * 60_000; status.error = 'Cloudflare vaqtincha cheklov qo‘ydi (429) — 5 daqiqadan so‘ng qayta urinadi'; }
      console.log(`  ✗ Tunnel: ${status.error} — ${Math.round(restartDelay / 1000)} s dan so‘ng qayta`);
      setTimeout(startTunnel, restartDelay);
    });
  } catch (e) {
    status.state = 'error'; status.error = (e as Error).message;
    console.log('  ✗ Tunnel:', status.error);
    setTimeout(startTunnel, restartDelay); restartDelay = Math.min(restartDelay * 2, 120_000);
  }
}

export function restartTunnel() {
  if (!NAMED) status.url = null;
  if (proc) proc.kill(); else startTunnel();
}

export async function initTunnel(p: number, v: string) {
  port = p; version = v;
  if (process.env.PUBLIC_URL && NAMED) {
    status.mode = 'tunnel'; status.url = process.env.PUBLIC_URL.replace(/\/$/, ''); startTunnel();
  } else if (process.env.PUBLIC_URL) {
    status.mode = 'public'; status.url = process.env.PUBLIC_URL.replace(/\/$/, ''); status.state = 'online';
    await register();
  } else if (db.config.tunnel && process.env.TUNNEL !== 'off') {
    status.mode = 'tunnel'; startTunnel();
  }
  // yurak urishi: Vercel'dagi yozuv yangilanib turadi + tunnel tirikligini tekshirish
  setInterval(async () => {
    if (status.mode === 'tunnel' && status.url) {
      try {
        const r = await fetch(status.url + '/api/health', { signal: AbortSignal.timeout(10_000) });
        healthFails = r.ok ? 0 : healthFails + 1;
      } catch { healthFails++; }
      if (healthFails >= 3) { console.log('  ↻ Tunnel javob bermayapti — qayta ochilmoqda'); healthFails = 0; restartTunnel(); return; }
    }
    register();
  }, 4 * 60_000).unref();
}

export function stopTunnel() { stopped = true; proc?.kill(); }
process.on('exit', () => proc?.kill());
