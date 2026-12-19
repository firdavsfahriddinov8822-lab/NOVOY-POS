import { useEffect, useState, type ReactNode, type ComponentType } from 'react';
import { useEngine, engine, APP_VERSION } from '../lib/engine.ts';
import { calls } from '../lib/rtc.ts';
import { applyUpdate, cmpVer } from '../lib/native.ts';
import { cx, Sheet, Avatar } from './kit.tsx';
import { MoveTray } from './Moves.tsx';
import { go } from './store.ts';
import { describe } from '../lib/sel.ts';
import { dateFull } from '../lib/format.ts';
import { Wifi, WifiOff, Loader2, MoreHorizontal, AlertTriangle, Eye, Phone, PhoneOff, Mic, MicOff, Download, CloudOff, Moon, Sun } from 'lucide-react';

export interface NavItem { k: string; l: string; i: ComponentType<{ size?: number; strokeWidth?: number }>; badge?: number }

export function Layout({ items, bottom, active, children }: { items: NavItem[]; bottom: string[]; active: string; children: ReactNode }) {
  const e = useEngine();
  const [more, setMore] = useState(false);
  const bottomItems = bottom.map(k => items.find(i => i.k === k)!).filter(Boolean);
  const rest = items.filter(i => !bottom.includes(i.k));
  const unread = e.totalUnread();
  const badge = (i: NavItem) => (i.k === 'chat' ? unread : i.badge ?? 0);
  return (
    <div className="min-h-full lg:flex">
      <aside className="hidden lg:flex w-[268px] shrink-0 flex-col h-dvh sticky top-0 border-r border-base-300 bg-base-100">
        <div className="px-5 pt-6 pb-5 flex items-center gap-3">
          <img src="/icon.svg" className="size-11 rounded-2xl shadow-sm" alt="" />
          <div className="min-w-0"><div className="font-extrabold tracking-tight leading-none text-lg">NOVOY</div><div className="text-xs font-semibold opacity-55 mt-1 truncate max-w-[170px]">{e.session?.tenant?.name ?? (e.me?.role === 'root' ? 'Mega root' : 'POS')}</div></div>
        </div>
        <nav className="px-3 grow overflow-y-auto scroll-thin space-y-0.5">
          {items.map(n => (
            <a key={n.k} href={'#/' + n.k} className={cx('flex items-center gap-3 h-11 px-3 rounded-xl text-[14px] font-semibold transition', active === n.k ? 'bg-primary text-primary-content shadow-sm' : 'hover:bg-base-200 opacity-80')}>
              <n.i size={19} strokeWidth={2.1} /><span className="grow">{n.l}</span>
              {badge(n) > 0 && <span className={cx('badge badge-sm font-bold', active === n.k ? 'bg-primary-content text-primary border-0' : 'badge-primary')}>{badge(n)}</span>}
            </a>
          ))}
        </nav>
        <div className="p-3 border-t border-base-300">
          <button onClick={() => go('profile')} className="flex items-center gap-3 w-full p-2 rounded-xl hover:bg-base-200 text-left">
            <Avatar name={e.me?.name} src={e.me?.avatar} size={36} />
            <div className="min-w-0 grow"><div className="font-bold text-sm truncate">{e.me?.name}</div><ConnText /></div>
          </button>
          <div className="flex justify-end -mt-1"><ThemeBtn /></div>
        </div>
      </aside>

      <div className="grow min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-20 bg-base-200/85 backdrop-blur-xl safe-t">
          <div className="flex items-center gap-3 px-4 h-14">
            <img src="/icon.svg" className="size-8 rounded-xl" alt="" />
            <div className="min-w-0 grow"><div className="font-extrabold leading-none truncate">{e.session?.tenant?.name ?? 'NOVOY'}</div><div className="mt-0.5"><ConnText /></div></div>
            <ThemeBtn />
            <button onClick={() => go('profile')}><Avatar name={e.me?.name} src={e.me?.avatar} size={34} /></button>
          </div>
        </header>
        <Banners />
        <main className="grow">{children}</main>
      </div>

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-base-100/95 backdrop-blur-xl border-t border-base-300 safe-b">
        <div className="flex h-[64px]">
          {bottomItems.map(n => (
            <a key={n.k} href={'#/' + n.k} className={cx('flex-1 flex flex-col items-center justify-center gap-1 text-xs font-bold relative', active === n.k ? 'text-primary' : 'opacity-55')}>
              <span className={cx('h-8 w-14 rounded-full grid place-items-center transition', active === n.k && 'bg-primary/12')}><n.i size={21} strokeWidth={2.2} /></span>{n.l}
              {badge(n) > 0 && <span className="absolute top-1.5 left-1/2 ml-2 badge badge-primary badge-xs font-bold">{badge(n)}</span>}
            </a>
          ))}
          {rest.length > 0 && (
            <button onClick={() => setMore(true)} className={cx('flex-1 flex flex-col items-center justify-center gap-1 text-xs font-bold', rest.some(r => r.k === active) ? 'text-primary' : 'opacity-55')}>
              <span className="h-8 w-14 rounded-full grid place-items-center"><MoreHorizontal size={21} /></span>Ko‘proq
            </button>
          )}
        </div>
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title="Bo‘limlar">
        <div className="grid grid-cols-3 gap-2">
          {rest.map(n => (
            <a key={n.k} href={'#/' + n.k} onClick={() => setMore(false)} className={cx('panel p-3 flex flex-col items-center gap-2 text-center text-[12.5px] font-bold tap', active === n.k && 'border-primary text-primary')}>
              <span className="size-11 rounded-2xl crust grid place-items-center"><n.i size={21} /></span>{n.l}
            </a>
          ))}
        </div>
      </Sheet>
      <UndoBar />
      <Toasts />
      <CallOverlay />
    </div>
  );
}

function ThemeBtn() {
  const [dark, setDark] = useState(() => (localStorage.getItem('novoy.theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'novoy-dark' : 'novoy')) === 'novoy-dark');
  const flip = () => { const t = dark ? 'novoy' : 'novoy-dark'; localStorage.setItem('novoy.theme', t); document.documentElement.setAttribute('data-theme', t); setDark(!dark); };
  return <button className="btn btn-ghost btn-circle btn-sm" onClick={flip} aria-label="Tungi rejim">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>;
}

export function ConnText() {
  const e = useEngine();
  const q = e.pending.length + e.chatPending.length;
  const map = { online: ['Onlayn', 'text-success', Wifi], connecting: ['Ulanmoqda…', 'opacity-60', Loader2], searching: ['Server qidirilmoqda…', 'opacity-60', Loader2], offline: ['Internet yo‘q, yozish mumkin', 'text-warning', WifiOff], ready: ['Server topildi', 'text-success', Wifi], noserver: [e.session ? 'Internet yo‘q, yozish mumkin' : 'Server topilmadi', e.session ? 'text-warning' : 'text-error', CloudOff] } as const;
  const [t, c, I] = map[e.conn];
  return <div className={cx('flex items-center gap-1 text-xs font-bold', c)}><I size={12} className={e.conn === 'connecting' || e.conn === 'searching' ? 'animate-spin' : ''} />{t}{q > 0 && <span className="opacity-80"> · {q} ta navbatda</span>}</div>;
}

function Banners() {
  const e = useEngine();
  const b = e.session?.billing;
  const [upd, setUpd] = useState<number | null>(null);
  const rel = e.release;
  const needUpdate = rel && cmpVer(rel.version, APP_VERSION) > 0;
  const dismissedKey = 'novoy.upd.skip.' + rel?.version;
  const [skip, setSkip] = useState(!!localStorage.getItem(dismissedKey));
  const doUpdate = async () => {
    if (!rel) return;
    setUpd(0);
    try { await applyUpdate(rel, e.base, p => setUpd(p)); } catch (x) { e.toast('Yangilab bo‘lmadi: ' + (x as Error).message, 'err'); setUpd(null); }
  };
  return (
    <div className="px-4 lg:px-8 pt-3 space-y-2 empty:hidden max-w-7xl mx-auto w-full">
      <RejectedTray />
      <MoveTray />
      {e.session?.impersonated && (
        <div className="alert alert-info py-2.5 rounded-2xl"><Eye size={18} /><span className="text-sm font-semibold grow">Mega root rejimi: <b>{e.me?.name}</b> akkauntida ishlayapsiz (to‘liq huquq)</span><button className="btn btn-sm" onClick={() => e.logout()}>Mega root’ga qaytish</button></div>
      )}
      {b && (b.state === 'warning' || b.state === 'grace') && e.me?.role === 'admin' && (
        <div className={cx('alert py-3 rounded-2xl', b.state === 'grace' ? 'alert-error' : 'alert-warning')}>
          <AlertTriangle size={20} />
          <div className="text-sm"><b>{b.state === 'grace' ? 'Obuna muddati o‘tdi!' : `Obunaga ${Math.max(b.daysLeft, 0)} kun qoldi`}</b><div className="opacity-90">{b.state === 'grace' ? `${dateFull(b.graceEndsAt)} gacha to‘lanmasa, siz va barcha xodimlaringiz bloklanasiz.` : `To‘lov muddati: ${dateFull(b.paidUntil)}. NOVOY bilan bog‘laning.`}</div></div>
        </div>
      )}
      {needUpdate && !skip && (
        <div className="panel p-3 flex items-center gap-3 border-primary/40">
          <span className="size-10 rounded-xl crust grid place-items-center shrink-0"><Download size={20} /></span>
          <div className="grow min-w-0"><div className="font-extrabold text-sm">Yangilanish keldi · v{rel!.version}</div><div className="text-xs opacity-65 line-clamp-2">{rel!.notes || 'Yaxshilanishlar va tuzatishlar'}</div></div>
          {upd !== null ? <span className="text-xs font-bold num">{upd}%</span> : <>
            {!rel!.force && <button className="btn btn-sm btn-ghost" onClick={() => { localStorage.setItem(dismissedKey, '1'); setSkip(true); }}>Keyin</button>}
            <button className="btn btn-sm btn-primary" onClick={doUpdate}>Yangilash</button></>}
        </div>
      )}
    </div>
  );
}

function UndoBar() {
  const e = useEngine();
  if (!e.undo) return null;
  return (
    <div className="fixed inset-x-0 bottom-[72px] lg:bottom-6 z-40 flex justify-center pointer-events-none px-4">
      <div className="pointer-events-auto bg-neutral text-neutral-content rounded-2xl shadow-lg flex items-center gap-3 pl-4 pr-1.5 py-1.5 font-semibold text-sm">Yozildi ✓<button className="btn h-11" onClick={() => e.undoLast()}>Bekor qilish</button></div>
    </div>
  );
}

function RejectedTray() {
  const e = useEngine(); const [open, setOpen] = useState(false);
  if (!e.rejected.length) return null;
  return (<>
    <button className="alert alert-error rounded-2xl py-3 w-full text-left font-bold text-sm" onClick={() => setOpen(true)}><AlertTriangle size={20} />O‘tmagan yozuvlar: {e.rejected.length} ta. Ko‘rish uchun bosing</button>
    <Sheet open={open} onClose={() => setOpen(false)} title="O‘tmagan yozuvlar">
      <p className="text-sm opacity-70">Bu yozuvlar hisobga kirmadi. Sababini tuzatib, qayta yuboring.</p>
      {e.rejected.map(r => { const d = describe(r.e, e.state, id => e.nameOf(id)); return (
        <div key={r.e.id} className="rounded-2xl bg-base-200 p-3 space-y-2"><div className="font-bold">{d.icon} {d.title}</div><div className="text-sm opacity-70">{d.detail}</div><div className="text-sm font-semibold text-error">{r.error}</div>
          <div className="flex gap-2"><button className="btn h-11 grow" onClick={() => e.resolveRejected(r.e.id, false)}>Ro‘yxatdan olish</button><button className="btn btn-primary h-11 grow" onClick={() => e.resolveRejected(r.e.id, true)}>Qayta yuborish</button></div></div>); })}
    </Sheet></>);
}

function Toasts() {
  const e = useEngine();
  return (
    <div className="toast toast-top toast-center z-[100] w-full max-w-md px-4 pointer-events-none safe-t">
      {e.toasts.map(t => (
        <div key={t.id} className={cx('alert shadow-lg rounded-2xl py-3 rise pointer-events-auto font-semibold text-sm', t.kind === 'err' ? 'alert-error' : t.kind === 'info' ? 'bg-neutral text-neutral-content border-0' : 'alert-success')}>{t.text}</div>
      ))}
    </div>
  );
}

function CallOverlay() {
  const e = useEngine();
  const s = calls.state;
  const [, tick] = useState(0);
  useEffect(() => { if (s?.phase !== 'live') return; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [s?.phase]);
  if (!s) return null;
  const u = e.user(s.peer);
  const secs = s.since ? Math.floor((Date.now() - s.since) / 1000) : 0;
  const label = s.phase === 'ended' ? (s.reason ?? 'Qo‘ng‘iroq tugadi') : s.phase === 'live' ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : s.phase === 'connecting' ? 'Ulanmoqda…' : s.dir === 'in' ? 'Kiruvchi qo‘ng‘iroq…' : 'Chaqirilmoqda…';
  return (
    <div className="fixed inset-0 z-[90] bg-neutral/95 text-neutral-content flex flex-col items-center justify-between py-20 px-6 rise">
      <div className="flex flex-col items-center gap-4">
        <div className={cx('rounded-full p-1', s.phase === 'ringing' && 'live-dot')}><Avatar name={u?.name} src={u?.avatar} size={112} /></div>
        <div className="text-2xl font-extrabold">{u?.name ?? 'Foydalanuvchi'}</div>
        <div className="num opacity-75 font-semibold">{label}</div>
      </div>
      <div className="flex gap-8">
        {s.phase === 'live' && <button className={cx('btn btn-circle size-16', s.muted ? 'btn-warning' : 'bg-white/15 border-0 text-white')} onClick={() => calls.toggleMute()}>{s.muted ? <MicOff /> : <Mic />}</button>}
        {s.phase !== 'ended' && <button className="btn btn-circle btn-error size-16" onClick={() => calls.end()}><PhoneOff /></button>}
        {s.dir === 'in' && s.phase === 'ringing' && <button className="btn btn-circle btn-success size-16" onClick={() => calls.accept()}><Phone /></button>}
      </div>
    </div>
  );
}

export const callUser = (id: string) => { if (engine.conn !== 'online') { engine.toast('Qo‘ng‘iroq uchun internet kerak', 'err'); return; } calls.call(id); };
