// Upstash Redis REST mijozi (Vercel Marketplace → Upstash Redis). Bir so'rovda bir nechta buyruq (pipeline).
// Vercel o'zgaruvchilarga prefiks qo'shishi mumkin (masalan NOVOY_DB_KV_REST_API_URL) — har qandayini topamiz
const pick = (...suffixes: string[]) => {
  for (const sfx of suffixes) {
    if (process.env[sfx]) return process.env[sfx]!;
    const k = Object.keys(process.env).find(x => x.endsWith('_' + sfx) && !x.includes('READ_ONLY'));
    if (k && process.env[k]) return process.env[k]!;
  }
  return '';
};
const URL_ = () => pick('KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL');
const TOKEN = () => pick('KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_TOKEN');

export const redisReady = () => !!(URL_() && TOKEN());

export async function pipe(cmds: (string | number)[][]): Promise<any[]> {
  if (!cmds.length) return [];
  const r = await fetch(URL_().replace(/\/$/, '') + '/pipeline', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + TOKEN(), 'content-type': 'application/json' },
    body: JSON.stringify(cmds.map(c => c.map(String))),
  });
  if (!r.ok) throw new Error('Redis: HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const j = (await r.json()) as { result?: unknown; error?: string }[];
  return j.map(x => { if (x.error) throw new Error('Redis: ' + x.error); return x.result; });
}
export const cmd = async (...c: (string | number)[]) => (await pipe([c]))[0];
export const getJson = async <T>(k: string): Promise<T | null> => { const v = await cmd('GET', k); return v ? (JSON.parse(v as string) as T) : null; };

/** Oddiy taqsimlangan qulf (bir novvoyxona yozuvlari ketma-ket qo'llanishi uchun) */
export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const id = Math.random().toString(36).slice(2);
  for (let i = 0; i < 60; i++) {
    if (await cmd('SET', 'lock:' + key, id, 'NX', 'PX', 10_000)) {
      try { return await fn(); } finally { const cur = await cmd('GET', 'lock:' + key); if (cur === id) await cmd('DEL', 'lock:' + key); }
    }
    await new Promise(r => setTimeout(r, 80 + Math.random() * 120));
  }
  throw new Error('Server band, qayta urinib ko‘ring');
}
