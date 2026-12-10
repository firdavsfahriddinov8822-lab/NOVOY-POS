// Upstash Redis REST API ning testlar uchun xotiradagi nusxasi (pipeline bilan)
import http from 'node:http';
export function startMockUpstash(port = 0) {
  const kv = new Map(), exp = new Map();
  const alive = k => { const e = exp.get(k); if (e && e < Date.now()) { kv.delete(k); exp.delete(k); } return kv.has(k); };
  const get = (k, def) => (alive(k) ? kv.get(k) : def);
  const zrange = (z, min, max) => { const lo = min === '-inf' ? -Infinity : min.startsWith('(') ? +min.slice(1) + 1e-9 : +min; const hi = max === '+inf' ? Infinity : max.startsWith('(') ? +max.slice(1) - 1e-9 : +max; return [...z].filter(([, s]) => s >= lo && s <= hi).sort((a, b) => a[1] - b[1]); };
  const run = ([c, ...a]) => {
    c = c.toUpperCase();
    switch (c) {
      case 'GET': return get(a[0], null);
      case 'SET': { const nx = a.includes('NX'); if (nx && alive(a[0])) return null; kv.set(a[0], a[1]); exp.delete(a[0]); const px = a.indexOf('PX'), ex = a.indexOf('EX'); if (px > 0) exp.set(a[0], Date.now() + +a[px + 1]); if (ex > 0) exp.set(a[0], Date.now() + 1000 * +a[ex + 1]); return 'OK'; }
      case 'MGET': return a.map(k => { const v = get(k, null); return typeof v === 'string' ? v : null; });
      case 'DEL': { let n = 0; for (const k of a) if (kv.delete(k)) n++; return n; }
      case 'INCR': { const v = +(get(a[0], 0)) + 1; kv.set(a[0], String(v)); return v; }
      case 'EXPIRE': if (alive(a[0])) exp.set(a[0], Date.now() + 1000 * +a[1]); return 1;
      case 'TTL': return alive(a[0]) ? Math.ceil(((exp.get(a[0]) ?? Date.now()) - Date.now()) / 1000) : -2;
      case 'HSET': { const h = get(a[0], new Map()); for (let i = 1; i < a.length; i += 2) h.set(a[i], a[i + 1]); kv.set(a[0], h); return 1; }
      case 'HGET': return get(a[0], new Map()).get(a[1]) ?? null;
      case 'HDEL': { const h = get(a[0], new Map()); let n = 0; for (const f of a.slice(1)) if (h.delete(f)) n++; return n; }
      case 'HGETALL': return [...get(a[0], new Map())].flat();
      case 'ZADD': { const z = get(a[0], new Map()); z.set(a[2], +a[1]); kv.set(a[0], z); return 1; }
      case 'ZRANGEBYSCORE': return zrange(get(a[0], new Map()), a[1], a[2]).map(([m]) => m);
      case 'ZREMRANGEBYSCORE': { const z = get(a[0], new Map()); const r = zrange(z, a[1], a[2]); for (const [m] of r) z.delete(m); return r.length; }
      case 'ZREMRANGEBYRANK': { const z = get(a[0], new Map()); const all = [...z].sort((x, y) => x[1] - y[1]); let s = +a[1], e = +a[2]; if (s < 0) s += all.length; if (e < 0) e += all.length; const r = all.slice(Math.max(s, 0), e + 1); for (const [m] of r) z.delete(m); return r.length; }
      case 'LPUSH': { const l = get(a[0], []); l.unshift(...a.slice(1).reverse()); kv.set(a[0], l); return l.length; }
      case 'RPUSH': { const l = get(a[0], []); l.push(...a.slice(1)); kv.set(a[0], l); return l.length; }
      case 'LTRIM': { const l = get(a[0], []); let s = +a[1], e = +a[2]; if (e < 0) e += l.length; kv.set(a[0], l.slice(s, e + 1)); return 'OK'; }
      case 'LLEN': return get(a[0], []).length;
      case 'LRANGE': { const l = get(a[0], []); let s = +a[1], e = +a[2]; if (e < 0) e += l.length; return l.slice(s, e + 1); }
      case 'SADD': { const st = get(a[0], new Set()); for (const m of a.slice(1)) st.add(m); kv.set(a[0], st); return 1; }
      case 'SREM': { const st = get(a[0], new Set()); for (const m of a.slice(1)) st.delete(m); return 1; }
      case 'SMEMBERS': return [...get(a[0], new Set())];
      default: throw new Error('mock: ' + c);
    }
  };
  const stats = { cmds: 0 };
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', c => (b += c)); q.on('end', () => {
    if (q.headers.authorization !== 'Bearer t') { r.writeHead(401); return r.end('{"error":"auth"}'); }
    const body = JSON.parse(b); const list = q.url.startsWith('/pipeline') ? body : [body];
    stats.cmds += list.length;
    const out = list.map(c => { try { return { result: run(c) }; } catch (e) { return { error: e.message }; } });
    r.end(JSON.stringify(q.url.startsWith('/pipeline') ? out : out[0]));
  }); });
  return new Promise(ok => srv.listen(port, () => ok({ srv, stats, url: 'http://127.0.0.1:' + srv.address().port })));
}
