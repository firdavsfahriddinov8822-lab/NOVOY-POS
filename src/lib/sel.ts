import type { BizEvent, BizState, Bread } from '../../shared/types.ts';
import { PAY_LABEL, dayKey } from '../../shared/types.ts';
import { som, num } from './format.ts';

export const breadsOf = (s: BizState): Bread[] => Object.values(s.breads).filter(b => !b.archived).sort((a, b) => a.name.localeCompare(b.name));
export const materialsOf = (s: BizState) => Object.values(s.materials).filter(m => !m.archived).sort((a, b) => a.name.localeCompare(b.name));
export const shopsOf = (s: BizState) => Object.values(s.shops).filter(x => !x.archived).sort((a, b) => a.name.localeCompare(b.name));
export const openOrders = (s: BizState) => Object.values(s.orders).filter(o => o.status === 'new' || o.status === 'assigned').sort((a, b) => a.createdAt - b.createdAt);
export const carTotal = (s: BizState, courierId: string) => Object.values(s.courierStock[courierId] ?? {}).reduce((a, b) => a + Math.max(b, 0), 0);
export const lines = (s: BizState, items: { breadId: string; qty: number }[]) => items.map(i => `${s.breads[i.breadId]?.name ?? '?'} ×${num(i.qty)}`).join(', ');
export const sumQty = (items: { qty: number }[]) => items.reduce((a, i) => a + i.qty, 0);

export interface Desc { title: string; detail: string; amount?: number; sign?: 1 | -1; icon: string }
export function describe(e: BizEvent, s: BizState, nameOf: (id?: string) => string): Desc {
  const b = (id?: string) => (id ? s.breads[id]?.name ?? 'Non' : '');
  const shop = (id: string) => s.shops[id]?.name ?? 'Do‘kon';
  switch (e.type) {
    case 'settings.set': return { icon: '⚙️', title: 'Sozlamalar o‘zgardi', detail: Object.keys(e.settings).join(', ') };
    case 'bread.upsert': return { icon: '🥖', title: `Non turi: ${e.name}`, detail: `${som(e.price)} so‘m${e.archived ? ' · arxivlandi' : ''}` };
    case 'material.upsert': return { icon: '🌾', title: `Xom ashyo: ${e.name}`, detail: e.unit };
    case 'shop.upsert': return { icon: '🏪', title: `Do‘kon: ${e.name}`, detail: e.address ?? '' };
    case 'material.in': return { icon: '📥', title: `Xom ashyo keldi: ${s.materials[e.materialId]?.name ?? ''}`, detail: `${num(e.qty)} ${s.materials[e.materialId]?.unit ?? ''}${e.supplier ? ' · ' + e.supplier : ''}${e.total > e.paid ? ` · qarz ${som(e.total - e.paid)}` : ''}`, amount: e.paid, sign: -1 };
    case 'bake.add': return { icon: '🔥', title: `Non pishdi: ${b(e.breadId)}`, detail: `${num(e.qty)} dona${e.bakerId && e.bakerId !== e.by ? ' · ' + nameOf(e.bakerId) : ''}` };
    case 'stock.out': return { icon: '🗑️', title: `Chiqim: ${e.breadId ? b(e.breadId) : s.materials[e.materialId!]?.name ?? ''}`, detail: `${num(e.qty)} · ${e.reason}` };
    case 'courier.load': return { icon: '🚚', title: `Dastavchikka berildi: ${nameOf(e.courierId)}`, detail: lines(s, e.items) };
    case 'courier.unload': return { icon: '↩️', title: `Dastavchik qaytardi: ${nameOf(e.courierId)}`, detail: lines(s, e.items) };
    case 'order.create': return { icon: '🧾', title: `Buyurtma: ${shop(e.shopId)}`, detail: lines(s, e.items) + (e.forDate ? ` · ${e.forDate}` : '') };
    case 'order.assign': return { icon: '👤', title: 'Buyurtma biriktirildi', detail: nameOf(e.courierId) };
    case 'order.cancel': return { icon: '✖️', title: 'Buyurtma bekor qilindi', detail: e.reason ?? '' };
    case 'delivery.complete': return { icon: '✅', title: `Yetkazildi: ${shop(e.shopId)}`, detail: `${lines(s, e.items)}${e.returned?.length ? ' · qaytdi ' + sumQty(e.returned) : ''} · ${PAY_LABEL[e.method]}`, amount: e.paid, sign: 1 };
    case 'sale.create': return { icon: '🛒', title: `Kassa savdosi${e.customer ? ': ' + e.customer : ''}`, detail: `${lines(s, e.items)} · ${PAY_LABEL[e.method]}`, amount: e.paid, sign: 1 };
    case 'cash.move': return { icon: e.dir === 'in' ? '➕' : '➖', title: `${e.dir === 'in' ? 'Kirim' : 'Xarajat'}: ${e.category}`, detail: `${PAY_LABEL[e.method]}${e.note ? ' · ' + e.note : ''}`, amount: e.amount, sign: e.dir === 'in' ? 1 : -1 };
    case 'debt.pay': return { icon: '💵', title: e.target === 'supplier' ? `Yetkazib beruvchiga to‘lov: ${e.key}` : `Qarz to‘lovi: ${e.target === 'shop' ? shop(e.key) : e.key}`, detail: PAY_LABEL[e.method], amount: e.amount, sign: e.target === 'supplier' ? -1 : 1 };
    case 'salary.pay': return { icon: '👛', title: `Ish haqi: ${nameOf(e.userId)}`, detail: e.note ?? '', amount: e.amount, sign: -1 };
    case 'cash.handover': return { icon: '🤝', title: `Pul topshirildi: ${nameOf(e.from)} → ${nameOf(e.by)}`, detail: '', amount: e.amount };
    case 'shift.close': return { icon: '🔒', title: 'Smena yopildi', detail: `Kutilgan ${som(e.expected)} · sanaldi ${som(e.counted)} · farq ${som(e.counted - e.expected)}` };
    case 'reverse': return { icon: '⤺', title: 'Yozuv bekor qilindi', detail: e.reason };
  }
}

/** Davr bo'yicha hisobot (to'liq tarixdan) */
export function periodReport(history: BizEvent[], s: BizState, from: string, to: string) {
  const reversed = new Set(history.filter(e => e.type === 'reverse').map(e => (e as any).eventId));
  const r = {
    sales: 0, collected: 0, toDebt: 0, expenses: 0, income: 0, baked: 0, sold: 0, delivered: 0, returned: 0, writeoff: 0, cogs: 0,
    byBread: {} as Record<string, { qty: number; sum: number; baked: number }>,
    byCourier: {} as Record<string, { given: number; delivered: number; returned: number; collected: number }>,
    byShop: {} as Record<string, { qty: number; sum: number; paid: number }>,
    byExpense: {} as Record<string, number>,
    byDay: {} as Record<string, { sales: number; expenses: number }>,
    byMethod: {} as Record<string, number>,
  };
  const cost = (id: string) => s.breads[id]?.recipe?.length ? s.breads[id].recipe.reduce((a, x) => a + x.qty * (s.materials[x.materialId]?.avgPrice ?? 0), 0) : s.breads[id]?.cost ?? 0;
  const bb = (id: string) => (r.byBread[id] ??= { qty: 0, sum: 0, baked: 0 });
  const bc = (id: string) => (r.byCourier[id] ??= { given: 0, delivered: 0, returned: 0, collected: 0 });
  const day = (k: string) => (r.byDay[k] ??= { sales: 0, expenses: 0 });
  for (const e of history) {
    if (reversed.has(e.id)) continue;
    const k = dayKey(e.ts); if (k < from || k > to) continue;
    switch (e.type) {
      case 'bake.add': r.baked += e.qty; bb(e.breadId).baked += e.qty; break;
      case 'courier.load': bc(e.courierId).given += sumQty(e.items); break;
      case 'stock.out': if (e.breadId) r.writeoff += e.qty; break;
      case 'sale.create': {
        const sum = e.items.reduce((a, i) => a + i.qty * i.price, 0) - (e.discount ?? 0); const paid = Math.min(e.paid, sum);
        r.sales += sum; r.collected += paid; r.toDebt += sum - paid; r.sold += sumQty(e.items); day(k).sales += sum;
        r.byMethod[e.method] = (r.byMethod[e.method] ?? 0) + paid;
        for (const i of e.items) { bb(i.breadId).qty += i.qty; bb(i.breadId).sum += i.qty * i.price; r.cogs += i.qty * cost(i.breadId); }
        break;
      }
      case 'delivery.complete': {
        const sum = e.items.reduce((a, i) => a + i.qty * i.price, 0), ret = (e.returned ?? []).reduce((a, i) => a + i.qty * i.price, 0);
        r.sales += sum - ret; r.collected += e.paid; r.toDebt += Math.max(sum - ret - e.paid, 0); r.delivered += sumQty(e.items); r.returned += sumQty(e.returned ?? []);
        day(k).sales += sum - ret; r.byMethod[e.method] = (r.byMethod[e.method] ?? 0) + e.paid;
        const c = bc(e.by); c.delivered += sumQty(e.items); c.returned += sumQty(e.returned ?? []); c.collected += e.paid;
        const sh = (r.byShop[e.shopId] ??= { qty: 0, sum: 0, paid: 0 }); sh.qty += sumQty(e.items); sh.sum += sum - ret; sh.paid += e.paid;
        for (const i of e.items) { bb(i.breadId).qty += i.qty; bb(i.breadId).sum += i.qty * i.price; r.cogs += i.qty * cost(i.breadId); }
        break;
      }
      case 'debt.pay':
        if (e.target === 'supplier') { r.expenses += e.amount; day(k).expenses += e.amount; r.byExpense['Yetkazib beruvchi'] = (r.byExpense['Yetkazib beruvchi'] ?? 0) + e.amount; }
        else { r.collected += e.amount; if (e.target === 'shop') (r.byShop[e.key] ??= { qty: 0, sum: 0, paid: 0 }).paid += e.amount; if (e.by && s.courierStock[e.by] !== undefined) bc(e.by).collected += e.amount; }
        break;
      case 'cash.move':
        if (e.dir === 'out') { r.expenses += e.amount; day(k).expenses += e.amount; r.byExpense[e.category] = (r.byExpense[e.category] ?? 0) + e.amount; } else r.income += e.amount;
        break;
      case 'material.in': if (e.paid) { r.expenses += e.paid; day(k).expenses += e.paid; r.byExpense['Xom ashyo'] = (r.byExpense['Xom ashyo'] ?? 0) + e.paid; } break;
      case 'salary.pay': r.expenses += e.amount; day(k).expenses += e.amount; r.byExpense['Ish haqi'] = (r.byExpense['Ish haqi'] ?? 0) + e.amount; break;
    }
  }
  return r;
}
export type Report = ReturnType<typeof periodReport>;
