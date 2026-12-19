import { useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Stat, Sheet, Field, MoneyInput, Seg, Avatar, Empty, cx } from '../../ui/kit.tsx';
import { CashMoveForm, DebtPayForm } from '../worker/Cash.tsx';
import { som, dt, todayKey } from '../../lib/format.ts';
import { describe } from '../../lib/sel.ts';
import { totalDebt } from '../../../shared/reducer.ts';
import { Plus, Minus, Banknote, CreditCard, Smartphone, HandCoins } from 'lucide-react';

export default function Finance() {
  const e = useEngine(); const s = e.state;
  const [sheet, setSheet] = useState<'in' | 'out' | 'debt' | null>(null);
  const [salary, setSalary] = useState<string | null>(null);
  const [tab, setTab] = useState<'debts' | 'cash' | 'salary' | 'log'>('debts');
  const [hand, setHand] = useState<{ id: string; v: number } | null>(null);
  const d = s.daily[todayKey()];
  const money = e.history().filter(x => ['cash.move', 'debt.pay', 'salary.pay', 'material.in', 'sale.create', 'delivery.complete'].includes(x.type)).slice(-60).reverse();
  const staff = e.users.filter(u => u.role === 'worker' || u.role === 'courier');
  return (
    <Page title="Moliya" wide actions={<>
      <button className="btn btn-sm btn-error btn-outline" onClick={() => setSheet('out')}><Minus size={16} />Xarajat</button>
      <button className="btn btn-sm btn-success" onClick={() => setSheet('in')}><Plus size={16} />Kirim</button></>}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Naqd (kassa)" value={som(s.money.cash)} unit="so‘m" icon={<Banknote size={17} />} tone="ok" />
        <Stat label="Karta" value={som(s.money.card)} unit="so‘m" icon={<CreditCard size={17} />} />
        <Stat label="Click + Payme" value={som(s.money.click + s.money.payme)} unit="so‘m" icon={<Smartphone size={17} />} />
        <Stat label="Bizga qarzdor" value={som(totalDebt(s))} unit="so‘m" icon={<HandCoins size={17} />} tone="warn" hint={`Biz qarzdormiz: ${som(Object.values(s.supplierDebt).reduce((a, b) => a + b, 0))}`} />
      </div>
      {d && <div className="grid grid-cols-1 sm:grid-cols-3 gap-3"><Stat label="Bugun savdo" value={som(d.sales)} /><Stat label="Bugun kelgan" value={som(d.collected + d.income)} tone="ok" /><Stat label="Bugun xarajat" value={som(d.expenses)} tone="bad" /></div>}
      <Seg value={tab} onChange={setTab} items={[['debts', 'Qarzlar'], ['cash', 'Kimda qancha pul'], ['salary', 'Ish haqi'], ['log', 'Pul harakati']]} />

      {tab === 'debts' && <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <DebtList title="Do‘konlar" rows={Object.entries(s.shopDebt).map(([k, v]) => [s.shops[k]?.name ?? k, v])} onPay={() => setSheet('debt')} />
        <DebtList title="Mijozlar (kassa)" rows={Object.entries(s.customerDebt)} onPay={() => setSheet('debt')} />
        <DebtList title="Yetkazib beruvchilarga" rows={Object.entries(s.supplierDebt)} onPay={() => setSheet('debt')} bad />
      </div>}

      {tab === 'cash' && <Card title="Naqd pul kimning qo‘lida">
        {Object.keys(s.cashByUser).length ? <div className="divide-y divide-base-300/60">{Object.entries(s.cashByUser).sort((a, b) => b[1] - a[1]).map(([id, v]) => { const u = e.user(id); return (
          <div key={id} className="flex items-center gap-3 py-2.5"><Avatar name={u?.name} src={u?.avatar} size={34} /><div className="grow font-bold">{e.nameOf(id)}</div><span className={cx('num font-extrabold', v < 0 && 'text-error')}>{som(v)} so‘m</span>{id !== e.me?.id && v > 0 && <button className="btn btn-xs btn-success" onClick={() => setHand({ id, v })}>Qabul qildim</button>}</div>); })}</div> : <Empty title="Hali pul harakati yo‘q" />}
        <div className="text-xs opacity-55 mt-3">Xodim pulni sizga berganda “Qabul qildim” ni bosing — pul sizning hisobingizga o‘tadi.</div>
      </Card>}

      {tab === 'salary' && <Card title="Ish haqi (ishbay + to‘langan)">
        {staff.length ? <div className="divide-y divide-base-300/60">{staff.map(u => { const earned = s.salaryEarned[u.id] ?? 0, paid = s.salaryPaid[u.id] ?? 0; return (
          <div key={u.id} className="flex items-center gap-3 py-3"><Avatar name={u.name} src={u.avatar} size={36} /><div className="grow min-w-0"><div className="font-bold">{u.name}</div><div className="text-xs opacity-60 num">Hisoblangan {som(earned)} · to‘langan {som(paid)}</div></div>
            <div className="text-right"><div className={cx('num font-extrabold', earned - paid > 0 ? 'text-warning' : 'opacity-60')}>{som(earned - paid)}</div><div className="text-xs opacity-50">qoldiq</div></div>
            <button className="btn btn-sm btn-primary" onClick={() => setSalary(u.id)}>To‘lash</button></div>); })}</div> : <Empty title="Xodim yo‘q" />}
      </Card>}

      {tab === 'log' && <Card>{money.length ? <div className="divide-y divide-base-300/60">{money.map(x => { const dd = describe(x, s, id => e.nameOf(id)); return (
        <div key={x.id} className={cx('flex gap-3 py-2.5 items-center', s.reversed[x.id] && 'opacity-40 line-through')}><span>{dd.icon}</span><div className="grow min-w-0"><div className="font-bold text-sm truncate">{dd.title}</div><div className="text-xs opacity-60 truncate">{dd.detail} · {e.nameOf(x.by)} · {dt(x.ts)}</div></div>{dd.amount !== undefined && <span className={cx('num font-bold', dd.sign === 1 ? 'text-success' : 'text-error')}>{dd.sign === 1 ? '+' : '−'}{som(dd.amount)}</span>}</div>); })}</div> : <Empty title="Pul harakati yo‘q" />}</Card>}

      <Sheet open={sheet !== null} onClose={() => setSheet(null)} title={sheet === 'in' ? 'Kirim' : sheet === 'out' ? 'Xarajat' : 'Qarz to‘lovi'}>
        {sheet === 'debt' ? <DebtPayForm onDone={() => setSheet(null)} /> : sheet && <CashMoveForm dir={sheet} onDone={() => setSheet(null)} />}
      </Sheet>
      {hand && <HandoverSheet key={hand.id} {...hand} onClose={() => setHand(null)} />}
      <SalarySheet id={salary} onClose={() => setSalary(null)} />
    </Page>
  );
}

function DebtList({ title, rows, onPay, bad }: { title: string; rows: [string, number][]; onPay: () => void; bad?: boolean }) {
  const list = rows.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  return (
    <Card title={title} action={list.length > 0 && <button className="btn btn-xs" onClick={onPay}>To‘lov</button>}>
      {list.length ? <div className="divide-y divide-base-300/60">{list.map(([k, v]) => <div key={k} className="flex justify-between py-2"><span className="font-semibold truncate">{k}</span><span className={cx('num font-bold', bad ? 'text-error' : 'text-warning')}>{som(v)}</span></div>)}
        <div className="flex justify-between pt-2 font-extrabold"><span>Jami</span><span className="num">{som(list.reduce((a, [, v]) => a + v, 0))}</span></div></div> : <div className="text-sm opacity-50 py-3 text-center">Qarz yo‘q</div>}
    </Card>
  );
}

function HandoverSheet({ id, v, onClose }: { id: string; v: number; onClose: () => void }) {
  const e = useEngine();
  const [amt, setAmt] = useState<number | ''>(v);
  const left = v - (Number(amt) || 0);
  return (
    <Sheet open onClose={onClose} title={`${e.nameOf(id)}dan pul olish`} footer={<button className="btn btn-success w-full" disabled={!amt} onClick={() => { if (e.emit({ type: 'cash.handover', from: id, amount: Number(amt) })) { e.toast('Pul qabul qilindi'); onClose(); } }}>{som(Number(amt) || 0)} so‘m qabul qildim</button>}>
      <div className="text-sm">Hisob bo‘yicha qo‘lida: <b className="num">{som(v)} so‘m</b></div>
      <Field label="Sanab olganingiz" hint={left > 0 ? `Uning hisobida ${som(left)} so‘m qoladi` : left < 0 ? `Hisobdagidan ${som(-left)} so‘m ko‘p` : 'Hammasi topshirildi'}><MoneyInput value={amt} onChange={setAmt} autoFocus /></Field>
    </Sheet>
  );
}

function SalarySheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const e = useEngine(); const s = e.state;
  const [amt, setAmt] = useState<number | ''>('');
  const [note, setNote] = useState('');
  if (!id) return null;
  const left = (s.salaryEarned[id] ?? 0) - (s.salaryPaid[id] ?? 0);
  return (
    <Sheet open onClose={onClose} title={`Ish haqi: ${e.nameOf(id)}`} footer={<button className="btn btn-primary w-full" onClick={() => { if (amt && e.emit({ type: 'salary.pay', userId: id, amount: Number(amt), note: note || undefined })) { e.toast('To‘landi'); setAmt(''); onClose(); } }}>To‘lash</button>}>
      <div className="text-sm">Qoldiq (ishbay): <b className="num">{som(left)} so‘m</b></div>
      <Field label="Summa"><MoneyInput value={amt} onChange={setAmt} placeholder={som(Math.max(left, 0))} autoFocus /></Field>
      <Field label="Izoh"><input className="input" value={note} onChange={x => setNote(x.target.value)} placeholder="Masalan: dekabr 1–15, avans" /></Field>
    </Sheet>
  );
}
