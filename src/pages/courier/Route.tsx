import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useEngine, engine } from '../../lib/engine.ts';
import { Page, Card, Sheet, Field, MoneyInput, Stepper, Empty, Seg, cx } from '../../ui/kit.tsx';
import { breadsOf, carTotal, openOrders, shopsOf, lines, sumQty } from '../../lib/sel.ts';
import { priceFor } from '../../../shared/reducer.ts';
import { som, ago } from '../../lib/format.ts';
import { distanceM, speak, watchGps, openLocationSettings } from '../../lib/native.ts';
import { PAY_LABEL, type Line, type Order, type PayMethod } from '../../../shared/types.ts';
import { Navigation, CheckCircle2, MapPin, Phone, Volume2, Plus } from 'lucide-react';
import type { Marker } from '../../ui/MapView.tsx';

const MapView = lazy(() => import('../../ui/MapView.tsx'));

/** Dastavchik GPS kuzatuvi — doim yoqilgan bo'lishi shart. O'chsa, ilova bloklanadi. */
export function CourierTracker() {
  const last = useRef(0);
  const [err, setErr] = useState<string | null>(null);
  const [noFix, setNoFix] = useState(false);
  const [run, setRun] = useState(0);
  useEffect(() => {
    setErr(null); setNoFix(false);
    const t = setTimeout(() => { if (!engine.myLoc || Date.now() - engine.myLoc.ts > 60_000) setNoFix(true); }, 40_000);
    const stop = watchGps(p => {
      setErr(null); setNoFix(false); (engine as any).gpsError = undefined;
      const prev = engine.myLoc;
      const moved = prev ? distanceM(prev, p) : 1e9;
      engine.myLoc = p;
      if (Date.now() - last.current > 15_000 || moved > 40) { last.current = Date.now(); engine.sendLoc(p); engine.changed(); }
    }, e => { setErr(e); (engine as any).gpsError = e; engine.changed(); });
    return () => { clearTimeout(t); stop(); };
  }, [run]);
  if (!err && !noFix) return null;
  return (
    <div className="fixed inset-0 z-[95] bg-base-100 flex flex-col items-center justify-center p-8 text-center safe-t">
      <div className="size-24 rounded-[2rem] bg-error/12 text-error grid place-items-center mb-5 animate-pulse"><MapPin size={46} /></div>
      <h1 className="text-2xl font-extrabold">GPS yoqilmagan</h1>
      <p className="opacity-70 mt-2 max-w-xs">{err ?? 'Joylashuv aniqlanmayapti.'} Dastavchik uchun GPS doim yoqilgan bo‘lishi shart — novvoyxona va do‘konlar sizni xaritada ko‘rib turadi.</p>
      <ol className="text-sm text-left mt-5 space-y-1.5 opacity-80 list-decimal list-inside">
        <li>Telefonda <b>Joylashuv (GPS)</b> ni yoqing</li>
        <li>NOVOY’ga <b>“Har doim ruxsat”</b> bering</li>
        <li>Pastdagi “Qayta tekshirish” ni bosing</li>
      </ol>
      <div className="flex flex-col gap-2 w-full max-w-xs mt-6">
        <button className="btn btn-primary btn-lg rounded-2xl" onClick={() => setRun(r => r + 1)}>Qayta tekshirish</button>
        <button className="btn rounded-2xl" onClick={() => openLocationSettings()}>Sozlamalarni ochish</button>
      </div>
    </div>
  );
}

export default function Route() {
  const e = useEngine(); const s = e.state; const me = e.me!;
  const [deliver, setDeliver] = useState<{ shopId: string; order?: Order } | null>(null);
  const [walk, setWalk] = useState(false);
  const announced = useRef(new Set<string>());
  const pos = e.myLoc;
  const orders = openOrders(s).filter(o => o.courierId === me.id || (!o.courierId && s.shops[o.shopId]?.courierId === me.id));
  const unassigned = openOrders(s).filter(o => !o.courierId && !s.shops[o.shopId]?.courierId);
  const stops = useMemo(() => orders.map(o => ({ o, shop: s.shops[o.shopId], d: pos && s.shops[o.shopId]?.lat ? distanceM(pos, { lat: s.shops[o.shopId].lat!, lng: s.shops[o.shopId].lng! }) : null }))
    .sort((a, b) => (a.d ?? 1e12) - (b.d ?? 1e12)), [e.ver]);
  const next = stops[0];
  useEffect(() => {
    if (next?.d != null && next.d < 150 && !announced.current.has(next.o.id)) { announced.current.add(next.o.id); speak(`${next.shop?.name} do‘koniga yetib keldingiz. ${sumQty(next.o.items)} ta non.`); }
  }, [next?.d]);
  const markers: Marker[] = stops.filter(x => x.shop?.lat).map((x, i) => ({ id: x.o.id, lat: x.shop!.lat!, lng: x.shop!.lng!, color: i === 0 ? '#bd6f12' : '#8a7a68', emoji: String(i + 1), label: `${x.shop!.name} · ${sumQty(x.o.items)} ta` }));
  if (pos) markers.push({ id: 'me', lat: pos.lat, lng: pos.lng, color: '#0f7f62', emoji: '🚚', label: 'Siz', pulse: true });
  const gpsErr = (e as any).gpsError as string | undefined;

  return (
    <Page title="Yo‘l" sub={`${orders.length} ta manzil · mashinada ${carTotal(s, me.id)} ta`} actions={<button className="btn btn-sm" onClick={() => setWalk(true)}><Plus size={16} />Buyurtmasiz</button>}>
      {!pos && <div className="alert rounded-2xl py-2.5 text-sm"><MapPin size={18} />{gpsErr ?? 'Joylashuv aniqlanmoqda… GPS’ni yoqing va ruxsat bering.'}</div>}
      {next ? <div className="hero-grad rounded-[1.5rem] p-5">
        <div className="text-xs font-bold opacity-80">Keyingi manzil{next.d != null && ` · ${next.d < 1000 ? Math.round(next.d) + ' m' : (next.d / 1000).toFixed(1) + ' km'}`}</div>
        <div className="text-2xl font-extrabold mt-0.5">{next.shop?.name}</div>
        <div className="text-sm opacity-85">{next.shop?.address}</div>
        <div className="mt-2 font-semibold">{lines(s, next.o.items)}</div>
        {next.o.note && <div className="text-sm opacity-85 mt-1">📝 {next.o.note}</div>}
        <div className="flex gap-2 mt-4">
          {next.shop?.lat && <a className="btn bg-white/20 border-0 text-white grow" target="_blank" href={`https://yandex.uz/maps/?rtext=${pos ? pos.lat + ',' + pos.lng : ''}~${next.shop.lat},${next.shop.lng}&rtt=auto`}><Navigation size={17} />Yo‘l</a>}
          {next.shop?.phone && <a className="btn bg-white/20 border-0 text-white btn-square" href={'tel:+' + next.shop.phone}><Phone size={17} /></a>}
          <button className="btn bg-white text-primary border-0 grow" onClick={() => setDeliver({ shopId: next.o.shopId, order: next.o })}><CheckCircle2 size={17} />Yetkazish</button>
        </div>
      </div> : <Card><Empty title="Hammasi yetkazildi" text="Yangi buyurtma kelsa shu yerda chiqadi" icon={<CheckCircle2 size={26} />} /></Card>}
      {markers.length > 0 && <Card pad={false}><div className="p-3"><Suspense fallback={<div className="h-[300px] skeleton" />}><MapView markers={markers} height={300} /></Suspense></div></Card>}
      {stops.length > 1 && <Card title="Barcha manzillar">
        <div className="divide-y divide-base-300/60">{stops.map((x, i) => (
          <div key={x.o.id} className="flex items-center gap-3 py-2.5">
            <span className={cx('size-8 rounded-full grid place-items-center font-extrabold text-sm', i === 0 ? 'bg-primary text-primary-content' : 'bg-base-200')}>{i + 1}</span>
            <div className="grow min-w-0"><div className="font-bold truncate">{x.shop?.name}</div><div className="text-xs opacity-60 truncate">{lines(s, x.o.items)}{x.d != null && ` · ${(x.d / 1000).toFixed(1)} km`}</div></div>
            <button className="btn btn-sm btn-primary" onClick={() => setDeliver({ shopId: x.o.shopId, order: x.o })}>Yetkazish</button>
          </div>))}</div>
      </Card>}
      {unassigned.length > 0 && <Card title="Biriktirilmagan buyurtmalar"><div className="divide-y divide-base-300/60">{unassigned.map(o => <div key={o.id} className="flex items-center gap-3 py-2"><div className="grow"><div className="font-bold">{s.shops[o.shopId]?.name}</div><div className="text-xs opacity-60">{lines(s, o.items)}</div></div><button className="btn btn-xs" onClick={() => setDeliver({ shopId: o.shopId, order: o })}>Olaman</button></div>)}</div></Card>}
      <div className="flex justify-between text-xs opacity-60 px-1"><span>{pos ? `GPS ✓ · ${ago(pos.ts)}${pos.acc ? ` · ±${Math.round(pos.acc)} m` : ''}` : 'GPS yo‘q'}</span><button className="flex items-center gap-1" onClick={() => speak('Ovoz ishlayapti')}><Volume2 size={13} />Ovoz sinovi</button></div>
      <DeliverSheet v={deliver} onClose={() => setDeliver(null)} />
      <Sheet open={walk} onClose={() => setWalk(false)} title="Buyurtmasiz yetkazish">
        <div className="divide-y divide-base-300/60">{shopsOf(s).map(x => <button key={x.id} className="flex justify-between w-full py-3 text-left" onClick={() => { setWalk(false); setDeliver({ shopId: x.id }); }}><span className="font-bold">{x.name}</span><span className="num text-sm opacity-60">{som(s.shopDebt[x.id] ?? 0)}</span></button>)}</div>
      </Sheet>
    </Page>
  );
}

export function DeliverSheet({ v, onClose }: { v: { shopId: string; order?: Order } | null; onClose: () => void }) {
  const e = useEngine(); const s = e.state;
  const [qty, setQty] = useState<Record<string, number>>({});
  const [ret, setRet] = useState<Record<string, number>>({});
  const [mode, setMode] = useState<'today' | 'full' | 'part' | 'debt'>('today');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [paidIn, setPaidIn] = useState<number | ''>('');
  const [note, setNote] = useState('');
  const [showRet, setShowRet] = useState(false);
  const [lastV, setLastV] = useState<typeof v>(null);
  if (v !== lastV) { setLastV(v); setQty(Object.fromEntries((v?.order?.items ?? []).map(i => [i.breadId, i.qty]))); setRet({}); setMode('today'); setPaidIn(''); setNote(''); setShowRet(false); }
  if (!v) return null;
  const shop = s.shops[v.shopId];
  const items: Line[] = Object.entries(qty).filter(([, q]) => q > 0).map(([breadId, q]) => ({ breadId, qty: q, price: priceFor(s, v.shopId, breadId) }));
  const returned: Line[] = Object.entries(ret).filter(([, q]) => q > 0).map(([breadId, q]) => ({ breadId, qty: q, price: priceFor(s, v.shopId, breadId) }));
  const today = items.reduce((a, i) => a + i.qty * i.price, 0) - returned.reduce((a, i) => a + i.qty * i.price, 0);
  const prev = s.shopDebt[v.shopId] ?? 0;
  const due = Math.max(prev + today, 0);
  const paid = mode === 'today' ? Math.max(Math.min(today, due), 0) : mode === 'full' ? due : mode === 'debt' ? 0 : Math.min(Number(paidIn) || 0, due);
  const car = s.courierStock[e.me!.id] ?? {};
  const save = () => {
    if (!items.length && !returned.length) return e.toast('Non sonini kiriting', 'err');
    const ok = e.emit({ type: 'delivery.complete', shopId: v.shopId, orderId: v.order?.id, items, returned: returned.length ? returned : undefined, paid, method: paid ? method : 'debt', note: note.trim() || undefined });
    if (ok) { e.toast('Yetkazildi ✓'); onClose(); }
  };
  return (
    <Sheet open onClose={onClose} title={`Yetkazish: ${shop?.name ?? ''}`} footer={<button className="btn btn-primary btn-lg w-full rounded-2xl" onClick={save}><CheckCircle2 size={20} />Yetkazildi · {som(paid)} so‘m olindi</button>}>
      <div className="divide-y divide-base-300/60">{breadsOf(s).map(b => (
        <div key={b.id} className="flex items-center gap-3 py-2"><span className="size-2.5 rounded-full" style={{ background: b.color }} /><div className="grow min-w-0"><div className="font-bold text-sm">{b.name}</div><div className="text-xs opacity-55 num">{som(priceFor(s, v.shopId, b.id))} · mashinada {car[b.id] ?? 0}</div></div><Stepper value={qty[b.id] ?? 0} onChange={q => setQty({ ...qty, [b.id]: q })} /></div>
      ))}</div>
      <button className="btn btn-sm btn-ghost" onClick={() => setShowRet(!showRet)}>↩ Qaytgan non {sumQty(returned) ? `(${sumQty(returned)})` : ''}</button>
      {showRet && <div className="rounded-2xl bg-base-200 p-2 divide-y divide-base-300/60">{breadsOf(s).map(b => <div key={b.id} className="flex items-center gap-3 py-1.5 px-1"><span className="grow text-sm font-semibold">{b.name}</span><Stepper value={ret[b.id] ?? 0} onChange={q => setRet({ ...ret, [b.id]: q })} /></div>)}</div>}
      <div className="rounded-2xl bg-base-200 p-4 space-y-1.5 text-sm">
        <div className="flex justify-between"><span className="opacity-70">Bugungi summa</span><b className="num">{som(today)}</b></div>
        <div className="flex justify-between"><span className="opacity-70">Oldingi qarz</span><b className="num">{som(prev)}</b></div>
        <div className="flex justify-between text-base pt-1 border-t border-base-300"><span className="font-bold">Jami to‘lanishi kerak</span><b className="num text-lg">{som(due)}</b></div>
      </div>
      <Seg value={mode} onChange={setMode} items={[['today', 'Bugungisi'], ['full', 'To‘liq'], ['part', 'Qisman'], ['debt', 'Qarzga']]} />
      {mode === 'part' && <MoneyInput value={paidIn} onChange={setPaidIn} placeholder="Qancha oldingiz" />}
      {paid > 0 && <Field label="To‘lov turi"><div className="grid grid-cols-4 gap-2">{(['cash', 'card', 'click', 'payme'] as const).map(m => <button key={m} className={cx('btn btn-sm', method === m && 'btn-primary')} onClick={() => setMethod(m)}>{PAY_LABEL[m]}</button>)}</div></Field>}
      <div className="flex justify-between font-bold"><span>Qolgan qarz</span><span className={cx('num', due - paid > 0 ? 'text-error' : 'text-success')}>{som(due - paid)} so‘m</span></div>
      <input className="input" value={note} onChange={x => setNote(x.target.value)} placeholder="Izoh (ixtiyoriy)" />
    </Sheet>
  );
}
