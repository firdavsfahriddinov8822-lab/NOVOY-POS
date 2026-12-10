import { useEffect, useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Empty } from '../../ui/kit.tsx';
import { dt } from '../../lib/format.ts';
import { Search } from 'lucide-react';

const A: Record<string, string> = { 'login.fail': '⚠ Kirish muvaffaqiyatsiz', logout: 'Chiqdi', 'user.delete': 'Akkaunt o‘chirildi', 'tenant.delete': 'Novvoyxona o‘chirildi', upload: 'Fayl yuklandi', login: 'Kirdi', 'user.create': 'Akkaunt yaratildi', 'user.update': 'Akkaunt o‘zgardi', 'tenant.create': 'Novvoyxona yaratildi', 'tenant.update': 'Novvoyxona o‘zgardi', 'tenant.pay': 'To‘lov', impersonate: 'Akkauntga kirdi (ko‘rish)', config: 'Server sozlamasi', release: 'Yangilanish e’lon qilindi' };

export default function Audit() {
  const e = useEngine();
  const [rows, setRows] = useState<{ ts: number; who: string; action: string; detail?: string; tenant?: string; ip?: string; city?: string; dev?: string }[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => { e.api('/api/root/audit').then(setRows).catch(x => e.toast(x.message, 'err')); }, []);
  const list = rows.filter(r => JSON.stringify(r).toLowerCase().includes(q.toLowerCase()));
  return (
    <Page title="Audit" sub="Tizimdagi muhim amallar">
      <label className="input"><Search size={18} className="opacity-50" /><input placeholder="Qidirish…" value={q} onChange={x => setQ(x.target.value)} /></label>
      <Card pad={false}>{list.length ? <div className="divide-y divide-base-300/60">{list.slice(0, 300).map((r, i) => (
        <div key={i} className="px-4 py-2.5 flex gap-3"><div className="grow min-w-0"><div className={'font-bold text-sm' + (r.action === 'login.fail' ? ' text-error' : '')}>{A[r.action] ?? r.action} <span className="font-semibold opacity-60">· {r.who}</span></div><div className="text-xs opacity-60 truncate">{r.tenant && `${r.tenant} · `}{r.detail}</div>{r.ip && <div className="text-[11px] num opacity-50 truncate">🌐 {r.ip}{r.city && ` · ${r.city}`}{r.dev && ` · ${r.dev}`}</div>}</div><span className="text-xs num opacity-50 whitespace-nowrap">{dt(r.ts)}</span></div>
      ))}</div> : <Empty title="Yozuv yo‘q" />}</Card>
    </Page>
  );
}
