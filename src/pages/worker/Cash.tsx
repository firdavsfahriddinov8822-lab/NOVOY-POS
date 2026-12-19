import { useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Field, MoneyInput, Seg, Stat, cx } from '../../ui/kit.tsx';
import { shopsOf, describe } from '../../lib/sel.ts';
import { som, time } from '../../lib/format.ts';
import { EXPENSE_CATS, INCOME_CATS, PAY_LABEL, dayKey, type PayMethod } from '../../../shared/types.ts';
import { Lock } from 'lucide-react';

export default function Cash() {
  const e = useEngine(); const s = e.state; const me = e.me!;
  const [tab, setTab] = useState<'out' | 'in' | 'debt' | 'close'>(me.role === 'courier' ? 'out' : 'debt');
  const today = dayKey(Date.now());
  const mine = e.history().filter(x => x.by === me.id && dayKey(x.ts) === today && ['cash.move', 'debt.pay', 'sale.create', 'delivery.complete', 'shift.close'].includes(x.type)).reverse();
  return (
    <Page title="Pul" sub="Kirim, xarajat, qarz to‘lovi va smenani yopish">
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Qo‘limdagi naqd" value={som(s.cashByUser[me.id] ?? 0)} unit="so‘m" tone="ok" />
        <Stat label="Bugungi yozuvlar" value={mine.length} />
      </div>
      <Seg value={tab} onChange={setTab} items={[['debt', me.role === 'courier' ? 'Eski qarzni oldim' : 'Qarz to‘lovi'], ['out', 'Xarajat'], ['in', 'Kirim'], ['close', 'Smena']]} />
      <Card>{tab === 'close' ? <ShiftClose /> : tab === 'debt' ? <DebtPayForm /> : <CashMoveForm dir={tab} />}</Card>
      <Card title="Bugun">
        {mine.length ? <div className="divide-y divide-base-300/60">{mine.map(x => { const d = describe(x, s, id => e.nameOf(id)); return (
          <div key={x.id} className="flex gap-3 py-2.5 items-center"><span>{d.icon}</span><div className="grow min-w-0"><div className="font-bold text-sm truncate">{d.title}</div><div className="text-xs opacity-60 truncate">{d.detail}</div></div>{d.amount !== undefined && <span className={cx('num font-bold text-sm', d.sign === 1 ? 'text-success' : 'text-error')}>{d.sign === 1 ? '+' : '−'}{som(d.amount)}</span>}<span className="text-xs num opacity-50">{time(x.ts)}</span></div>); })}</div>
          : <div className="text-sm opacity-50 text-center py-4">Hali yo‘q</div>}
      </Card>
    </Page>
  );
}

export function CashMoveForm({ dir, onDone }: { dir: 'in' | 'out'; onDone?: () => void }) {
  const e = useEngine();
  const cats = dir === 'in' ? INCOME_CATS : e.me?.role === 'courier' ? ['Yoqilg‘i', 'Ta’mirlash', 'Boshqa'] : EXPENSE_CATS;
  const [cat, setCat] = useState(cats[0]);
  const [amt, setAmt] = useState<number | ''>('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [note, setNote] = useState('');
  const save = () => { if (!amt) return e.toast('Summani kiriting', 'err'); if (e.emit({ type: 'cash.move', dir, amount: Number(amt), category: cat, method, note: note.trim() || undefined })) { e.toast(dir === 'in' ? 'Kirim saqlandi' : 'Xarajat saqlandi'); setAmt(''); setNote(''); onDone?.(); } };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">{cats.map(c => <button key={c} className={cx('btn btn-sm', cat === c && 'btn-neutral')} onClick={() => setCat(c)}>{c}</button>)}</div>
      <Field label="Summa"><MoneyInput value={amt} onChange={setAmt} autoFocus /></Field>
      <div className="flex gap-2">{(['cash', 'card', 'click', 'payme'] as const).map(m => <button key={m} className={cx('btn btn-sm grow', method === m && 'btn-primary')} onClick={() => setMethod(m)}>{PAY_LABEL[m]}</button>)}</div>
      <Field label="Izoh"><input className="input" value={note} onChange={x => setNote(x.target.value)} placeholder="Ixtiyoriy" /></Field>
      <button className={cx('btn w-full', dir === 'in' ? 'btn-success' : 'btn-error')} onClick={save}>{dir === 'in' ? 'Kirimni saqlash' : 'Xarajatni saqlash'}</button>
    </div>
  );
}

export function DebtPayForm({ onDone, preset }: { onDone?: () => void; preset?: { target: 'shop' | 'customer' | 'supplier'; key: string } }) {
  const e = useEngine(); const s = e.state;
  const [target, setTarget] = useState<'shop' | 'customer' | 'supplier'>(preset?.target ?? 'shop');
  const [key, setKey] = useState(preset?.key ?? '');
  const [amt, setAmt] = useState<number | ''>('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const options = target === 'shop' ? shopsOf(s).map(x => [x.id, x.name, s.shopDebt[x.id] ?? 0] as const) : Object.entries(target === 'customer' ? s.customerDebt : s.supplierDebt).map(([k, v]) => [k, k, v] as const);
  const owed = options.find(o => o[0] === key)?.[2] ?? 0;
  const save = () => { if (!key || !amt) return e.toast('Kim va qancha — kiriting', 'err'); if (e.emit({ type: 'debt.pay', target, key, amount: Number(amt), method })) { e.toast('To‘lov qabul qilindi'); setAmt(''); onDone?.(); } };
  return (
    <div className="space-y-3">
      {!preset && e.me?.role !== 'courier' && <Seg value={target} onChange={t => { setTarget(t); setKey(''); }} items={[['shop', 'Do‘kon'], ['customer', 'Mijoz'], ...(e.me?.role === 'admin' ? [['supplier', 'Yetkazib beruvchi'] as ['supplier', string]] : [])]} />}
      <Field label={target === 'supplier' ? 'Kimga to‘lanadi' : 'Kimdan'}><select className="select" value={key} onChange={x => setKey(x.target.value)}><option value="">Tanlang</option>{options.map(([k, l, v]) => <option key={k} value={k}>{l} — {som(v)} so‘m</option>)}</select></Field>
      <Field label="Summa" hint={owed ? `Qarz: ${som(owed)} so‘m` : undefined}><MoneyInput value={amt} onChange={setAmt} placeholder={owed ? som(owed) : '0'} /></Field>
      {owed > 0 && <button className="btn btn-xs" onClick={() => setAmt(owed)}>To‘liq: {som(owed)}</button>}
      <div className="flex gap-2">{(['cash', 'card', 'click', 'payme'] as const).map(m => <button key={m} className={cx('btn btn-sm grow', method === m && 'btn-primary')} onClick={() => setMethod(m)}>{PAY_LABEL[m]}</button>)}</div>
      <button className="btn btn-success w-full" onClick={save}>{target === 'supplier' ? 'To‘lash' : 'Qabul qilish'}</button>
    </div>
  );
}

function ShiftClose() {
  const e = useEngine(); const s = e.state;
  const expected = s.cashByUser[e.me!.id] ?? 0;
  const [counted, setCounted] = useState<number | ''>('');
  const diff = (Number(counted) || 0) - expected;
  const save = () => { if (counted === '') return e.toast('Sanalgan pulni kiriting', 'err'); if (e.emit({ type: 'shift.close', expected, counted: Number(counted) })) { e.toast('Smena yopildi ✓'); setCounted(''); } };
  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-base-200 p-4 flex justify-between"><span className="font-bold opacity-70">Hisob bo‘yicha naqd</span><span className="num text-2xl font-extrabold">{som(expected)}</span></div>
      <Field label="Qo‘lingizdagi pulni sanang"><MoneyInput value={counted} onChange={setCounted} /></Field>
      {counted !== '' && <div className={cx('alert rounded-2xl', diff === 0 ? 'alert-success' : diff > 0 ? 'alert-info' : 'alert-error')}><span className="font-bold">{diff === 0 ? 'Hammasi to‘g‘ri ✓' : diff > 0 ? `Ortiqcha: ${som(diff)} so‘m` : `Kam: ${som(-diff)} so‘m`}</span></div>}
      <button className="btn btn-neutral w-full" onClick={save}><Lock size={16} />Smenani yopish</button>
      <div className="text-xs opacity-55">Smena yopilgani egasiga yuboriladi. Pulni egasiga bering, u “Moliya → Kimda qancha pul” da “Qabul qildim” ni bosadi. Kirim qilib yozmang, pul ikki marta hisoblanadi.</div>
    </div>
  );
}
