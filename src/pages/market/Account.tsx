import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Stat, Empty, cx } from '../../ui/kit.tsx';
import { som, dt } from '../../lib/format.ts';
import { Wallet, Truck, HandCoins, Store } from 'lucide-react';
import { useState } from 'react';
import { myShops } from '../../../shared/reducer.ts';

export default function Account() {
  const e = useEngine(); const s = e.state; const me = e.me!;
  const mine = myShops(me);
  const [id, setId] = useState(mine[0]);
  const rows = s.shopLedger[id] ?? [];
  const debit = rows.reduce((a, r) => a + r.debit, 0), credit = rows.reduce((a, r) => a + r.credit, 0);
  let bal = 0; const withBal = rows.map(r => ({ ...r, bal: (bal += r.debit - r.credit) })).reverse();
  return (
    <Page title="Hisob-kitob" sub={s.shops[id]?.name}>
      {mine.length > 1 && <div className="flex gap-2 overflow-x-auto scroll-thin pb-1">{mine.map(x => <button key={x} onClick={() => setId(x)} className={cx('btn btn-sm shrink-0', x === id && 'btn-primary')}><Store size={14} />{s.shops[x]?.name ?? 'Filial'}</button>)}</div>}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="col-span-2 sm:col-span-1"><Stat label={(s.shopDebt[id] ?? 0) < 0 ? 'Oldindan to‘langan' : 'Joriy qarz'} value={som(Math.abs(s.shopDebt[id] ?? 0))} unit="so‘m" tone={(s.shopDebt[id] ?? 0) > 0 ? 'bad' : 'ok'} icon={<Wallet size={16} />} /></div>
        <Stat label="Olingan non" value={som(debit)} unit="so‘m" icon={<Truck size={16} />} />
        <Stat label="To‘langan" value={som(credit)} unit="so‘m" tone="ok" icon={<HandCoins size={16} />} />
      </div>
      <Card pad={false}>
        {withBal.length ? <div className="overflow-x-auto"><table className="table table-sm">
          <thead><tr><th>Sana</th><th>Amal</th><th className="text-right">Summa</th><th className="text-right">Qoldiq</th></tr></thead>
          <tbody>{withBal.map((r, i) => <tr key={i}><td className="num whitespace-nowrap text-xs">{dt(r.ts)}</td><td>{r.label}</td><td className={cx('text-right num font-bold whitespace-nowrap', r.credit && 'text-success')}>{r.debit ? '+' + som(r.debit) : '−' + som(r.credit)}</td><td className="text-right num whitespace-nowrap">{som(r.bal)}</td></tr>)}</tbody>
        </table></div> : <Empty title="Hali yozuv yo‘q" />}
      </Card>
    </Page>
  );
}
