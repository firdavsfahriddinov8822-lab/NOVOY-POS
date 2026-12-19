import { useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Seg, BreadQty, linesOf, Avatar, Empty, cx }  from '../../ui/kit.tsx';
import { coverShort } from '../../lib/short.ts';
import { moveText } from '../../ui/Moves.tsx';
import { freeStock, freeCar } from '../../../shared/reducer.ts';
import { useRoute } from '../../ui/store.ts';
import { breadsOf, carTotal, describe, sumQty, lines } from '../../lib/sel.ts';
import { dt, uid } from '../../lib/format.ts';
import { PackagePlus, PackageMinus } from 'lucide-react';

export default function Load() {
  const e = useEngine(); const s = e.state; const me = e.me!;
  const [, param] = useRoute();
  const isCourier = me.role === 'courier';
  const [picked0, setCourier] = useState(param ?? '');
  const only = e.couriers().length === 1 ? e.couriers()[0].id : '';
  const courier = isCourier ? me.id : picked0 || only;
  const [dir, setDir] = useState<'load' | 'unload'>('load');
  const [qty, setQty] = useState<Record<string, number>>({});
  const car = s.courierStock[courier] ?? {};
  const total = carTotal(s, courier);
  const cap = s.settings.capacity;
  const picked = sumQty(linesOf(qty));
  const save = async () => {
    const items = linesOf(qty); if (!items.length) return e.toast('Non turi va sonini kiriting', 'err');
    const flow = !!s.settings.flow;
    if (dir === 'load' && !(flow && isCourier) && !(await coverShort(items))) return;
    if (flow) {
      if (e.emit({ type: 'move.offer', moveId: uid(), dir, courierId: courier, items })) { e.toast((dir === 'load') === isCourier ? 'Yozildi ✓' : `Yozildi. ${dir === 'load' ? e.nameOf(courier) : 'Sex'} tasdiqlaydi`); setQty({}); }
      return;
    }
    if (e.emit({ type: dir === 'load' ? 'courier.load' : 'courier.unload', courierId: courier, items })) { e.toast(dir === 'load' ? 'Non berildi ✓' : 'Non qaytarildi ✓'); setQty({}); }
  };
  const moves = Object.values(s.moves).filter(m => m.courierId === courier).sort((a, b) => b.at - a.at).slice(0, 8);
  const recent = e.history().filter(x => (x.type === 'courier.load' || x.type === 'courier.unload') && x.courierId === courier).slice(-8).reverse();
  return (
    <Page title={isCourier ? 'Non olish' : 'Dastavchikka non berish'} sub={isCourier ? 'Sexdan olgan yoki qaytargan noningizni yozing' : 'Mashinaga yuklash va qaytarib olish'}>
      {!isCourier && (e.couriers().length ? <div className="flex gap-2 overflow-x-auto scroll-thin pb-1">{e.couriers().map(c => (
        <button key={c.id} onClick={() => setCourier(c.id)} className={cx('panel px-3 py-2 flex items-center gap-2 shrink-0 tap', courier === c.id && 'ring-2 ring-primary')}><Avatar name={c.name} src={c.avatar} size={30} online={e.online.has(c.id)} /><span className="font-bold text-sm">{c.name}</span><span className="badge badge-sm num">{carTotal(s, c.id)}</span></button>
      ))}</div> : <Card><Empty title="Dastavchik yo‘q" text="Admin xodim qo‘shadi" /></Card>)}
      {!courier && e.couriers().length > 1 && <Card><Empty title="Kimga berasiz?" text="Yuqoridan dastavchikni tanlang" /></Card>}
      {courier && <>
        <Card>
          <div className="flex items-center justify-between"><div><div className="text-xs font-bold opacity-60">Mashinada ({s.settings.vehicle})</div><div className="num text-3xl font-extrabold">{total} <span className="text-base opacity-50">/ {cap}</span></div></div>
            <div className="radial-progress text-primary text-xs font-bold" style={{ '--value': Math.min(100, (total / (cap || 1)) * 100), '--size': '3.5rem' } as React.CSSProperties} role="progressbar">{Math.round((total / (cap || 1)) * 100)}%</div></div>
          <div className="flex flex-wrap gap-1.5 mt-3">{Object.entries(car).filter(([, q]) => q > 0).map(([b, q]) => <span key={b} className="badge badge-lg gap-1.5 font-semibold"><span className="size-2 rounded-full" style={{ background: s.breads[b]?.color }} />{s.breads[b]?.name} <b className="num">{q}</b></span>)}{!total && <span className="text-sm opacity-50">Mashina bo‘sh</span>}</div>
        </Card>
        <Seg value={dir} onChange={d => { setDir(d); setQty({}); }} items={[['load', <span className="flex items-center gap-1.5"><PackagePlus size={15} />{isCourier ? 'Non oldim' : 'Berish'}</span>], ['unload', <span className="flex items-center gap-1.5"><PackageMinus size={15} />{isCourier ? 'Non qaytardim' : 'Qaytarib olish'}</span>]]} />
        <Card>
          <BreadQty chips breads={breadsOf(s)} value={qty} onChange={setQty} limit={id => (dir === 'load' ? undefined : Math.max(freeCar(s, courier, id), 0))} note={b => dir === 'load' ? `Sexda: ${freeStock(s, b.id)}` : `Mashinada: ${car[b.id] ?? 0}`} />
          {dir === 'load' && total + picked > cap && cap > 0 && <div className="alert alert-warning rounded-2xl mt-3 py-2 text-sm">Sig‘imdan oshadi: {total + picked} / {cap}</div>}
          <button className="btn btn-primary w-full mt-4" onClick={save} disabled={!picked}>{s.settings.flow ? `${picked} ta ${isCourier ? (dir === 'load' ? 'oldim' : 'qaytardim') : dir === 'load' ? 'berdim' : 'qaytarib oldim'}` : `Saqlash · ${picked} ta`}</button>
        </Card>
        {moves.length > 0 && <Card title="Yuklar"><div className="divide-y divide-base-300/60">{moves.map(m => { const [t, c] = moveText(m, id => e.nameOf(id)); return <div key={m.id} className="py-2.5 text-sm"><div className="font-bold">{m.dir === 'load' ? '🚚 Berildi' : '↩️ Qaytdi'}: {lines(s, m.items)}</div><div className={cx('text-xs font-bold', c)}>{t}</div><div className="text-xs opacity-50">{dt(m.at)} · {e.nameOf(m.by)} yozdi</div></div>; })}</div></Card>}
        {(!s.settings.flow || recent.length > 0) && <Card title="Oxirgi harakatlar">{recent.length ? <div className="divide-y divide-base-300/60">{recent.map(x => { const d = describe(x, s, id => e.nameOf(id)); return <div key={x.id} className={cx('py-2 text-sm', s.reversed[x.id] && 'line-through opacity-40')}><div className="font-bold">{d.icon} {x.type === 'courier.load' ? 'Berildi' : 'Qaytdi'}: {d.detail}</div><div className="text-xs opacity-50">{dt(x.ts)} · {e.nameOf(x.by)}</div></div>; })}</div> : <div className="text-sm opacity-50 text-center py-3">Hali yo‘q</div>}</Card>}
      </>}
    </Page>
  );
}
