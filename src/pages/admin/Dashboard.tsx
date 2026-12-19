import { useMemo, useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Stat, Bars, Avatar, Empty, Seg, cx } from '../../ui/kit.tsx';
import { som, todayKey, shiftDay, dayLabel, ago } from '../../lib/format.ts';
import { breadsOf, openOrders, materialsOf, carTotal, periodReport, profitOf, lines, farFrom, farText } from '../../lib/sel.ts';
import { totalDebt, reserved, moveDiff } from '../../../shared/reducer.ts';
import { FlowCard } from './Settings.tsx';
import { moveText } from '../../ui/Moves.tsx';
import { go } from '../../ui/store.ts';
import { TrendingUp, Wallet, Receipt, Flame, Truck, Undo2, AlertTriangle, Coins, ShoppingCart, ClipboardList } from 'lucide-react';

export default function Dashboard() {
  const e = useEngine(); const s = e.state;
  const t = todayKey();
  const [per, setPer] = useState<'today' | 'yest' | 'week' | 'month' | 'all'>('today');
  const range: [string, string] = per === 'today' ? [t, t] : per === 'yest' ? [shiftDay(t, -1), shiftDay(t, -1)] : per === 'week' ? [shiftDay(t, -6), t] : per === 'month' ? [shiftDay(t, -29), t] : ['2000-01-01', t];
  const r = useMemo(() => periodReport(e.history(), s, range[0], range[1]), [e.ver, per]);
  const d = { sales: r.sales, collected: r.collected, toDebt: r.toDebt, expenses: r.expenses, baked: r.baked, sold: r.sold, delivered: r.delivered, returned: r.returned, cogs: r.cogs };
  const y = per === 'today' ? s.daily[shiftDay(t, -1)] : undefined;
  const label = { today: 'Bugungi', yest: 'Kechagi', week: '7 kunlik', month: '30 kunlik', all: 'Jami' }[per];
  const topBreads = Object.entries(r.byBread).sort((a, b) => b[1].sum - a[1].sum).slice(0, 5);
  const topMax = Math.max(1, ...topBreads.map(([, v]) => v.sum));
  const couriersRank = Object.entries(r.byCourier).sort((a, b) => b[1].collected - a[1].collected).slice(0, 5);
  const days = Array.from({ length: 14 }, (_, i) => shiftDay(t, i - 13));
  const breads = breadsOf(s);
  const low = breads.filter(b => b.minStock > 0 && (s.stock[b.id] ?? 0) < b.minStock);
  const lowM = materialsOf(s).filter(m => m.minStock > 0 && (s.mstock[m.id] ?? 0) < m.minStock);
  const team = e.users.filter(u => u.role !== 'market');
  const orders = openOrders(s);
  const cash = s.money.cash;
  const delta = (a: number, b?: number) => (b ? `${a >= b ? '▲' : '▼'} ${Math.abs(Math.round(((a - b) / (b || 1)) * 100))}% kechaga nisbatan` : `${range[0] === range[1] ? '' : range[0] + ' — '}${range[1]}`);
  const profit = profitOf(r);
  const far = useMemo(() => e.history().filter(x => Date.now() - x.ts < 2 * 86_400_000 && !s.reversed[x.id] && farFrom(x, s) !== null).slice(-10).reverse(), [e.ver]);
  const odd = Object.values(s.moves).filter(m => m.ok === false || moveDiff(m) !== 0).sort((a, b) => b.at - a.at);

  return (
    <Page title="Bosh sahifa" sub={s.settings.name} wide actions={<button className="btn btn-primary btn-sm lg:btn-md" onClick={() => go('pos')}><ShoppingCart size={17} />Kassa</button>}>
      <Seg value={per} onChange={setPer} items={[['today', 'Bugun'], ['yest', 'Kecha'], ['week', 'Shu hafta'], ['month', 'Shu oy'], ['all', 'Hammasi']]} />
      <div className="hero-grad rounded-[1.5rem] p-5 lg:p-6 relative overflow-hidden">
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="col-span-2 lg:col-span-1"><div className="text-sm font-semibold opacity-80">{label} savdo</div><div className="num text-[34px] font-extrabold tracking-tight leading-tight">{som(d.sales)} <span className="text-base opacity-70">so‘m</span></div><div className="text-xs opacity-80 font-semibold">{delta(d.sales, y?.sales)}</div></div>
          <div><div className="text-xs font-semibold opacity-75">Kelgan pul</div><div className="num text-xl font-extrabold">{som(d.collected)}</div></div>
          <div><div className="text-xs font-semibold opacity-75">Qarzga ketdi</div><div className="num text-xl font-extrabold">{som(d.toDebt)}</div></div>
          <div><div className="text-xs font-semibold opacity-75">Taxminiy foyda</div><div className="num text-xl font-extrabold">{som(profit)}</div></div>
        </div>
        <div className="absolute -right-16 -top-16 size-56 rounded-full bg-white/10" />
      </div>

      <FlowCard hideOn />
      {odd.length > 0 && <Card title={<span className="flex items-center gap-2"><AlertTriangle size={16} className="text-error" />Tekshiring: non soni to‘g‘ri kelmadi</span>}><div className="divide-y divide-base-300/60">{odd.map(m => <div key={m.id} className="py-2.5 text-sm"><b>{e.nameOf(m.by)} {m.dir === 'load' ? '→ ' + e.nameOf(m.courierId) : '→ sex'}</b>: {lines(s, m.items)}<div className="text-xs font-bold text-error">{moveText(m, id => e.nameOf(id))[0]}</div><div className="text-xs opacity-60">{ago(m.at)}</div></div>)}</div></Card>}

      {far.length > 0 && <Card title={<span className="flex items-center gap-2"><AlertTriangle size={16} className="text-warning" />Uzoqdan yozilgan yetkazish</span>}><div className="divide-y divide-base-300/60">{far.map(x => x.type === 'delivery.complete' && <div key={x.id} className="py-2.5 text-sm"><b>{e.nameOf(x.by)} → {s.shops[x.shopId]?.name}</b>: {lines(s, x.items)}<div className="text-xs font-bold text-warning">{farText(farFrom(x, s)!)}</div><div className="text-xs opacity-60">{ago(x.ts)}</div></div>)}</div></Card>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Pishgan non" value={som(d.baked)} unit="dona" icon={<Flame size={17} />} />
        <Stat label="Sotilgan + yetkazilgan" value={som(d.sold + d.delivered)} unit="dona" icon={<TrendingUp size={17} />} />
        <Stat label="Qaytgan non" value={som(d.returned)} unit="dona" icon={<Undo2 size={17} />} tone={d.returned ? 'warn' : undefined} />
        <Stat label="Xarajatlar" value={som(d.expenses)} unit="so‘m" icon={<Receipt size={17} />} tone="bad" />
        <Stat label="Umumiy qarz (do‘konlar)" value={som(totalDebt(s))} unit="so‘m" icon={<Wallet size={17} />} tone="warn" onClick={() => go('finance')} />
        <Stat label="Kassa qoldig‘i (naqd)" value={som(cash)} unit="so‘m" icon={<Coins size={17} />} tone="ok" onClick={() => go('finance')} />
        <Stat label="Ochiq buyurtmalar" value={orders.length} icon={<ClipboardList size={17} />} tone="brand" onClick={() => go('orders')} hint={orders.length ? `${orders.reduce((a, o) => a + o.items.reduce((x, i) => x + i.qty, 0), 0)} dona non` : undefined} />
        <Stat label="Mashinalarda" value={som(e.couriers().reduce((a, c) => a + carTotal(s, c.id), 0))} unit="dona" icon={<Truck size={17} />} onClick={() => go('orders')} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-4">
        <Card title="14 kunlik dinamika" action={<div className="flex gap-3 text-xs font-bold"><span className="flex items-center gap-1"><i className="size-2.5 rounded bg-primary" />Savdo</span><span className="flex items-center gap-1"><i className="size-2.5 rounded bg-error/70" />Xarajat</span></div>}>
          <Bars data={days.map(k => ({ label: dayLabel(k).split(' ')[0], a: s.daily[k]?.sales ?? 0, b: s.daily[k]?.expenses ?? 0 }))} />
        </Card>
        <Card title="Sexdagi non" action={<a href="#/stock" className="text-xs font-bold text-primary">Ombor →</a>}>
          {breads.length ? <div className="space-y-2.5">{breads.slice(0, 7).map(b => {
            const st = s.stock[b.id] ?? 0, rs = reserved(s, b.id);
            return (
              <div key={b.id} className="flex items-center gap-3">
                <span className="size-2.5 rounded-full shrink-0" style={{ background: b.color }} />
                <span className="font-semibold text-sm grow truncate">{b.name}</span>
                {rs > 0 && <span className="badge badge-sm badge-ghost num">bron {rs}</span>}
                <span className={cx('num font-extrabold', st < b.minStock && 'text-error')}>{som(st)}</span>
              </div>
            );
          })}</div> : <Empty title="Non turlari yo‘q" text="Ombor → Non turlari bo‘limida qo‘shing" action={<button className="btn btn-sm btn-primary" onClick={() => go('stock')}>Qo‘shish</button>} />}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Eng ko‘p sotilgan non">
          {topBreads.length ? <div className="space-y-3">{topBreads.map(([id, v]) => (
            <div key={id}><div className="flex justify-between text-sm"><span className="font-bold">{s.breads[id]?.name ?? '—'}</span><span className="num opacity-70">{som(v.qty)} dona · <b>{som(v.sum)}</b> so‘m</span></div>
              <div className="h-2 rounded-full bg-base-200 mt-1.5 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${(v.sum / topMax) * 100}%`, background: s.breads[id]?.color ?? 'var(--color-primary)' }} /></div></div>
          ))}</div> : <div className="text-sm opacity-50 py-4 text-center">Bu davrda savdo yo‘q</div>}
        </Card>
        <Card title="Dastavchiklar reytingi">
          {couriersRank.length ? <div className="divide-y divide-base-300/60">{couriersRank.map(([id, v], i) => (
            <div key={id} className="flex items-center gap-3 py-2.5">
              <span className={cx('size-7 rounded-full grid place-items-center text-xs font-extrabold', i === 0 ? 'bg-primary text-primary-content' : 'bg-base-200')}>{i + 1}</span>
              <Avatar name={e.nameOf(id)} src={e.user(id)?.avatar} size={32} />
              <div className="grow min-w-0"><div className="font-bold text-sm truncate">{e.nameOf(id)}</div><div className="text-xs opacity-60 num">{som(v.delivered)} dona · qaytdi {som(v.returned)}</div></div>
              <span className="num font-extrabold text-success">{som(v.collected)}</span>
            </div>
          ))}</div> : <div className="text-sm opacity-50 py-4 text-center">Bu davrda yetkazish yo‘q</div>}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Jamoa">
          {team.length ? <div className="divide-y divide-base-300/60">{team.map(u => (
            <div key={u.id} className="flex items-center gap-3 py-2.5">
              <Avatar name={u.name} src={u.avatar} size={36} online={e.online.has(u.id)} />
              <div className="grow min-w-0"><div className="font-bold text-sm truncate">{u.name}</div><div className="text-xs opacity-55">{{ worker: 'Ishchi', courier: 'Dastavchik', admin: 'Admin' }[u.role as 'worker']} · {e.online.has(u.id) ? 'onlayn' : ago(u.lastSeen)}</div></div>
              {u.role === 'courier' && <span className="badge badge-ghost num">{carTotal(s, u.id)} ta</span>}
              {(s.cashByUser[u.id] ?? 0) > 0 && <span className="text-xs num font-bold text-success">{som(s.cashByUser[u.id])}</span>}
            </div>
          ))}</div> : <Empty title="Xodim yo‘q" action={<button className="btn btn-sm btn-primary" onClick={() => go('staff')}>Xodim qo‘shish</button>} />}
        </Card>
        <Card title={<span className="flex items-center gap-2"><AlertTriangle size={16} className="text-warning" />Kam qolgan</span>}>
          {low.length + lowM.length ? <div className="space-y-2">
            {low.map(b => <div key={b.id} className="flex justify-between text-sm"><span className="font-semibold">{b.name}</span><span className="num font-bold text-error">{som(s.stock[b.id] ?? 0)} / {b.minStock}</span></div>)}
            {lowM.map(m => <div key={m.id} className="flex justify-between text-sm"><span className="font-semibold">{m.name}</span><span className="num font-bold text-error">{som(s.mstock[m.id] ?? 0)} / {m.minStock} {m.unit}</span></div>)}
          </div> : <div className="text-sm opacity-60 py-4 text-center">Hammasi yetarli ✓</div>}
        </Card>
      </div>
    </Page>
  );
}
