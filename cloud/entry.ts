// Vercel funksiyasi: barcha /api/* so'rovlari shu yerga keladi (vercel.json rewrite)
import { handle } from './app.ts';
const run = (req: Request) => {
  const u = new URL(req.url);
  const p = u.searchParams.get('__p');
  if (p !== null) { u.pathname = '/api/' + p; u.searchParams.delete('__p'); req = new Request(u, req); }
  return handle(req);
};
export const GET = run, POST = run, PUT = run, PATCH = run, DELETE = run, OPTIONS = run;
export const maxDuration = 30;
