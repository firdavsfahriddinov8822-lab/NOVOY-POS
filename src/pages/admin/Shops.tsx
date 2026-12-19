import { lazy, Suspense, useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Sheet, Field, MoneyInput, Empty, PhoneInput, Seg, ask, cx } from '../../ui/kit.tsx';
import { shopsOf, breadsOf } from '../../lib/sel.ts';
import { som, dt, uid, phoneFmt } from '../../lib/format.ts';
import { PAY_LABEL, type PayMethod, type Shop } from '../../../shared/types.ts';
import { Plus, Search, MapPin, Phone, Wallet, Pencil, Crosshair, Archive } from 'lucide-react';

const MapView = lazy(() => import('../../ui/MapView.tsx'));

export default function Shops() {
  const e = useEngine(); const s = e.state;
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<Shop> | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [sort, setSort] = useState<'debt' | 'name'>('debt');
  const list = shopsOf(s).filter(x => (x.name + (x.phone ?? '') + (x.address ?? '')).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => sort === 'debt' ? (s.shopDebt[b.id] ?? 0) - (s.shopDebt[a.id] ?? 0) : a.name.localeCompare(b.name));
  const total = Object.values(s.shopDebt).reduce((a, b) => a + b, 0);
  return (
    <Page title="Do‘konlar" sub={`${list.length} ta · umumiy qarz ${som(total)} so‘m`} wide actions={<button className="btn btn-primary btn-sm lg:btn-md" onClick={() => setEdit({})}><Plus size={17} />Yangi do‘kon</button>}>
      <div className="flex gap-2"><label className="input grow"><Search size={18} className="opacity-50" /><input placeholder="Nomi, telefon, manzil…" value={q} onChange={x => setQ(x.target.value)} /></label><Seg value={sort} onChange={setSort} items={[['debt', 'Qarz'], ['name', 'A–Z']]} /></div>
      {list.length ? <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">{list.map(x => {
        const debt = s.shopDebt[x.id] ?? 0;
        const login = e.users.find(u => u.role === 'market' && u.shopId === x.id);
        return (
          <button key={x.id} onClick={() => setOpen(x.id)} className="panel p-4 text-left tap">
            <div className="flex items-start gap-3">
              <div className="size-11 rounded-2xl crust grid place-items-center font-extrabold text-lg shrink-0">{x.name[0]}</div>
              <div className="grow min-w-0"><div className="font-extrabold truncate">{x.name}</div><div className="text-xs opacity-60 truncate">{x.address || 'Manzil yo‘q'}</div></div>
              {!x.lat && <span className="badge badge-ghost badge-sm" title="Xaritada joyi yo‘q"><MapPin size={11} /></span>}
            </div>
            <div className="flex items-end justify-between mt-3">
              <div className="text-xs opacity-60">{x.courierId ? '🚚 ' + e.nameOf(x.courierId) : 'Dastavchik biriktirilmagan'}{login && <div>📱 ilovada {e.online.has(login.id) && <span className="text-success">● onlayn</span>}</div>}</div>
              <div className="text-right"><div className={cx('num font-extrabold text-lg', debt > 0 ? 'text-error' : 'text-success')}>{som(debt)}</div><div className="text-xs opacity-50">{debt > 0 ? 'qarz' : 'qarz yo‘q'}</div></div>
            </div>
          </button>
        );
      })}</div> : <Card><Empty title="Do‘kon yo‘q" text="Non beradigan do‘konlarni qo‘shing" action={<button className="btn btn-primary btn-sm" onClick={() => setEdit({})}>Qo‘shish</button>} /></Card>}
      <ShopEdit v={edit} onClose={() => setEdit(null)} />
      <ShopView id={open} onClose={() => setOpen(null)} onEdit={x => { setOpen(null); setEdit(x); }} />
    </Page>
  );
}

function ShopView({ id, onClose, onEdit }: { id: string | null; onClose: () => void; onEdit: (s: Shop) => void }) {
  const e = useEngine(); const s = e.state;
  const [amt, setAmt] = useState<number | ''>('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const shop = id ? s.shops[id] : null;
  if (!shop) return null;
  const debt = s.shopDebt[shop.id] ?? 0;
  const ledger = (s.shopLedger[shop.id] ?? []).slice().reverse().slice(0, 40);
  const pay = () => { if (!amt) return; if (e.emit({ type: 'debt.pay', target: 'shop', key: shop.id, amount: Number(amt), method })) { e.toast('To‘lov qabul qilindi'); setAmt(''); } };
  return (
    <Sheet open onClose={onClose} title={shop.name} wide footer={<button className="btn grow" onClick={() => onEdit(shop)}><Pencil size={16} />Tahrirlash</button>}>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-base-200 p-3"><div className="text-xs opacity-60 font-bold">Joriy qarz</div><div className={cx('num text-2xl font-extrabold', debt > 0 ? 'text-error' : 'text-success')}>{som(debt)}</div></div>
        <div className="rounded-2xl bg-base-200 p-3 text-sm space-y-1">{shop.phone && <a href={'tel:+' + shop.phone} className="flex items-center gap-1.5 font-bold"><Phone size={14} />{phoneFmt(shop.phone)}</a>}{shop.lat && <a target="_blank" href={`https://yandex.uz/maps/?rtext=~${shop.lat},${shop.lng}`} className="flex items-center gap-1.5 font-bold text-primary"><MapPin size={14} />Yo‘l</a>}<div className="opacity-60 text-xs">{shop.address}</div></div>
      </div>
      <div className="rounded-2xl border border-base-300 p-3 space-y-2">
        <div className="font-extrabold text-sm flex items-center gap-2"><Wallet size={16} />To‘lov qabul qilish</div>
        <MoneyInput value={amt} onChange={setAmt} placeholder={som(debt)} />
        <div className="flex gap-2">{(['cash', 'card', 'click', 'payme'] as const).map(m => <button key={m} className={cx('btn btn-sm grow', method === m && 'btn-primary')} onClick={() => setMethod(m)}>{PAY_LABEL[m]}</button>)}</div>
        <button className="btn btn-success w-full" onClick={pay} disabled={!amt}>Qabul qilish</button>
      </div>
      {Object.keys(shop.prices ?? {}).length > 0 && <div className="text-sm"><b>Maxsus narxlar:</b> {Object.entries(shop.prices).map(([b, p]) => `${s.breads[b]?.name} ${som(p)}`).join(' · ')}</div>}
      <div className="font-extrabold text-sm pt-2">Hisob-kitob</div>
      {ledger.length ? <table className="table table-xs"><thead><tr><th>Sana</th><th>Amal</th><th className="text-right">Summa</th></tr></thead>
        <tbody>{ledger.map((r, i) => <tr key={i}><td className="num whitespace-nowrap">{dt(r.ts)}</td><td>{r.label}</td><td className={cx('text-right num font-bold', r.debit ? '' : 'text-success')}>{r.debit ? '+' + som(r.debit) : '−' + som(r.credit)}</td></tr>)}</tbody></table>
        : <div className="text-sm opacity-50">Hali yozuv yo‘q</div>}
    </Sheet>
  );
}

function ShopEdit({ v, onClose }: { v: Partial<Shop> | null; onClose: () => void }) {
  const e = useEngine(); const s = e.state;
  const [f, setF] = useState<Partial<Shop>>({});
  const [phone, setPhone] = useState(''); const [byCourier, setByCourier] = useState(false);
  const [lastV, setLastV] = useState<typeof v>(null);
  if (v !== lastV) { setLastV(v); setF(v ? { prices: {}, ...v } : {}); setPhone((v?.phone ?? '').replace(/^998/, '')); setByCourier(!!v?.id && !v.lat); }
  const here = () => navigator.geolocation?.getCurrentPosition(p => setF(x => ({ ...x, lat: p.coords.latitude, lng: p.coords.longitude })), () => e.toast('GPS ruxsat berilmadi', 'err'), { enableHighAccuracy: true });
  const save = (archived = false) => {
    if (!archived && !f.lat && !byCourier) return e.toast('Do‘kon qayerda? Xaritada belgilang yoki “Dastavchik belgilaydi” ni tanlang', 'err');
    if (e.emit({ type: 'shop.upsert', shopId: f.id ?? uid(), name: f.name ?? '', phone: phone.length === 9 ? '998' + phone : undefined, address: f.address, lat: f.lat, lng: f.lng, prices: Object.fromEntries(Object.entries(f.prices ?? {}).filter(([, p]) => p > 0)), courierId: f.courierId || undefined, archived })) { e.toast('Saqlandi'); onClose(); }
  };
  return (
    <Sheet open={!!v} onClose={onClose} wide title={f.id ? 'Do‘konni tahrirlash' : 'Yangi do‘kon'} footer={<>{f.id && <button className="btn btn-ghost text-error" onClick={async () => (await ask('Do‘kon arxivlansinmi?', { danger: true })) && save(true)}><Archive size={16} /></button>}<button className="btn btn-primary grow" onClick={() => save()}>Saqlash</button></>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Nomi"><input className="input" value={f.name ?? ''} onChange={x => setF({ ...f, name: x.target.value })} placeholder="Abror market" autoFocus /></Field>
        <Field label="Telefon"><PhoneInput value={phone} onChange={setPhone} /></Field>
        <Field label="Manzil"><input className="input" value={f.address ?? ''} onChange={x => setF({ ...f, address: x.target.value })} placeholder="Chilonzor 9-kvartal" /></Field>
        <Field label="Doimiy dastavchik"><select className="select" value={f.courierId ?? ''} onChange={x => setF({ ...f, courierId: x.target.value })}><option value="">—</option>{e.couriers().map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      </div>
      <Field label="Do‘kon qayerda?" hint="Xaritani bosing. Belgini surib to‘g‘rilasa bo‘ladi"><Suspense fallback={<div className="h-[240px] skeleton" />}><MapView markers={[]} height={240} picked={f.lat ? { lat: f.lat, lng: f.lng! } : null} onPick={(lat, lng) => setF(x => ({ ...x, lat, lng }))} /></Suspense></Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2"><button className="btn h-12" onClick={here}><Crosshair size={16} />Hozir shu yerdaman</button>{!f.lat && <button className={cx('btn h-12', byCourier && 'btn-primary')} onClick={() => setByCourier(!byCourier)}>Dastavchik belgilaydi{byCourier && ' ✓'}</button>}</div>
      <div className="rounded-2xl bg-base-200 p-3 space-y-2">
        <div className="font-extrabold text-sm">Maxsus narxlar <span className="opacity-50 font-semibold">(bo‘sh = standart)</span></div>
        {breadsOf(s).map(b => <div key={b.id} className="flex items-center gap-3"><span className="grow font-semibold text-sm">{b.name} <span className="opacity-50 num">({som(b.price)})</span></span><div className="w-40"><MoneyInput value={f.prices?.[b.id] ?? ''} onChange={p => setF({ ...f, prices: { ...f.prices, [b.id]: Number(p) } })} placeholder={som(b.price)} /></div></div>)}
      </div>
    </Sheet>
  );
}
