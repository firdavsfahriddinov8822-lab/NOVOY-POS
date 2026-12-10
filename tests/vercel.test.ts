import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

// Upstash REST soxtasi
const store = new Map<string, string>();
const up = http.createServer((req, res) => { let b = ''; req.on('data', c => (b += c)); req.on('end', () => { const [cmd, k, v] = JSON.parse(b); let result: unknown = null; if (cmd === 'SET') { store.set(k, v); result = 'OK'; } if (cmd === 'GET') result = store.get(k) ?? null; res.end(JSON.stringify({ result })); }); });

function mock(method: string, body?: unknown, headers: Record<string, string> = {}) {
  const res: any = { code: 0, body: null, status(c: number) { this.code = c; return this; }, json(b: unknown) { this.body = b; return this; }, end() { return this; } };
  return [{ method, body, headers }, res] as const;
}

test('Vercel: register → server (Upstash orqali)', async () => {
  await new Promise<void>(r => up.listen(0, r));
  process.env.KV_REST_API_URL = `http://127.0.0.1:${(up.address() as any).port}`;
  process.env.KV_REST_API_TOKEN = 't'; process.env.NOVOY_SECRET = 'abc';
  // @ts-ignore — oddiy JS (Vercel funksiyasi)
  const reg = (await import('../vercel/api/register.js')).default;
  // @ts-ignore
  const get = (await import('../vercel/api/server.js')).default;
  let [q, r] = mock('POST', { url: 'https://x.trycloudflare.com', lan: ['http://192.168.1.5:8787'] }, { 'x-novoy-secret': 'nope' });
  await reg(q, r); assert.equal(r.code, 401);
  [q, r] = mock('POST', { url: 'https://x.trycloudflare.com', lan: ['http://192.168.1.5:8787'], version: '3.0.0' }, { 'x-novoy-secret': 'abc' });
  await reg(q, r); assert.equal(r.code, 200);
  [q, r] = mock('GET'); await get(q, r);
  assert.equal(r.body.url, 'https://x.trycloudflare.com'); assert.equal(r.body.online, true); assert.deepEqual(r.body.lan, ['http://192.168.1.5:8787']);
  up.close();
});
