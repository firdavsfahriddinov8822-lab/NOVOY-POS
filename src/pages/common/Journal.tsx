import { useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Empty, ask, cx } from '../../ui/kit.tsx';
import { describe, farFrom, farText } from '../../lib/sel.ts';
import { som, dt } from '../../lib/format.ts';
import { UNDO_MS } from '../../../shared/reducer.ts';
import { Search, Undo2, Clock } from 'lucide-react';

export default function Journal() {
  const e = useEngine(); const s = e.state;
  const admin = e.me?.role === 'admin';
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(80);
  const pendingIds = new Set(e.pending.map(p => p.id));
  const all = e.history().filter(x => admin || x.by === e.me?.id).slice().reverse();
  const rows = all.map(x => ({ x, d: describe(x, s, id => e.nameOf(id)) })).filter(({ x, d }) => !q || (d.title + d.detail + e.nameOf(x.by)).toLowerCase().includes(q.toLowerCase()));
  const reverse = async (id: string) => {
    const r = await ask('Yozuvni bekor qilasizmi? Teskari yozuv qo‘shiladi, qoldiq va hisoblar qayta hisoblanadi.', { danger: true, input: 'Sababi', ok: 'Bekor qilish' });
    if (r) e.emit({ type: 'reverse', eventId: id, reason: r });
  };
  return (
    <Page title={admin ? 'Jurnal (audit)' : 'Mening tarixim'} sub={`${all.length} ta yozuv`}>
      <label className="input"><Search size={18} className="opacity-50" /><input placeholder="Qidirish…" value={q} onChange={x => setQ(x.target.value)} /></label>
      <Card pad={false}>
        {rows.length ? <div className="divide-y divide-base-300/60">{rows.slice(0, limit).map(({ x, d }) => {
          const rev = s.reversed[x.id];
          const canRev = !rev && x.type !== 'reverse' && (admin ? Date.now() - x.ts < 7 * 86_400_000 && !pendingIds.has(x.id) : e.me?.role !== 'market' && Date.now() - x.ts < UNDO_MS) && !['settings.set', 'bread.upsert', 'material.upsert', 'shop.upsert'].includes(x.type);
          return (
            <div key={x.id} className="flex gap-3 px-4 py-3 items-start">
              <span className="text-lg leading-6">{d.icon}</span>
              <div className="grow min-w-0">
                <div className={cx('font-bold text-sm', rev && 'line-through opacity-50')}>{d.title}</div>
                <div className={cx('text-xs opacity-60', rev && 'line-through')}>{d.detail}</div>
                <div className="text-xs opacity-45 mt-0.5 flex items-center gap-1.5">{e.nameOf(x.by)} · {dt(x.ts)}{pendingIds.has(x.id) && <span className="text-warning flex items-center gap-0.5"><Clock size={11} />yuborilmagan</span>}</div>
                {x.late && <div className="text-xs font-semibold text-warning mt-0.5">⚠ {x.late}</div>}
                {farFrom(x, e.state) !== null && <div className="text-xs font-semibold text-warning mt-0.5">{farText(farFrom(x, e.state)!)}</div>}
                {x.type === 'delivery.complete' && x.nogps && <div className="text-xs opacity-70 mt-0.5">GPSsiz yozilgan</div>}
                {rev && <div className="text-xs text-error font-semibold mt-0.5">Bekor qilindi: {rev}</div>}
              </div>
              {d.amount !== undefined && <span className={cx('num font-bold text-sm whitespace-nowrap', d.sign === 1 ? 'text-success' : 'text-error', rev && 'line-through opacity-40')}>{d.sign === 1 ? '+' : '−'}{som(d.amount)}</span>}
              {canRev && <button className="btn btn-ghost btn-xs btn-square opacity-60" title="Bekor qilish" onClick={() => reverse(x.id)}><Undo2 size={15} /></button>}
            </div>
          );
        })}</div> : <Empty title="Yozuv yo‘q" />}
        {rows.length > limit && <div className="p-3"><button className="btn btn-sm w-full" onClick={() => setLimit(l => l + 100)}>Yana ko‘rsatish</button></div>}
      </Card>
    </Page>
  );
}
