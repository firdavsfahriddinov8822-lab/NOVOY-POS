// NOVOY POS 3 — server (mega root). Ishga tushirish: npm start
import http from 'node:http';
import { handle, VERSION } from './http.ts';
import { attachHub } from './hub.ts';
import { ensureRoot } from './auth.ts';
import { db, compact, saveMain } from './db.ts';
import { initTunnel, lanIps, stopTunnel } from './tunnel.ts';

const PORT = Number(process.env.PORT ?? 8787);
ensureRoot();
const server = http.createServer((req, res) => { handle(req, res); });
attachHub(server);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  NOVOY POS server v${VERSION}`);
  console.log(`  Kompyuterda:  http://localhost:${PORT}`);
  for (const ip of lanIps()) console.log(`  Wi‑Fi orqali: http://${ip}:${PORT}`);
  if (!db.config.registryUrl) console.log(`\n  ⚠ Vercel manzili sozlanmagan — telefonlar serverni avtomatik topishi uchun:\n    powershell -ExecutionPolicy Bypass -File scripts\\setup-vercel.ps1`);
  initTunnel(PORT, VERSION);
});

const runCompact = () => { for (const t of db.tenants) try { compact(t.id); } catch (e) { console.error('compact', e); } };
setTimeout(runCompact, 10_000).unref();
setInterval(runCompact, 6 * 3600_000).unref();

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { saveMain(true); stopTunnel(); process.exit(0); });
