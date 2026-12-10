import { useState } from 'react';
import { useEngine, type Contact } from '../../lib/engine.ts';
import { Page, Card, Sheet, Field, PhoneInput, Seg, Avatar, Empty, ask, cx } from '../../ui/kit.tsx';
import { shopsOf } from '../../lib/sel.ts';
import { phoneFmt, ago, som } from '../../lib/format.ts';
import { callUser } from '../../ui/Layout.tsx';
import { go } from '../../ui/store.ts';
import { UserPlus, Phone, KeyRound, Power, MessageCircle, Smartphone } from 'lucide-react';

const ROLE = { worker: 'Ishchi', courier: 'Dastavchik', market: 'Do‘kon', admin: 'Admin', root: 'Root' } as const;

export default function Staff() {
  const e = useEngine(); const s = e.state;
  const [f, setF] = useState<'all' | 'worker' | 'courier' | 'market'>('all');
  const [add, setAdd] = useState(false);
  const [sel, setSel] = useState<Contact | null>(null);
  const list = e.users.filter(u => f === 'all' || u.role === f);
  return (
    <Page title="Xodimlar" sub="Ishchilar, dastavchiklar va do‘kon akkauntlari" actions={<button className="btn btn-primary btn-sm lg:btn-md" onClick={() => setAdd(true)}><UserPlus size={17} />Qo‘shish</button>}>
      <Seg value={f} onChange={setF} items={[['all', 'Hammasi'], ['worker', 'Ishchilar'], ['courier', 'Dastavchiklar'], ['market', 'Do‘konlar']]} />
      <Card pad={false}>
        {list.length ? <div className="divide-y divide-base-300/60">{list.map(u => (
          <button key={u.id} onClick={() => setSel(u)} className={cx('flex items-center gap-3 px-4 py-3 w-full text-left hover:bg-base-200/50', !u.active && 'opacity-45')}>
            <Avatar name={u.name} src={u.avatar} size={42} online={e.online.has(u.id)} />
            <div className="grow min-w-0"><div className="font-bold truncate">{u.name} {!u.active && <span className="badge badge-sm">O‘chirilgan</span>}</div><div className="text-xs opacity-60 num">{phoneFmt(u.phone)} · {ROLE[u.role]}{u.shopId ? ' · ' + (s.shops[u.shopId]?.name ?? '') : ''}</div></div>
            <div className="text-xs text-right">{e.online.has(u.id) ? <span className="text-success font-bold">● Onlayn</span> : <span className="opacity-50">{ago(u.lastSeen)}</span>}</div>
          </button>
        ))}</div> : <Empty title="Xodim yo‘q" text="Internet bo‘lsa ro‘yxat serverdan yuklanadi" />}
      </Card>
      <AddUser open={add} onClose={() => setAdd(false)} />
      <UserSheet u={sel} onClose={() => setSel(null)} />
    </Page>
  );
}

function AddUser({ open, onClose }: { open: boolean; onClose: () => void }) {
  const e = useEngine();
  const [role, setRole] = useState<'worker' | 'courier' | 'market'>('worker');
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [pw, setPw] = useState(''); const [shop, setShop] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (phone.length !== 9) return e.toast('Telefon raqamni to‘liq kiriting', 'err');
    if (pw.length < 6) return e.toast('Parol kamida 6 belgi', 'err');
    setBusy(true);
    try { await e.api('/api/users', { body: { role, name, phone, password: pw, shopId: role === 'market' ? shop : undefined } }); e.toast('Akkaunt yaratildi ✓'); await e.loadUsers(); setName(''); setPhone(''); setPw(''); onClose(); }
    catch (x) { e.toast((x as Error).message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Yangi akkaunt" footer={<button className="btn btn-primary w-full" disabled={busy} onClick={save}>Yaratish</button>}>
      <Seg value={role} onChange={setRole} items={[['worker', 'Ishchi'], ['courier', 'Dastavchik'], ['market', 'Do‘kon']]} />
      {role === 'market' && <Field label="Qaysi do‘kon" hint="Avval “Do‘konlar” bo‘limida yarating"><select className="select" value={shop} onChange={x => { setShop(x.target.value); if (!name) setName(e.state.shops[x.target.value]?.name ?? ''); }}><option value="">Tanlang</option>{shopsOf(e.state).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
      <Field label="Ism"><input className="input" value={name} onChange={x => setName(x.target.value)} placeholder="Ism Familiya" /></Field>
      <Field label="Telefon raqam (login)"><PhoneInput value={phone} onChange={setPhone} /></Field>
      <Field label="Parol" hint="Xodimga ayting. Kirgach o‘zi o‘zgartirishi mumkin."><input className="input font-bold" value={pw} onChange={x => setPw(x.target.value)} placeholder="kamida 6 belgi" /></Field>
      <div className="text-xs opacity-60">Kirishda rol tanlanmaydi — xodim raqami bilan kirsa, o‘z oynasi avtomatik ochiladi.</div>
    </Sheet>
  );
}

function UserSheet({ u, onClose }: { u: Contact | null; onClose: () => void }) {
  const e = useEngine(); const s = e.state;
  const [info, setInfo] = useState('');
  if (!u) return null;
  const patch = async (body: object, msg: string) => { try { await e.api('/api/users/' + u.id, { method: 'PATCH', body }); e.toast(msg); await e.loadUsers(); onClose(); } catch (x) { e.toast((x as Error).message, 'err'); } };
  const probe = async () => { setInfo('So‘ralmoqda…'); try { const r = await e.rpc(u.id, 'device.status'); setInfo(`Ilova v${r.version} · ${r.native ? 'Android' : 'Brauzer'} · navbatda ${r.queued} · ${r.battery !== undefined ? '🔋' + r.battery + '%' : ''} · yozuvlar ${r.events}`); } catch (x) { setInfo((x as Error).message); } };
  return (
    <Sheet open onClose={onClose} title={u.name}>
      <div className="flex items-center gap-3"><Avatar name={u.name} src={u.avatar} size={56} online={e.online.has(u.id)} /><div><div className="font-bold num">{phoneFmt(u.phone)}</div><div className="text-sm opacity-60">{ROLE[u.role]} · {e.online.has(u.id) ? 'onlayn' : ago(u.lastSeen)}</div>{(s.cashByUser[u.id] ?? 0) !== 0 && <div className="text-sm">Qo‘lidagi naqd: <b className="num">{som(s.cashByUser[u.id])}</b></div>}</div></div>
      <div className="grid grid-cols-3 gap-2">
        <a className="btn" href={'tel:+' + u.phone}><Phone size={16} />Tel</a>
        <button className="btn" onClick={() => { onClose(); callUser(u.id); }} disabled={!e.online.has(u.id)}><Phone size={16} />Ilovada</button>
        <button className="btn" onClick={() => { onClose(); go('chat/' + encodeURIComponent('dm:' + [e.me!.id, u.id].sort().join(':'))); }}><MessageCircle size={16} />Chat</button>
      </div>
      <button className="btn w-full" onClick={probe}><Smartphone size={16} />Qurilma holati (fon so‘rovi)</button>
      {info && <div className="text-sm font-semibold text-info">{info}</div>}
      <div className="divider my-1" />
      <button className="btn w-full" onClick={async () => { const p = await ask('Yangi parol (kamida 6 belgi):', { input: 'yangi parol', ok: 'O‘rnatish' }); if (p) patch({ password: p }, 'Parol o‘rnatildi'); }}><KeyRound size={16} />Parolni tiklash</button>
      <button className="btn w-full" onClick={async () => { const p = await ask('Yangi telefon raqam:', { input: '90 123 45 67', ok: 'O‘zgartirish' }); if (p) patch({ phone: p }, 'Raqam o‘zgardi'); }}><Phone size={16} />Telefon raqamni o‘zgartirish</button>
      <button className={cx('btn w-full', u.active ? 'btn-error btn-outline' : 'btn-success')} onClick={async () => { if (await ask(u.active ? 'Akkaunt o‘chirilsinmi? Ilovadan darhol chiqariladi.' : 'Akkaunt qayta yoqilsinmi?', { danger: u.active })) patch({ active: !u.active }, u.active ? 'Akkaunt o‘chirildi' : 'Akkaunt yoqildi'); }}><Power size={16} />{u.active ? 'Akkauntni o‘chirish' : 'Qayta yoqish'}</button>
      <div className="text-xs opacity-55">Parollar bir tomonlama shifrlangan — eski parolni hech kim ko‘ra olmaydi, faqat yangisini o‘rnatish mumkin.</div>
    </Sheet>
  );
}
