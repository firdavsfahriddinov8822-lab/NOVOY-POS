import { useEffect, useRef, useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Avatar, Empty, cx } from '../../ui/kit.tsx';
import { useRoute, go } from '../../ui/store.ts';
import { callUser } from '../../ui/Layout.tsx';
import { time, date, ago } from '../../lib/format.ts';
import { resizeImage } from './Profile.tsx';
import { ArrowLeft, Phone, Send, ImagePlus, Mic, Square, Users, LifeBuoy, Search, Play, Pause } from 'lucide-react';

interface ChatItem { id: string; title: string; sub: string; avatar?: string; online?: boolean; peer?: string; icon?: 'team' | 'support' }

export default function Chat() {
  const e = useEngine(); const me = e.me!;
  const [, chatId] = useRoute();
  const [q, setQ] = useState('');
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { if (me.role === 'root') e.api('/api/root/overview').then(r => setTenants(r.tenants)).catch(() => {}); }, []);

  const items: ChatItem[] = [];
  if (me.role === 'root') {
    for (const t of tenants) items.push({ id: 'support:' + t.id, title: t.name, sub: 'Texnik yordam', icon: 'support' });
  } else {
    if (['admin', 'worker', 'courier'].includes(me.role)) items.push({ id: 'team:' + me.tenantId, title: 'Jamoa (umumiy chat)', sub: 'Admin, ishchilar, dastavchiklar', icon: 'team' });
    if (me.role === 'admin') items.push({ id: 'support:' + me.tenantId, title: 'NOVOY texnik yordam', sub: 'Mega root bilan aloqa', icon: 'support' });
    for (const u of e.users.filter(x => x.canChat && x.active)) items.push({ id: 'dm:' + [me.id, u.id].sort().join(':'), title: u.name, sub: { admin: 'Admin', worker: 'Ishchi', courier: 'Dastavchik', market: 'Do‘kon', root: '' }[u.role], avatar: u.avatar, online: e.online.has(u.id), peer: u.id });
  }
  const last = (id: string) => e.chatList(id).at(-1);
  const sorted = items.filter(i => i.title.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (last(b.id)?.ts ?? 0) - (last(a.id)?.ts ?? 0));
  const active = items.find(i => i.id === chatId);

  return (
    <div className="lg:grid lg:grid-cols-[340px_1fr] lg:h-dvh">
      <div className={cx('lg:border-r lg:border-base-300 lg:bg-base-100 lg:overflow-y-auto', active && 'hidden lg:block')}>
        <Page title="Chat">
          <label className="input"><Search size={18} className="opacity-50" /><input placeholder="Chat yoki odam qidirish…" value={q} onChange={x => setQ(x.target.value)} /></label>
          <div className="panel divide-y divide-base-300/60 overflow-hidden lg:border-0 lg:shadow-none">
            {sorted.length ? sorted.map(i => { const l = last(i.id), n = e.unread(i.id); return (
              <button key={i.id} onClick={() => go('chat/' + encodeURIComponent(i.id))} className={cx('flex items-center gap-3 px-4 py-3 w-full text-left hover:bg-base-200/60', chatId === i.id && 'bg-base-200')}>
                {i.icon ? <div className="size-11 rounded-full crust grid place-items-center shrink-0">{i.icon === 'team' ? <Users size={20} /> : <LifeBuoy size={20} />}</div> : <Avatar name={i.title} src={i.avatar} size={44} online={i.online} />}
                <div className="grow min-w-0"><div className="flex justify-between gap-2"><span className="font-bold truncate">{i.title}</span>{l && <span className="text-[11px] opacity-50 num shrink-0">{Date.now() - l.ts < 86_400_000 ? time(l.ts) : date(l.ts)}</span>}</div>
                  <div className="flex justify-between gap-2"><span className="text-xs opacity-60 truncate">{l ? (l.from === me.id ? 'Siz: ' : '') + (l.text ?? (l.image ? '📷 Rasm' : '🎤 Ovozli xabar')) : i.sub}</span>{n > 0 && <span className="badge badge-primary badge-sm font-bold">{n}</span>}</div></div>
              </button>); }) : <Empty title="Chat yo‘q" text="Xodimlar qo‘shilgach paydo bo‘ladi" />}
          </div>
        </Page>
      </div>
      {active ? <Conversation item={active} /> : <div className="hidden lg:grid place-items-center opacity-50 font-semibold">Chatni tanlang</div>}
    </div>
  );
}

function Conversation({ item }: { item: ChatItem }) {
  const e = useEngine(); const me = e.me!;
  const [text, setText] = useState('');
  const [rec, setRec] = useState<{ r: MediaRecorder; start: number } | null>(null);
  const [, tick] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const msgs = e.chatList(item.id);
  const pend = new Set(e.chatPending.map(p => p.id));
  useEffect(() => { e.markRead(item.id); end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length, item.id]);
  useEffect(() => { if (!rec) return; const t = setInterval(() => tick(x => x + 1), 500); return () => clearInterval(t); }, [rec]);

  const send = () => { const t = text.trim(); if (!t) return; e.sendChat({ chat: item.id, text: t }); setText(''); };
  const photo = async (f?: File) => { if (!f) return; try { e.sendChat({ chat: item.id, image: await resizeImage(f, 1280, 0.78) }); } catch { e.toast('Rasm o‘qilmadi', 'err'); } };
  const startRec = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(s); const chunks: Blob[] = []; const start = Date.now();
      r.ondataavailable = ev => chunks.push(ev.data);
      r.onstop = () => {
        s.getTracks().forEach(t => t.stop());
        const sec = Math.round((Date.now() - start) / 1000); if (sec < 1) return;
        const fr = new FileReader(); fr.onload = () => e.sendChat({ chat: item.id, audio: fr.result as string, audioSec: sec }); fr.readAsDataURL(new Blob(chunks, { type: r.mimeType }));
      };
      r.start(); setRec({ r, start });
      setTimeout(() => r.state === 'recording' && r.stop(), 120_000);
    } catch { e.toast('Mikrofonga ruxsat berilmadi', 'err'); }
  };
  const stopRec = () => { rec?.r.stop(); setRec(null); };

  return (
    <div className="flex flex-col h-[calc(100dvh-56px-64px)] lg:h-dvh bg-base-200">
      <div className="flex items-center gap-3 px-3 h-16 bg-base-100 border-b border-base-300 shrink-0">
        <button className="btn btn-ghost btn-sm btn-square lg:hidden" onClick={() => go('chat')}><ArrowLeft size={20} /></button>
        {item.icon ? <div className="size-10 rounded-full crust grid place-items-center">{item.icon === 'team' ? <Users size={18} /> : <LifeBuoy size={18} />}</div> : <Avatar name={item.title} src={item.avatar} size={40} online={item.online} />}
        <div className="grow min-w-0"><div className="font-extrabold truncate">{item.title}</div><div className="text-xs opacity-60">{item.peer ? (e.online.has(item.peer) ? 'onlayn' : 'oxirgi: ' + ago(e.user(item.peer)?.lastSeen)) : item.sub}</div></div>
        {item.peer && <button className="btn btn-ghost btn-circle" onClick={() => callUser(item.peer!)} title="Qo‘ng‘iroq"><Phone size={20} /></button>}
      </div>
      <div className="grow overflow-y-auto px-3 py-4 space-y-1.5 scroll-thin">
        {msgs.length ? msgs.map((m, i) => {
          const mine = m.from === me.id; const showName = !mine && item.id.startsWith('team') || (!mine && item.icon === 'support');
          const newDay = i === 0 || date(msgs[i - 1].ts) !== date(m.ts);
          return (
            <div key={m.id}>
              {newDay && <div className="text-center my-3"><span className="badge badge-ghost text-[11px]">{date(m.ts)}</span></div>}
              <div className={cx('flex', mine ? 'justify-end' : 'justify-start')}>
                <div className={cx('max-w-[80%] rounded-2xl px-3 py-2 shadow-sm', mine ? 'bg-primary text-primary-content rounded-br-md' : 'bg-base-100 rounded-bl-md')}>
                  {showName && <div className="text-[11px] font-bold text-primary mb-0.5">{e.nameOf(m.from)}</div>}
                  {m.image && <img src={m.image} className="rounded-xl max-h-72 mb-1 cursor-pointer" onClick={() => window.open(m.image)} alt="" />}
                  {m.audio && <Voice src={m.audio} sec={m.audioSec} mine={mine} />}
                  {m.text && <div className="whitespace-pre-wrap break-words text-[14.5px]">{m.text}</div>}
                  <div className={cx('text-[10px] num text-right mt-0.5', mine ? 'opacity-75' : 'opacity-45')}>{time(m.ts)}{mine && (pend.has(m.id) ? ' · ⏱' : ' · ✓')}</div>
                </div>
              </div>
            </div>
          );
        }) : <div className="text-center opacity-50 text-sm mt-10">Hali xabar yo‘q. Birinchi bo‘lib yozing 👋</div>}
        <div ref={end} />
      </div>
      <div className="p-2 bg-base-100 border-t border-base-300 flex items-end gap-2 shrink-0">
        {rec ? <>
          <div className="grow flex items-center gap-2 px-3 h-12 text-error font-bold"><span className="size-2.5 rounded-full bg-error animate-pulse" />Yozilmoqda… {Math.floor((Date.now() - rec.start) / 1000)}s</div>
          <button className="btn btn-ghost" onClick={() => { rec.r.ondataavailable = null; rec.r.onstop = () => rec.r.stream.getTracks().forEach(t => t.stop()); rec.r.stop(); setRec(null); }}>Bekor</button>
          <button className="btn btn-primary btn-circle" onClick={stopRec}><Square size={18} /></button>
        </> : <>
          <label className="btn btn-ghost btn-circle"><ImagePlus size={21} /><input type="file" accept="image/*" hidden onChange={x => photo(x.target.files?.[0])} /></label>
          <textarea rows={1} className="textarea grow min-h-12 max-h-32 resize-none rounded-3xl py-3" placeholder="Xabar…" value={text} onChange={x => setText(x.target.value)} onKeyDown={x => { if (x.key === 'Enter' && !x.shiftKey && !('ontouchstart' in window)) { x.preventDefault(); send(); } }} />
          {text.trim() ? <button className="btn btn-primary btn-circle" onClick={send}><Send size={18} /></button> : <button className="btn btn-primary btn-circle" onClick={startRec} title="Ovozli xabar"><Mic size={19} /></button>}
        </>}
      </div>
    </div>
  );
}

function Voice({ src, sec, mine }: { src: string; sec?: number; mine: boolean }) {
  const a = useRef<HTMLAudioElement>(null);
  const [play, setPlay] = useState(false);
  const [p, setP] = useState(0);
  return (
    <div className="flex items-center gap-2 min-w-[180px] py-1">
      <button className={cx('btn btn-circle btn-sm', mine ? 'bg-primary-content text-primary border-0' : 'btn-primary')} onClick={() => { if (!a.current) return; if (play) a.current.pause(); else a.current.play(); }}>{play ? <Pause size={15} /> : <Play size={15} />}</button>
      <div className="grow flex items-center gap-[2px] h-7">{Array.from({ length: 28 }, (_, i) => { const h = 25 + Math.abs(Math.sin(i * 1.7 + (sec ?? 1))) * 75; return <span key={i} className="w-[3px] rounded-full bg-current transition-opacity" style={{ height: `${h}%`, opacity: i / 28 <= p ? 1 : 0.35 }} />; })}</div>
      <span className="text-xs num opacity-80">{sec ?? 0}s</span>
      <audio ref={a} src={src} onPlay={() => setPlay(true)} onPause={() => setPlay(false)} onEnded={() => { setPlay(false); setP(0); }} onTimeUpdate={x => setP(x.currentTarget.currentTime / (x.currentTarget.duration || sec || 1))} hidden />
    </div>
  );
}
