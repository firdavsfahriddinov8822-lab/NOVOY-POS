import { useState } from 'react';
import { useEngine, APP_VERSION } from '../../lib/engine.ts';
import { Page, Card, Field, Avatar, Seg } from '../../ui/kit.tsx';
import { phoneFmt, ago } from '../../lib/format.ts';
import { IS_NATIVE } from '../../lib/discover.ts';
import { LogOut, Camera, Save, KeyRound } from 'lucide-react';

const ROLE: Record<string, string> = { admin: 'Novvoyxona egasi', worker: 'Ishchi', courier: 'Dastavchik', market: 'Do‘kon', root: 'Mega root' };

export async function resizeImage(file: File, max = 320, q = 0.82): Promise<string> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
}

export default function Profile() {
  const e = useEngine(); const me = e.me!;
  const [name, setName] = useState(me.name);
  const [oldP, setOldP] = useState(''); const [newP, setNewP] = useState('');
  const [theme, setTheme] = useState<'auto' | 'novoy' | 'novoy-dark'>((localStorage.getItem('novoy.theme') as any) || 'auto');
  const [voice, setVoice] = useState(localStorage.getItem('novoy.voice') !== 'off');
  const patch = async (body: object, msg: string) => {
    try { const r = await e.api<{ user: any }>('/api/me', { method: 'PATCH', body }); if (e.session) { e.session.user = r.user; localStorage.setItem('novoy.session', JSON.stringify(e.session)); } e.toast(msg); e.changed(); }
    catch (x) { e.toast((x as Error).message, 'err'); }
  };
  const setT = (t: typeof theme) => { setTheme(t); if (t === 'auto') { localStorage.removeItem('novoy.theme'); document.documentElement.removeAttribute('data-theme'); } else { localStorage.setItem('novoy.theme', t); document.documentElement.setAttribute('data-theme', t); } };
  return (
    <Page title="Profil">
      <Card>
        <div className="flex items-center gap-4">
          <label className="relative cursor-pointer"><Avatar name={me.name} src={me.avatar} size={76} /><span className="absolute -bottom-1 -right-1 btn btn-circle btn-xs btn-primary"><Camera size={13} /></span>
            <input type="file" accept="image/*" hidden onChange={async x => { const f = x.target.files?.[0]; if (f) patch({ avatar: await resizeImage(f) }, 'Rasm yangilandi'); }} /></label>
          <div className="min-w-0"><div className="text-xl font-extrabold truncate">{me.name}</div><div className="opacity-60 num">{phoneFmt(me.phone)}</div><div className="badge badge-primary badge-soft mt-1">{ROLE[me.role]}</div></div>
        </div>
        <div className="flex gap-2 mt-4"><input className="input grow" value={name} onChange={x => setName(x.target.value)} /><button className="btn btn-primary" onClick={() => patch({ name }, 'Profil saqlandi')}><Save size={16} />Saqlash</button></div>
      </Card>
      <Card title="Ko‘rinish">
        <Seg value={theme} onChange={setT} items={[['auto', 'Avtomatik'], ['novoy', 'Yorug‘'], ['novoy-dark', 'Tungi']]} />
        {me.role === 'courier' && <label className="flex items-center gap-3 mt-4"><input type="checkbox" className="toggle toggle-primary" checked={voice} onChange={x => { setVoice(x.target.checked); localStorage.setItem('novoy.voice', x.target.checked ? 'on' : 'off'); }} /><span className="font-semibold text-sm">Ovozli yo‘l-yo‘riq</span></label>}
      </Card>
      <Card title="Parolni o‘zgartirish">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><Field label="Eski parol"><input type="password" className="input" value={oldP} onChange={x => setOldP(x.target.value)} /></Field><Field label="Yangi parol"><input type="password" className="input" value={newP} onChange={x => setNewP(x.target.value)} placeholder="kamida 6 belgi" /></Field></div>
        <button className="btn mt-3" disabled={!oldP || newP.length < 6} onClick={() => patch({ oldPassword: oldP, newPassword: newP }, 'Parol o‘zgardi').then(() => { setOldP(''); setNewP(''); })}><KeyRound size={16} />O‘zgartirish</button>
      </Card>
      <Card title="Ilova">
        <div className="text-sm space-y-1.5">
          <Row k="Versiya" v={`v${APP_VERSION} · ${IS_NATIVE ? 'Android' : 'Brauzer'}`} />
          <Row k="Server" v={e.base ? `${e.base.replace(/^https?:\/\//, '')} (${{ origin: 'shu sayt', manual: 'qo‘lda', lan: 'Wi‑Fi', tunnel: 'internet', cache: 'kesh' }[e.via as 'lan'] ?? '—'})` : 'topilmadi'} />
          <Row k="Oxirgi sinxron" v={ago(e.lastSync)} />
          <Row k="Telefondagi yozuvlar" v={`${e.history().length} ta · navbatda ${e.pending.length}`} />
        </div>
      </Card>
      <button className="btn btn-error btn-outline w-full" onClick={() => e.logout()}><LogOut size={17} />{e.session?.impersonated ? 'Mega root’ga qaytish' : 'Chiqish'}</button>
    </Page>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><span className="opacity-60">{k}</span><span className="font-semibold text-right break-all">{v}</span></div>;
