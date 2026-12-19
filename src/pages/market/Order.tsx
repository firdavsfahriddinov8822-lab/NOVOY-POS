import { useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, BreadQty, linesOf, Field, Empty, Seg, Sheet, cx } from '../../ui/kit.tsx';
import { lazy, Suspense } from 'react';
const MapView = lazy(() => import('../../ui/MapView.tsx'));
import { breadsOf, openOrders, lines, sumQty } from '../../lib/sel.ts';
import { som, uid, todayKey, shiftDay } from '../../lib/format.ts';
import { go } from '../../ui/store.ts';
import { RotateCcw, Send, Plus, Store, Crosshair } from 'lucide-react';
import { myShops, priceFor } from '../../../shared/reducer.ts';

export default function Order() {
  const e = useEngine(); const s = e.state; const me = e.me!;
  const mine = myShops(me);
  const [shopId, setShopId] = useState(() => localStorage.getItem('novoy.myshop') && mine.includes(localStorage.getItem('novoy.myshop')!) ? localStorage.getItem('novoy.myshop')! : mine[0]);
  const [addBr, setAddBr] = useState(false);
  const pick = (id: string) => { setShopId(id); localStorage.setItem('novoy.myshop', id); };
  const [qty, setQty] = useState<Record<string, number>>({});
  const [note, setNote] = useState('');
  const [when, setWhen] = useState<'now' | 'tomorrow'>('now');
  const shop = s.shops[shopId];
  const breads = breadsOf(s);
  const hist = Object.values(s.orders).filter(o => o.shopId === shopId).sort((a, b) => b.createdAt - a.createdAt);
  const open = openOrders(s).filter(o => o.shopId === shopId);
  const lastOrder = hist[0];
  const total = linesOf(qty).reduce((a, i) => a + i.qty * priceFor(s, shopId, i.breadId), 0);
  if (!shop && !mine.length) return <Page title="Non buyurtma qilish"><Card><Empty title="Do‘kon biriktirilmagan" text="Admin bilan bog‘laning" /></Card></Page>;
  if (!shop) return <Page title="Non buyurtma qilish"><Card><Empty title="Do‘kon ma’lumoti yuklanmoqda" text="Internet ulanganda novvoyxona ma’lumotlari keladi." /></Card></Page>;
  const send = () => {
    const items = linesOf(qty); if (!items.length) return e.toast('Non sonini kiriting', 'err');
    if (e.emit({ type: 'order.create', orderId: uid(), shopId, items, note: note.trim() || undefined, forDate: when === 'tomorrow' ? shiftDay(todayKey(), 1) : undefined })) { e.toast(e.conn === 'online' ? 'Buyurtma yuborildi ✓' : 'Telefonda turibdi, internet kelsa ketadi', e.conn === 'online' ? 'ok' : 'info'); setQty({}); setNote(''); go('myorders'); }
  };
  return (
    <Page title="Non buyurtma qilish" sub={s.settings.name} actions={mine.length < 4 && <button className="btn btn-sm" onClick={() => setAddBr(true)}><Plus size={15} />Filial</button>}>
      {mine.length > 1 ? <div className="flex gap-2 overflow-x-auto scroll-thin pb-1">{mine.map(id => <button key={id} onClick={() => pick(id)} className={cx('btn btn-sm shrink-0', id === shopId ? 'btn-primary' : '')}><Store size={14} />{s.shops[id]?.name ?? 'Filial'}</button>)}</div>
        : <div className="text-sm font-bold flex items-center gap-2"><Store size={16} className="text-primary" />{shop.name}</div>}
      {open.length > 0 && <div className="alert alert-info rounded-2xl py-2.5 text-sm cursor-pointer" onClick={() => go('myorders')}>Sizda {open.length} ta yetkazilmagan buyurtma bor: {lines(s, open[0].items)}</div>}
      {lastOrder && <button className="btn btn-sm" onClick={() => { setQty(Object.fromEntries(lastOrder.items.map(i => [i.breadId, i.qty]))); e.toast('Oxirgi buyurtma qo‘yildi — tekshirib yuboring', 'info'); }}><RotateCcw size={15} />Takrorlash</button>}
      <Seg value={when} onChange={setWhen} items={[['now', 'Hozir'], ['tomorrow', 'Ertaga ertalab']]} />
      <Card>{breads.length ? <BreadQty breads={breads} value={qty} onChange={setQty}
        limit={when === 'now' ? id => e.avail[id] : undefined}
        note={b => `${som(priceFor(s, shopId, b.id))} so‘m${when === 'now' && e.avail[b.id] !== undefined ? ` · bo‘sh: ${e.avail[b.id]} ta` : ''}`} /> : <Empty title="Non turlari hali yo‘q" />}</Card>
      <Field label="Izoh"><input className="input" value={note} onChange={x => setNote(x.target.value)} placeholder="Masalan: ertalab 7 gacha" /></Field>
      <div className="panel p-4 flex items-center justify-between"><div><div className="text-xs font-bold opacity-60">{sumQty(linesOf(qty))} dona</div><div className="num text-2xl font-extrabold">{som(total)} <span className="text-sm opacity-50">so‘m</span></div></div>
        <button className="btn btn-primary btn-lg rounded-2xl" onClick={send} disabled={!linesOf(qty).length}><Send size={18} />Yuborish</button></div>
      <AddBranch open={addBr} onClose={() => setAddBr(false)} onDone={id => pick(id)} />
    </Page>
  );
}

function AddBranch({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (id: string) => void }) {
  const e = useEngine();
  const [name, setName] = useState(''); const [address, setAddress] = useState('');
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const before = myShops(e.me!);
      const r = await e.api<{ user: any }>('/api/my-shops', { body: { name, address, ...(loc ?? {}) } });
      if (e.session) { e.session.user = r.user; localStorage.setItem('novoy.session', JSON.stringify(e.session)); }
      const id = (r.user.shopIds as string[]).find(x => !before.includes(x));
      e.toast('Filial qo‘shildi ✓'); setName(''); setAddress(''); setLoc(null); onClose(); e.changed();
      if (id) onDone(id);
    } catch (x) { e.toast((x as Error).message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Yangi filial" footer={<button className="btn btn-primary w-full" disabled={!name.trim() || busy} onClick={save}>Qo‘shish</button>}>
      <Field label="Filial nomi"><input className="input" value={name} onChange={x => setName(x.target.value)} placeholder="Abror market 2" /></Field>
      <Field label="Manzil"><input className="input" value={address} onChange={x => setAddress(x.target.value)} /></Field>
      <Suspense fallback={<div className="h-[200px] skeleton" />}><MapView markers={[]} height={200} picked={loc} onPick={(lat, lng) => setLoc({ lat, lng })} /></Suspense>
      <button className={cx('btn btn-sm', loc && 'btn-success')} onClick={() => navigator.geolocation?.getCurrentPosition(p => setLoc({ lat: p.coords.latitude, lng: p.coords.longitude }))}><Crosshair size={15} />{loc ? 'Joylashuv olindi ✓' : 'Hozirgi joyim'}</button>
      <div className="text-xs opacity-55">Bitta akkauntga 4 tagacha filial.</div>
    </Sheet>
  );
}
