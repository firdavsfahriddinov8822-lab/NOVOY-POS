// NOVOY POS 3 — umumiy turlar (server + ilova)

export type Role = 'root' | 'admin' | 'worker' | 'courier' | 'market';
export type PayMethod = 'cash' | 'card' | 'click' | 'payme' | 'debt';
export const PAY_LABEL: Record<PayMethod, string> = { cash: 'Naqd', card: 'Karta', click: 'Click', payme: 'Payme', debt: 'Qarzga' };

export interface PublicUser {
  id: string; phone: string; name: string; role: Role; tenantId: string | null;
  active: boolean; avatar?: string; shopId?: string; shopIds?: string[]; createdAt: number; lastSeen?: number;
}

export type Tariff = 'start' | 'standart' | 'premium';
export const TARIFFS: Record<Tariff, { label: string; price: number; users: number }> = {
  start: { label: 'Start', price: 150_000, users: 5 },
  standart: { label: 'Standart', price: 300_000, users: 20 },
  premium: { label: 'Premium', price: 600_000, users: 1000 },
};

export interface Tenant {
  id: string; name: string; address: string; ownerId: string; tariff: Tariff;
  paidUntil: number; manualBlock: boolean; createdAt: number; note?: string; joinCode?: string;
  payments: { at: number; amount: number; months: number; until: number; note?: string }[];
}

export type BillingState = 'active' | 'warning' | 'grace' | 'blocked';
export interface BillingInfo { state: BillingState; paidUntil: number; daysLeft: number; graceEndsAt: number; reason?: 'unpaid' | 'manual' }

// ---------- Biznes hodisalari ----------
export interface Line { breadId: string; qty: number; price: number }
export interface QtyLine { breadId: string; qty: number }
export interface MatLine { materialId: string; qty: number }

export interface Settings {
  name: string; phone: string; address: string; lat?: number; lng?: number;
  allowNegative: boolean; vehicle: string; capacity: number; receiptFooter: string;
  /** non berishni ikki tomon tasdiqlaydi (hamma telefon yangilangach egasi yoqadi) */
  flow?: boolean;
}

export type EventBody =
  | { type: 'settings.set'; settings: Partial<Settings> }
  | { type: 'bread.upsert'; breadId: string; name: string; price: number; cost?: number; minStock?: number; color?: string; pieceRate?: number; recipe?: MatLine[]; archived?: boolean }
  | { type: 'material.upsert'; materialId: string; name: string; unit: string; minStock?: number; archived?: boolean }
  | { type: 'shop.upsert'; shopId: string; name: string; phone?: string; address?: string; lat?: number; lng?: number; prices?: Record<string, number>; courierId?: string; archived?: boolean }
  | { type: 'material.in'; materialId: string; qty: number; total: number; paid: number; method: PayMethod; supplier?: string }
  | { type: 'bake.add'; breadId: string; qty: number; materials?: MatLine[]; bakerId?: string }
  | { type: 'stock.out'; breadId?: string; materialId?: string; qty: number; reason: string }
  | { type: 'courier.load'; courierId: string; items: QtyLine[] }
  | { type: 'courier.unload'; courierId: string; items: QtyLine[] }
  | { type: 'shop.locate'; shopId: string; lat: number; lng: number }
  | { type: 'move.offer'; moveId: string; dir: 'load' | 'unload'; courierId: string; items: QtyLine[] }
  | { type: 'move.answer'; moveId: string; items: QtyLine[]; dup?: boolean }
  | { type: 'move.ack'; moveId: string; ok: boolean }
  | { type: 'order.create'; orderId: string; shopId: string; items: QtyLine[]; note?: string; forDate?: string }
  | { type: 'order.assign'; orderId: string; courierId: string }
  | { type: 'order.cancel'; orderId: string; reason?: string }
  | { type: 'delivery.complete'; shopId: string; orderId?: string; items: Line[]; returned?: Line[]; paid: number; method: PayMethod; note?: string; nogps?: boolean; /** 2 — non faqat mashinadan olinadi */ v?: number; /** qayerda yozildi */ at?: { lat: number; lng: number; acc?: number }; how?: 'auto' | 'manual' }
  | { type: 'sale.create'; items: Line[]; paid: number; method: PayMethod; customer?: string; discount?: number }
  | { type: 'cash.move'; dir: 'in' | 'out'; amount: number; category: string; method: PayMethod; note?: string }
  | { type: 'debt.pay'; target: 'shop' | 'customer' | 'supplier'; key: string; amount: number; method: PayMethod; note?: string }
  | { type: 'cash.handover'; from: string; amount: number }
  | { type: 'salary.pay'; userId: string; amount: number; note?: string }
  | { type: 'shift.close'; expected: number; counted: number; note?: string }
  | { type: 'reverse'; eventId: string; reason: string };

export type BizEvent = EventBody & { id: string; ts: number; by: string; seq?: number; /** faqat server qo'yadi: yozuv hisobga to'g'ri kelmagan yoki kechikkan */ late?: string };
export type EventType = EventBody['type'];

// ---------- Hisoblangan holat ----------
export interface Bread { id: string; name: string; price: number; cost?: number; minStock: number; color: string; pieceRate: number; recipe: MatLine[]; archived?: boolean }
export interface Material { id: string; name: string; unit: string; minStock: number; avgPrice: number; archived?: boolean }
export interface Shop { id: string; name: string; phone?: string; address?: string; lat?: number; lng?: number; prices: Record<string, number>; courierId?: string; archived?: boolean }

export type OrderStatus = 'new' | 'assigned' | 'delivered' | 'cancelled';
export interface Order {
  id: string; shopId: string; items: QtyLine[]; note?: string; forDate?: string; status: OrderStatus;
  courierId?: string; createdAt: number; by: string; deliveredAt?: number; total?: number; paid?: number;
}

export interface LedgerRow { id: string; ts: number; label: string; debit: number; credit: number; by: string }

/** Sex ↔ mashina non berish. wait — oluvchi tasdig'i kutilmoqda, done — o'tdi, dup — takror yozilgan */
export interface Move {
  id: string; ev: string; dir: 'load' | 'unload'; courierId: string; items: QtyLine[]; by: string; at: number;
  status: 'wait' | 'done' | 'dup'; got?: QtyLine[]; gotBy?: string; /** oluvchi o'zi yozgan bo'lsa beruvchining javobi */ self?: boolean; ok?: boolean;
}

export interface DayStat {
  sales: number; collected: number; toDebt: number; expenses: number; income: number;
  baked: number; sold: number; delivered: number; returned: number; cogs: number; writeoff: number;
}

export interface BizState {
  settings: Settings;
  breads: Record<string, Bread>;
  materials: Record<string, Material>;
  shops: Record<string, Shop>;
  stock: Record<string, number>;
  mstock: Record<string, number>;
  courierStock: Record<string, Record<string, number>>;
  orders: Record<string, Order>;
  shopDebt: Record<string, number>;
  customerDebt: Record<string, number>;
  supplierDebt: Record<string, number>;
  money: Record<Exclude<PayMethod, 'debt'>, number>;
  cashByUser: Record<string, number>;
  salaryEarned: Record<string, number>;
  salaryPaid: Record<string, number>;
  daily: Record<string, DayStat>;
  shopLedger: Record<string, LedgerRow[]>;
  reversed: Record<string, string>; // eventId -> reason
  /** eski narxlar: [narx, qachongacha amal qilgan] · kalit: breadId yoki shopId|breadId */
  moves: Record<string, Move>;
  priceLog: Record<string, [number, number][]>;
  lastSeq: number;
  count: number;
}

// ---------- Chat ----------
export interface ChatMsg { id: string; chat: string; from: string; ts: number; text?: string; image?: string; audio?: string; audioSec?: number; seq?: number }

export interface AppRelease { version: string; notes: string; at: number; force: boolean; bundleUrl?: string; apkUrl?: string }

export const TZ = 5 * 3600_000;
export const dayKey = (ts: number) => new Date(ts + TZ).toISOString().slice(0, 10);
export const EXPENSE_CATS = ['Xom ashyo', 'Ish haqi', 'Yoqilg‘i', 'Ijara', 'Kommunal', 'Ta’mirlash', 'Soliq', 'Qadoq', 'Boshqa'];
export const INCOME_CATS = ['Savdo', 'Investitsiya', 'Boshqa'];
export const BREAD_COLORS = ['#c47a1e', '#0f8a6a', '#2f6fde', '#b4469b', '#d23c34', '#7a5cff', '#138a5b', '#a1662f'];
