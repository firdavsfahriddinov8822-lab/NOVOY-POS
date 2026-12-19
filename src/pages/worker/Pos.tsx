import { useMemo, useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Sheet, Field, MoneyInput, Empty, Stepper, cx } from '../../ui/kit.tsx';
import { coverShort } from '../../lib/short.ts';
import { breadsOf } from '../../lib/sel.ts';
import { som, words, dt } from '../../lib/format.ts';
import type { BizEvent, Line, PayMethod } from '../../../shared/types.ts';
import { PAY_LABEL } from '../../../shared/types.ts';
import { Search, Trash2, Printer, Share2, ShoppingCart, Check } from 'lucide-react';

export default function Pos() {
  const e = useEngine(); const s = e.state;
  const [q, setQ] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [pay, setPay] = useState(false);
  const [receipt, setReceipt] = useState<BizEvent | null>(null);
  const breads = breadsOf(s).filter(b => b.name.toLowerCase().includes(q.toLowerCase()));
  const items: Line[] = Object.entries(cart).filter(([, n]) => n > 0).map(([breadId, qty]) => ({ breadId, qty, price: s.breads[breadId]?.price ?? 0 }));
  const total = items.reduce((a, i) => a + i.qty * i.price, 0);
  const count = items.reduce((a, i) => a + i.qty, 0);
  const addOne = (id: string) => setCart(c => ({ ...c, [id]: (c[id] ?? 0) + 1 }));

  const cartBox = (inSheet = false) => (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between mb-2"><h3 className="font-extrabold">Savat</h3>{count > 0 && <button className="btn btn-ghost btn-xs text-error" onClick={() => setCart({})}><Trash2 size={14} />Tozalash</button>}</div>
      <div className="grow overflow-y-auto scroll-thin divide-y divide-base-300/60 -mx-1 px-1">
        {items.length ? items.map(i => (
          <div key={i.breadId} className="flex items-center gap-2 py-2.5">
            <div className="grow min-w-0"><div className="font-bold text-sm truncate">{s.breads[i.breadId]?.name}</div><div className="text-xs opacity-60 num">{som(i.price)} × {i.qty} = <b>{som(i.price * i.qty)}</b></div></div>
            <Stepper value={i.qty} onChange={v => setCart(c => ({ ...c, [i.breadId]: v }))} />
          </div>
        )) : <div className="text-sm opacity-50 text-center py-8">Nonni bosing — savatga tushadi</div>}
      </div>
      <div className="pt-3 border-t border-base-300 mt-2">
        <div className="flex justify-between items-end mb-3"><span className="font-bold opacity-60">JAMI · {count} dona</span><span className="num text-2xl font-extrabold">{som(total)} <span className="text-sm opacity-50">so‘m</span></span></div>
        {!inSheet && <button className="btn btn-primary btn-lg w-full rounded-2xl" disabled={!count} onClick={() => setPay(true)}>To‘lov</button>}
      </div>
    </div>
  );

  return (
    <Page title="Kassa" sub="Novvoyxonadan to‘g‘ridan-to‘g‘ri sotish" wide>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4 items-start">
        <div className="space-y-3">
          <label className="input"><Search size={18} className="opacity-50" /><input placeholder="Non qidirish…" value={q} onChange={x => setQ(x.target.value)} /></label>
          {breads.length ? <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {breads.map(b => {
              const st = s.stock[b.id] ?? 0, inCart = cart[b.id] ?? 0;
              return (
                <button key={b.id} onClick={() => addOne(b.id)}
                  className={cx('panel p-3.5 text-left tap relative overflow-hidden disabled:opacity-45', inCart && 'ring-2 ring-primary')}>
                  <div className="absolute inset-x-0 top-0 h-1.5" style={{ background: b.color }} />
                  <div className="size-11 rounded-2xl grid place-items-center text-white font-extrabold text-lg mb-2.5" style={{ background: b.color }}>{b.name[0]}</div>
                  <div className="font-extrabold leading-tight truncate">{b.name}</div>
                  <div className="num font-extrabold text-lg mt-1 text-primary">{som(b.price)}</div>
                  <div className={cx('text-xs num font-semibold', st <= b.minStock ? 'text-error' : 'opacity-55')}>{st - inCart < 0 ? `${inCart - st} ta pishgani yozilmagan` : `${st - inCart} dona`}</div>
                  {inCart > 0 && <span className="absolute top-3 right-3 badge badge-primary font-extrabold num">{inCart}</span>}
                </button>
              );
            })}
          </div> : <div className="panel"><Empty title="Mahsulot yo‘q" text="Admin non turlarini qo‘shadi" /></div>}
        </div>
        <div className="hidden lg:block panel p-4 sticky top-6 h-[calc(100dvh-140px)]">{cartBox()}</div>
      </div>
      {count > 0 && (
        <div className="lg:hidden fixed inset-x-0 bottom-[64px] z-20 px-4 pb-3 safe-b">
          <button className="btn btn-primary btn-lg w-full rounded-2xl shadow-xl shadow-primary/30 justify-between" onClick={() => setPay(true)}>
            <span className="flex items-center gap-2"><ShoppingCart size={20} />{count} dona</span><span className="num">{som(total)} so‘m</span>
          </button>
        </div>
      )}
      <PaySheet open={pay} onClose={() => setPay(false)} items={items} total={total} cart={cartBox(true)}
        onDone={ev => { setCart({}); setPay(false); setReceipt(ev); }} />
      <Receipt ev={receipt} onClose={() => setReceipt(null)} />
    </Page>
  );
}

function PaySheet({ open, onClose, items, total, onDone, cart }: { open: boolean; onClose: () => void; items: Line[]; total: number; onDone: (e: BizEvent) => void; cart: React.ReactNode }) {
  const e = useEngine();
  const [method, setMethod] = useState<PayMethod>('cash');
  const [given, setGiven] = useState<number | ''>('');
  const [mode, setMode] = useState<'full' | 'part' | 'debt'>('full');
  const [customer, setCustomer] = useState('');
  const [discount, setDiscount] = useState<number | ''>('');
  const net = total - (Number(discount) || 0);
  const paid = mode === 'debt' ? 0 : mode === 'part' ? Math.min(Number(given) || 0, net) : net;
  const change = method === 'cash' && mode === 'full' && given !== '' ? Number(given) - net : 0;
  const customers = useMemo(() => Object.keys(e.state.customerDebt), [e.ver]);
  const quick = [net, Math.ceil(net / 5000) * 5000, Math.ceil(net / 10000) * 10000, Math.ceil(net / 50000) * 50000].filter((v, i, a) => v >= net && a.indexOf(v) === i).slice(0, 4);
  const submit = async () => {
    if (mode === 'full' && method === 'cash' && given !== '' && Number(given) < net) return e.toast('Berilgan pul yetmaydi — “Qisman” ni tanlang', 'err');
    if (!(await coverShort(items))) return;
    const ev = e.emit({ type: 'sale.create', items, paid, method: mode === 'debt' ? 'debt' : method, customer: customer.trim() || undefined, discount: Number(discount) || undefined }, true);
    if (ev) { onDone(ev); setGiven(''); setCustomer(''); setMode('full'); setDiscount(''); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="To‘lov" footer={<button className="btn btn-primary btn-lg w-full rounded-2xl" onClick={submit}><Check size={20} />Sotish · {som(net)} so‘m</button>}>
      <div className="lg:hidden max-h-56 overflow-y-auto">{cart}</div>
      <div className="rounded-2xl bg-base-200 p-4 flex justify-between items-center"><span className="font-bold opacity-60">To‘lanadi</span><span className="num text-3xl font-extrabold">{som(net)}</span></div>
      <div className="grid grid-cols-3 gap-2">{(['full', 'part', 'debt'] as const).map(m => <button key={m} className={cx('btn', mode === m && 'btn-neutral')} onClick={() => setMode(m)}>{{ full: 'To‘liq', part: 'Qisman', debt: 'Qarzga' }[m]}</button>)}</div>
      {mode !== 'debt' && <div className="grid grid-cols-4 gap-2">{(['cash', 'card', 'click', 'payme'] as const).map(m => <button key={m} className={cx('btn btn-sm', method === m && 'btn-primary')} onClick={() => setMethod(m)}>{PAY_LABEL[m]}</button>)}</div>}
      {mode !== 'debt' && method === 'cash' && <>
        <Field label={mode === 'part' ? 'Hozir to‘landi' : 'Mijoz bergan pul'}><MoneyInput value={given} onChange={setGiven} placeholder={som(net)} /></Field>
        {mode === 'full' && <div className="flex gap-2 flex-wrap">{quick.map(v => <button key={v} className="btn btn-sm btn-outline num" onClick={() => setGiven(v)}>{som(v)}</button>)}</div>}
        {change > 0 && <div className="alert alert-success rounded-2xl"><span className="font-bold">Qaytim:</span><span className="num text-2xl font-extrabold ml-auto">{som(change)} so‘m</span></div>}
      </>}
      {mode === 'part' && method !== 'cash' && <Field label="Hozir to‘landi"><MoneyInput value={given} onChange={setGiven} /></Field>}
      {(mode !== 'full') && <Field label="Mijoz ismi" hint={mode === 'part' ? `Qarzga yoziladi: ${som(net - paid)} so‘m` : 'Hammasi qarzga yoziladi'}>
        <input className="input" list="customers" value={customer} onChange={x => setCustomer(x.target.value)} placeholder="Masalan: Akmal aka (3-uy)" />
        <datalist id="customers">{customers.map(c => <option key={c} value={c} />)}</datalist>
      </Field>}
      <details className="collapse collapse-arrow bg-base-200 rounded-2xl"><summary className="collapse-title text-sm font-bold min-h-0 py-3">Chegirma</summary><div className="collapse-content"><MoneyInput value={discount} onChange={setDiscount} /></div></details>
    </Sheet>
  );
}

function Receipt({ ev, onClose }: { ev: BizEvent | null; onClose: () => void }) {
  const e = useEngine(); const s = e.state;
  if (!ev || ev.type !== 'sale.create') return null;
  const total = ev.items.reduce((a, i) => a + i.qty * i.price, 0) - (ev.discount ?? 0);
  const text = [s.settings.name, dt(ev.ts), '', ...ev.items.map(i => `${s.breads[i.breadId]?.name} ${i.qty} × ${som(i.price)} = ${som(i.qty * i.price)}`), '', `JAMI: ${som(total)} so‘m`, `To‘landi: ${som(ev.paid)} (${PAY_LABEL[ev.method]})`, s.settings.receiptFooter].join('\n');
  return (
    <Sheet open onClose={onClose} title="Sotildi ✓" footer={<>
      <button className="btn grow" onClick={() => (navigator as any).share ? (navigator as any).share({ text }).catch(() => {}) : navigator.clipboard.writeText(text).then(() => e.toast('Nusxalandi'))}><Share2 size={17} />Ulashish</button>
      <button className="btn grow" onClick={() => window.print()}><Printer size={17} />Chop etish</button>
      <button className="btn btn-primary grow" onClick={onClose}>Yangi savdo</button></>}>
      <div className="print-area mx-auto w-full max-w-[300px] bg-white text-black rounded-xl p-4 font-mono text-[12px] leading-relaxed shadow-inner border border-base-300">
        <div className="text-center font-bold text-[14px]">{s.settings.name}</div>
        {s.settings.phone && <div className="text-center">{s.settings.phone}</div>}
        <div className="text-center">{dt(ev.ts)} · №{ev.id.slice(0, 6).toUpperCase()}</div>
        <div className="border-t border-dashed border-black my-2" />
        {ev.items.map(i => <div key={i.breadId}><div>{s.breads[i.breadId]?.name}</div><div className="flex justify-between"><span>{i.qty} × {som(i.price)}</span><span>{som(i.qty * i.price)}</span></div></div>)}
        {ev.discount ? <div className="flex justify-between"><span>Chegirma</span><span>−{som(ev.discount)}</span></div> : null}
        <div className="border-t border-dashed border-black my-2" />
        <div className="flex justify-between font-bold text-[14px]"><span>JAMI</span><span>{som(total)}</span></div>
        <div className="text-xs italic">({words(total)} so‘m)</div>
        <div className="flex justify-between"><span>To‘landi ({PAY_LABEL[ev.method]})</span><span>{som(ev.paid)}</span></div>
        {total > ev.paid && <div className="flex justify-between"><span>Qarz{ev.customer ? ` (${ev.customer})` : ''}</span><span>{som(total - ev.paid)}</span></div>}
        <div className="border-t border-dashed border-black my-2" />
        <div className="text-center">{s.settings.receiptFooter}</div>
        <div className="text-center text-xs mt-1">Kassir: {e.nameOf(ev.by)}</div>
      </div>
    </Sheet>
  );
}
