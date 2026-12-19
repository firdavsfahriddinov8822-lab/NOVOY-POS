import { useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { coverCar } from '../../lib/short.ts';
import { Sheet, MoneyInput, Stepper, Seg, cx } from '../../ui/kit.tsx';
import { breadsOf, sumQty, lines } from '../../lib/sel.ts';
import { priceFor } from '../../../shared/reducer.ts';
import { som } from '../../lib/format.ts';
import { PAY_LABEL, type Line, type Order, type PayMethod, type BizEvent } from '../../../shared/types.ts';
import { MapPin } from 'lucide-react';

export interface Visit { shopId: string; order?: Order; auto?: boolean }
type Q = Record<string, number>;
interface Draft { shopId: string; orderId?: string; qty: Q; ret: Q; at: number }
const DKEY = 'novoy.draft';
export const readDraft = (): Draft | null => {
  try { const d = JSON.parse(localStorage.getItem(DKEY) ?? 'null') as Draft | null; return d && Date.now() - d.at < 12 * 3600_000 ? d : null; } catch { return null; }
};
export const dropDraft = () => localStorage.removeItem(DKEY);

/** Yetib kelganda (yoki qo'lda) ochiladi: do'kon nomi → non turi → soni → pul. O'zi hech narsa saqlamaydi. */
export function DeliverSheet({ v, onClose, onSaved }: { v: Visit; onClose: () => void; onSaved: () => void }) {
  const e = useEngine(); const s = e.state; const shop = s.shops[v.shopId]; const breads = breadsOf(s);
  const [init] = useState(() => { const d = readDraft(); return d && d.shopId === v.shopId && d.orderId === v.order?.id ? d : null; });
  const [qty, setQ] = useState<Q>(init?.qty ?? Object.fromEntries((v.order?.items ?? []).map(i => [i.breadId, i.qty])));
  const [ret, setR] = useState<Q>(init?.ret ?? {});
  const [sel, setSel] = useState(Object.keys(qty)[0] ?? breads[0]?.id ?? '');
  const [more, setMore] = useState(false), [showRet, setShowRet] = useState(false), [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'today' | 'full' | 'part'>('today');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [paidIn, setPaidIn] = useState<number | ''>(''); const [note, setNote] = useState('');
  const keep = (q: Q, r: Q) => localStorage.setItem(DKEY, JSON.stringify({ shopId: v.shopId, orderId: v.order?.id, qty: q, ret: r, at: Date.now() } satisfies Draft));
  const setQty = (id: string, n: number) => { const q = { ...qty, [id]: n }; setQ(q); keep(q, ret); };
  const setRet = (id: string, n: number) => { const r = { ...ret, [id]: n }; setR(r); keep(qty, r); };

  const toLines = (m: Q): Line[] => Object.entries(m).filter(([, q]) => q > 0).map(([breadId, q]) => ({ breadId, qty: q, price: priceFor(s, v.shopId, breadId) }));
  const sum = (l: Line[]) => l.reduce((a, i) => a + i.qty * i.price, 0);
  const items = toLines(qty), returned = toLines(ret);
  const today = sum(items) - sum(returned), prev = s.shopDebt[v.shopId] ?? 0;
  const due = Math.max(prev + today, 0), todayPay = Math.max(Math.min(today, due), 0);
  const car = s.courierStock[e.me!.id] ?? {};
  const [last] = useState(() => {
    if (v.order) return undefined;
    const all = e.history().filter((x): x is Extract<BizEvent, { type: 'delivery.complete' }> => x.type === 'delivery.complete' && x.shopId === v.shopId && x.items.length > 0 && !s.reversed[x.id]);
    return all.at(-1);
  });
  const loc = e.myLoc && Date.now() - e.myLoc.ts < 120_000 ? e.myLoc : null;

  const save = async (paid: number, how: PayMethod) => {
    if (busy) return;
    if (!items.length && !returned.length) return e.toast('Non sonini kiriting', 'err');
    setBusy(true);
    try {
      if (!(await coverCar(items))) return;
      const ok = e.emit({
        type: 'delivery.complete', shopId: v.shopId, orderId: v.order?.id, items, returned: returned.length ? returned : undefined,
        paid, method: paid ? how : 'debt', note: note.trim() || undefined,
        v: s.settings.flow ? 2 : undefined, how: v.auto ? 'auto' : 'manual',
        at: loc ? { lat: loc.lat, lng: loc.lng, acc: Math.round(loc.acc ?? 0) } : undefined, nogps: loc ? undefined : true,
      });
      if (ok) { dropDraft(); e.toast(items.length ? `${shop?.name}: ${sumQty(items)} ta non berildi ✓` : 'Saqlandi ✓'); onSaved(); }
    } finally { setBusy(false); }
  };
  const part = mode === 'full' ? due : mode === 'today' ? todayPay : Math.min(Number(paidIn) || 0, due);

  return (
    <Sheet open onClose={onClose} title={shop?.name ?? 'Do‘kon'} footer={<div className="w-full space-y-2">
      {!more ? <>
        {todayPay > 0 && <button className="btn btn-primary btn-lg w-full rounded-2xl" disabled={busy} onClick={() => save(todayPay, 'cash')}>{som(todayPay)} pul oldim</button>}
        <button className={cx('btn h-13 w-full rounded-2xl', todayPay <= 0 && 'btn-primary')} disabled={busy || !(items.length + returned.length)} onClick={() => save(0, 'debt')}>{todayPay > 0 ? 'Pul olmadim, qarzga' : 'Saqlash'}</button>
        <div className="flex justify-between"><button className="btn btn-ghost h-12 px-2" onClick={() => setMore(true)}>Boshqa summa / Click</button><button className="btn btn-ghost h-12 px-2" onClick={onClose}>Hozir emas</button></div>
      </> : <button className="btn btn-primary btn-lg w-full rounded-2xl" disabled={busy || !part} onClick={() => save(part, method)}>{som(part)} so‘m oldim · {PAY_LABEL[method]}</button>}
    </div>}>
      {shop && !shop.lat && loc && (loc.acc ?? 99) <= 50 && <div className="rounded-2xl bg-base-200 p-3 flex items-center gap-3">
        <MapPin size={20} className="text-primary shrink-0" /><span className="grow text-sm font-semibold">Do‘kon shu yerdami?</span>
        <button className="btn btn-primary h-12" onClick={() => e.emit({ type: 'shop.locate', shopId: v.shopId, lat: loc.lat, lng: loc.lng }) && e.toast('Joyi belgilandi ✓')}>Ha, belgila</button>
      </div>}
      {v.order?.note && <div className="text-sm rounded-2xl bg-base-200 p-3">📝 {v.order.note}</div>}
      <div className="font-bold text-sm">Non turini tanlang</div>
      <div className="flex flex-wrap gap-2">{breads.map(b => <button key={b.id} className={cx('btn h-12', sel === b.id && 'btn-primary')} onClick={() => setSel(b.id)}>{b.name}{qty[b.id] ? <b className="num">{qty[b.id]}</b> : null}</button>)}</div>
      {s.breads[sel] && <div className="rounded-2xl bg-base-200 p-3 space-y-3">
        <div className="flex justify-between text-sm"><b>{s.breads[sel].name}: nechta?</b><span className="opacity-65 num">Mashinada {Math.max(car[sel] ?? 0, 0)}</span></div>
        <div className="flex justify-center"><Stepper big value={qty[sel] ?? 0} onChange={n => setQty(sel, n)} /></div>
        <div className="grid grid-cols-3 gap-2">{[10, 50, 100].map(k => <button key={k} className="btn h-12 num" onClick={() => setQty(sel, (qty[sel] ?? 0) + k)}>+{k}</button>)}</div>
      </div>}
      {last && !items.length && <div className="text-sm opacity-70">O‘tgan safar: {lines(s, last.items)}</div>}
      {items.length > 0 && <div className="font-bold">{lines(s, items)}</div>}
      <button className="flex justify-between items-center w-full h-12 text-sm font-semibold" onClick={() => setShowRet(!showRet)}><span>Qaytgan non: {sumQty(returned)}</span><span className="text-primary">{showRet ? 'Yopish' : 'O‘zgartirish'}</span></button>
      {showRet && <div className="rounded-2xl bg-base-200 p-2 divide-y divide-base-300/60">{breads.map(b => <div key={b.id} className="flex items-center gap-3 py-1.5 px-1"><span className="grow text-sm font-semibold">{b.name}</span><Stepper value={ret[b.id] ?? 0} onChange={n => setRet(b.id, n)} /></div>)}</div>}
      <div className="flex justify-between items-baseline"><span className="font-bold">Bugun</span><b className="num text-xl">{som(today)} so‘m</b></div>
      {prev > 0 && <div className="flex justify-between text-sm"><span className="opacity-70">Oldingi qarz</span><span className="num font-bold">{som(prev)}</span></div>}
      {more && <div className="space-y-3 pt-3 border-t border-base-300">
        <Seg value={mode} onChange={setMode} items={[['today', 'Bugungisi'], ['full', 'Qarzi bilan'], ['part', 'Boshqa']]} />
        {mode === 'part' && <MoneyInput value={paidIn} onChange={setPaidIn} placeholder="Qancha oldingiz" />}
        <div className="grid grid-cols-4 gap-2">{(['cash', 'card', 'click', 'payme'] as const).map(m => <button key={m} className={cx('btn h-12 px-1', method === m && 'btn-primary')} onClick={() => setMethod(m)}>{PAY_LABEL[m]}</button>)}</div>
        <input className="input" value={note} maxLength={200} onChange={x => setNote(x.target.value)} placeholder="Izoh (ixtiyoriy)" />
        <button className="btn btn-ghost h-12 w-full" onClick={() => setMore(false)}>Orqaga</button>
      </div>}
    </Sheet>
  );
}
