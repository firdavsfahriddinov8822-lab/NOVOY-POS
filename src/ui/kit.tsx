import { useEffect, useRef, useState, type ReactNode } from 'react';
import { create } from './store.ts';
import { som, initials, toNum } from '../lib/format.ts';
import { Minus, Plus, X, Inbox } from 'lucide-react';
import type { Bread, QtyLine } from '../../shared/types.ts';

export const cx = (...a: unknown[]) => a.filter(x => typeof x === 'string' && x).join(' ');

export function Page({ title, sub, actions, children, wide }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cx('mx-auto w-full px-4 lg:px-8 pt-4 lg:pt-8 pb-28 lg:pb-12 rise', wide ? 'max-w-7xl' : 'max-w-5xl')}>
      <div className="flex items-end justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-[26px] lg:text-[30px] font-extrabold tracking-tight leading-tight">{title}</h1>
          {sub && <div className="text-sm opacity-60 mt-0.5 truncate">{sub}</div>}
        </div>
        {actions && <div className="flex gap-2 shrink-0">{actions}</div>}
      </div>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

export function Card({ title, action, children, className, pad = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx('panel', className)}>
      {title && <div className="flex items-center justify-between gap-2 px-4 lg:px-5 pt-4"><h2 className="font-extrabold text-[15px] tracking-tight">{title}</h2>{action}</div>}
      <div className={cx(pad && 'p-4 lg:p-5', title && pad && 'pt-3')}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, unit, icon, tone, hint, onClick }: { label: string; value: ReactNode; unit?: string; icon?: ReactNode; tone?: 'ok' | 'bad' | 'warn' | 'brand'; hint?: ReactNode; onClick?: () => void }) {
  const len = typeof value === 'string' || typeof value === 'number' ? String(value).length : 0;
  const size = len > 11 ? 'text-[16px] lg:text-[20px]' : len > 8 ? 'text-[18px] lg:text-[22px]' : 'text-[22px] lg:text-[24px]';
  const t = tone === 'ok' ? 'text-success' : tone === 'bad' ? 'text-error' : tone === 'warn' ? 'text-warning' : tone === 'brand' ? 'text-primary' : '';
  return (
    <div onClick={onClick} className={cx('panel p-4 flex flex-col gap-1 min-w-0', onClick && 'tap cursor-pointer')}>
      <div className="flex items-center justify-between gap-2 text-[12.5px] font-semibold opacity-60"><span className="truncate">{label}</span>{icon && <span className="opacity-80 shrink-0">{icon}</span>}</div>
      <div className={cx('num font-extrabold tracking-tight leading-none mt-1 truncate', size, t)}>{value}{unit && <span className="text-[12px] font-bold opacity-50 ml-1">{unit}</span>}</div>
      {hint && <div className="text-xs opacity-55 truncate">{hint}</div>}
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-10 px-4">
      <div className="size-14 rounded-2xl crust grid place-items-center mb-3">{icon ?? <Inbox size={26} />}</div>
      <div className="font-extrabold">{title}</div>
      {text && <div className="text-sm opacity-60 mt-1 max-w-xs">{text}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} className="modal modal-bottom sm:modal-middle" onClose={onClose} onCancel={e => { e.preventDefault(); onClose(); }}>
      {open && (
        <div className={cx('modal-box p-0 max-h-[92dvh] flex flex-col bg-base-100', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
          <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-3">
            <h3 className="font-extrabold text-lg tracking-tight">{title}</h3>
            <button className="btn btn-ghost btn-sm btn-circle" onClick={onClose} aria-label="Yopish"><X size={18} /></button>
          </div>
          <div className="px-5 pb-4 overflow-y-auto scroll-thin grow space-y-3">{children}</div>
          {footer && <div className="px-5 py-4 border-t border-base-300 safe-b flex gap-2">{footer}</div>}
        </div>
      )}
      <form method="dialog" className="modal-backdrop"><button onClick={onClose}>close</button></form>
    </dialog>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <div className="text-[12.5px] font-bold opacity-70 mb-1.5">{label}</div>
      {children}
      {hint && <div className="text-xs opacity-55 mt-1">{hint}</div>}
    </label>
  );
}

export function MoneyInput({ value, onChange, placeholder, autoFocus, className }: { value: number | ''; onChange: (v: number | '') => void; placeholder?: string; autoFocus?: boolean; className?: string }) {
  return (
    <label className={cx('input num font-bold text-[17px]', className)}>
      <input inputMode="numeric" autoFocus={autoFocus} placeholder={placeholder ?? '0'} value={value === '' ? '' : som(value)}
        onChange={e => { const d = e.target.value.replace(/\D/g, ''); onChange(d === '' ? '' : Number(d)); }} />
      <span className="text-xs opacity-50 font-bold">so‘m</span>
    </label>
  );
}
export function NumInput({ value, onChange, unit, placeholder, decimal }: { value: number | ''; onChange: (v: number | '') => void; unit?: string; placeholder?: string; decimal?: boolean }) {
  const [txt, setTxt] = useState(value === '' ? '' : String(value));
  useEffect(() => { if (toNum(txt) !== value) setTxt(value === '' ? '' : String(value)); }, [value]);
  return (
    <label className="input num font-bold">
      <input inputMode={decimal ? 'decimal' : 'numeric'} placeholder={placeholder ?? '0'} value={txt}
        onChange={e => { const t = e.target.value.replace(decimal ? /[^\d.,]/g : /\D/g, ''); setTxt(t); onChange(t === '' ? '' : toNum(t)); }} />
      {unit && <span className="text-xs opacity-50 font-bold">{unit}</span>}
    </label>
  );
}

export function Stepper({ value, onChange, max, big }: { value: number; onChange: (v: number) => void; max?: number; big?: boolean }) {
  const set = (v: number) => onChange(Math.max(0, max !== undefined ? Math.min(v, max) : v));
  return (
    <div className="join items-center">
      <button type="button" className={cx('btn join-item btn-square', big ? 'size-14' : 'size-12')} onClick={() => set(value - (value > 50 ? 10 : 1))} aria-label="Kamaytirish"><Minus size={16} /></button>
      <input inputMode="numeric" className={cx('input join-item text-center num font-extrabold px-1', big ? 'w-20! h-14' : 'w-14! h-12')} value={value || ''} placeholder="0"
        onChange={e => set(Number(e.target.value.replace(/\D/g, '')) || 0)} />
      <button type="button" className={cx('btn join-item btn-square', big ? 'size-14' : 'size-12')} onClick={() => set(value + (value >= 50 ? 10 : 1))} aria-label="Ko‘paytirish"><Plus size={16} /></button>
    </div>
  );
}

/** Non turlari ro'yxati + soni (yuklash, buyurtma, qaytarish uchun) */
export function BreadQty({ breads, value, onChange, limit, note, chips }: { chips?: boolean; breads: Bread[]; value: Record<string, number>; onChange: (v: Record<string, number>) => void; limit?: (id: string) => number | undefined; note?: (b: Bread) => ReactNode }) {
  if (!breads.length) return <Empty title="Non turlari yo‘q" text="Admin “Ombor → Non turlari” bo‘limida qo‘shadi" />;
  return (
    <div className="divide-y divide-base-300/70">
      {breads.map(b => (
        <div key={b.id} className="py-2.5">
        <div className="flex items-center gap-3">
          <span className="size-9 rounded-xl grid place-items-center text-white font-extrabold text-sm shrink-0" style={{ background: b.color }}>{b.name[0]}</span>
          <div className="min-w-0 grow">
            <div className="font-bold truncate">{b.name}</div>
            <div className="text-xs opacity-60 num">{note ? note(b) : som(b.price) + ' so‘m'}</div>
          </div>
          <Stepper value={value[b.id] ?? 0} max={limit?.(b.id)} onChange={v => onChange({ ...value, [b.id]: v })} />
        </div>
        {chips && <div className="flex gap-2 justify-end mt-1.5">{[10, 50, 100].map(k => <button key={k} type="button" className="btn h-11 px-4 num" onClick={() => onChange({ ...value, [b.id]: (value[b.id] ?? 0) + k })}>+{k}</button>)}</div>}
        </div>
      ))}
    </div>
  );
}
export const linesOf = (v: Record<string, number>): QtyLine[] => Object.entries(v).filter(([, q]) => q > 0).map(([breadId, qty]) => ({ breadId, qty }));

export function Seg<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: [T, ReactNode][]; className?: string }) {
  return (
    <div className={cx('flex p-1 bg-base-200 rounded-2xl gap-1 overflow-x-auto scroll-thin', className)}>
      {items.map(([k, l]) => (
        <button key={k} type="button" onClick={() => onChange(k)} className={cx('h-9 px-3.5 rounded-xl text-[13px] font-bold whitespace-nowrap transition grow', value === k ? 'bg-base-100 shadow-sm text-base-content' : 'opacity-60 hover:opacity-100')}>{l}</button>
      ))}
    </div>
  );
}

export function Avatar({ name, src, size = 40, online }: { name?: string; src?: string; size?: number; online?: boolean }) {
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {src ? <img src={src} alt="" className="rounded-full object-cover w-full h-full" />
        : <div className="rounded-full crust grid place-items-center font-extrabold w-full h-full" style={{ fontSize: size * 0.36 }}>{initials(name)}</div>}
      {online !== undefined && <span className={cx('absolute bottom-0 right-0 size-3 rounded-full border-2 border-base-100', online ? 'bg-success' : 'bg-base-300')} />}
    </div>
  );
}

export function Bars({ data, height = 140, fmt = som }: { data: { label: string; a: number; b?: number }[]; height?: number; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...data.map(d => Math.max(d.a, d.b ?? 0)));
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div>
      <div className="flex items-end gap-1.5" style={{ height }}>
        {data.map((d, i) => (
          <div key={i} className="flex-1 min-w-0 flex flex-col items-center gap-1 group h-full justify-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(i)}>
            <div className="w-full flex items-end justify-center gap-0.5 h-full">
              <div className="w-full max-w-[22px] rounded-t-md bg-primary transition-all" style={{ height: `${(d.a / max) * 100}%`, minHeight: d.a ? 3 : 0, opacity: hover === null || hover === i ? 1 : 0.45 }} />
              {d.b !== undefined && <div className="w-full max-w-[22px] rounded-t-md bg-error/70 transition-all" style={{ height: `${(d.b / max) * 100}%`, minHeight: d.b ? 3 : 0, opacity: hover === null || hover === i ? 1 : 0.45 }} />}
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-1.5 mt-1.5">{data.map((d, i) => <div key={i} className={cx('flex-1 text-center text-xs num truncate', hover === i ? 'font-bold' : 'opacity-50')}>{d.label}</div>)}</div>
      <div className="h-5 text-xs num mt-1 text-center opacity-80">{hover !== null && <><b>{data[hover].label}:</b> {fmt(data[hover].a)}{data[hover].b !== undefined && <> · <span className="text-error">{fmt(data[hover].b!)}</span></>}</>}</div>
    </div>
  );
}

// ------- tasdiqlash oynasi (alert/confirm o'rniga) -------
const confirmStore = create<{ q: { text: string; ok: string; danger?: boolean; input?: string; resolve: (v: string | false) => void } | null }>({ q: null });
export function ask(text: string, opt: { ok?: string; danger?: boolean; input?: string } = {}): Promise<string | false> {
  return new Promise(resolve => confirmStore.set({ q: { text, ok: opt.ok ?? 'Ha', danger: opt.danger, input: opt.input, resolve } }));
}
export function ConfirmHost() {
  const { q } = confirmStore.use();
  const [val, setVal] = useState('');
  useEffect(() => setVal(''), [q]);
  const done = (v: string | false) => { q?.resolve(v); confirmStore.set({ q: null }); };
  return (
    <Sheet open={!!q} onClose={() => done(false)} title="Tasdiqlang"
      footer={<><button className="btn grow" onClick={() => done(false)}>Bekor</button><button className={cx('btn grow', q?.danger ? 'btn-error' : 'btn-primary')} disabled={!!q?.input && !val.trim()} onClick={() => done(q?.input ? val.trim() : 'ok')}>{q?.ok}</button></>}>
      <p className="font-semibold">{q?.text}</p>
      {q?.input && <input className="input" autoFocus placeholder={q.input} value={val} onChange={e => setVal(e.target.value)} />}
    </Sheet>
  );
}

export function Money({ v, className }: { v: number; className?: string }) {
  return <span className={cx('num font-bold', className)}>{som(v)} <span className="text-[0.75em] opacity-50">so‘m</span></span>;
}

export function PhoneInput({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const d = value.replace(/\D/g, '').slice(0, 9);
  const f = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ');
  return (
    <label className="input num font-bold text-[17px]">
      <span className="opacity-60">+998</span>
      <input inputMode="tel" autoFocus={autoFocus} placeholder="90 123 45 67" value={f} onChange={e => { let x = e.target.value.replace(/\D/g, ''); if (x.length > 9 && x.startsWith('998')) x = x.slice(3); onChange(x.slice(0, 9)); }} />
    </label>
  );
}
