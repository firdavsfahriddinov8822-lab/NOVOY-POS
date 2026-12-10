import { useEffect, useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Field } from '../../ui/kit.tsx';
import { ago, dt } from '../../lib/format.ts';
import { registryUrl, readRegistry, type RegistryInfo } from '../../lib/discover.ts';
import { Globe, RefreshCw, Save, CheckCircle2, XCircle, Loader2, Laptop, Cloud } from 'lucide-react';

interface S { mode?: string; version: string; uptime: number; lan: string[]; tunnel: { mode: string; url: string | null; state: string; error?: string; registry: string; registryError?: string; registeredAt?: number; since?: number }; config: { registryUrl: string; hasSecret: boolean; tunnel: boolean } }

export default function ServerPage() {
  const e = useEngine();
  const [s, setS] = useState<S | null>(null);
  const [reg, setReg] = useState<RegistryInfo | null>(null);
  const [regErr, setRegErr] = useState('');
  const [url, setUrl] = useState(''); const [secret, setSecret] = useState('');
  const load = () => e.api('/api/root/overview').then(r => { setS(r.server); setUrl(u => u || r.server.config.registryUrl || registryUrl()); }).catch(x => e.toast(x.message, 'err'));
  const check = () => readRegistry().then(r => { setReg(r); setRegErr(''); }).catch(x => setRegErr(x.message));
  useEffect(() => { load(); check(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []);
  const save = async () => { try { await e.api('/api/root/config', { body: { registryUrl: url, registrySecret: secret || undefined } }); e.toast('Saqlandi — manzil Vercel’ga yozilmoqda'); setSecret(''); setTimeout(() => { load(); check(); }, 1500); } catch (x) { e.toast((x as Error).message, 'err'); } };
  const t = s?.tunnel;
  const Ok = ({ ok, wait }: { ok: boolean; wait?: boolean }) => wait ? <Loader2 size={18} className="animate-spin opacity-60" /> : ok ? <CheckCircle2 size={18} className="text-success" /> : <XCircle size={18} className="text-error" />;
  if (s && (s as any).mode === 'cloud') return (
    <Page title="Server" sub="Vercel bulut serveri">
      <div className="panel p-5 space-y-3">
        <div className="flex items-center gap-4"><div className="size-12 rounded-2xl crust grid place-items-center"><Cloud size={24} /></div><div><div className="font-extrabold text-lg">Vercel · v{s.version}</div><div className="text-sm opacity-60 break-all">{e.base}</div></div></div>
        <div className="flex items-center gap-3"><Ok ok /><div className="text-sm"><b>Server doim ishlaydi</b> — noutbuk shart emas. Telefonlar Wi‑Fi yoki mobil internetdan ulanadi.</div></div>
        <div className="flex items-center gap-3"><Ok ok /><div className="text-sm"><b>Ma’lumotlar</b> — Upstash Redis (Vercel Storage).</div></div>
        <div className="flex items-center gap-3"><Ok ok /><div className="text-sm"><b>Oflayn</b> — internet yo‘q paytda yozuvlar telefonda saqlanadi va internet kelishi bilan o‘zi yuboriladi.</div></div>
      </div>
    </Page>
  );
  return (
    <Page title="Server" sub="Telefonlar serverni avtomatik topishi uchun">
      <div className="panel p-5">
        <div className="flex items-center gap-4"><div className="size-12 rounded-2xl crust grid place-items-center"><Laptop size={24} /></div><div><div className="font-extrabold text-lg">Mega root server · v{s?.version}</div><div className="text-sm opacity-60">Ishlab turibdi: {s ? Math.floor(s.uptime / 3600000) + ' soat ' + Math.floor((s.uptime % 3600000) / 60000) + ' daq' : '…'}</div></div></div>
        <div className="mt-5 space-y-3">
          <div className="flex items-center gap-3"><Ok ok={t?.state === 'online'} wait={t?.state === 'starting' || t?.state === 'downloading'} /><div className="grow min-w-0"><div className="font-bold text-sm">Internet tunnel (Cloudflare)</div><div className="text-xs opacity-60 break-all">{t?.state === 'online' ? t.url : t?.state === 'downloading' ? 'cloudflared yuklanmoqda…' : t?.error ?? t?.state}</div></div><button className="btn btn-xs" onClick={() => e.api('/api/root/tunnel/restart', { method: 'POST' }).then(() => e.toast('Qayta ochilmoqda', 'info'))}><RefreshCw size={13} /></button></div>
          <div className="flex items-center gap-3"><Ok ok={t?.registry === 'ok'} /><div className="grow min-w-0"><div className="font-bold text-sm">Vercel’ga yozildi</div><div className="text-xs opacity-60 break-all">{t?.registry === 'ok' ? `${ago(t.registeredAt)} · ${s?.config.registryUrl}` : t?.registry === 'none' ? 'Vercel manzili sozlanmagan' : t?.registryError}</div></div></div>
          <div className="flex items-center gap-3"><Ok ok={!!reg?.online} /><div className="grow min-w-0"><div className="font-bold text-sm">Telefonlar ko‘radigan manzil</div><div className="text-xs opacity-60 break-all">{regErr ? 'Vercel javob bermadi: ' + regErr : reg?.url ? `${reg.url} · ${reg.updatedAt ? dt(reg.updatedAt) : ''}` : 'Hali yozilmagan'}</div></div><button className="btn btn-xs" onClick={check}><RefreshCw size={13} /></button></div>
          <div className="flex items-center gap-3"><Ok ok={!!s?.lan.length} /><div className="grow"><div className="font-bold text-sm">Wi‑Fi manzillari</div><div className="text-xs opacity-60 num">{s?.lan.map(ip => ip + ':8787').join(' · ') || '—'}</div></div></div>
        </div>
      </div>
      <Card title={<span className="flex items-center gap-2"><Cloud size={17} />Vercel (mega root manzili)</span>}>
        <p className="text-sm opacity-70 mb-3">Ilovaga shu manzil o‘rnatilgan. Server har yoqilganda yangi tunnel manzilini shu yerga yozadi, telefonlar esa undan o‘qiydi — hech kim IP kiritmaydi.</p>
        <div className="space-y-3">
          <Field label="Vercel manzili"><input className="input" value={url} onChange={x => setUrl(x.target.value)} placeholder="https://novoy-megaroot-fx.vercel.app" /></Field>
          <Field label="Maxfiy kalit (NOVOY_SECRET)" hint={s?.config.hasSecret ? 'Kalit o‘rnatilgan. O‘zgartirish uchun yangisini kiriting.' : 'scripts\\setup-vercel.ps1 avtomatik o‘rnatadi'}><input className="input" type="password" value={secret} onChange={x => setSecret(x.target.value)} placeholder={s?.config.hasSecret ? '••••••••' : ''} /></Field>
          <button className="btn btn-primary" onClick={save}><Save size={16} />Saqlash va yozish</button>
        </div>
      </Card>
      <Card title={<span className="flex items-center gap-2"><Globe size={17} />Qanday ishlaydi</span>}>
        <ol className="list-decimal list-inside text-sm space-y-1.5 opacity-80">
          <li>Noutbukda <code>npm start</code> — server yoqiladi va o‘zi Cloudflare tunnel ochadi.</li>
          <li>Tunnel manzili (…trycloudflare.com) Vercel’ga yoziladi.</li>
          <li>Telefondagi ilova Vercel’dan manzilni oladi. Bitta Wi‑Fi’da bo‘lsa tezroq Wi‑Fi orqali ulanadi.</li>
          <li>Noutbuk yopilsa — telefonlar oflayn ishlashda davom etadi, server qaytganda sinxronlanadi.</li>
        </ol>
      </Card>
    </Page>
  );
}
