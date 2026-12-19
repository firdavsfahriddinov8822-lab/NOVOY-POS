import { useEffect, useState } from 'react';
import { useEngine, APP_VERSION } from '../../lib/engine.ts';
import { Page, Card, Field, Empty } from '../../ui/kit.tsx';
import { dt } from '../../lib/format.ts';
import type { AppRelease } from '../../../shared/types.ts';
import { Rocket, Upload } from 'lucide-react';

export default function Releases() {
  const e = useEngine();
  const [d, setD] = useState<{ releases: AppRelease[]; bundles: { file: string; size: number }[]; current: string } | null>(null);
  const [v, setV] = useState(''); const [notes, setNotes] = useState(''); const [apk, setApk] = useState(''); const [force, setForce] = useState(false);
  const load = () => e.api('/api/root/releases').then(r => { setD(r); setV(x => x || r.current); }).catch(x => e.toast(x.message, 'err'));
  useEffect(() => { load(); }, []);
  const [up, setUp] = useState<string>('');
  const upload = async (f?: File) => {
    if (!f) return;
    if (!/\.(zip|apk)$/i.test(f.name)) return e.toast('Faqat .zip (yangilanish paketi) yoki .apk', 'err');
    const name = f.name.toLowerCase().endsWith('.apk') ? 'novoy-pos.apk' : f.name;
    const CH = 2_500_000, parts = Math.ceil(f.size / CH);
    try {
      for (let i = 0; i < parts; i++) {
        setUp(`${name}: ${Math.round((i / parts) * 100)}%`);
        await e.api(`/api/root/upload?name=${encodeURIComponent(name)}&part=${i}&parts=${parts}`, { method: 'PUT', raw: f.slice(i * CH, (i + 1) * CH) });
      }
      setUp(''); e.toast(`${name} yuklandi ✓`);
      const m = name.match(/bundle-(\d+\.\d+\.\d+)\.zip/); if (m) setV(m[1]);
      load();
    } catch (x) { setUp(''); e.toast((x as Error).message, 'err'); }
  };
  const send = async () => { try { await e.api('/api/root/releases', { body: { version: v, notes, force, apkUrl: apk || undefined } }); e.toast('Barcha qurilmalarga yuborildi'); setNotes(''); load(); } catch (x) { e.toast((x as Error).message, 'err'); } };
  return (
    <Page title="Yangilanishlar" sub={`Server v${d?.current ?? '…'} · bu qurilma v${APP_VERSION}`}>
      <Card title="Yangi versiyani e’lon qilish">
        <ol className="list-decimal list-inside text-sm opacity-75 space-y-1 mb-4">
          <li>Kodni o‘zgartiring, <code>package.json</code> dagi versiyani oshiring (3.0.0 → 3.0.1).</li>
          <li>Noutbukda <code>npm run release</code> — <code>data/app/bundle-3.0.1.zip</code> tayyor bo‘ladi. Pastdagi tugma bilan shu faylni yuklang.</li>
          <li>Shu yerda e’lon qiling: telefonlarda “Yangilanish keldi” chiqadi → “Yangilash” → ilova o‘zi yangilanadi (APK qayta o‘rnatilmaydi).</li>
        </ol>
        <label className="btn btn-outline w-full mb-3"><Upload size={17} />{up || 'Noutbukdan fayl yuklash (bundle-x.y.z.zip yoki .apk)'}<input type="file" hidden accept=".zip,.apk" onChange={x => upload(x.target.files?.[0])} disabled={!!up} /></label>
        <div className="text-xs opacity-60 mb-3">Serverdagi fayllar: {d?.bundles.map(b => `${b.file} (${Math.round(b.size / 1024)} KB)`).join(', ') || 'yo‘q'}</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Versiya"><input className="input num" value={v} onChange={x => setV(x.target.value)} placeholder="3.0.1" /></Field>
          <Field label="Tashqi APK havolasi (ixtiyoriy)" hint="Faqat native qism o‘zgarganda kerak"><input className="input" value={apk} onChange={x => setApk(x.target.value)} /></Field>
        </div>
        <div className="mt-3"><Field label="Nima yangi"><textarea className="textarea" rows={3} value={notes} onChange={x => setNotes(x.target.value)} placeholder="Hisobotlar tezlashdi, xatolar tuzatildi" /></Field></div>
        <label className="flex items-center gap-2 mt-3 text-sm font-semibold"><input type="checkbox" className="checkbox checkbox-sm" checked={force} onChange={x => setForce(x.target.checked)} />Majburiy (yopib bo‘lmaydi)</label>
        <button className="btn btn-primary mt-4" onClick={send}><Rocket size={16} />Yuborish</button>
      </Card>
      <Card title="Tarix">{d?.releases.length ? <div className="divide-y divide-base-300/60">{d.releases.map(r => <div key={r.at} className="py-2.5"><div className="flex justify-between"><b className="num">v{r.version}{r.force && ' · majburiy'}</b><span className="text-xs opacity-55">{dt(r.at)}</span></div><div className="text-sm opacity-70">{r.notes}</div></div>)}</div> : <Empty title="Hali e’lon yo‘q" />}</Card>
    </Page>
  );
}
