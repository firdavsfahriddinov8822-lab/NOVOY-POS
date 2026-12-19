import { lazy, Suspense } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Empty, ask, cx } from '../../ui/kit.tsx';
import { lines, sumQty } from '../../lib/sel.ts';
import { dt, som, ago } from '../../lib/format.ts';
import { callUser } from '../../ui/Layout.tsx';
import { Phone, X } from 'lucide-react';
import { myShops } from '../../../shared/reducer.ts';
import type { Marker } from '../../ui/MapView.tsx';

const MapView = lazy(() => import('../../ui/MapView.tsx'));
const ST = { new: ['Kutilmoqda', 'badge-warning'], assigned: ['Yo‘lda', 'badge-info'], delivered: ['Yetkazildi', 'badge-success'], cancelled: ['Bekor', 'badge-ghost'] } as const;

export default function MyOrders() {
  const e = useEngine(); const s = e.state; const me = e.me!;
  const mine = myShops(me);
  const list = Object.values(s.orders).filter(o => mine.includes(o.shopId)).sort((a, b) => b.createdAt - a.createdAt);
  const live = list.filter(o => o.status === 'assigned' && o.courierId && e.locs.get(o.courierId));
  const markers: Marker[] = live.map(o => { const p = e.locs.get(o.courierId!)!; return { id: o.id, lat: p.lat, lng: p.lng, color: '#0f7f62', emoji: '🚚', label: `${e.nameOf(o.courierId)} · ${ago(p.ts)}`, pulse: true }; });
  for (const id of mine) { const shop = s.shops[id]; if (shop?.lat) markers.push({ id, lat: shop.lat, lng: shop.lng!, color: '#bd6f12', emoji: '🏪', label: shop.name }); }
  return (
    <Page title="Buyurtmalarim">
      {live.length > 0 && <Card title="Dastavchik qayerda" pad={false}><div className="p-3"><Suspense fallback={<div className="h-[260px] skeleton" />}><MapView markers={markers} height={260} /></Suspense></div></Card>}
      <Card pad={false}>
        {list.length ? <div className="divide-y divide-base-300/60">{list.map(o => (
          <div key={o.id} className="px-4 py-3">
            <div className="flex items-center justify-between gap-2"><span className="text-xs num opacity-55">{dt(o.createdAt)}{o.forDate ? ` · ${o.forDate} uchun` : ''}</span><span className={cx('badge badge-sm font-bold', ST[o.status][1])}>{ST[o.status][0]}</span></div>
            {mine.length > 1 && <div className="text-xs font-bold text-primary mt-1">🏪 {s.shops[o.shopId]?.name}</div>}
            <div className="font-bold mt-1">{lines(s, o.items)} <span className="opacity-50 font-semibold">({sumQty(o.items)})</span></div>
            {e.pending.some(p => p.type === 'order.create' && p.orderId === o.id) && <div className="text-xs font-bold text-warning">Telefonda turibdi, internet kelsa ketadi</div>}
            {o.note && <div className="text-xs opacity-60">📝 {o.note}</div>}
            {o.status === 'delivered' && <div className="text-sm mt-1 num">Summa {som(o.total)} · to‘landi {som(o.paid)}</div>}
            <div className="flex gap-2 mt-2">
              {o.courierId && o.status === 'assigned' && <button className="btn btn-xs" onClick={() => callUser(o.courierId!)}><Phone size={13} />{e.nameOf(o.courierId)}</button>}
              {o.status === 'new' && <button className="btn btn-xs btn-ghost text-error" onClick={async () => (await ask('Buyurtmani bekor qilasizmi?', { danger: true })) && e.emit({ type: 'order.cancel', orderId: o.id })}><X size={13} />Bekor qilish</button>}
            </div>
          </div>
        ))}</div> : <Empty title="Buyurtmalar yo‘q" />}
      </Card>
    </Page>
  );
}
