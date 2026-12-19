import { useEffect, useRef, useState } from 'react';
import { useEngine } from '../lib/engine.ts';
import { uid } from '../lib/format.ts';
import { Sheet, BreadQty, linesOf, cx } from './kit.tsx';
import { breadsOf, lines, sumQty } from '../lib/sel.ts';
import { canAck, canAnswer, moveDiff } from '../../shared/reducer.ts';
import type { Move } from '../../shared/types.ts';
import { Check, PackageCheck } from 'lucide-react';

/** Menga berilgan, men hali tasdiqlamagan yuklar */
export function useMoves() {
  const e = useEngine(); const me = e.me;
  const all = me && e.state.settings.flow ? Object.values(e.state.moves).sort((a, b) => a.at - b.at) : [];
  return { wait: all.filter(m => canAnswer(m, me!)), ack: all.filter(m => canAck(m, me!)) };
}

/** Holatni bitta qisqa gap bilan aytadi */
export function moveText(m: Move, nameOf: (id?: string) => string): [string, string] {
  const who = m.dir === 'load' ? nameOf(m.courierId) : 'Sex';
  if (m.status === 'wait') return [`${who} tasdiqlashi kutilmoqda`, 'text-warning'];
  if (m.status === 'dup') return ['Takror yozilgan, hisobga kirmadi', 'opacity-60'];
  if (m.ok === false) return ['Noto‘g‘ri deyildi. Egasi tekshirsin', 'text-error'];
  const d = moveDiff(m);
  if (d) return [`${who} ${sumQty(m.got!)} ta dedi, farq ${Math.abs(d)} ta`, 'text-error'];
  if (m.self && m.ok === undefined) return ['Yozildi, ikkinchi tomon ko‘radi', 'opacity-60'];
  return ['Tasdiqlangan ✓', 'text-success'];
}

export function MoveTray() {
  const e = useEngine(); const { wait, ack } = useMoves();
  const shown = useRef(new Set<string>());
  const fresh = wait.find(m => !shown.current.has(m.id));
  useEffect(() => { // yangi yuk kelsa oyna o'zi ochiladi, lekin boshqa ish ustidan chiqmaydi
    if (fresh && !document.querySelector('dialog[open]')) { shown.current.add(fresh.id); e.openMove = fresh.id; e.changed(); }
  }, [fresh?.id, e.ver]);
  const open = wait.find(m => m.id === e.openMove);
  return (<>
    {wait.map(m => <button key={m.id} className="panel ring-2 ring-primary px-4 py-3 w-full text-left flex items-center gap-3 tap" onClick={() => { e.openMove = m.id; e.changed(); }}>
      <PackageCheck size={22} className="text-primary shrink-0" /><span className="grow min-w-0"><b className="block text-sm">{e.nameOf(m.by)} {m.dir === 'load' ? 'sizga non berdi' : 'non qaytardi'}: {sumQty(m.items)} ta</b><span className="text-xs opacity-70">Tasdiqlash uchun bosing</span></span></button>)}
    {ack.map(m => <div key={m.id} className="panel px-4 py-3 space-y-2">
      <div className="text-sm"><b>{e.nameOf(m.by)}</b> {m.dir === 'load' ? 'sexdan non olganini yozdi' : 'sizdan non olganini yozdi'}: <b>{lines(e.state, m.items)}</b></div>
      <div className="flex gap-2"><button className="btn h-12 grow" onClick={() => e.emit({ type: 'move.ack', moveId: m.id, ok: false })}>Noto‘g‘ri</button><button className="btn btn-success h-12 grow" onClick={() => e.emit({ type: 'move.ack', moveId: m.id, ok: true })}><Check size={18} />To‘g‘ri</button></div></div>)}
    {open && <AnswerSheet key={open.id} m={open} onClose={() => { e.openMove = null; e.changed(); }} />}
  </>);
}

function AnswerSheet({ m, onClose }: { m: Move; onClose: () => void }) {
  const e = useEngine(); const s = e.state;
  const [edit, setEdit] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>(Object.fromEntries(m.items.map(i => [i.breadId, i.qty])));
  const items = edit ? linesOf(qty) : m.items, n = sumQty(items);
  const answer = (b: { items: typeof items; dup?: boolean }) => { if (e.emit({ type: 'move.answer', moveId: m.id, ...b })) { e.toast(b.dup ? 'Takror deb belgilandi' : sumQty(b.items) ? `${sumQty(b.items)} ta non olindi ✓` : 'Olinmadi deb yozildi'); onClose(); } };
  // o'zim yaqinda shunga o'xshash yuk yozganman — ikki marta hisoblanmasin
  const mine = Object.values(s.moves).some(x => x.self && x.by === e.me!.id && x.dir === m.dir && x.courierId === m.courierId && Math.abs(x.at - m.at) < 6 * 3600_000);
  return (
    <Sheet open onClose={onClose} title={`${e.nameOf(m.by)} ${m.dir === 'load' ? 'sizga berdi' : 'qaytardi'}`} footer={<div className="w-full space-y-2">
      <button className="btn btn-primary btn-lg w-full rounded-2xl" onClick={() => answer({ items })}>{n ? `Ha, ${n} ta oldim` : 'Hech narsa olmadim'}</button>
      {!edit && <button className="btn h-12 w-full" onClick={() => setEdit(true)}>Son boshqa</button>}
      {mine && <button className="btn btn-ghost h-12 w-full" onClick={() => answer({ items: [], dup: true })}>Buni allaqachon yozganman</button>}
    </div>}>
      {edit ? <BreadQty breads={breadsOf(s)} value={qty} onChange={setQty} note={b => `Yozilgan: ${m.items.find(i => i.breadId === b.id)?.qty ?? 0}`} />
        : <div className="divide-y divide-base-300/60">{m.items.map(i => <div key={i.breadId} className="flex justify-between py-3 text-lg font-bold"><span>{s.breads[i.breadId]?.name}</span><span className="num">{i.qty}</span></div>)}<div className="flex justify-between py-3 font-extrabold text-xl"><span>Jami</span><span className="num">{sumQty(m.items)}</span></div></div>}
    </Sheet>
  );
}

/** Mashina bo'sh paytda yetkazishdan oldin: "nechta non oldingiz?" */
export function TakeSheet({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const e = useEngine(); const [qty, setQty] = useState<Record<string, number>>({});
  const items = linesOf(qty), n = sumQty(items);
  return (
    <Sheet open onClose={onClose} title="Mashinaga nechta non oldingiz?" footer={<button className={cx('btn btn-primary btn-lg w-full rounded-2xl')} disabled={!n} onClick={() => { if (e.emit({ type: 'move.offer', moveId: uid(), dir: 'load', courierId: e.me!.id, items })) onDone(); }}>{n} ta oldim</button>}>
      <BreadQty chips breads={breadsOf(e.state)} value={qty} onChange={setQty} />
    </Sheet>
  );
}
