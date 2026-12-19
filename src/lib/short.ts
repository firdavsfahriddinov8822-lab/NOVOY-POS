import { engine as e } from './engine.ts';
import { uid } from './format.ts';
import { ask } from '../ui/kit.tsx';
import { freeStock } from '../../shared/reducer.ts';
import type { QtyLine } from '../../shared/types.ts';

/** Sexda yetmasa: pishgani yozilmagan bo'lishi mumkin. Rozi bo'lsa, yetmagani "pishdi" deb yoziladi. */
export async function coverShort(items: QtyLine[]): Promise<boolean> {
  const s = e.state; if (s.settings.allowNegative) return true;
  const short = items.map(i => ({ breadId: i.breadId, qty: i.qty - Math.max(freeStock(s, i.breadId), 0) })).filter(i => i.qty > 0);
  if (!short.length) return true;
  const name = (id: string) => s.breads[id]?.name ?? 'Non';
  const have = short.map(i => `${name(i.breadId)}: sexda ${Math.max(freeStock(s, i.breadId), 0)} ta ko‘rinyapti`).join('. ');
  if (e.me?.role === 'courier') { e.toast(`${have}. Ishchi avval pishganini yozsin`, 'err'); return false; }
  if (!(await ask(`${have}. Yana ${short.map(i => `${i.qty} ta ${name(i.breadId)}`).join(', ')} pishganini ham yozaymi?`, { ok: 'Ha, yoz' }))) return false;
  return short.every(i => {
    const under = Math.min(freeStock(s, i.breadId), 0); // qoldiq manfiy bo'lsa, o'rnini ham to'ldiradi
    return !!e.emit({ type: 'bake.add', breadId: i.breadId, qty: i.qty - under }, true);
  });
}

/** Mashinada yetmasa: dastavchik olgan nonini yozmagan bo'lishi mumkin. Ishchi keyin tasdiqlaydi. */
export async function coverCar(items: QtyLine[]): Promise<boolean> {
  const s = e.state, me = e.me!; if (!s.settings.flow || s.settings.allowNegative) return true;
  const car = s.courierStock[me.id] ?? {};
  const short = items.map(i => ({ breadId: i.breadId, qty: i.qty - (car[i.breadId] ?? 0) })).filter(i => i.qty > 0);
  if (!short.length) return true;
  const text = short.map(i => `${s.breads[i.breadId]?.name}: mashinada ${Math.max(car[i.breadId] ?? 0, 0)} ta ko‘rinyapti, yana ${i.qty} ta kerak`).join('. ');
  if (!(await ask(`${text}. Sexdan olganingizni ham yozaymi?`, { ok: 'Ha, olganman' }))) return false;
  return !!e.emit({ type: 'move.offer', moveId: uid(), dir: 'load', courierId: me.id, items: short }, true);
}
