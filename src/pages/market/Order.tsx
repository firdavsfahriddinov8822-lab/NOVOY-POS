import { useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, BreadQty, linesOf, Field, Empty, Seg } from '../../ui/kit.tsx';
import { breadsOf, openOrders, lines, sumQty } from '../../lib/sel.ts';
import { som, uid, todayKey, shiftDay } from '../../lib/format.ts';
import { go } from '../../ui/store.ts';
import { RotateCcw, Send } from 'lucide-react';

export default function Order() {
  const e = useEngine(); const s = e.state; const me = e.me!;
  const shopId = me.shopId!;
  const [qty, setQty] = useState<Record<string, number>>({});
  const [note, setNote] = useState('');
  const [when, setWhen] = useState<'now' | 'tomorrow'>('now');
  const shop = s.shops[shopId];
  const breads = breadsOf(s);
  const mine = Object.values(s.orders).filter(o => o.shopId === shopId).sort((a, b) => b.createdAt - a.createdAt);
  const open = openOrders(s).filter(o => o.shopId === shopId);
  const lastOrder = mine[0];
  const total = linesOf(qty).reduce((a, i) => a + i.qty * (s.breads[i.breadId]?.price ?? 0), 0);
  if (!shop) return <Page title="Non buyurtma qilish"><Card><Empty title="Do‘kon ma’lumoti yuklanmoqda" text="Internet ulanganda novvoyxona ma’lumotlari keladi." /></Card></Page>;
  const send = () => {
    const items = linesOf(qty); if (!items.length) return e.toast('Non sonini kiriting', 'err');
    if (e.emit({ type: 'order.create', orderId: uid(), shopId, items, note: note.trim() || undefined, forDate: when === 'tomorrow' ? shiftDay(todayKey(), 1) : undefined })) { e.toast('Buyurtma yuborildi ✓'); setQty({}); setNote(''); go('myorders'); }
  };
  return (
    <Page title="Non buyurtma qilish" sub={`${shop.name} · ${s.settings.name}`}>
      {open.length > 0 && <div className="alert alert-info rounded-2xl py-2.5 text-sm cursor-pointer" onClick={() => go('myorders')}>Sizda {open.length} ta yetkazilmagan buyurtma bor: {lines(s, open[0].items)}</div>}
      {lastOrder && <button className="btn btn-sm" onClick={() => { setQty(Object.fromEntries(lastOrder.items.map(i => [i.breadId, i.qty]))); e.toast('Oxirgi buyurtma qo‘yildi — tekshirib yuboring', 'info'); }}><RotateCcw size={15} />Takrorlash</button>}
      <Seg value={when} onChange={setWhen} items={[['now', 'Hozir'], ['tomorrow', 'Ertaga ertalab']]} />
      <Card>{breads.length ? <BreadQty breads={breads} value={qty} onChange={setQty}
        limit={when === 'now' ? id => e.avail[id] : undefined}
        note={b => `${som(b.price)} so‘m${when === 'now' && e.avail[b.id] !== undefined ? ` · bo‘sh: ${e.avail[b.id]} ta` : ''}`} /> : <Empty title="Non turlari hali yo‘q" />}</Card>
      <Field label="Izoh"><input className="input" value={note} onChange={x => setNote(x.target.value)} placeholder="Masalan: ertalab 7 gacha" /></Field>
      <div className="panel p-4 flex items-center justify-between"><div><div className="text-xs font-bold opacity-60">{sumQty(linesOf(qty))} dona</div><div className="num text-2xl font-extrabold">{som(total)} <span className="text-sm opacity-50">so‘m</span></div></div>
        <button className="btn btn-primary btn-lg rounded-2xl" onClick={send} disabled={!linesOf(qty).length}><Send size={18} />Yuborish</button></div>
    </Page>
  );
}
