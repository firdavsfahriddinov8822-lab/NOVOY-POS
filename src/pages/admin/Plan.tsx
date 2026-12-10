import { useMemo, useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Seg, Empty, cx } from '../../ui/kit.tsx';
import { breadsOf } from '../../lib/sel.ts';
import { som, num, todayKey, shiftDay, dayLabel } from '../../lib/format.ts';
import { dayKey } from '../../../shared/types.ts';
import { Share2 } from 'lucide-react';

/** Pishirish rejasi: buyurtmalar + o'rtacha kassa savdosi + minimal qoldiq − sexdagi non */
export default function Plan() {
  const e = useEngine(); const s = e.state;
  const [when, setWhen] = useState<'today' | 'tomorrow'>('tomorrow');
  const day = when === 'today' ? todayKey() : shiftDay(todayKey(), 1);
  const plan = useMemo(() => {
    const hist = e.history();
    const from = shiftDay(todayKey(), -7);
    const posAvg: Record<string, number> = {}, delAvg: Record<string, number> = {};
    for (const x of hist) {
      const k = dayKey(x.ts); if (k < from || k >= todayKey() || s.reversed[x.id]) continue;
      if (x.type === 'sale.create') for (const i of x.items) posAvg[i.breadId] = (posAvg[i.breadId] ?? 0) + i.qty / 7;
      if (x.type === 'delivery.complete' && !x.orderId) for (const i of x.items) delAvg[i.breadId] = (delAvg[i.breadId] ?? 0) + i.qty / 7;
    }
    const ordered: Record<string, number> = {};
    for (const o of Object.values(s.orders)) {
      if (o.status !== 'new' && o.status !== 'assigned') continue;
      const od = o.forDate ?? dayKey(o.createdAt);
      if (od !== day && !(when === 'today' && od < day)) continue;
      for (const i of o.items) ordered[i.breadId] = (ordered[i.breadId] ?? 0) + i.qty;
    }
    return breadsOf(s).map(b => {
      const ord = ordered[b.id] ?? 0, pos = Math.round(posAvg[b.id] ?? 0), walk = Math.round(delAvg[b.id] ?? 0);
      const have = when === 'today' ? Math.max(s.stock[b.id] ?? 0, 0) : 0;
      const need = Math.max(0, ord + pos + walk + b.minStock - have);
      return { b, ord, pos, walk, have, need: Math.ceil(need / 10) * 10 };
    });
  }, [e.ver, when]);
  const mats: Record<string, number> = {};
  for (const p of plan) for (const r of p.b.recipe) mats[r.materialId] = (mats[r.materialId] ?? 0) + r.qty * p.need;
  const text = `${s.settings.name} — pishirish rejasi (${dayLabel(day)})\n` + plan.filter(p => p.need).map(p => `• ${p.b.name}: ${p.need} dona`).join('\n') + (Object.keys(mats).length ? '\n\nXom ashyo:\n' + Object.entries(mats).map(([id, q]) => `• ${s.materials[id]?.name}: ${num(Math.round(q * 10) / 10)} ${s.materials[id]?.unit}`).join('\n') : '');

  return (
    <Page title="Pishirish rejasi" sub="Buyurtmalar, o‘tgan haftadagi savdo va minimal qoldiq asosida" actions={<button className="btn btn-sm" onClick={() => (navigator as any).share ? (navigator as any).share({ text }).catch(() => {}) : navigator.clipboard.writeText(text).then(() => e.toast('Nusxalandi'))}><Share2 size={16} />Ulashish</button>}>
      <Seg value={when} onChange={setWhen} items={[['today', `Bugun · ${dayLabel(todayKey())}`], ['tomorrow', `Ertaga · ${dayLabel(shiftDay(todayKey(), 1))}`]]} />
      {plan.length ? <Card pad={false}><div className="overflow-x-auto"><table className="table">
        <thead><tr><th>Non</th><th className="text-right">Buyurtma</th><th className="text-right">Kassa (o‘rt.)</th><th className="text-right">Yo‘lda sotuv</th><th className="text-right">Min.</th>{when === 'today' && <th className="text-right">Sexda</th>}<th className="text-right">Pishirish</th></tr></thead>
        <tbody>{plan.map(p => <tr key={p.b.id}>
          <td className="font-bold"><span className="inline-block size-2.5 rounded-full mr-2" style={{ background: p.b.color }} />{p.b.name}</td>
          <td className="text-right num">{p.ord || '—'}</td><td className="text-right num">{p.pos || '—'}</td><td className="text-right num">{p.walk || '—'}</td><td className="text-right num">{p.b.minStock || '—'}</td>
          {when === 'today' && <td className="text-right num">{p.have}</td>}
          <td className={cx('text-right num font-extrabold text-lg', p.need ? 'text-primary' : 'opacity-40')}>{som(p.need)}</td>
        </tr>)}</tbody>
        <tfoot><tr><td colSpan={when === 'today' ? 6 : 5} className="text-right">Jami</td><td className="text-right num text-lg">{som(plan.reduce((a, p) => a + p.need, 0))}</td></tr></tfoot>
      </table></div></Card> : <Card><Empty title="Non turlari yo‘q" /></Card>}
      {Object.keys(mats).length > 0 && <Card title="Kerak bo‘ladigan xom ashyo">
        <div className="divide-y divide-base-300/60">{Object.entries(mats).map(([id, q]) => { const have = s.mstock[id] ?? 0; return (
          <div key={id} className="flex justify-between py-2"><span className="font-semibold">{s.materials[id]?.name}</span><span className="num"><b>{num(Math.round(q * 10) / 10)}</b> {s.materials[id]?.unit} <span className={cx('text-xs', have < q ? 'text-error font-bold' : 'opacity-50')}>/ omborda {num(have)}</span></span></div>); })}</div>
      </Card>}
      <div className="text-xs opacity-55 px-1">Taklif 10 taga yaxlitlanadi. Retsept kiritilmagan nonlar uchun xom ashyo hisoblanmaydi.</div>
    </Page>
  );
}
