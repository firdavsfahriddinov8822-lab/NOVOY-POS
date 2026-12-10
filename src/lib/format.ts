import { TZ } from '../../shared/types.ts';

export const som = (n: number | undefined) => {
  const v = Math.round(n ?? 0);
  const s = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (v < 0 ? '−' : '') + s;
};
export const num = (n: number | undefined) => {
  const v = n ?? 0;
  return Number.isInteger(v) ? som(v) : v.toFixed(2).replace(/\.?0+$/, '');
};
const pad = (n: number) => String(n).padStart(2, '0');
const local = (ts: number) => new Date(ts + TZ);
export const time = (ts: number) => { const d = local(ts); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
export const date = (ts: number) => { const d = local(ts); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
export const dateFull = (ts: number) => { const d = local(ts); return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`; };
export const dt = (ts: number) => `${date(ts)}, ${time(ts)}`;
export const dayLabel = (key: string) => { const [, m, d] = key.split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; };
export const todayKey = () => new Date(Date.now() + TZ).toISOString().slice(0, 10);
export const shiftDay = (key: string, n: number) => new Date(Date.parse(key) + n * 86_400_000).toISOString().slice(0, 10);
export function ago(ts?: number) {
  if (!ts) return '—';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'hozirgina';
  if (s < 3600) return `${Math.floor(s / 60)} daq oldin`;
  if (s < 86400) return `${Math.floor(s / 3600)} soat oldin`;
  return date(ts);
}
export const phoneFmt = (p?: string) => {
  const d = (p ?? '').replace(/\D/g, '');
  if (d.length !== 12) return p ?? '';
  return `+998 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`;
};
export const initials = (n?: string) => (n ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]!.toUpperCase()).join('') || '?';
export const uid = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));
export const toNum = (s: string | number) => { const v = Number(String(s).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(v) ? v : 0; };

// Summani so'z bilan (chek uchun)
const ONES = ['', 'bir', 'ikki', 'uch', 'to‘rt', 'besh', 'olti', 'yetti', 'sakkiz', 'to‘qqiz'];
const TENS = ['', 'o‘n', 'yigirma', 'o‘ttiz', 'qirq', 'ellik', 'oltmish', 'yetmish', 'sakson', 'to‘qson'];
function tri(n: number): string[] {
  const o: string[] = [];
  if (n >= 100) { o.push(ONES[Math.floor(n / 100)], 'yuz'); n %= 100; }
  if (n >= 10) { o.push(TENS[Math.floor(n / 10)]); n %= 10; }
  if (n > 0) o.push(ONES[n]);
  return o;
}
export function words(n: number): string {
  n = Math.round(n);
  if (n === 0) return 'nol';
  const out: string[] = [];
  if (n < 0) { out.push('minus'); n = -n; }
  const units: [number, string][] = [[1e9, 'milliard'], [1e6, 'million'], [1e3, 'ming']];
  for (const [v, w] of units) if (n >= v) { out.push(...tri(Math.floor(n / v)), w); n %= v; }
  out.push(...tri(n));
  return out.join(' ');
}
