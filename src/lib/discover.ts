// Serverni avtomatik topish — foydalanuvchidan IP yoki domen SO'RALMAYDI.
// 1) Ilova serverning o'zidan ochilgan bo'lsa → o'sha manzil
// 2) Vercel (mega root manzili ilovaga o'rnatilgan) → serverning hozirgi tunnel manzili + Wi‑Fi manzillari
// 3) Oxirgi ishlagan manzil (kesh)
// Qo'lda manzil faqat "Qo'shimcha sozlamalar"da (zaxira yo'li sifatida).
import config from '../../novoy.config.json';

export const IS_NATIVE = !!(window as any).Capacitor?.isNativePlatform?.();
const K_MANUAL = 'novoy.server.manual';
const K_LAST = 'novoy.server.last';
const K_REG = 'novoy.registry';

export const registryUrl = () => (localStorage.getItem(K_REG) || import.meta.env.VITE_REGISTRY_URL || config.registryUrl).replace(/\/$/, '');
export const setRegistry = (u: string) => (u ? localStorage.setItem(K_REG, u.replace(/\/$/, '')) : localStorage.removeItem(K_REG));
export const manualServer = () => localStorage.getItem(K_MANUAL) || '';
export const setManualServer = (u: string) => (u ? localStorage.setItem(K_MANUAL, normalize(u)) : localStorage.removeItem(K_MANUAL));
export const lastServer = () => localStorage.getItem(K_LAST) || '';

export function normalize(u: string): string {
  u = u.trim().replace(/\/$/, '');
  if (!u) return u;
  if (!/^https?:\/\//i.test(u)) u = (/^\d+\.\d+\.\d+\.\d+/.test(u) || u.startsWith('localhost') ? 'http://' : 'https://') + u;
  if (/^http:\/\/\d+\.\d+\.\d+\.\d+$/.test(u)) u += ':8787';
  return u;
}

export const modes = new Map<string, 'ws' | 'poll'>();
async function probe(base: string, ms: number): Promise<string> {
  const r = await fetch(base + '/api/health', { signal: AbortSignal.timeout(ms), cache: 'no-store' });
  const j = await r.json();
  if (!r.ok || j.app !== 'novoy') throw new Error('not novoy');
  modes.set(base, j.mode === 'cloud' ? 'poll' : 'ws');
  return base;
}
function firstOk(ps: Promise<string>[]): Promise<string> {
  return new Promise((ok, bad) => {
    let left = ps.length; if (!left) bad(new Error('none'));
    ps.forEach(p => p.then(ok, () => { if (--left === 0) bad(new Error('none')); }));
  });
}

// Ishlamagan manzillar (5 daqiqa chetga qo'yiladi)
const bad = new Map<string, number>();
export const markBad = (u: string) => bad.set(u, Date.now() + 5 * 60_000);
const isBad = (u: string) => (bad.get(u) ?? 0) > Date.now();

export interface DiscoverInfo { base: string; via: 'origin' | 'manual' | 'lan' | 'tunnel' | 'cache' | 'cloud' }
export interface RegistryInfo { url: string | null; lan: string[]; online: boolean; updatedAt: number | null }

export async function readRegistry(): Promise<RegistryInfo> {
  const r = await fetch(registryUrl() + '/api/server', { signal: AbortSignal.timeout(8000), cache: 'no-store' });
  if (!r.ok) throw new Error('registry ' + r.status);
  return r.json();
}

export async function discover(): Promise<DiscoverInfo> {
  // 1) brauzerda serverning o'zidan ochilgan
  // Brauzerda: sahifa serverning o'zidan ochilganmi? Yo'q bo'lsa (masalan, Vercel'dan) — shu sayt registr vazifasini bajaradi
  if (!IS_NATIVE && /^https?:$/.test(location.protocol) && !import.meta.env.DEV) {
    try { await probe(location.origin, 2500); return { base: location.origin, via: 'origin' }; } catch { /* Vercel */ }
    if (!localStorage.getItem(K_REG)) localStorage.setItem(K_REG, location.origin);
  }
  if (import.meta.env.DEV && !IS_NATIVE) return { base: import.meta.env.VITE_SERVER || 'http://localhost:8787', via: 'origin' };
  // 2) Vercel bulut serveri (asosiy yo'l): manzil ilovaga o'rnatilgan — Wi‑Fi yoki mobil internet farqi yo'q
  if (!manualServer() && !isBad(registryUrl())) { try { await probe(registryUrl(), 8000); return remember({ base: registryUrl(), via: 'cloud' }); } catch { /* noutbuk rejimi */ } }
  // 3) qo'lda berilgan (yashirin sozlama)
  const manual = manualServer();
  if (manual && !isBad(manual)) { try { await probe(manual, 4000); return remember({ base: manual, via: 'manual' }); } catch { /* davom */ } }
  // 3) Vercel → tunnel + LAN (bir vaqtda, birinchi javob bergan yutadi; Wi‑Fi tezroq)
  try {
    const reg = await readRegistry();
    const lan = reg.lan.filter(u => !isBad(u)).map(u => probe(u, 1800));
    const tun = reg.url && !isBad(reg.url) ? probe(reg.url, 7000) : Promise.reject(new Error('no url'));
    try { const b = await firstOk(lan); return remember({ base: b, via: 'lan' }); } catch { /* tunnel */ }
    const b = await tun; return remember({ base: b, via: 'tunnel' });
  } catch { /* kesh */ }
  // 4) oxirgi ishlagan
  const last = lastServer();
  if (last && !isBad(last)) { try { await probe(last, 5000); return { base: last, via: 'cache' }; } catch { /* */ } }
  throw new Error('Server topilmadi');
}
function remember(d: DiscoverInfo) { localStorage.setItem(K_LAST, d.base); return d; }
