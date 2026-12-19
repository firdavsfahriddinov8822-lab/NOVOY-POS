import { lazy, Suspense, useEffect, useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Field, NumInput, PhoneInput, ask, cx } from '../../ui/kit.tsx';
import { encrypt, decrypt } from '../../lib/backup.ts';
import { downloadFile, cmpVer } from '../../lib/native.ts';
import { ago, dateFull, todayKey } from '../../lib/format.ts';
import { Save, CloudUpload, Download, Upload, ShieldCheck, Store, Copy, Handshake } from 'lucide-react';
import type { Settings as S } from '../../../shared/types.ts';

/** Non berishni ikki tomon tasdiqlaydigan tartib. Hamma telefon yangilangach yoqiladi. */
export function FlowCard({ hideOn }: { hideOn?: boolean }) {
  const e = useEngine(); const on = !!e.state.settings.flow;
  if (on && hideOn) return null;
  const staff = e.users.filter(u => u.active && (u.role === 'worker' || u.role === 'courier'));
  const old = staff.filter(u => !u.app || cmpVer(u.app, '3.2.0') < 0);
  const flip = async () => {
    if (!on && old.length && !(await ask(`${old.map(u => u.name).join(', ')}: ilovasi hali yangilanmagan. Ular non berishni yoza olmay qoladi. Baribir yoqaymi?`, { ok: 'Baribir yoq' }))) return;
    if (on && !(await ask('O‘chirsangiz, non berish yana bir tomonlama yoziladi. O‘chiraymi?', { ok: 'O‘chir', danger: true }))) return;
    if (e.emit({ type: 'settings.set', settings: { flow: !on } })) e.toast(on ? 'O‘chirildi' : 'Yoqildi ✓');
  };
  return (
    <Card title={<span className="flex items-center gap-2"><Handshake size={17} className="text-primary" />Non berishni ikki tomon tasdiqlaydi</span>}>
      <p className="text-sm opacity-75">Ishchi “200 ta berdim” deydi, dastavchik “Ha, oldim” deb tasdiqlaydi. Son to‘g‘ri kelmasa, farq sizga ko‘rinadi.</p>
      {!on && staff.length > 0 && <p className="text-sm mt-2 font-semibold">{old.length ? `Avval ilovani yangilasin: ${old.map(u => u.name).join(', ')}` : 'Hamma xodim ilovasi yangi ✓'}</p>}
      <button className={cx('btn h-12 w-full mt-3', !on && 'btn-primary')} onClick={flip}>{on ? 'Yoqilgan. O‘chirish' : 'Yoqish'}</button>
    </Card>
  );
}

const MapView = lazy(() => import('../../ui/MapView.tsx'));

export default function Settings() {
  const e = useEngine(); const s = e.state.settings;
  const [f, setF] = useState<S>(s);
  const [phone, setPhone] = useState(s.phone.replace(/^998/, ''));
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const save = () => {
    const changed: Partial<S> = {};
    const next = { ...f, phone: phone.length === 9 ? '998' + phone : f.phone };
    for (const k of Object.keys(next) as (keyof S)[]) if (k !== 'flow' && next[k] !== s[k]) (changed as any)[k] = next[k];
    if (!Object.keys(changed).length) return e.toast('O‘zgarish yo‘q', 'info');
    if (e.emit({ type: 'settings.set', settings: changed })) e.toast('Sozlamalar saqlandi');
  };
  const payload = () => ({ v: 1, at: Date.now(), tenant: e.session?.tenant, baseSeq: e.baseSeq, base: e.baseState, events: e.history() });
  const upload = async () => {
    if (pass.length < 8) return e.toast('Zaxira paroli kamida 8 belgi', 'err');
    setBusy(true);
    try { const buf = await encrypt(payload(), pass); await e.api('/api/backup', { method: 'PUT', raw: buf as BodyInit }); localStorage.setItem('novoy.backupAt', String(Date.now())); e.toast('Shifrlangan zaxira serverga yuklandi'); }
    catch (x) { e.toast((x as Error).message, 'err'); } finally { setBusy(false); }
  };
  const file = async () => { if (pass.length < 8) return e.toast('Zaxira paroli kamida 8 belgi', 'err'); downloadFile(`novoy-zaxira-${todayKey()}.nvy`, await encrypt(payload(), pass) as BlobPart, 'application/octet-stream'); };
  const restore = async (buf: ArrayBuffer) => {
    try { const d = await decrypt<{ events: any[] }>(buf, pass); const n = e.restoreArchive(d.events); e.toast(`Tiklandi: ${n} ta eski yozuv tarixga qo‘shildi`); }
    catch (x) { e.toast((x as Error).message, 'err'); }
  };
  const restoreServer = async () => { try { const b = await e.api<Blob>('/api/backup'); await restore(await b.arrayBuffer()); } catch (x) { e.toast((x as Error).message, 'err'); } };
  const last = Number(localStorage.getItem('novoy.backupAt') || 0);
  const [code, setCode] = useState(''); const [code0, setCode0] = useState('');
  useEffect(() => { e.api<{ joinCode: string }>('/api/tenant').then(r => { setCode(r.joinCode); setCode0(r.joinCode); }).catch(() => {}); }, []);
  const saveCode = async () => { try { const r = await e.api<{ joinCode: string }>('/api/tenant', { method: 'PATCH', body: { joinCode: code } }); setCode(r.joinCode); setCode0(r.joinCode); e.toast('Kod saqlandi'); } catch (x) { e.toast((x as Error).message, 'err'); } };

  return (
    <Page title="Sozlamalar" actions={<button className="btn btn-primary btn-sm lg:btn-md" onClick={save}><Save size={17} />Saqlash</button>}>
      <Card title="Novvoyxona">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Nomi (chekda)"><input className="input" value={f.name} onChange={x => setF({ ...f, name: x.target.value })} /></Field>
          <Field label="Telefon"><PhoneInput value={phone} onChange={setPhone} /></Field>
          <Field label="Manzil"><input className="input" value={f.address} onChange={x => setF({ ...f, address: x.target.value })} /></Field>
          <Field label="Chek pastidagi yozuv"><input className="input" value={f.receiptFooter} onChange={x => setF({ ...f, receiptFooter: x.target.value })} /></Field>
        </div>
        <div className="mt-3"><Field label="Novvoyxona joylashuvi (xaritaga bosing)"><Suspense fallback={<div className="h-[230px] skeleton" />}><MapView markers={[]} height={230} picked={f.lat ? { lat: f.lat, lng: f.lng! } : null} onPick={(lat, lng) => setF(x => ({ ...x, lat, lng }))} /></Suspense></Field></div>
      </Card>
      <Card title={<span className="flex items-center gap-2"><Store size={17} className="text-primary" />Do‘konlar uchun ro‘yxatdan o‘tish kodi</span>}>
        <p className="text-sm opacity-70 mb-3">Do‘kon egasi ilovada “Do‘kon akkaunti ochish” ni bosib, shu kodni yozadi. Shunda u sizning novvoyxonangizga ulanadi va faqat o‘z do‘koni uchun non buyurtma qila oladi. Kodni istalgan vaqtda o‘zgartirishingiz mumkin.</p>
        <div className="flex gap-2">
          <input className="input font-extrabold tracking-widest uppercase text-lg" value={code} onChange={x => setCode(x.target.value.toUpperCase())} />
          <button className="btn btn-square" onClick={() => navigator.clipboard?.writeText(code).then(() => e.toast('Nusxalandi'))}><Copy size={17} /></button>
          <button className="btn btn-primary" disabled={code === code0 || code.length < 4} onClick={saveCode}>Saqlash</button>
        </div>
      </Card>
      <FlowCard />
      <Card title="Dastavka va ombor">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Mashina"><input className="input" value={f.vehicle} onChange={x => setF({ ...f, vehicle: x.target.value })} placeholder="Damas" /></Field>
          <Field label="Sig‘imi (dona non)"><NumInput value={f.capacity} onChange={v => setF({ ...f, capacity: Number(v) || 0 })} unit="dona" /></Field>
        </div>
        <label className="flex items-center gap-3 mt-4 cursor-pointer"><input type="checkbox" className="toggle toggle-warning" checked={f.allowNegative} onChange={x => setF({ ...f, allowNegative: x.target.checked })} /><span className="font-semibold text-sm">Manfiy qoldiqqa ruxsat (tavsiya etilmaydi)</span></label>
      </Card>
      <Card title={<span className="flex items-center gap-2"><ShieldCheck size={17} className="text-success" />Shifrlangan zaxira</span>}>
        <p className="text-sm opacity-70 mb-3">To‘liq tarix telefoningizda. Zaxira parol bilan shifrlanadi — server ham, NOVOY ham ochib o‘qiy olmaydi. Parolni unutmang!</p>
        <Field label="Zaxira paroli" hint={last ? `Oxirgi zaxira: ${ago(last)} (${dateFull(last)})` : 'Hali zaxira qilinmagan'}><input type="password" className="input" value={pass} onChange={x => setPass(x.target.value)} placeholder="kamida 8 belgi" /></Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
          <button className="btn btn-primary" disabled={busy} onClick={upload}><CloudUpload size={17} />Serverga zaxira</button>
          <button className="btn" onClick={file}><Download size={17} />Faylga saqlash</button>
          <button className="btn" onClick={restoreServer}><Download size={17} />Serverdan tiklash</button>
          <label className="btn"><Upload size={17} />Fayldan tiklash<input type="file" hidden accept=".nvy" onChange={async x => { const fl = x.target.files?.[0]; if (fl) restore(await fl.arrayBuffer()); }} /></label>
        </div>
      </Card>
    </Page>
  );
}
