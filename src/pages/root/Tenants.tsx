import { useEffect, useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Stat, Sheet, Field, PhoneInput, MoneyInput, Seg, Avatar, Empty, ask, cx } from '../../ui/kit.tsx';
import { som, dateFull, ago, phoneFmt } from '../../lib/format.ts';
import { TARIFFS, type Tariff, type BillingInfo, type PublicUser } from '../../../shared/types.ts';
import { Plus, Search, Building2, Users, Wifi, AlertTriangle, Lock, Unlock, Eye, KeyRound, Power, CreditCard, Smartphone, Banknote } from 'lucide-react';

interface TU extends PublicUser { online: boolean }
interface T { joinCode?: string; id: string; name: string; address: string; tariff: Tariff; paidUntil: number; manualBlock: boolean; createdAt: number; note?: string; billing: BillingInfo; owner: PublicUser | null; users: TU[]; online: number; payments: { at: number; amount: number; months: number; until: number; note?: string }[]; stats: { events: number; debt: number; breads: number; shops: number; lastEvent?: number; today: { sales: number } | null }; backup: { at: number; size: number } | null }
interface O { tenants: T[]; totals: { tenants: number; users: number; online: number; blocked: number; due: number; mrr: number; paidThisMonth: number } }

const BS = { active: ['Faol', 'badge-success'], warning: ['To‘lov yaqin', 'badge-warning'], grace: ['Muddati o‘tdi', 'badge-error'], blocked: ['Bloklangan', 'badge-neutral'] } as const;

export default function Tenants() {
  const e = useEngine();
  const [o, setO] = useState<O | null>(null);
  const [q, setQ] = useState('');
  const [f, setF] = useState<'all' | 'due' | 'blocked'>('all');
  const [add, setAdd] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const load = () => e.api<O>('/api/root/overview').then(setO).catch(x => e.toast(x.message, 'err'));
  useEffect(() => { load(); const t = setInterval(load, 15_000); return () => clearInterval(t); }, []);
  const list = (o?.tenants ?? []).filter(t => (t.name + t.address + t.users.map(u => u.phone + u.name).join()).toLowerCase().includes(q.toLowerCase()))
    .filter(t => f === 'all' || (f === 'due' ? ['warning', 'grace'].includes(t.billing.state) : t.billing.state === 'blocked'))
    .sort((a, b) => a.billing.paidUntil - b.billing.paidUntil);
  const cur = o?.tenants.find(t => t.id === sel) ?? null;
  return (
    <Page title="Novvoyxonalar" sub="POS tizimi o‘rnatilgan mijozlar" wide actions={<button className="btn btn-primary btn-sm lg:btn-md" onClick={() => setAdd(true)}><Plus size={17} />Yangi</button>}>
      {o && <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Novvoyxonalar" value={o.totals.tenants} icon={<Building2 size={17} />} hint={`${o.totals.users} foydalanuvchi`} />
        <Stat label="Hozir onlayn" value={o.totals.online} icon={<Wifi size={17} />} tone="ok" />
        <Stat label="To‘lov kutilmoqda" value={o.totals.due} icon={<AlertTriangle size={17} />} tone="warn" hint={`${o.totals.blocked} ta bloklangan`} onClick={() => setF('due')} />
        <Stat label="Oylik daromad (MRR)" value={som(o.totals.mrr)} unit="so‘m" icon={<Banknote size={17} />} tone="brand" hint={`30 kunda tushgan: ${som(o.totals.paidThisMonth)}`} />
      </div>}
      <div className="flex flex-col sm:flex-row gap-2"><label className="input grow"><Search size={18} className="opacity-50" /><input placeholder="Nomi, telefon, login…" value={q} onChange={x => setQ(x.target.value)} /></label><Seg value={f} onChange={setF} items={[['all', 'Hammasi'], ['due', 'To‘lov'], ['blocked', 'Bloklangan']]} /></div>
      {!o ? <div className="grid place-items-center p-10"><span className="loading loading-spinner text-primary" /></div> : list.length ? <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{list.map(t => (
        <button key={t.id} onClick={() => setSel(t.id)} className="panel p-4 text-left tap">
          <div className="flex items-start gap-3"><div className="size-11 rounded-2xl crust grid place-items-center font-extrabold text-lg">{t.name[0]}</div>
            <div className="grow min-w-0"><div className="font-extrabold truncate">{t.name}</div><div className="text-xs opacity-60 truncate num">{t.owner?.name} · {phoneFmt(t.owner?.phone)}</div></div>
            <span className={cx('badge badge-sm font-bold', BS[t.billing.state][1])}>{BS[t.billing.state][0]}</span></div>
          <div className="grid grid-cols-3 gap-2 mt-3 text-center text-xs">
            <div className="rounded-xl bg-base-200 py-1.5"><div className="font-extrabold num">{t.users.length}</div><div className="opacity-55">xodim</div></div>
            <div className="rounded-xl bg-base-200 py-1.5"><div className={cx('font-extrabold num', t.online && 'text-success')}>{t.online}</div><div className="opacity-55">onlayn</div></div>
            <div className="rounded-xl bg-base-200 py-1.5"><div className="font-extrabold num">{som(t.stats.today?.sales ?? 0)}</div><div className="opacity-55">bugun</div></div>
          </div>
          <div className="text-xs opacity-60 mt-2.5 flex justify-between"><span>{TARIFFS[t.tariff]?.label} · {dateFull(t.paidUntil)} gacha</span><span>{t.backup ? 'zaxira ✓' : 'zaxira yo‘q'}</span></div>
        </button>
      ))}</div> : <Card><Empty icon={<Building2 size={26} />} title="Hali novvoyxona yo‘q" text="“Yangi” tugmasi bilan birinchi mijozni qo‘shing" /></Card>}
      <NewTenant open={add} onClose={() => setAdd(false)} onDone={load} />
      {cur && <TenantSheet t={cur} onClose={() => setSel(null)} reload={load} />}
    </Page>
  );
}

function NewTenant({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const e = useEngine();
  const [f, setF] = useState({ name: '', address: '', ownerName: '', password: '', tariff: 'standart' as Tariff, trialDays: 7 });
  const [phone, setPhone] = useState('');
  const save = async () => {
    try { await e.api('/api/root/tenants', { body: { ...f, ownerPhone: phone } }); e.toast('Novvoyxona yaratildi'); onDone(); onClose(); setF({ ...f, name: '', address: '', ownerName: '', password: '' }); setPhone(''); }
    catch (x) { e.toast((x as Error).message, 'err'); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Yangi novvoyxona" footer={<button className="btn btn-primary w-full" onClick={save}>Yaratish</button>}>
      <Field label="Novvoyxona nomi"><input className="input" value={f.name} onChange={x => setF({ ...f, name: x.target.value })} placeholder="Shirin non" /></Field>
      <Field label="Manzil"><input className="input" value={f.address} onChange={x => setF({ ...f, address: x.target.value })} /></Field>
      <Field label="Egasining ismi"><input className="input" value={f.ownerName} onChange={x => setF({ ...f, ownerName: x.target.value })} /></Field>
      <Field label="Egasining telefoni (login)"><PhoneInput value={phone} onChange={setPhone} /></Field>
      <Field label="Parol"><input className="input font-bold" value={f.password} onChange={x => setF({ ...f, password: x.target.value })} placeholder="kamida 6 belgi" /></Field>
      <Field label="Tarif"><div className="grid grid-cols-3 gap-2">{(Object.keys(TARIFFS) as Tariff[]).map(k => <button key={k} className={cx('btn h-auto py-2 flex-col', f.tariff === k && 'btn-primary')} onClick={() => setF({ ...f, tariff: k })}><span>{TARIFFS[k].label}</span><span className="text-[11px] font-semibold opacity-75 num">{som(TARIFFS[k].price)}</span></button>)}</div></Field>
      <Field label="Sinov muddati (kun)"><input className="input num" inputMode="numeric" value={f.trialDays} onChange={x => setF({ ...f, trialDays: Number(x.target.value.replace(/\D/g, '')) || 0 })} /></Field>
    </Sheet>
  );
}

function TenantSheet({ t, onClose, reload }: { t: T; onClose: () => void; reload: () => void }) {
  const e = useEngine();
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState<number | ''>('');
  const [dev, setDev] = useState('');
  const call = async (path: string, body: object, msg: string, method = 'POST') => { try { await e.api(path, { method, body: method === 'DELETE' ? undefined : body }); e.toast(msg); reload(); } catch (x) { e.toast((x as Error).message, 'err'); } };
  const b = t.billing;
  const price = TARIFFS[t.tariff].price * months;
  return (
    <Sheet open onClose={onClose} title={t.name} wide>
      <div className={cx('rounded-2xl p-4', b.state === 'active' ? 'bg-success/10' : b.state === 'blocked' ? 'bg-neutral/10' : 'bg-warning/15')}>
        <div className="flex justify-between items-center"><span className={cx('badge font-bold', BS[b.state][1])}>{BS[b.state][0]}{b.reason === 'manual' && ' (qo‘lda)'}</span><span className="text-sm font-bold num">{dateFull(b.paidUntil)} gacha · {b.daysLeft >= 0 ? `${b.daysLeft} kun qoldi` : `${-b.daysLeft} kun o‘tdi`}</span></div>
        <div className="text-xs opacity-70 mt-2">3 kun oldin egasiga yopilmaydigan ogohlantirish chiqadi, muddat o‘tgach 2 kun muhlat, keyin egasi va barcha xodimlari bloklanadi.</div>
      </div>
      <div className="rounded-2xl border border-base-300 p-3 space-y-2">
        <div className="font-extrabold text-sm flex items-center gap-2"><CreditCard size={16} />To‘ladi</div>
        <div className="flex gap-2">{[1, 3, 6, 12].map(m => <button key={m} className={cx('btn btn-sm grow', months === m && 'btn-primary')} onClick={() => setMonths(m)}>{m} oy</button>)}</div>
        <MoneyInput value={amount} onChange={setAmount} placeholder={som(price)} />
        <button className="btn btn-success w-full" onClick={() => call(`/api/root/tenants/${t.id}/pay`, { months, amount: amount === '' ? price : amount }, 'To‘lov yozildi — muddat uzaytirildi')}>To‘ladi · keyingi muddat +{months} oy</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {t.manualBlock ? <button className="btn btn-success" onClick={() => call(`/api/root/tenants/${t.id}`, { manualBlock: false }, 'Blok olib tashlandi', 'PATCH')}><Unlock size={16} />Blokdan chiqarish</button>
          : <button className="btn btn-error btn-outline" onClick={async () => (await ask(`${t.name} va barcha xodimlari bloklansinmi?`, { danger: true })) && call(`/api/root/tenants/${t.id}`, { manualBlock: true }, 'Bloklandi', 'PATCH')}><Lock size={16} />Bloklash</button>}
        <button className="btn" onClick={async () => { const d = await ask('Yangi to‘lov sanasi (YYYY-MM-DD):', { input: new Date(t.paidUntil).toISOString().slice(0, 10), ok: 'O‘rnatish' }); if (d && !isNaN(Date.parse(d))) call(`/api/root/tenants/${t.id}`, { paidUntil: Date.parse(d + 'T23:59:00+05:00') }, 'Sana o‘zgardi', 'PATCH'); }}>Sanani qo‘lda</button>
      </div>
      <Field label="Tarif"><div className="grid grid-cols-3 gap-2">{(Object.keys(TARIFFS) as Tariff[]).map(k => <button key={k} className={cx('btn btn-sm', t.tariff === k && 'btn-primary')} onClick={() => call(`/api/root/tenants/${t.id}`, { tariff: k }, 'Tarif o‘zgardi', 'PATCH')}>{TARIFFS[k].label}</button>)}</div></Field>
      {t.joinCode && <div className="text-sm">Do‘konlar uchun kod: <b className="tracking-widest">{t.joinCode}</b></div>}
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-xl bg-base-200 p-2"><div className="font-extrabold num text-base">{som(t.stats.debt)}</div><div className="opacity-55">do‘kon qarzi</div></div>
        <div className="rounded-xl bg-base-200 p-2"><div className="font-extrabold num text-base">{t.stats.events}</div><div className="opacity-55">yozuv</div></div>
        <div className="rounded-xl bg-base-200 p-2"><div className="font-extrabold text-base">{ago(t.stats.lastEvent)}</div><div className="opacity-55">oxirgi faollik</div></div>
      </div>
      <div className="font-extrabold text-sm pt-1 flex items-center gap-2"><Users size={16} />Foydalanuvchilar</div>
      <div className="divide-y divide-base-300/60">{t.users.map(u => (
        <div key={u.id} className={cx('flex items-center gap-2.5 py-2', !u.active && 'opacity-45')}>
          <Avatar name={u.name} src={u.avatar} size={34} online={u.online} />
          <div className="grow min-w-0"><div className="font-bold text-sm truncate">{u.name}</div><div className="text-[11px] opacity-60 num">{phoneFmt(u.phone)} · {{ admin: 'Egasi', worker: 'Ishchi', courier: 'Dastavchik', market: 'Do‘kon', root: '' }[u.role]}</div></div>
          <div className="dropdown dropdown-end">
            <button tabIndex={0} className="btn btn-ghost btn-xs">•••</button>
            <ul tabIndex={0} className="dropdown-content menu bg-base-100 rounded-box z-10 w-56 p-2 shadow-lg border border-base-300">
              <li><button onClick={() => e.impersonate(u.id).catch(x => e.toast(x.message, 'err'))}><Eye size={15} />Akkauntga kirish (to‘liq huquq)</button></li>
              {u.role === 'admin' && <li><button onClick={async () => { setDev('So‘ralmoqda…'); try { const r = await e.rpc(u.id, 'device.status'); setDev(`Qurilma: v${r.version} · ${r.events} yozuv · yuborilmagan ${r.queued}${r.battery !== undefined ? ' · 🔋' + r.battery + '%' : ''}`); } catch (x) { setDev((x as Error).message); } }}><Smartphone size={15} />Qurilma holati</button></li>}
              <li><button onClick={async () => { const p = await ask('Yangi parol:', { input: 'kamida 6 belgi', ok: 'O‘rnatish' }); if (p) call('/api/users/' + u.id, { password: p }, 'Parol o‘rnatildi', 'PATCH'); }}><KeyRound size={15} />Yangi parol</button></li>
              <li><button onClick={async () => { const p = await ask('Yangi telefon raqam:', { input: '90 123 45 67', ok: 'O‘zgartirish' }); if (p) call('/api/users/' + u.id, { phone: p }, 'Raqam o‘zgardi', 'PATCH'); }}>📱 Telefon raqam</button></li>
              <li><button onClick={() => call('/api/users/' + u.id, { active: !u.active }, u.active ? 'Bloklandi' : 'Yoqildi', 'PATCH')}><Power size={15} />{u.active ? 'Akkauntni bloklash' : 'Yoqish'}</button></li>
              <li><button onClick={async () => { const r = await ask('Yangi rol: admin / worker / courier / market', { input: 'worker', ok: 'O‘zgartirish' }); if (r) call('/api/users/' + u.id, { role: r.trim() }, 'Rol o‘zgardi', 'PATCH'); }}>🔁 Rolni o‘zgartirish</button></li>
              <li><button className="text-error" onClick={async () => { if (await ask(`${u.name} akkaunti butunlay o‘chirilsinmi?`, { danger: true, ok: 'O‘chirish' })) call('/api/root/users/' + u.id, {}, 'Akkaunt o‘chirildi', 'DELETE'); }}>🗑 Butunlay o‘chirish</button></li>
            </ul>
          </div>
        </div>
      ))}</div>
      {dev && <div className="text-sm font-semibold text-info">{dev}</div>}
      <AddAdmin tid={t.id} onDone={reload} />
      {t.payments.length > 0 && <><div className="font-extrabold text-sm pt-1">To‘lovlar tarixi</div><div className="text-sm divide-y divide-base-300/60">{t.payments.slice().reverse().map((p, i) => <div key={i} className="flex justify-between py-1.5"><span>{dateFull(p.at)} · {p.months} oy</span><span className="num font-bold">{som(p.amount)}</span></div>)}</div></>}
      <button className="btn btn-error btn-outline btn-sm w-full" onClick={async () => { const r = await ask(`“${t.name}” novvoyxonasi, barcha akkauntlari va serverdagi ma’lumotlari o‘chirilsinmi? Tasdiqlash uchun nomini yozing.`, { danger: true, input: t.name, ok: 'O‘chirish' }); if (r === t.name) { await call(`/api/root/tenants/${t.id}`, {}, 'Novvoyxona o‘chirildi', 'DELETE'); onClose(); } else if (r) e.toast('Nomi mos kelmadi', 'err'); }}>🗑 Novvoyxonani o‘chirish</button>
      <div className="text-[11px] opacity-50">Parollar bir tomonlama shifrlangan (scrypt) — eski parolni hech kim, hatto server ham ko‘ra olmaydi. Yangisini o‘rnating.</div>
    </Sheet>
  );
}

function AddAdmin({ tid, onDone }: { tid: string; onDone: () => void }) {
  const e = useEngine();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<'admin' | 'worker' | 'courier'>('admin');
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [pw, setPw] = useState('');
  if (!open) return <button className="btn btn-sm w-full" onClick={() => setOpen(true)}><Plus size={15} />Foydalanuvchi qo‘shish</button>;
  return (
    <div className="rounded-2xl border border-base-300 p-3 space-y-2">
      <Seg value={role} onChange={setRole} items={[['admin', 'Admin'], ['worker', 'Ishchi'], ['courier', 'Dastavchik']]} />
      <input className="input" placeholder="Ism" value={name} onChange={x => setName(x.target.value)} />
      <PhoneInput value={phone} onChange={setPhone} />
      <input className="input" placeholder="Parol" value={pw} onChange={x => setPw(x.target.value)} />
      <button className="btn btn-primary w-full" onClick={async () => { try { await e.api('/api/users', { body: { tenantId: tid, role, name, phone, password: pw } }); e.toast('Qo‘shildi'); setOpen(false); onDone(); } catch (x) { e.toast((x as Error).message, 'err'); } }}>Yaratish</button>
    </div>
  );
}
