import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useEngine, engine } from '../../lib/engine.ts';
import { useRoute } from '../../ui/store.ts';
import { TakeSheet, useMoves } from '../../ui/Moves.tsx';
import { Sheet } from '../../ui/kit.tsx';
import { carTotal, openOrders, shopsOf, lines, sumQty } from '../../lib/sel.ts';
import { distanceM, speak, watchGps, openLocationSettings, keepAwake } from '../../lib/native.ts';
import { step, later, newArrive, type ArriveState, type Stop } from '../../../shared/arrive.ts';
import { dayKey, type Order } from '../../../shared/types.ts';
import { DeliverSheet, readDraft, dropDraft, type Visit } from './Deliver.tsx';
import { MapPin, Phone, Navigation, List, CheckCircle2 } from 'lucide-react';
import type { Pin } from '../../ui/DriveMap.tsx';

const DriveMap = lazy(() => import('../../ui/DriveMap.tsx'));
const km = (d: number) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');

/** Dastavchik GPS kuzatuvi — o'chsa ogohlantiradi, lekin yozishni to'smaydi. */
export function CourierTracker() {
  const e = useEngine();
  const [page] = useRoute();
  const last = useRef(0);
  const [run, setRun] = useState(0);
  useEffect(() => {
    const set = (x: string | null) => { if (engine.gpsError !== x) { engine.gpsError = x; engine.changed(); } };
    engine.gpsRetry = () => { set(null); setRun(r => r + 1); };
    const t = setTimeout(() => { if (!engine.myLoc || Date.now() - engine.myLoc.ts > 60_000) set('Joylashuv aniqlanmayapti.'); }, 40_000);
    const stop = watchGps(p => {
      set(null);
      const prev = engine.myLoc, moved = prev ? distanceM(prev, p) : 1e9;
      engine.myLoc = p;
      if (Date.now() - last.current > 15_000 || moved > 40) { last.current = Date.now(); engine.sendLoc(p); engine.changed(); }
    }, set);
    return () => { clearTimeout(t); stop(); };
  }, [run]);
  if (!e.gpsError || page === 'route' || page === '') return null; // "Yo'l" sahifasida xarita ustida chiqadi
  return <div className="fixed inset-x-0 bottom-[64px] lg:bottom-0 z-40 p-3 safe-b"><GpsWarn /></div>;
}

function GpsWarn() {
  const e = useEngine(); if (!e.gpsError) return null;
  return (
    <div className="alert alert-warning rounded-2xl shadow-lg py-2 px-3 flex items-center gap-2 text-left">
      <MapPin size={20} className="shrink-0" />
      <div className="grow min-w-0"><div className="font-extrabold text-sm">GPS ishlamayapti</div><div className="text-xs">{e.gpsError} Yozishda davom eting.</div></div>
      <button className="btn btn-sm h-12 px-3" onClick={() => openLocationSettings()}>Sozlash</button>
      <button className="btn btn-sm h-12 px-3 btn-neutral" onClick={() => e.gpsRetry?.()}>Qayta</button>
    </div>
  );
}

const AKEY = 'novoy.arrive';
const loadArrive = (uid: string): ArriveState => {
  try { const x = JSON.parse(localStorage.getItem(AKEY) ?? 'null'); if (x?.uid === uid && x.s?.marks) return { ...x.s, win: [] }; } catch { /* buzuq yozuv */ }
  return newArrive(dayKey(Date.now()));
};

/** Yo'l davomida ekran o'chmasin (qurilma qo'llamasa, jim o'tadi) */
function useAwake() {
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null, dead = false;
    const on = async () => {
      try { if (document.hidden || (await keepAwake(true)) || dead) return; const l = await (navigator as any).wakeLock?.request('screen'); if (dead) l?.release(); else lock = l ?? null; } catch { /* ruxsat yo'q */ }
    };
    on(); document.addEventListener('visibilitychange', on);
    return () => { dead = true; document.removeEventListener('visibilitychange', on); lock?.release().catch(() => {}); keepAwake(false); };
  }, []);
}

export default function Route() {
  const e = useEngine(); const s = e.state; const me = e.me!;
  const today = dayKey(Date.now());
  const [visit, setVisit] = useState<Visit | null>(null);
  const [take, setTake] = useState<Visit | null>(null);
  const [gate, setGate] = useState<Visit | null>(null); // yuk tasdiqlangach ochiladi
  const [pick, setPick] = useState<string[] | null>(null);
  const [list, setList] = useState(false);
  const [pos, setPos] = useState(e.myLoc);
  const { wait } = useMoves();
  useAwake();

  // ---- bugungi ro'yxat ----
  const { stops, rest, done, free } = useMemo(() => {
    const due = openOrders(s).filter(o => !(o.forDate && o.forDate > today) && s.shops[o.shopId]);
    const mine = due.filter(o => o.courierId === me.id || (!o.courierId && s.shops[o.shopId].courierId === me.id));
    const visited = new Set<string>();
    for (const x of e.history()) if (x.type === 'delivery.complete' && dayKey(x.ts) === today && !s.reversed[x.id]) visited.add(x.shopId);
    const withOrder = new Set(mine.map(o => o.shopId));
    return {
      stops: mine.map(o => ({ o, shop: s.shops[o.shopId] })),
      rest: shopsOf(s).filter(x => x.courierId === me.id && !visited.has(x.id) && !withOrder.has(x.id)),
      done: shopsOf(s).filter(x => visited.has(x.id) && !withOrder.has(x.id)),
      free: due.filter(o => !o.courierId && !s.shops[o.shopId].courierId),
    };
  }, [e.ver]);
  const at = pos ?? e.myLoc;
  const dist = (x: { lat?: number; lng?: number }) => (at && x.lat ? distanceM(at, { lat: x.lat, lng: x.lng! }) : null);
  const sorted = [...stops].sort((a, b) => (dist(a.shop) ?? 1e12) - (dist(b.shop) ?? 1e12));
  const next = sorted[0], nextD = next ? dist(next.shop) : null;
  const order = sorted.map(x => x.o.id).join();
  const pins = useMemo<Pin[]>(() => {
    const p = new Map<string, Pin>();
    const put = (x: { id: string; lat?: number; lng?: number; name: string }, kind: Pin['kind'], n?: number) => { if (x.lat && !p.has(x.id)) p.set(x.id, { id: x.id, lat: x.lat, lng: x.lng!, name: x.name, kind, n }); };
    sorted.forEach((x, i) => put(x.shop, i ? 'order' : 'next', i + 1));
    rest.forEach(x => put(x, 'idle')); done.forEach(x => put(x, 'done'));
    return [...p.values()];
  }, [e.ver, order]);

  // ---- ochish: avval yuk tasdig'i, keyin do'kon ----
  const start = (v: Visit) => {
    setList(false); setPick(null);
    if (s.settings.flow && wait.length) { setGate(v); e.openMove = wait[0].id; e.toast('Avval olgan noningizni tasdiqlang', 'info'); return; }
    if (s.settings.flow && !carTotal(s, me.id)) return setTake(v);
    setVisit(v);
  };
  const orderOf = (shopId: string): Order | undefined => stops.find(x => x.o.shopId === shopId)?.o;
  const openShop = (shopId: string, auto = false) => start({ shopId, order: orderOf(shopId), auto });
  useEffect(() => {
    if (!gate) return;
    if (!wait.length) { const v = gate; setGate(null); if (carTotal(s, me.id)) setVisit(v); else setTake(v); } else if (!e.openMove) setGate(null);
  }, [gate, wait.length, e.openMove]);

  // ---- yetib kelish ----
  const arr = useRef<ArriveState | null>(null); arr.current ??= loadArrive(me.id);
  const targets: Stop[] = [
    ...stops.filter(x => x.shop.lat).map(x => ({ id: x.shop.id, lat: x.shop.lat!, lng: x.shop.lng!, order: x.o.id })),
    ...rest.filter(x => x.lat).map(x => ({ id: x.id, lat: x.lat!, lng: x.lng! })),
  ];
  const live = useRef({ targets, openShop, visit, busy: false });
  live.current = { targets, openShop, visit, busy: !!(visit || take || gate || pick) };
  const saveArr = () => { const { win: _w, ...r } = arr.current!; localStorage.setItem(AKEY, JSON.stringify({ uid: me.id, s: r })); };
  useEffect(() => watchGps(p => {
    setPos(p); engine.myLoc = p;
    const cur = live.current;
    const r = step(arr.current!, p, cur.targets, dayKey(Date.now()), cur.busy || !!document.querySelector('dialog[open]'));
    arr.current = r.state;
    if (!r.action) return;
    saveArr();
    if (r.action.type === 'open') {
      speak(`${engine.state.shops[r.action.ids[0]]?.name ?? 'Do‘kon'}. Yetib keldingiz.`);
      if (r.action.ids.length > 1) setPick(r.action.ids); else cur.openShop(r.action.ids[0], true);
    } else { // ketdi: son kiritilmagan bo'lsa oyna o'zi yopiladi
      const id = r.action.id;
      if (cur.visit?.auto && cur.visit.shopId === id && readDraft()?.shopId !== id) setVisit(null);
      setPick(x => (x?.includes(id) ? null : x));
    }
  }, () => { /* xabarni CourierTracker beradi */ }, true), []);
  /** "Hozir emas": bugun shu zakaz uchun o'zi ochilmaydi */
  const mute = (v: { shopId: string; order?: Order }) => { arr.current = later(arr.current!, { id: v.shopId, order: v.order?.id }); saveArr(); };

  const still = !!at && Date.now() - at.ts < 60_000 && (at.speed ?? 0) < 2;
  const near = !visit && !pick && still ? targets.map(x => ({ x, d: distanceM(at!, x) })).filter(y => y.d < 80).sort((a, b) => a.d - b.d)[0]?.x : undefined;
  const draft = visit ? null : readDraft();
  const row = (key: string, id: string, sub: string, badge: string, on: () => void, act = 'Non berish') => (
    <div key={key} className="flex items-center gap-3 py-2.5">
      <span className="size-9 rounded-full bg-base-200 grid place-items-center font-extrabold text-sm shrink-0">{badge}</span>
      <div className="grow min-w-0"><div className="font-bold truncate">{s.shops[id]?.name}</div><div className="text-xs opacity-65">{sub}{!s.shops[id]?.lat && ' · joyi belgilanmagan'}</div></div>
      <button className="btn btn-primary h-12" onClick={on}>{act}</button>
    </div>);

  return (
    <div className="relative overflow-hidden isolate h-[calc(100dvh-120px)] lg:h-dvh min-h-[420px]">
      <Suspense fallback={<div className="absolute inset-0 skeleton" />}><DriveMap pins={pins} me={at} onTap={id => openShop(id)} /></Suspense>

      <div className="absolute inset-x-0 top-0 p-3 z-10 space-y-2 pointer-events-none [&>*]:pointer-events-auto">
        <div className="flex justify-between gap-2 pointer-events-none! [&>*]:pointer-events-auto">
          <span className="panel px-4 h-12 flex items-center font-bold text-sm shadow-lg">Mashinada {carTotal(s, me.id)} ta</span>
          <button className="btn h-12 shadow-lg" onClick={() => setList(true)}><List size={18} />{stops.length + rest.length} do‘kon</button>
        </div>
        <GpsWarn />
        {draft && s.shops[draft.shopId] && <div className="panel shadow-lg pl-4 pr-1 py-1 flex items-center gap-1 text-sm font-semibold">
          <span className="grow min-w-0 truncate">Tugatilmagan: {s.shops[draft.shopId].name}</span>
          <button className="btn btn-ghost h-12 px-2" onClick={() => { dropDraft(); e.changed(); }}>O‘chirish</button>
          <button className="btn btn-primary h-12 px-3" onClick={() => { const o = s.orders[draft.orderId ?? '']; start({ shopId: draft.shopId, order: o && (o.status === 'new' || o.status === 'assigned') ? o : undefined }); }}>Ochish</button>
        </div>}
      </div>

      <div className="absolute inset-x-0 bottom-0 z-10 p-3 space-y-2 pointer-events-none [&>*]:pointer-events-auto">
        {near && near.id !== next?.shop.id && <button className="btn w-full h-12 shadow-lg" onClick={() => openShop(near.id)}>{s.shops[near.id]?.name} yonidamisiz?</button>}
        <div className="panel shadow-xl p-4">
          {next ? <>
            <div className="flex items-baseline gap-2"><span className="text-xs font-bold opacity-65 shrink-0">Keyingi</span><b className="text-lg truncate grow">{next.shop.name}</b>{nextD != null && <span className="num text-sm font-bold shrink-0">{km(nextD)}</span>}</div>
            <div className="text-sm font-semibold truncate">{lines(s, next.o.items)}</div>
            <div className="flex gap-2 mt-3">
              {next.shop.phone && <a className="btn btn-square size-13" aria-label="Qo‘ng‘iroq" href={'tel:+' + next.shop.phone}><Phone size={18} /></a>}
              {next.shop.lat && <a className="btn h-13 grow" target="_blank" rel="noreferrer" href={`https://yandex.uz/maps/?rtext=${at ? at.lat + ',' + at.lng : ''}~${next.shop.lat},${next.shop.lng}&rtt=auto`}><Navigation size={18} />Yo‘l</a>}
              <button className="btn btn-primary h-13 grow" onClick={() => openShop(next.shop.id)}>Non berish</button>
            </div>
          </> : <div className="flex items-center gap-3">
            <CheckCircle2 size={24} className="text-success shrink-0" />
            <div className="grow min-w-0"><b className="block">{rest.length ? 'Zakazlar tugadi' : 'Hammasi yetkazildi'}</b><span className="text-xs opacity-65">{rest.length ? `${rest.length} ta doimiy do‘kon qoldi` : 'Yangi zakaz shu yerda chiqadi'}</span></div>
            <button className="btn btn-primary h-13" onClick={() => setList(true)}>Non berish</button>
          </div>}
        </div>
      </div>

      <Sheet open={list} onClose={() => setList(false)} title="Do‘konlar">
        <div className="divide-y divide-base-300/60">
          {sorted.map((x, i) => row(x.o.id, x.shop.id, lines(s, x.o.items), String(i + 1), () => start({ shopId: x.shop.id, order: x.o })))}
          {free.map(o => row(o.id, o.shopId, `Biriktirilmagan · ${sumQty(o.items)} ta`, '!', () => start({ shopId: o.shopId, order: o }), 'Olaman'))}
          {rest.map(x => row(x.id, x.id, 'Bugun borilmagan', '○', () => start({ shopId: x.id })))}
          {shopsOf(s).filter(x => !sorted.some(y => y.shop.id === x.id) && !rest.includes(x)).map(x => row('z' + x.id, x.id, done.includes(x) ? 'Bugun berildi' : 'Zakazsiz', done.includes(x) ? '✓' : '·', () => start({ shopId: x.id })))}
        </div>
      </Sheet>
      <Sheet open={!!pick} onClose={() => { pick?.forEach(id => mute({ shopId: id, order: orderOf(id) })); setPick(null); }} title="Qaysi do‘kon?">
        {pick?.map(id => <button key={id} className="btn btn-lg w-full rounded-2xl justify-start" onClick={() => openShop(id, true)}>{s.shops[id]?.name}</button>)}
      </Sheet>
      {take && <TakeSheet onClose={() => { mute(take); setTake(null); }} onDone={() => { const v = take; setTake(null); setVisit(v); }} />}
      {visit && <DeliverSheet key={visit.shopId + (visit.order?.id ?? '')} v={visit} onClose={() => { mute(visit); setVisit(null); }} onSaved={() => setVisit(null)} />}
    </div>
  );
}
