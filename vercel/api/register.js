// POST /api/register  (header x-novoy-secret) — mega root server o'z manzilini shu yerga yozadi
import { setServer, storageKind } from '../lib/store.js';
import { timingSafeEqual } from 'node:crypto';

const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST kerak' });
  const secret = process.env.NOVOY_SECRET;
  if (!secret) return res.status(500).json({ error: 'Vercel’da NOVOY_SECRET o‘rnatilmagan' });
  if (!same(req.headers['x-novoy-secret'] ?? '', secret)) return res.status(401).json({ error: 'Maxfiy kalit noto‘g‘ri' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {});
  if (!/^https?:\/\/[^\s]+$/.test(String(b.url ?? ''))) return res.status(400).json({ error: 'url noto‘g‘ri' });
  if (storageKind() === 'memory') return res.status(500).json({ error: 'Vercel’da Upstash Redis ulanmagan (Storage → Upstash Redis → Connect)' });
  await setServer({ url: b.url, lan: Array.isArray(b.lan) ? b.lan.slice(0, 5) : [], version: String(b.version ?? ''), at: Date.now() });
  res.status(200).json({ ok: true });
}
