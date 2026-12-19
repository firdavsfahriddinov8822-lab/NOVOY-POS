import { useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Seg, Sheet, Field, MoneyInput, NumInput, Empty, ask, cx } from '../../ui/kit.tsx';
import { BakeForm, MaterialInForm, WriteOffForm } from '../worker/Bake.tsx';
import { breadsOf, materialsOf, describe, carTotal } from '../../lib/sel.ts';
import { reserved, breadCost } from '../../../shared/reducer.ts';
import { som, num, dt, uid } from '../../lib/format.ts';
import { BREAD_COLORS, type Bread, type Material, type MatLine } from '../../../shared/types.ts';
import { Plus, Flame, PackageOpen, Trash2, Pencil, Archive, X } from 'lucide-react';

type Tab = 'bread' | 'mat' | 'types' | 'moves';
export default function Stock() {
  const e = useEngine(); const s = e.state;
  const [tab, setTab] = useState<Tab>('bread');
  const [act, setAct] = useState<'bake' | 'in' | 'out' | null>(null);
  const [editB, setEditB] = useState<Partial<Bread> | null>(null);
  const [editM, setEditM] = useState<Partial<Material> | null>(null);
  const breads = breadsOf(s), mats = materialsOf(s);
  const couriers = e.couriers();
  const moves = e.history().filter(x => ['bake.add', 'material.in', 'stock.out', 'courier.load', 'courier.unload', 'move.offer', 'move.answer'].includes(x.type)).slice(-80).reverse();

  return (
    <Page title="Ombor" sub="Qoldiqlar yozuvlardan hisoblanadi — qo‘lda o‘zgartirilmaydi" wide actions={<>
      <button className="btn btn-sm" onClick={() => setAct('out')}><Trash2 size={16} /><span className="hidden sm:inline">Chiqim</span></button>
      <button className="btn btn-sm" onClick={() => setAct('in')}><PackageOpen size={16} /><span className="hidden sm:inline">Kirim</span></button>
      <button className="btn btn-sm btn-primary" onClick={() => setAct('bake')}><Flame size={16} />Non pishdi</button></>}>
      <Seg value={tab} onChange={setTab} items={[['bread', 'Tayyor non'], ['mat', 'Xom ashyo'], ['types', 'Turlar va retsept'], ['moves', 'Harakatlar']]} />

      {tab === 'bread' && (breads.length ? <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">{breads.map(b => {
        const st = s.stock[b.id] ?? 0, rs = reserved(s, b.id);
        const inCars = couriers.reduce((a, c) => a + (s.courierStock[c.id]?.[b.id] ?? 0), 0);
        return (
          <div key={b.id} className="panel p-4">
            <div className="flex items-center gap-3"><span className="size-10 rounded-xl grid place-items-center text-white font-extrabold" style={{ background: b.color }}>{b.name[0]}</span><div className="grow"><div className="font-extrabold">{b.name}</div><div className="text-xs opacity-60 num">{som(b.price)} so‘m · tannarx {som(breadCost(s, b.id))}</div></div></div>
            <div className="grid grid-cols-3 gap-2 mt-3 text-center">
              <div className="rounded-xl bg-base-200 py-2"><div className={cx('num text-xl font-extrabold', st < b.minStock && 'text-error')}>{som(st)}</div><div className="text-xs opacity-60 font-semibold">Sexda</div></div>
              <div className="rounded-xl bg-base-200 py-2"><div className="num text-xl font-extrabold">{som(inCars)}</div><div className="text-xs opacity-60 font-semibold">Mashinalarda</div></div>
              <div className="rounded-xl bg-base-200 py-2"><div className="num text-xl font-extrabold text-warning">{som(rs)}</div><div className="text-xs opacity-60 font-semibold">Bron</div></div>
            </div>
          </div>
        );
      })}</div> : <Card><Empty title="Non turlari yo‘q" action={<button className="btn btn-primary btn-sm" onClick={() => setEditB({})}><Plus size={16} />Non turi qo‘shish</button>} /></Card>)}

      {tab === 'bread' && couriers.length > 0 && <Card title="Mashinalarda">
        <div className="divide-y divide-base-300/60">{couriers.map(c => <div key={c.id} className="flex items-center justify-between py-2"><span className="font-bold">{c.name}</span><span className="text-sm opacity-70 truncate ml-3">{Object.entries(s.courierStock[c.id] ?? {}).filter(([, q]) => q > 0).map(([b, q]) => `${s.breads[b]?.name} ${q}`).join(' · ') || 'Bo‘sh'}</span><span className="num font-extrabold ml-3">{carTotal(s, c.id)}</span></div>)}</div>
      </Card>}

      {tab === 'mat' && (mats.length ? <Card pad={false}><div className="overflow-x-auto"><table className="table">
        <thead><tr><th>Xom ashyo</th><th className="text-right">Qoldiq</th><th className="text-right">O‘rtacha narx</th><th className="text-right">Qiymati</th></tr></thead>
        <tbody>{mats.map(m => <tr key={m.id}><td className="font-bold">{m.name}</td><td className={cx('text-right num font-bold', (s.mstock[m.id] ?? 0) < m.minStock && 'text-error')}>{num(s.mstock[m.id] ?? 0)} {m.unit}</td><td className="text-right num">{som(m.avgPrice)}</td><td className="text-right num">{som(m.avgPrice * Math.max(s.mstock[m.id] ?? 0, 0))}</td></tr>)}</tbody>
      </table></div>
        {Object.keys(s.supplierDebt).length > 0 && <div className="p-4 border-t border-base-300"><div className="font-extrabold text-sm mb-2">Yetkazib beruvchilarga qarz</div>{Object.entries(s.supplierDebt).map(([k, v]) => <div key={k} className="flex justify-between text-sm py-1"><span>{k}</span><span className="num font-bold text-error">{som(v)} so‘m</span></div>)}</div>}
      </Card> : <Card><Empty title="Xom ashyo turlari yo‘q" text="“Turlar” bo‘limida qo‘shing" action={<button className="btn btn-primary btn-sm" onClick={() => setEditM({})}><Plus size={16} />Qo‘shish</button>} /></Card>)}

      {tab === 'types' && <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Non turlari" action={<button className="btn btn-xs btn-primary" onClick={() => setEditB({})}><Plus size={14} />Yangi</button>}>
          {breads.length ? <div className="divide-y divide-base-300/60">{breads.map(b => <div key={b.id} className="flex items-center gap-3 py-2.5">
            <span className="size-3 rounded-full" style={{ background: b.color }} /><div className="grow min-w-0"><div className="font-bold">{b.name}</div><div className="text-xs opacity-60 num">{som(b.price)} so‘m · min {b.minStock}{b.recipe.length ? ` · retsept: ${b.recipe.length} xil` : ''}{b.pieceRate ? ` · ishbay ${som(b.pieceRate)}` : ''}</div></div>
            <button className="btn btn-ghost btn-xs btn-square" onClick={() => setEditB(b)}><Pencil size={15} /></button></div>)}</div> : <Empty title="Hali yo‘q" text="Patir, Yopkan non, Obi non…" />}
        </Card>
        <Card title="Xom ashyo turlari" action={<button className="btn btn-xs btn-primary" onClick={() => setEditM({})}><Plus size={14} />Yangi</button>}>
          {mats.length ? <div className="divide-y divide-base-300/60">{mats.map(m => <div key={m.id} className="flex items-center gap-3 py-2.5">
            <div className="grow"><div className="font-bold">{m.name}</div><div className="text-xs opacity-60">{m.unit} · min {m.minStock}</div></div>
            <button className="btn btn-ghost btn-xs btn-square" onClick={() => setEditM(m)}><Pencil size={15} /></button></div>)}</div> : <Empty title="Hali yo‘q" text="Un, Yog‘, Xamirturush, Tuz…" />}
        </Card>
      </div>}

      {tab === 'moves' && <Card>{moves.length ? <div className="divide-y divide-base-300/60">{moves.map(x => { const d = describe(x, s, id => e.nameOf(id)); return (
        <div key={x.id} className={cx('flex gap-3 py-2.5', s.reversed[x.id] && 'opacity-40 line-through')}><span className="text-lg">{d.icon}</span><div className="grow min-w-0"><div className="font-bold text-sm">{d.title}</div><div className="text-xs opacity-60 truncate">{d.detail} · {e.nameOf(x.by)}</div></div><span className="text-xs num opacity-50 whitespace-nowrap">{dt(x.ts)}</span></div>); })}</div> : <Empty title="Harakatlar yo‘q" />}</Card>}

      <Sheet open={act !== null} onClose={() => setAct(null)} title={act === 'bake' ? 'Non pishdi' : act === 'in' ? 'Xom ashyo keldi' : 'Chiqim'}>
        {act === 'bake' ? <BakeForm onDone={() => setAct(null)} /> : act === 'in' ? <MaterialInForm onDone={() => setAct(null)} /> : <WriteOffForm onDone={() => setAct(null)} />}
      </Sheet>
      <BreadEdit v={editB} onClose={() => setEditB(null)} />
      <MatEdit v={editM} onClose={() => setEditM(null)} />
    </Page>
  );
}

function BreadEdit({ v, onClose }: { v: Partial<Bread> | null; onClose: () => void }) {
  const e = useEngine(); const s = e.state;
  const [f, setF] = useState<Partial<Bread>>({});
  const [lastV, setLastV] = useState<typeof v>(null);
  if (v !== lastV) { setLastV(v); setF(v ? { color: BREAD_COLORS[Object.keys(s.breads).length % BREAD_COLORS.length], recipe: [], minStock: 0, pieceRate: 0, ...v } : {}); }
  const recipe: MatLine[] = f.recipe ?? [];
  const save = (archived = false) => {
    const ok = e.emit({ type: 'bread.upsert', breadId: f.id ?? uid(), name: f.name ?? '', price: Number(f.price) || 0, cost: f.cost ? Number(f.cost) : undefined, minStock: Number(f.minStock) || 0, color: f.color, pieceRate: Number(f.pieceRate) || 0, recipe: recipe.filter(r => r.materialId && r.qty > 0), archived });
    if (ok) { e.toast(archived ? 'Arxivlandi' : 'Saqlandi'); onClose(); }
  };
  return (
    <Sheet open={!!v} onClose={onClose} title={f.id ? 'Non turini tahrirlash' : 'Yangi non turi'} footer={<>{f.id && <button className="btn btn-ghost text-error" onClick={async () => (await ask('Arxivlansinmi? Eski yozuvlar saqlanadi.', { danger: true })) && save(true)}><Archive size={16} /></button>}<button className="btn btn-primary grow" onClick={() => save()}>Saqlash</button></>}>
      <Field label="Nomi"><input className="input" value={f.name ?? ''} onChange={x => setF({ ...f, name: x.target.value })} placeholder="Patir, Yopkan non, Obi non…" autoFocus /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Sotish narxi" hint="Narx o‘zgarsa eski yetkazishlar eski narxda qoladi"><MoneyInput value={f.price ?? ''} onChange={p => setF({ ...f, price: Number(p) })} /></Field>
        <Field label="Minimal qoldiq"><NumInput value={f.minStock ?? ''} onChange={p => setF({ ...f, minStock: Number(p) })} unit="dona" /></Field>
        <Field label="Ishbay (1 dona uchun)" hint="Novvoyga avtomatik hisoblanadi"><MoneyInput value={f.pieceRate || ''} onChange={p => setF({ ...f, pieceRate: Number(p) })} /></Field>
        <Field label="Tannarx (retseptsiz)"><MoneyInput value={f.cost ?? ''} onChange={p => setF({ ...f, cost: Number(p) })} /></Field>
      </div>
      <Field label="Rangi"><div className="flex gap-2 flex-wrap">{BREAD_COLORS.map(c => <button key={c} className={cx('size-9 rounded-full border-4', f.color === c ? 'border-base-content' : 'border-transparent')} style={{ background: c }} onClick={() => setF({ ...f, color: c })} />)}</div></Field>
      <div className="rounded-2xl bg-base-200 p-3 space-y-2">
        <div className="flex justify-between items-center"><span className="font-extrabold text-sm">Retsept (1 dona non uchun)</span><button className="btn btn-xs" onClick={() => setF({ ...f, recipe: [...recipe, { materialId: '', qty: 0 }] })}><Plus size={13} />Qo‘shish</button></div>
        {recipe.map((r, i) => <div key={i} className="flex gap-2 items-center">
          <select className="select select-sm grow" value={r.materialId} onChange={x => setF({ ...f, recipe: recipe.map((y, j) => j === i ? { ...y, materialId: x.target.value } : y) })}><option value="">Xom ashyo</option>{materialsOf(s).map(m => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}</select>
          <input className="input input-sm w-24 num" inputMode="decimal" placeholder="0.25" value={r.qty || ''} onChange={x => setF({ ...f, recipe: recipe.map((y, j) => j === i ? { ...y, qty: Number(x.target.value.replace(',', '.')) || 0 } : y) })} />
          <button className="btn btn-ghost btn-xs btn-square" onClick={() => setF({ ...f, recipe: recipe.filter((_, j) => j !== i) })}><X size={14} /></button>
        </div>)}
        {!recipe.length && <div className="text-xs opacity-55">Retsept kiritilsa, non pishganda xom ashyo avtomatik ayiriladi va tannarx hisoblanadi.</div>}
      </div>
    </Sheet>
  );
}

function MatEdit({ v, onClose }: { v: Partial<Material> | null; onClose: () => void }) {
  const e = useEngine();
  const [f, setF] = useState<Partial<Material>>({});
  const [lastV, setLastV] = useState<typeof v>(null);
  if (v !== lastV) { setLastV(v); setF(v ? { unit: 'kg', minStock: 0, ...v } : {}); }
  const save = (archived = false) => { if (e.emit({ type: 'material.upsert', materialId: f.id ?? uid(), name: f.name ?? '', unit: f.unit ?? 'kg', minStock: Number(f.minStock) || 0, archived })) { e.toast('Saqlandi'); onClose(); } };
  return (
    <Sheet open={!!v} onClose={onClose} title={f.id ? 'Xom ashyoni tahrirlash' : 'Yangi xom ashyo'} footer={<>{f.id && <button className="btn btn-ghost text-error" onClick={() => save(true)}><Archive size={16} /></button>}<button className="btn btn-primary grow" onClick={() => save()}>Saqlash</button></>}>
      <Field label="Nomi"><input className="input" value={f.name ?? ''} onChange={x => setF({ ...f, name: x.target.value })} placeholder="Un, Yog‘, Xamirturush, Tuz…" autoFocus /></Field>
      <Field label="O‘lchov birligi"><div className="flex gap-2 flex-wrap">{['kg', 'litr', 'dona', 'qop', 'g'].map(u => <button key={u} className={cx('btn btn-sm', f.unit === u && 'btn-primary')} onClick={() => setF({ ...f, unit: u })}>{u}</button>)}</div></Field>
      <Field label="Minimal qoldiq (ogohlantirish)"><NumInput value={f.minStock ?? ''} onChange={p => setF({ ...f, minStock: Number(p) })} unit={f.unit} decimal /></Field>
    </Sheet>
  );
}
