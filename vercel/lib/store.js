// Upstash Redis (Vercel Marketplace → Storage → Upstash Redis). Env avtomatik qo'shiladi.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = 'novoy:megaroot:server';
const mem = (globalThis.__novoyMem ??= { v: null });

export const storageKind = () => (URL_ && TOKEN ? 'redis' : 'memory');

async function cmd(args) {
  const r = await fetch(URL_, { method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(args) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
export async function getServer() {
  if (storageKind() === 'memory') return mem.v;
  const v = await cmd(['GET', KEY]);
  return v ? JSON.parse(v) : null;
}
export async function setServer(v) {
  if (storageKind() === 'memory') { mem.v = v; return; }
  await cmd(['SET', KEY, JSON.stringify(v)]);
}
