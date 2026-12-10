import { useEffect, useState } from 'react';
import { useEngine, APP_VERSION } from '../lib/engine.ts';
import { PhoneInput, Sheet, Field, cx } from '../ui/kit.tsx';
import { ConnText } from '../ui/Layout.tsx';
import { manualServer, setManualServer, registryUrl, setRegistry, IS_NATIVE } from '../lib/discover.ts';
import { Eye, EyeOff, Settings2, LogIn, Truck, Store, ChefHat, ShieldCheck, Crosshair } from 'lucide-react';
import { lazy, Suspense } from 'react';
const MapView = lazy(() => import('../ui/MapView.tsx'));

export default function Login() {
  const e = useEngine();
  const [phone, setPhone] = useState('');
  const [login, setLogin] = useState('');
  const [rootMode, setRootMode] = useState(false);
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [adv, setAdv] = useState(false);
  const [taps, setTaps] = useState(0);
  const [reg, setReg] = useState(false);
  const [setup, setSetup] = useState(false);
  useEffect(() => { if (e.base && e.mode === 'poll') fetch(e.base + '/api/setup').then(r => r.json()).then(j => setSetup(!!j.needsSetup)).catch(() => {}); }, [e.base]);

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault(); setErr(''); setBusy(true);
    try { await e.login(rootMode ? login : phone, pw); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const ready = (rootMode ? login.trim().length > 1 : phone.length === 9) && pw.length >= 4;

  return (
    <div className="min-h-full grid lg:grid-cols-[1.1fr_1fr]">
      <div className="hidden lg:flex hero-grad relative overflow-hidden p-12 flex-col justify-between">
        <div className="flex items-center gap-3"><img src="/icon.svg" className="size-12 rounded-2xl ring-4 ring-white/20" alt="" /><span className="font-extrabold text-2xl tracking-tight">NOVOY POS</span></div>
        <div>
          <h1 className="text-5xl font-extrabold leading-[1.05] tracking-tight max-w-lg">Novvoyxonangiz — bitta telefonda.</h1>
          <p className="mt-4 text-lg opacity-85 max-w-md">Pishirish, kassa, dastavka, do‘konlar qarzi, ombor va hisobotlar. Internet bo‘lmasa ham ishlaydi.</p>
          <div className="grid grid-cols-2 gap-3 mt-8 max-w-md">
            {[[ChefHat, 'Ishlab chiqarish va retsept'], [Truck, 'Jonli xaritada dastavka'], [Store, 'Do‘konlar buyurtmasi'], [ShieldCheck, 'Shifrlangan zaxira']].map(([Ic, t], i) => {
              const C = Ic as typeof ChefHat;
              return <div key={i} className="flex items-center gap-2.5 bg-white/12 rounded-2xl px-3 py-3 text-sm font-semibold backdrop-blur"><C size={18} />{t as string}</div>;
            })}
          </div>
        </div>
        <div className="text-sm opacity-70">© NOVOY · v{APP_VERSION}</div>
        <div className="absolute -right-24 -bottom-24 size-[420px] rounded-full bg-white/10" />
        <div className="absolute right-24 top-24 size-40 rounded-full bg-white/10" />
      </div>

      <div className="flex flex-col justify-center px-6 py-10 safe-t">
        {setup ? <FirstSetup /> : <form onSubmit={submit} className="w-full max-w-sm mx-auto rise">
          <div className="flex flex-col items-center text-center mb-8 lg:items-start lg:text-left">
            <img src="/icon.svg" onClick={() => { setTaps(t => t + 1); if (taps >= 4) { setRootMode(r => !r); setTaps(0); } }} className="size-20 rounded-[28px] shadow-xl shadow-primary/25 lg:hidden mb-5" alt="" />
            <h2 className="text-[28px] font-extrabold tracking-tight">Xush kelibsiz</h2>
            <p className="opacity-60 mt-1">Telefon raqamingiz va parolingiz bilan kiring</p>
          </div>
          <div className="space-y-3">
            {rootMode
              ? <Field label="Login (mega root)"><input className="input font-bold" autoFocus autoCapitalize="none" value={login} onChange={x => setLogin(x.target.value)} placeholder="login" /></Field>
              : <Field label="Telefon raqam"><PhoneInput value={phone} onChange={setPhone} autoFocus /></Field>}
            <Field label="Parol">
              <label className="input font-bold">
                <input type={show ? 'text' : 'password'} value={pw} onChange={x => setPw(x.target.value)} placeholder="••••••" autoComplete="current-password" />
                <button type="button" className="opacity-50" onClick={() => setShow(s => !s)}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
              </label>
            </Field>
            {err && <div className="alert alert-error rounded-2xl py-2.5 text-sm font-semibold">{err}</div>}
            <button className="btn btn-primary btn-lg w-full rounded-2xl mt-2 shadow-lg shadow-primary/25" disabled={!ready || busy}>
              {busy ? <span className="loading loading-spinner" /> : <LogIn size={20} />} Kirish
            </button>
          </div>
          <div className="mt-8 flex items-center justify-between text-xs">
            <ConnText />
            <div className="flex items-center gap-1">
              <button type="button" className={cx('btn btn-ghost btn-xs', rootMode && 'text-primary')} onClick={() => setRootMode(r => !r)}>{rootMode ? 'Telefon bilan' : 'Login bilan'}</button>
              <button type="button" className="btn btn-ghost btn-xs btn-square opacity-50" onClick={() => setAdv(true)} aria-label="Qo‘shimcha sozlamalar"><Settings2 size={15} /></button>
            </div>
          </div>
          <button type="button" className="btn btn-outline w-full mt-6 rounded-2xl" onClick={() => setReg(true)}><Store size={18} />Do‘kon akkaunti ochish</button>
          <p className="text-[11.5px] opacity-50 mt-4 text-center lg:text-left">Rolingiz (egasi, ishchi, dastavchik, do‘kon) raqamingizga qarab avtomatik ochiladi. Parolni unutsangiz — rahbaringizga murojaat qiling.</p>
        </form>}
      </div>
      <Advanced open={adv} onClose={() => setAdv(false)} />
      <ShopRegister open={reg} onClose={() => setReg(false)} />
    </div>
  );
}

function Advanced({ open, onClose }: { open: boolean; onClose: () => void }) {
  const e = useEngine();
  const [srv, setSrv] = useState(manualServer());
  const [reg, setReg] = useState(registryUrl());
  return (
    <Sheet open={open} onClose={onClose} title="Qo‘shimcha sozlamalar"
      footer={<><button className="btn grow" onClick={() => { setManualServer(''); setRegistry(''); setSrv(''); setReg(registryUrl()); e.findServer(); onClose(); }}>Avtomatik</button><button className="btn btn-primary grow" onClick={() => { setManualServer(srv); setRegistry(reg); e.findServer(); onClose(); }}>Saqlash</button></>}>
      <div className="text-sm opacity-70">Odatda bu yerga tegish shart emas — ilova serverni o‘zi topadi. Hozirgi: <b className="break-all">{e.base || '—'}</b> {e.via && `(${e.via})`}</div>
      <Field label="Server manzili (ixtiyoriy)" hint="Faqat avtomatik topilmasa: 192.168.1.10 yoki novoy.uz"><input className="input" value={srv} onChange={x => setSrv(x.target.value)} placeholder="avtomatik" autoCapitalize="none" /></Field>
      <Field label="Mega root manzili (Vercel)"><input className="input" value={reg} onChange={x => setReg(x.target.value)} autoCapitalize="none" /></Field>
      <div className="text-xs opacity-50">Ilova v{APP_VERSION} · {IS_NATIVE ? 'Android' : 'Brauzer'}</div>
    </Sheet>
  );
}

function ShopRegister({ open, onClose }: { open: boolean; onClose: () => void }) {
  const e = useEngine();
  const [f, setF] = useState({ code: '', name: '', address: '', password: '' });
  const [phone, setPhone] = useState('');
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const here = () => navigator.geolocation?.getCurrentPosition(p => setLoc({ lat: p.coords.latitude, lng: p.coords.longitude }), () => setErr('Joylashuvga ruxsat berilmadi — xaritadan tanlang'), { enableHighAccuracy: true, timeout: 15000 });
  const submit = async () => {
    setErr(''); setBusy(true);
    try { const s = await e.api('/api/register-shop', { body: { ...f, phone, ...(loc ?? {}) } }); onClose(); await e.setSession(s); e.toast('Xush kelibsiz! Do‘kon akkaunti ochildi ✓'); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const ok = f.code.trim().length >= 4 && f.name.trim() && phone.length === 9 && f.password.length >= 6;
  return (
    <Sheet open={open} onClose={onClose} title="Do‘kon akkaunti ochish" footer={<button className="btn btn-primary w-full" disabled={!ok || busy} onClick={submit}>{busy ? <span className="loading loading-spinner" /> : <Store size={18} />}Yaratish</button>}>
      <p className="text-sm opacity-70">Non buyurtma qilish uchun. Kodni o‘zingiz non oladigan novvoyxonadan so‘rang.</p>
      <Field label="Novvoyxona kodi"><input className="input font-extrabold tracking-widest uppercase" value={f.code} onChange={x => setF({ ...f, code: x.target.value.toUpperCase() })} placeholder="MASALAN: SHIRIN" autoCapitalize="characters" /></Field>
      <Field label="Do‘kon nomi"><input className="input" value={f.name} onChange={x => setF({ ...f, name: x.target.value })} placeholder="Abror market" /></Field>
      <Field label="Telefon raqam (login)"><PhoneInput value={phone} onChange={setPhone} /></Field>
      <Field label="Parol"><input type="password" className="input" value={f.password} onChange={x => setF({ ...f, password: x.target.value })} placeholder="kamida 6 belgi" /></Field>
      <Field label="Manzil"><input className="input" value={f.address} onChange={x => setF({ ...f, address: x.target.value })} placeholder="Chilonzor 9-kvartal, 12-uy" /></Field>
      <Field label="Joylashuv (dastavchik shu yerga keladi)">
        <Suspense fallback={<div className="h-[200px] skeleton" />}><MapView markers={[]} height={200} picked={loc} onPick={(lat, lng) => setLoc({ lat, lng })} /></Suspense>
      </Field>
      <button type="button" className={cx('btn btn-sm', loc && 'btn-success')} onClick={here}><Crosshair size={15} />{loc ? 'Joylashuv olindi ✓' : 'Hozirgi joyim'}</button>
      {err && <div className="alert alert-error rounded-2xl py-2.5 text-sm font-semibold">{err}</div>}
    </Sheet>
  );
}

function FirstSetup() {
  const e = useEngine();
  const [login, setLogin] = useState('firdavs');
  const [phone, setPhone] = useState('');
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const go = async (ev: React.FormEvent) => {
    ev.preventDefault(); setErr('');
    if (pw !== pw2) return setErr('Parollar bir xil emas');
    setBusy(true);
    try { const s = await e.api('/api/setup', { body: { login, phone, password: pw } }); await e.setSession(s); e.toast('Mega root yaratildi ✓'); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={go} className="w-full max-w-sm mx-auto rise space-y-3">
      <div className="mb-6"><div className="badge badge-primary mb-3">Birinchi sozlash</div><h2 className="text-[28px] font-extrabold tracking-tight">Mega root yaratish</h2><p className="opacity-60 mt-1">Server yangi. O‘zingiz uchun bosh akkaunt yarating — bu faqat bir marta so‘raladi.</p></div>
      <Field label="Login"><input className="input font-bold" value={login} onChange={x => setLogin(x.target.value.toLowerCase())} autoCapitalize="none" /></Field>
      <Field label="Telefon raqam (shu bilan ham kirasiz)"><PhoneInput value={phone} onChange={setPhone} /></Field>
      <Field label="Parol (kamida 8 belgi)"><input type="password" className="input" value={pw} onChange={x => setPw(x.target.value)} /></Field>
      <Field label="Parolni takrorlang"><input type="password" className="input" value={pw2} onChange={x => setPw2(x.target.value)} /></Field>
      {err && <div className="alert alert-error rounded-2xl py-2.5 text-sm font-semibold">{err}</div>}
      <button className="btn btn-primary btn-lg w-full rounded-2xl" disabled={busy || pw.length < 8 || login.length < 3}>{busy ? <span className="loading loading-spinner" /> : <ShieldCheck size={20} />}Yaratish va kirish</button>
    </form>
  );
}
