// Vercel funksiyasini mahalliy ishga tushirish: /api/* → api/novoy.js, qolgani dist/
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
export async function startLocalVercel(port, root) {
  const mod = await import(path.join(root, 'api/novoy.js'));
  const DIST = path.join(root, 'dist');
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://127.0.0.1:' + port);
    if (u.pathname.startsWith('/api/')) {
      const chunks = []; for await (const c of q) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const headers = new Headers(); for (const [k, v] of Object.entries(q.headers)) if (typeof v === 'string') headers.set(k, v);
      headers.set('x-real-ip', '93.170.' + (q.socket.remotePort % 255) + '.7'); headers.set('x-vercel-ip-city', 'Tashkent'); headers.set('x-vercel-ip-country', 'UZ');
      u.searchParams.set('__p', u.pathname.slice(5)); u.pathname = '/api/novoy';
      const req = new Request(u, { method: q.method, headers, body: ['GET', 'HEAD'].includes(q.method) ? undefined : body });
      const res = await mod[q.method](req);
      r.writeHead(res.status, Object.fromEntries(res.headers));
      if (res.body) for await (const c of res.body) r.write(c);
      return r.end();
    }
    let f = path.join(DIST, decodeURIComponent(u.pathname)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
    const t = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.woff2': 'font/woff2', '.zip': 'application/zip' }[path.extname(f)] ?? 'application/octet-stream';
    r.writeHead(200, { 'content-type': t }); fs.createReadStream(f).pipe(r);
  });
  await new Promise(ok => srv.listen(port, ok));
  return srv;
}
