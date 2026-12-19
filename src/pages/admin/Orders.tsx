import { lazy, Suspense, useMemo, useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Empty, Sheet, Field, BreadQty, linesOf, Avatar, ask, cx } from '../../ui/kit.tsx';
import { breadsOf, shopsOf, openOrders, carTotal, lines, sumQty } from '../../lib/sel.ts';
import { time, date, ago, som, todayKey, shiftDay, uid } from '../../lib/format.ts';
import { available } from '../../../shared/reducer.ts';
import { Plus, Radar, Truck, X, MapPin } from 'lucide-react';
import { go } from '../../ui/store.ts';
import type { Marker } from '../../ui/MapView.tsx';

const MapView = lazy(() => import('../../ui/MapView.tsx'));

export default function Orders() {
  const e = useEngine(); const s = e.state;
  const [add, setAdd] = useState(false);
  const [status, setStatus] = useState<Record<string, string>>({});
  const orders = openOrders(s);
  const couriers = e.couriers();
  const isAdmin = e.me?.role === 'admin';

  const markers = useMemo<Marker[]>(() => {
    const m: Marker[] = [];
    for (const sh of shopsOf(s)) if (sh.lat && sh.lng) { const has = orders.some(o => o.shopId === sh.id); m.push({ id: sh.id, lat: sh.lat, lng: sh.lng, color: has ? '#bd6f12' : '#8a7a68', emoji: '🏪', label: sh.name + (has ? ' · buyurtma bor' : '') }); }
    for (const c of couriers) { const p = e.locs.get(c.id); if (p) m.push({ id: c.id, lat: p.lat, lng: p.lng, color: '#0f7f62', emoji: '🚚', label: `${c.name} · ${carTotal(s, c.id)} ta · ${ago(p.ts)}`, pulse: Date.now() - p.ts < 60_000 }); }
    if (s.settings.lat && s.settings.lng) m.push({ id: 'bakery', lat: s.settings.lat, lng: s.settings.lng, color: '#2f6fde', emoji: '🥖', label: s.settings.name });
    return m;
  }, [e.ver]);

  const probe = async (id: string) => {
    setStatus(x => ({ ...x, [id]: 'So‘ralmoqda…' }));
    try {
      const r = await e.rpc(id, 'device.status');
      setStatus(x => ({ ...x, [id]: `v${r.version} · ${r.gps ? 'GPS ✓ ' + ago(r.gps.ts) : 'GPS yo‘q'}${r.battery !== undefined ? ` · 🔋${r.battery}%` : ''} · navbat: ${r.queued}` }));
    } catch (x) { setStatus(y => ({ ...y, [id]: (x as Error).message === 'Qurilma oflayn' ? 'Telefoni oflayn' : (x as Error).message })); }
  };
  const cancel = async (id: string) => { const r = await ask('Buyurtmani bekor qilasizmi?', { danger: true, ok: 'Bekor qilish', input: 'Sababi' }); if (r) e.emit({ type: 'order.cancel', orderId: id, reason: r }); };

  return (
    <Page title="Buyurtmalar va dastavka" sub={`${orders.length} ta ochiq buyurtma`} wide actions={<button className="btn btn-primary btn-sm lg:btn-md" onClick={() => setAdd(true)}><Plus size={17} />Buyurtma</button>}>
      <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-4">
        <Card title="Jonli xarita" pad={false}><div className="p-3"><Suspense fallback={<div className="h-[420px] skeleton rounded-2xl" />}><MapView markers={markers} height={420} /></Suspense></div></Card>
        <Card title="Dastavchiklar">
          {couriers.length ? <div className="space-y-3">{couriers.map(c => {
            const loc = e.locs.get(c.id);
            const mine = orders.filter(o => o.courierId === c.id);
            return (
              <div key={c.id} className="rounded-2xl bg-base-200/60 p-3">
                <div className="flex items-center gap-3">
                  <Avatar name={c.name} src={c.avatar} size={38} online={e.online.has(c.id)} />
                  <div className="grow min-w-0"><div className="font-bold truncate">{c.name}</div><div className="text-xs opacity-60">{loc ? `📍 ${ago(loc.ts)}` : 'Joylashuv yo‘q'} · {mine.length} ta buyurtma</div>{(!loc || Date.now() - loc.ts > 10 * 60_000) && e.online.has(c.id) && <div className="text-xs font-bold text-error">⚠ GPS ma’lumoti kelmayapti</div>}</div>
                  <div className="text-right"><div className="num font-extrabold">{carTotal(s, c.id)}</div><div className="text-xs opacity-55">mashinada</div></div>
                </div>
                <div className="text-xs opacity-70 mt-2 truncate">{Object.entries(s.courierStock[c.id] ?? {}).filter(([, q]) => q > 0).map(([b, q]) => `${s.breads[b]?.name} ${q}`).join(' · ') || 'Mashina bo‘sh'}</div>
                {status[c.id] && <div className="text-xs font-semibold mt-1.5 text-info">{status[c.id]}</div>}
                <div className="flex gap-2 mt-2.5">
                  {isAdmin && <button className="btn btn-xs" onClick={() => probe(c.id)}><Radar size={13} />Holat so‘rash</button>}
                  <button className="btn btn-xs" onClick={() => go('load/' + c.id)}><Truck size={13} />Non berish</button>
                  {loc && <a className="btn btn-xs" target="_blank" href={`https://yandex.uz/maps/?pt=${loc.lng},${loc.lat}&z=16`}><MapPin size={13} />Xarita</a>}
                </div>
              </div>
            );
          })}</div> : <Empty title="Dastavchik yo‘q" text="Xodimlar bo‘limida qo‘shing" />}
        </Card>
      </div>

      <Card title="Kutilayotgan buyurtmalar">
        {orders.length ? <div className="overflow-x-auto -mx-2"><table className="table table-sm">
          <thead><tr><th>Vaqt</th><th>Do‘kon</th><th>Tarkibi</th><th>Dastavchik</th><th /></tr></thead>
          <tbody>{orders.map(o => (
            <tr key={o.id} className="hover:bg-base-200/50">
              <td className="num whitespace-nowrap">{date(o.createdAt)} {time(o.createdAt)}{o.forDate && o.forDate > todayKey() && <div className="badge badge-xs badge-info">{o.forDate}</div>}</td>
              <td className="font-bold">{s.shops[o.shopId]?.name ?? '—'}{o.note && <div className="text-xs font-normal opacity-60">{o.note}</div>}</td>
              <td className="text-sm">{lines(s, o.items)} <span className="opacity-50">({sumQty(o.items)})</span></td>
              <td>
                <select className="select select-sm w-40" value={o.courierId ?? ''} onChange={ev => ev.target.value && e.emit({ type: 'order.assign', orderId: o.id, courierId: ev.target.value })}>
                  <option value="">Biriktirilmagan</option>
                  {couriers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </td>
              <td>{isAdmin && <button className="btn btn-ghost btn-xs text-error" onClick={() => cancel(o.id)}><X size={14} />Bekor</button>}</td>
            </tr>
          ))}</tbody>
        </table></div> : <Empty title="Hammasi yetkazilgan" text="Yangi buyurtmalar shu yerda paydo bo‘ladi" />}
      </Card>
      <NewOrder open={add} onClose={() => setAdd(false)} />
    </Page>
  );
}

function NewOrder({ open, onClose }: { open: boolean; onClose: () => void }) {
  const e = useEngine(); const s = e.state;
  const [shop, setShop] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [note, setNote] = useState('');
  const [when, setWhen] = useState<'now' | 'tomorrow'>('now');
  const save = () => {
    if (!shop) return e.toast('Do‘konni tanlang', 'err');
    const items = linesOf(qty); if (!items.length) return e.toast('Non sonini kiriting', 'err');
    const ok = e.emit({ type: 'order.create', orderId: uid(), shopId: shop, items, note: note.trim() || undefined, forDate: when === 'tomorrow' ? shiftDay(todayKey(), 1) : undefined });
    if (ok) { e.toast('Buyurtma yaratildi'); setQty({}); setNote(''); onClose(); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Yangi buyurtma" footer={<button className="btn btn-primary w-full" onClick={save}>Saqlash · {sumQty(linesOf(qty))} ta</button>}>
      <Field label="Do‘kon"><select className="select" value={shop} onChange={x => setShop(x.target.value)}><option value="">Tanlang</option>{shopsOf(s).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
      <div className="flex gap-2">{(['now', 'tomorrow'] as const).map(w => <button key={w} className={cx('btn btn-sm grow', when === w && 'btn-primary')} onClick={() => setWhen(w)}>{w === 'now' ? 'Bugun' : 'Ertaga (reja)'}</button>)}</div>
      <BreadQty breads={breadsOf(s)} value={qty} onChange={setQty} limit={when === 'now' ? id => available(s, id) : undefined} note={b => `${som(s.shops[shop]?.prices?.[b.id] || b.price)} so‘m${when === 'now' ? ` · bo‘sh ${available(s, b.id)}` : ''}`} />
      <Field label="Izoh"><input className="input" value={note} onChange={x => setNote(x.target.value)} placeholder="Masalan: ertalab 7 gacha" /></Field>
    </Sheet>
  );
}
