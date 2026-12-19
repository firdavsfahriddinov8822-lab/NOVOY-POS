import { useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { go } from '../../ui/store.ts';
import { Page, Card, Field, MoneyInput, NumInput, Seg, Empty, cx } from '../../ui/kit.tsx';
import { breadsOf, materialsOf, describe } from '../../lib/sel.ts';
import { som, num, time } from '../../lib/format.ts';
import { breadCost } from '../../../shared/reducer.ts';
import type { PayMethod } from '../../../shared/types.ts';
import { PAY_LABEL, dayKey } from '../../../shared/types.ts';
import { Flame, PackageOpen, Trash2 } from 'lucide-react';

type Tab = 'bake' | 'in' | 'out';
export default function Bake() {
  const [tab, setTab] = useState<Tab>('bake');
  const e = useEngine();
  const today = dayKey(Date.now());
  const mine = e.history().filter(x => (x.type === 'bake.add' || x.type === 'material.in' || x.type === 'stock.out') && dayKey(x.ts) === today).reverse().slice(0, 12);
  return (
    <Page title="Ishlab chiqarish" sub="Har bir yozuv telefonda saqlanadi va egasiga yuboriladi">
      <Seg value={tab} onChange={setTab} items={[['bake', <span className="flex items-center gap-1.5"><Flame size={15} />Non pishdi</span>], ['in', <span className="flex items-center gap-1.5"><PackageOpen size={15} />Xom ashyo keldi</span>], ['out', <span className="flex items-center gap-1.5"><Trash2 size={15} />Chiqim</span>]]} />
      <Card>{tab === 'bake' ? <BakeForm /> : tab === 'in' ? <MaterialInForm /> : <WriteOffForm />}</Card>
      <Card title="Bugungi yozuvlar">
        {mine.length ? <div className="divide-y divide-base-300/60">{mine.map(x => { const d = describe(x, e.state, id => e.nameOf(id)); return (
          <div key={x.id} className={cx('flex gap-3 py-2.5', e.state.reversed[x.id] && 'opacity-40 line-through')}><span className="text-lg">{d.icon}</span><div className="grow min-w-0"><div className="font-bold text-sm">{d.title}</div><div className="text-xs opacity-60 truncate">{d.detail}</div></div><span className="text-xs num opacity-50">{time(x.ts)}</span></div>
        ); })}</div> : <div className="text-sm opacity-50 text-center py-4">Hali yo‘q</div>}
      </Card>
    </Page>
  );
}

export function BakeForm({ onDone }: { onDone?: () => void }) {
  const e = useEngine(); const s = e.state;
  const breads = breadsOf(s);
  const [bread, setBread] = useState(breads[0]?.id ?? '');
  const [qty, setQty] = useState<number | ''>('');
  const [baker, setBaker] = useState(''); const [give, setGive] = useState(false);
  const b = s.breads[bread];
  const workers = e.users.filter(u => u.role === 'worker');
  if (!breads.length) return <Empty title="Non turlari yo‘q" text="Admin “Ombor → Turlar” da qo‘shadi" />;
  const save = () => {
    if (!qty) return e.toast('Qancha non pishganini kiriting', 'err');
    if (e.emit({ type: 'bake.add', breadId: bread, qty: Number(qty), bakerId: baker || undefined })) { e.toast(`${b?.name}: +${qty} ✓`); setQty(''); setGive(true); onDone?.(); }
  };
  return (
    <div className="space-y-3">
      {give && e.couriers().length > 0 && <div className="rounded-2xl bg-base-200 p-3"><div className="font-bold text-sm mb-2">Kimga berasiz?</div><div className="flex flex-wrap gap-2">{e.couriers().map(c => <button key={c.id} className="btn btn-primary h-12" onClick={() => go('load/' + c.id)}>{c.name}</button>)}<button className="btn btn-ghost h-12" onClick={() => setGive(false)}>Keyinroq</button></div></div>}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {breads.map(x => <button key={x.id} onClick={() => setBread(x.id)} className={cx('rounded-2xl p-3 text-left border-2 tap', bread === x.id ? 'border-primary bg-primary/8' : 'border-base-300')}>
          <div className="flex items-center gap-2"><span className="size-3 rounded-full" style={{ background: x.color }} /><span className="font-bold truncate">{x.name}</span></div>
          <div className="text-xs opacity-60 num mt-1">Sexda: {som(s.stock[x.id] ?? 0)}</div>
        </button>)}
      </div>
      <Field label="Pishgan non soni"><NumInput value={qty} onChange={setQty} unit="dona" /></Field>
      {e.me?.role === 'admin' && workers.length > 0 && <Field label="Novvoy (ishbay ish haqi uchun)"><select className="select" value={baker} onChange={x => setBaker(x.target.value)}><option value="">Men o‘zim</option>{workers.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>}
      {b?.recipe?.length ? <div className="rounded-2xl bg-base-200 p-3 text-xs space-y-1">
        <div className="font-bold opacity-70">Retsept bo‘yicha sarflanadi:</div>
        {b.recipe.map(r => <div key={r.materialId} className="flex justify-between num"><span>{s.materials[r.materialId]?.name}</span><span>{num(r.qty * (Number(qty) || 0))} {s.materials[r.materialId]?.unit} <span className="opacity-50">/ omborda {num(s.mstock[r.materialId] ?? 0)}</span></span></div>)}
        <div className="flex justify-between font-bold pt-1"><span>Tannarx (1 dona)</span><span>{som(breadCost(s, bread))} so‘m</span></div>
      </div> : null}
      {b && b.pieceRate > 0 && <div className="text-xs opacity-60">Ishbay: {som(b.pieceRate)} so‘m × {qty || 0} = <b>{som(b.pieceRate * (Number(qty) || 0))} so‘m</b></div>}
      <button className="btn btn-primary w-full" onClick={save}><Flame size={18} />Saqlash</button>
    </div>
  );
}

export function MaterialInForm({ onDone }: { onDone?: () => void }) {
  const e = useEngine(); const s = e.state;
  const mats = materialsOf(s);
  const [mat, setMat] = useState(mats[0]?.id ?? '');
  const [qty, setQty] = useState<number | ''>('');
  const [total, setTotal] = useState<number | ''>('');
  const [paid, setPaid] = useState<number | ''>('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [supplier, setSupplier] = useState('');
  if (!mats.length) return <Empty title="Xom ashyo turlari yo‘q" text="“Ombor → Turlar” bo‘limida qo‘shing (Un, Yog‘, Xamirturush…)" />;
  const p = paid === '' ? Number(total) || 0 : Number(paid);
  const save = () => {
    if (!qty) return e.toast('Miqdorni kiriting', 'err');
    if (e.emit({ type: 'material.in', materialId: mat, qty: Number(qty), total: Number(total) || 0, paid: p, method, supplier: supplier.trim() || undefined })) { e.toast('Kirim saqlandi ✓'); setQty(''); setTotal(''); setPaid(''); onDone?.(); }
  };
  return (
    <div className="space-y-3">
      <Field label="Xom ashyo"><select className="select" value={mat} onChange={x => setMat(x.target.value)}>{mats.map(m => <option key={m.id} value={m.id}>{m.name} ({num(s.mstock[m.id] ?? 0)} {m.unit})</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Miqdori"><NumInput value={qty} onChange={setQty} unit={s.materials[mat]?.unit} decimal /></Field>
        <Field label="Umumiy narxi"><MoneyInput value={total} onChange={setTotal} /></Field>
      </div>
      <Field label="Yetkazib beruvchi / firma"><input className="input" list="suppliers" value={supplier} onChange={x => setSupplier(x.target.value)} placeholder="Masalan: Un kombinati" /><datalist id="suppliers">{Object.keys(s.supplierDebt).map(k => <option key={k} value={k} />)}</datalist></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Hozir to‘landi" hint={Number(total) > p ? `Yetkazib beruvchiga qarz: ${som(Number(total) - p)}` : undefined}><MoneyInput value={paid} onChange={setPaid} placeholder={som(Number(total) || 0)} /></Field>
        <Field label="To‘lov turi"><select className="select" value={method} onChange={x => setMethod(x.target.value as PayMethod)}>{(['cash', 'card', 'click', 'payme'] as const).map(m => <option key={m} value={m}>{PAY_LABEL[m]}</option>)}</select></Field>
      </div>
      <button className="btn btn-primary w-full" onClick={save}>Kirimni saqlash</button>
    </div>
  );
}

export function WriteOffForm({ onDone }: { onDone?: () => void }) {
  const e = useEngine(); const s = e.state;
  const [kind, setKind] = useState<'bread' | 'mat'>('bread');
  const [id, setId] = useState('');
  const [qty, setQty] = useState<number | ''>('');
  const [reason, setReason] = useState('');
  const list = kind === 'bread' ? breadsOf(s).map(b => [b.id, `${b.name} (${s.stock[b.id] ?? 0})`]) : materialsOf(s).map(m => [m.id, `${m.name} (${num(s.mstock[m.id] ?? 0)} ${m.unit})`]);
  const save = () => {
    if (!id || !qty || !reason.trim()) return e.toast('Miqdor va sababni kiriting', 'err');
    if (e.emit({ type: 'stock.out', breadId: kind === 'bread' ? id : undefined, materialId: kind === 'mat' ? id : undefined, qty: Number(qty), reason: reason.trim() })) { e.toast('Chiqim saqlandi'); setQty(''); setReason(''); onDone?.(); }
  };
  return (
    <div className="space-y-3">
      <Seg value={kind} onChange={k => { setKind(k); setId(''); }} items={[['bread', 'Tayyor non'], ['mat', 'Xom ashyo']]} />
      <Field label="Nima"><select className="select" value={id} onChange={x => setId(x.target.value)}><option value="">Tanlang</option>{list.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Miqdor"><NumInput value={qty} onChange={setQty} decimal={kind === 'mat'} /></Field>
      <Field label="Sabab"><input className="input" value={reason} onChange={x => setReason(x.target.value)} placeholder="Kuydi / buzildi / boshqa filialga…" /></Field>
      <div className="flex gap-2 flex-wrap">{['Kuydi', 'Buzildi', 'Sinov', 'Xodimlarga'].map(r => <button key={r} className="btn btn-xs" onClick={() => setReason(r)}>{r}</button>)}</div>
      <button className="btn btn-error btn-outline w-full" onClick={save}>Chiqimni saqlash</button>
    </div>
  );
}
