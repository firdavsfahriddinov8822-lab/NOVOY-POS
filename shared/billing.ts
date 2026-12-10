import type { BillingInfo, Tenant } from './types.ts';

export const DAY = 86_400_000;
export const WARN_DAYS = 3;
export const GRACE_DAYS = 2;

export function addMonths(ts: number, months: number): number {
  const d = new Date(ts);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime();
}

export function billing(t: Pick<Tenant, 'paidUntil' | 'manualBlock'>, now = Date.now()): BillingInfo {
  const graceEndsAt = t.paidUntil + GRACE_DAYS * DAY;
  const daysLeft = Math.ceil((t.paidUntil - now) / DAY);
  if (t.manualBlock) return { state: 'blocked', paidUntil: t.paidUntil, daysLeft, graceEndsAt, reason: 'manual' };
  if (now >= graceEndsAt) return { state: 'blocked', paidUntil: t.paidUntil, daysLeft, graceEndsAt, reason: 'unpaid' };
  if (now >= t.paidUntil) return { state: 'grace', paidUntil: t.paidUntil, daysLeft, graceEndsAt, reason: 'unpaid' };
  if (t.paidUntil - now <= WARN_DAYS * DAY) return { state: 'warning', paidUntil: t.paidUntil, daysLeft, graceEndsAt };
  return { state: 'active', paidUntil: t.paidUntil, daysLeft, graceEndsAt };
}

/** To'lov: keyingi muddat = to'lov sanasi + N oy (muddat hali o'tmagan bo'lsa — eski muddatdan). */
export function payExtend(t: Pick<Tenant, 'paidUntil'>, months: number, now = Date.now()): number {
  return addMonths(Math.max(now, t.paidUntil), months);
}
