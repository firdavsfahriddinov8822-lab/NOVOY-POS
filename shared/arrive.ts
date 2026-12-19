// Dastavchik do'konga yetib keldimi? Sof funksiya: ekran va GPS dan mustaqil.
// Yonidan o'tib ketganda ochilmaydi: 25 soniya davomida sekin va yaqin bo'lishi shart.
export interface Fix { lat: number; lng: number; acc?: number; speed?: number; ts: number }
export interface Stop { id: string; lat: number; lng: number; /** zakaz raqami; yangi zakaz tushsa yangi imkon */ order?: string }
type Mark = { st: 'open' | 'left' | 'later'; opens: number; far?: number; back?: boolean };
export interface ArriveState { day: string; win: Fix[]; marks: Record<string, Mark> }
export type ArriveAction = { type: 'open'; ids: string[] } | { type: 'close'; id: string } | null;

export const RADIUS = 60, WINDOW = 25_000, MIN_FIXES = 15, SLOW = 1.4, MAX_ACC = 25, LEAVE = 120, FAR = 300, FAR_MS = 180_000, MAX_OPENS = 2;
export const newArrive = (day: string): ArriveState => ({ day, win: [], marks: {} });
export const stopKey = (s: { id: string; order?: string }) => s.id + '|' + (s.order ?? '');

export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371000;
}
const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** busy — ekranda boshqa oyna ochiq: hozir ochilmaydi, lekin imkon saqlanib qoladi */
export function step(prev: ArriveState, fix: Fix, stops: Stop[], day: string, busy = false): { state: ArriveState; action: ArriveAction } {
  const s: ArriveState = prev.day === day ? { day, win: prev.win, marks: { ...prev.marks } } : newArrive(day);
  if (s.win.length && fix.ts <= s.win[s.win.length - 1].ts) return { state: s, action: null };
  s.win = [...s.win, fix].filter(f => fix.ts - f.ts <= WINDOW);

  let action: ArriveAction = null;
  for (const p of stops) {
    const k = stopKey(p), m = s.marks[k]; if (!m || m.st === 'later') continue;
    const d = metres(fix, p);
    if (m.st === 'open') { if (d > LEAVE + (fix.acc ?? 0)) { s.marks[k] = { st: 'left', opens: m.opens }; action = { type: 'close', id: p.id }; } }
    else if (!m.back) { // 300 m dan uzoqda uzluksiz 3 daqiqa bo'lsa, qaytganda yana ochilishi mumkin
      if (d <= FAR) s.marks[k] = { st: 'left', opens: m.opens };
      else if (!m.far) s.marks[k] = { ...m, far: fix.ts };
      else if (fix.ts - m.far >= FAR_MS) s.marks[k] = { ...m, back: true };
    }
  }
  if (action || busy) return { state: s, action };

  const w = s.win;
  if (w.length < MIN_FIXES || fix.ts - w[0].ts < WINDOW * 0.88) return { state: s, action: null };
  if (median(w.map(f => f.acc ?? 999)) > MAX_ACC) return { state: s, action: null };
  if (w.filter(f => f.speed !== undefined && f.speed < SLOW).length < w.length * 0.8) return { state: s, action: null };
  const c = { lat: median(w.map(f => f.lat)), lng: median(w.map(f => f.lng)) };
  const ready = (p: Stop) => { const m = s.marks[stopKey(p)]; return !m || (m.st === 'left' && !!m.back && m.opens < MAX_OPENS); };
  const near = stops.filter(ready).map(p => ({ p, d: metres(c, p) })).filter(x => x.d <= RADIUS).sort((a, b) => a.d - b.d);
  if (!near.length) return { state: s, action: null };
  const acc = median(w.map(f => f.acc ?? 0));
  const pick = near.filter(x => x.d - near[0].d < acc).map(x => x.p);
  for (const p of pick) { const k = stopKey(p); s.marks[k] = { st: 'open', opens: (s.marks[k]?.opens ?? 0) + 1 }; }
  s.win = [];
  return { state: s, action: { type: 'open', ids: pick.map(p => p.id) } };
}
/** "Hozir emas": bugun shu zakaz uchun o'zi ochilmaydi */
export const later = (s: ArriveState, p: { id: string; order?: string }): ArriveState => ({ ...s, marks: { ...s.marks, [stopKey(p)]: { st: 'later', opens: s.marks[stopKey(p)]?.opens ?? 0 } } });
