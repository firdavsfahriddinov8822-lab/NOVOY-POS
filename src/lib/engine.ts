// NOVOY dvigateli: telefonda saqlash (IndexedDB), oflayn navbat, WebSocket sinxron, chat, GPS, RPC.
import { useSyncExternalStore } from 'react';
import type { BizEvent, BizState, ChatMsg, EventBody, PublicUser, BillingInfo, AppRelease } from '../../shared/types.ts';
import { reduce, apply, validate, authorize, cloneState, emptyState, BizError } from '../../shared/reducer.ts';
import { cleanEvent, orderLimit } from '../../shared/guard.ts';
import { idbGet, idbSet } from './idb.ts';
import { discover, markBad, modes, IS_NATIVE, type DiscoverInfo } from './discover.ts';
import { uid } from './format.ts';

export const APP_VERSION: string = __APP_VERSION__;

export interface Session { token: string; user: PublicUser; tenant: { id: string; name: string; tariff: string } | null; billing: BillingInfo | null; impersonated?: boolean }
export type Conn = 'searching' | 'connecting' | 'online' | 'offline' | 'noserver' | 'ready';
export interface Contact extends PublicUser { online?: boolean; canChat?: boolean; app?: string }
export interface Toast { id: number; text: string; kind: 'ok' | 'err' | 'info' }
export interface Loc { lat: number; lng: number; acc?: number; speed?: number; ts: number }

type Listener = () => void;
const UNDOABLE = new Set<string>(['bake.add', 'stock.out', 'material.in', 'courier.load', 'courier.unload', 'move.offer', 'move.answer', 'delivery.complete', 'sale.create', 'cash.move', 'debt.pay', 'cash.handover']);

class Engine {
  base = '';
  via: DiscoverInfo['via'] | '' = '';
  conn: Conn = 'searching';
  session: Session | null = null;
  ready = false;
  // biznes
  baseState: BizState = emptyState();
  baseSeq = 0;
  events: BizEvent[] = [];
  archive: BizEvent[] = []; // serverdan o'chgan eski tarix (faqat shu telefonda)
  pending: BizEvent[] = [];
  /** server qabul qilmagan yozuvlar — foydalanuvchi ko'rmaguncha turadi */
  rejected: { e: BizEvent; error: string; at: number }[] = [];
  /** ochilishi kerak bo'lgan "non oldingizmi" oynasi */
  openMove: string | null = null;
  gpsError: string | null = null;
  gpsRetry?: () => void;
  undo: { id: string; until: number } | null = null;
  confirmed: BizState = emptyState();
  state: BizState = emptyState();
  // boshqalar
  chat = new Map<string, ChatMsg>();
  chatPending: ChatMsg[] = [];
  chatSeq = 0;
  users: Contact[] = [];
  online = new Set<string>();
  locs = new Map<string, Loc>();
  avail: Record<string, number> = {};
  release: AppRelease | null = null;
  blocked: string | null = null;
  toasts: Toast[] = [];
  lastSync = 0;
  myLoc: Loc | null = null;
  ver = 0;
  mode: 'ws' | 'poll' = 'ws';
  private outbox: any[] = [];
  private pollT: ReturnType<typeof setTimeout> | null = null;
  private polling = false;
  private pollOn = false;
  private locSince = 0;
  private relAt = 0;
  private usersVer = 0;
  private quietSince = Date.now();
  private vers: any = null;
  private lastAlive = 0;
  private lastFull = 0;
  fastPoll = () => false;

  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private retry = 0;
  private lastMsg = Date.now();
  private fails = 0;
  private saveT: ReturnType<typeof setTimeout> | null = null;
  private rpcWait = new Map<string, (r: { result?: any; error?: string }) => void>();
  callHandler: ((from: string, data: any) => void) | null = null;

  subscribe = (l: Listener) => { this.listeners.add(l); return () => this.listeners.delete(l); };
  getVer = () => this.ver;
  changed() { this.ver++; for (const l of this.listeners) l(); }

  toast(text: string, kind: Toast['kind'] = 'ok') {
    const t = { id: Date.now() + Math.random(), text, kind };
    this.toasts = [...this.toasts, t].slice(-3); this.changed();
    setTimeout(() => { this.toasts = this.toasts.filter(x => x.id !== t.id); this.changed(); }, kind === 'err' ? 4500 : 2600);
  }

  get me() { return this.session?.user ?? null; }
  private key(k: string) { return `${this.me?.id ?? 'x'}:${k}`; }

  // ---------------- ishga tushirish ----------------
  async boot() {
    const raw = localStorage.getItem('novoy.session');
    if (raw) { try { this.session = JSON.parse(raw); await this.loadLocal(); } catch { this.session = null; } }
    this.ready = true; this.changed();
    this.findServer();
    window.addEventListener('online', () => { if (this.conn !== 'online') this.reconnectSoon(200); });
    window.addEventListener('offline', () => { this.ws?.close(); this.conn = 'offline'; this.changed(); });
    window.addEventListener('online', () => this.pollSoon(100));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.pollSoon(100); });
    setInterval(() => {
      if (this.ws?.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastMsg > 60_000) { this.ws.close(); return; } // jim qolgan ulanish
      this.ws.send('{"t":"ping"}');
    }, 20_000);
  }

  async findServer() {
    this.conn = 'searching'; this.changed();
    try {
      const d = await discover();
      this.base = d.base; this.via = d.via; this.fails = 0;
      this.mode = modes.get(d.base) ?? 'ws';
      if (this.session) this.connect(); else { this.conn = 'ready'; this.changed(); }
    } catch {
      this.conn = 'noserver'; this.changed();
      setTimeout(() => this.findServer(), Math.min(5000 * 2 ** this.retry++, 60_000));
    }
  }

  async api<T = any>(path: string, opt: { method?: string; body?: unknown; raw?: BodyInit } = {}): Promise<T> {
    if (!this.base) { await this.findServer(); if (!this.base) throw new Error('Server topilmadi. Internetni tekshiring.'); }
    let r: Response;
    try {
      r = await fetch(this.base + path, {
        method: opt.method ?? (opt.body || opt.raw ? 'POST' : 'GET'),
        headers: { ...(opt.raw ? { 'content-type': 'application/octet-stream' } : { 'content-type': 'application/json' }), ...(this.session ? { authorization: 'Bearer ' + this.session.token } : {}) },
        body: opt.raw ?? (opt.body ? JSON.stringify(opt.body) : undefined),
      });
    } catch { this.reconnectSoon(500); throw new Error('Serverga ulanib bo‘lmadi. Internetni tekshiring.'); }
    const ct = r.headers.get('content-type') ?? '';
    const j = ct.includes('json') ? await r.json() : await r.blob();
    if (r.status === 401 && this.session) { this.logout(true); }
    if (!r.ok) throw new Error((j as any)?.error ?? 'Xato ' + r.status);
    return j as T;
  }

  // ---------------- sessiya ----------------
  async login(phone: string, password: string) {
    const s = await this.api<Session>('/api/login', { body: { phone, password } });
    await this.setSession(s);
  }
  async setSession(s: Session) {
    this.session = s; this.blocked = null;
    localStorage.setItem('novoy.session', JSON.stringify(s));
    await this.loadLocal();
    this.changed();
    this.connect();
  }
  async refreshMe() {
    try { const r = await this.api<Session>('/api/me'); if (this.session) { this.session = { ...this.session, user: r.user }; localStorage.setItem('novoy.session', JSON.stringify(this.session)); this.changed(); } } catch { /* oflayn */ }
  }
  async logout(expired = false) {
    if (!expired) this.api('/api/logout', { method: 'POST' }).catch(() => {});
    const root = localStorage.getItem('novoy.rootSession');
    this.ws?.close(); this.ws = null; this.stopPoll(); this.outbox = [];
    this.session = null; localStorage.removeItem('novoy.session');
    this.resetMem();
    if (root && this.session === null && !expired) { localStorage.removeItem('novoy.rootSession'); await this.setSession(JSON.parse(root)); this.toast('Mega root rejimiga qaytdingiz', 'info'); return; }
    if (expired) this.toast('Sessiya tugadi. Qayta kiring.', 'err');
    this.changed();
  }
  async impersonate(userId: string) {
    const s = await this.api<Session>('/api/root/impersonate/' + userId, { method: 'POST' });
    localStorage.setItem('novoy.rootSession', JSON.stringify(this.session));
    this.ws?.close(); this.ws = null; this.stopPoll(); this.resetMem();
    await this.setSession(s);
  }
  private resetMem() {
    this.baseState = emptyState(); this.baseSeq = 0; this.events = []; this.archive = []; this.pending = []; this.rejected = []; this.undo = null; this.confirmed = emptyState(); this.state = emptyState();
    this.chat.clear(); this.chatPending = []; this.chatSeq = 0; this.locSince = 0; this.relAt = 0; this.usersVer = 0; this.vers = null; this.lastFull = 0; this.users = []; this.online.clear(); this.locs.clear(); this.avail = {};
  }

  // ---------------- lokal saqlash ----------------
  private async loadLocal() {
    this.resetMem();
    const [base, events, pending, chat, users, archive, rejected] = await Promise.all([
      idbGet<{ s: BizState; seq: number }>(this.key('base')), idbGet<BizEvent[]>(this.key('events')), idbGet<BizEvent[]>(this.key('pending')),
      idbGet<{ msgs: ChatMsg[]; pending: ChatMsg[]; seq: number }>(this.key('chat')), idbGet<Contact[]>(this.key('users')), idbGet<BizEvent[]>(this.key('archive')), idbGet<typeof this.rejected>(this.key('rejected')),
    ]);
    this.archive = archive ?? []; this.rejected = rejected ?? [];
    if (base) { this.baseState = base.s; this.baseSeq = base.seq; }
    this.events = events ?? []; this.pending = pending ?? [];
    if (chat) { for (const m of chat.msgs) this.chat.set(m.id, m); this.chatPending = chat.pending ?? []; this.chatSeq = chat.seq; }
    this.users = users ?? [];
    this.recompute();
  }
  private saveSoon() {
    if (this.saveT) clearTimeout(this.saveT);
    this.saveT = setTimeout(() => this.saveNow(), 300);
  }
  async saveNow() {
    if (!this.me) return;
    try {
      await Promise.all([
        idbSet(this.key('base'), { s: this.baseState, seq: this.baseSeq }),
        idbSet(this.key('events'), this.events),
        idbSet(this.key('pending'), this.pending),
        idbSet(this.key('chat'), { msgs: [...this.chat.values()], pending: this.chatPending, seq: this.chatSeq }),
        idbSet(this.key('users'), this.users),
        idbSet(this.key('archive'), this.archive),
        idbSet(this.key('rejected'), this.rejected),
      ]);
    } catch (e) { this.toast('Lokal saqlashda xato: ' + (e as Error).message, 'err'); }
  }

  private recompute() {
    this.confirmed = reduce(this.events, this.baseState);
    this.confirmed.lastSeq = Math.max(this.confirmed.lastSeq, this.baseSeq);
    this.refreshView();
  }
  private refreshView() {
    this.state = this.pending.length ? reduce(this.pending, this.confirmed) : this.confirmed;
    if (this.pending.some(p => p.type === 'reverse')) this.state = reduce([...this.events, ...this.pending], this.baseState);
  }
  get lastSeq() { return Math.max(this.events.at(-1)?.seq ?? 0, this.baseSeq); }

  // ---------------- biznes yozuvi ----------------
  /** Yangi yozuv: telefonda darhol qo'llanadi, internet bo'lsa serverga ketadi. */
  emit(body: EventBody, silent = false): BizEvent | null {
    const me = this.me; if (!me) return null;
    let e = { ...body, id: uid(), ts: Date.now(), by: me.id } as BizEvent;
    try {
      e = cleanEvent(e);
      const err = authorize({ id: me.id, role: me.role, shopId: me.shopId, shopIds: me.shopIds }, e, this.state);
      if (err) throw new BizError(err);
      if (me.role === 'market' && e.type === 'order.create') {
        // Do'kon sex qoldig'ini ko'rmaydi — server yuborgan "bo'sh" miqdor bilan tekshiriladi, yakuniy tekshiruv serverda
        if (!e.items.length || e.items.some(i => !(i.qty > 0))) throw new BizError('Non sonini kiriting');
        const lim = orderLimit(e, this.state); if (lim) throw new BizError(lim);
        if (!e.forDate) for (const i of e.items) { const av = this.avail[i.breadId]; if (av !== undefined && av < i.qty) throw new BizError(`${this.state.breads[i.breadId]?.name ?? 'Non'}: faqat ${av} ta qoldi`); }
      } else validate(this.state, e);
    } catch (x) { this.toast((x as Error).message, 'err'); return null; }
    this.pending.push(e);
    if (me.role !== 'market' && UNDOABLE.has(e.type)) { const u = { id: e.id, until: Date.now() + 10_000 }; this.undo = u; setTimeout(() => { if (this.undo === u) { this.undo = null; this.changed(); } }, 10_000); }
    this.refreshView(); this.saveSoon(); this.changed();
    this.send({ t: 'event', e });
    if (!silent && this.conn !== 'online') this.toast('Saqlandi — internet kelganda yuboriladi', 'info');
    return e;
  }

  undoLast() { const u = this.undo; if (!u) return; this.undo = null; if (this.emit({ type: 'reverse', eventId: u.id, reason: 'Xato yozilgan' }, true)) this.toast('Yozuv bekor qilindi', 'info'); this.changed(); }
  /** O'tmagan yozuvni yangidan yuborish yoki ro'yxatdan olish */
  resolveRejected(id: string, retry: boolean) {
    const r = this.rejected.find(x => x.e.id === id); if (!r) return;
    if (retry) { const { id: _i, ts: _t, by: _b, seq: _s, late: _l, ...body } = r.e as any; if (!this.emit(body)) return; }
    this.rejected = this.rejected.filter(x => x !== r); this.saveSoon(); this.changed();
  }

  private onEvents(list: BizEvent[]) {
    let needFull = false; let changed = false;
    const known = new Set(this.events.map(e => e.id));
    for (const e of list) {
      this.pending = this.pending.filter(p => p.id !== e.id);
      if (known.has(e.id)) continue;
      known.add(e.id); changed = true;
      // tartib bo'yicha joylash
      if (this.events.length && (this.events.at(-1)!.seq ?? 0) > (e.seq ?? 0)) { this.events.push(e); this.events.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)); needFull = true; }
      else { this.events.push(e); if (e.type === 'reverse') needFull = true; else if (!needFull) { apply(this.confirmed, e); } }
      if (e.by !== this.me?.id) this.notifyEvent(e);
    }
    if (needFull) this.recompute(); else this.refreshView();
    if (changed || list.length) { this.lastSync = Date.now(); this.saveSoon(); this.changed(); }
  }
  private notifyEvent(e: BizEvent) {
    const me = this.me; if (!me) return;
    if (e.type === 'order.create' && (me.role === 'admin' || me.role === 'courier')) this.toast(`Yangi buyurtma: ${this.state.shops[e.shopId]?.name ?? 'do‘kon'}`, 'info');
    if (e.type === 'delivery.complete' && me.role === 'market') this.toast('Non yetkazib berildi ✓');
    if (e.type === 'order.assign' && me.role === 'courier' && e.courierId === me.id) this.toast('Sizga buyurtma biriktirildi', 'info');
  }

  // ---------------- chat ----------------
  sendChat(m: Omit<ChatMsg, 'id' | 'from' | 'ts'>) {
    const me = this.me; if (!me) return;
    const msg: ChatMsg = { ...m, id: uid(), from: me.id, ts: Date.now() };
    this.chatPending.push(msg); this.chat.set(msg.id, msg);
    this.saveSoon(); this.changed();
    this.send({ t: 'chat', m: msg });
  }
  private onChat(msgs: ChatMsg[]) {
    for (const m of msgs) {
      const isNew = !this.chat.has(m.id);
      this.chat.set(m.id, m);
      this.chatPending = this.chatPending.filter(p => p.id !== m.id);
      if (m.seq && m.seq > this.chatSeq && this.me?.role !== 'root') this.chatSeq = m.seq;
      if (isNew && m.from !== this.me?.id && Date.now() - m.ts < 60_000 && !location.hash.includes(encodeURIComponent(m.chat))) this.toast(`💬 ${this.nameOf(m.from)}: ${m.text ?? (m.image ? 'Rasm' : 'Ovozli xabar')}`, 'info');
    }
    this.saveSoon(); this.changed();
  }
  chatList(chat: string) { return [...this.chat.values()].filter(m => m.chat === chat).sort((a, b) => a.ts - b.ts); }
  unread(chat: string) {
    const last = Number(localStorage.getItem('novoy.read.' + chat) ?? 0);
    let n = 0; for (const m of this.chat.values()) if (m.chat === chat && m.ts > last && m.from !== this.me?.id) n++;
    return n;
  }
  markRead(chat: string) { localStorage.setItem('novoy.read.' + chat, String(Date.now())); this.changed(); }
  totalUnread() { const ids = new Set([...this.chat.values()].map(m => m.chat)); let n = 0; for (const c of ids) n += this.unread(c); return n; }

  // ---------------- odamlar ----------------
  nameOf(id?: string) {
    if (!id) return '—';
    if (id === this.me?.id) return this.me.name;
    return this.users.find(u => u.id === id)?.name ?? 'Foydalanuvchi';
  }
  user(id?: string) { return id === this.me?.id ? (this.me as Contact) : this.users.find(u => u.id === id); }
  async loadUsers() {
    try { this.users = await this.api<Contact[]>('/api/users'); this.saveSoon(); this.changed(); } catch { /* oflayn */ }
  }
  couriers() { return this.users.filter(u => u.role === 'courier' && u.active); }

  // ---------------- tarmoq ----------------
  private send(m: any) {
    if (this.mode === 'poll') {
      if (m.t === 'loc') { this.outbox = this.outbox.filter(x => x.t !== 'loc'); this.outbox.push(m); }
      else if (m.t === 'rpc' || m.t === 'rpcResult' || m.t === 'call') { this.outbox.push(m); this.pollSoon(50); }
      else if (m.t === 'event' || m.t === 'chat') this.pollSoon(150);
      return;
    }
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  // ---------------- bulut rejimi: so'rab turish (Vercel) ----------------
  private pollSoon(ms: number) {
    if (!this.pollOn) return;
    if (this.pollT) clearTimeout(this.pollT);
    this.pollT = setTimeout(() => this.pollOnce(), ms);
  }
  private stopPoll() { this.pollOn = false; if (this.pollT) clearTimeout(this.pollT); this.pollT = null; }
  private nextDelay() {
    if (this.fastPoll() || this.rpcWait.size || this.outbox.length) return 1000;
    if (document.hidden) return this.me?.role === 'courier' ? 20_000 : 60_000;
    const quiet = Date.now() - this.quietSince;
    return quiet < 60_000 ? 3000 : quiet < 300_000 ? 6000 : 12_000;
  }
  private async pollOnce() {
    if (!this.pollOn || !this.session) return;
    if (this.polling) { this.pollSoon(300); return; }
    this.polling = true;
    const signals = this.outbox.splice(0);
    try {
      const r = await fetch(this.base + '/api/sync', {
        method: 'POST', cache: 'no-store',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + this.session.token },
        body: JSON.stringify({ app: APP_VERSION, since: this.lastSeq, chatSince: this.chatSeq, locSince: this.locSince, relAt: this.relAt, usersVer: this.usersVer, events: this.pending.slice(0, 100), chats: this.chatPending.slice(0, 20), signals,
          vers: this.vers, alive: Date.now() - this.lastAlive > 20_000, full: Date.now() - this.lastFull > 300_000 }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (Date.now() - this.lastAlive > 20_000) this.lastAlive = Date.now();
      if (j.vers) this.vers = j.vers;
      if (!j.quiet) this.lastFull = Date.now();
      const first = this.conn !== 'online';
      this.conn = 'online'; this.retry = 0; this.fails = 0; this.lastMsg = Date.now();
      if (this.session && j.user) { this.session = { ...this.session, user: j.user, tenant: j.tenant, impersonated: j.impersonated }; localStorage.setItem('novoy.session', JSON.stringify(this.session)); }
      let news = false;
      for (const m of j.msgs as any[]) {
        if (m.t === 'chatCursor') { if (m.seq > this.chatSeq) this.chatSeq = m.seq; continue; }
        if (m.t === 'chat' && m.tsCursor) { for (const c of m.msgs) if (c.ts > this.chatSeq) this.chatSeq = c.ts; }
        if (m.t === 'loc' && m.ts > this.locSince) this.locSince = m.ts;
        if (m.t === 'release') this.relAt = m.release?.at ?? 0;
        if (m.t === 'users') { this.usersVer = m.usersVer; this.loadUsers(); continue; }
        if (m.t === 'events' && m.events.length || m.t === 'chat' && m.msgs.length || m.t === 'snapshot' || m.t === 'call' || m.t === 'rpc') news = true;
        this.onMessage(m);
        if (m.t === 'auth' || m.t === 'blocked') { this.stopPoll(); return; }
      }
      if (news) this.quietSince = Date.now();
      if (first) this.changed();
    } catch (err) {
      if (!(err instanceof TypeError) && !(err as Error)?.message?.startsWith?.('HTTP') && (err as Error)?.name !== 'TimeoutError') console.error('sync', err);
      // internet yo'q — yozuvlar telefonda kutadi, keyin o'zi yuboriladi
      this.outbox.unshift(...signals.filter(x => x.t !== 'loc' && x.t !== 'call'));
      if (this.conn === 'online') { this.conn = 'offline'; this.changed(); }
      this.fails++;
      if (this.fails >= 4) { this.fails = 0; this.polling = false; this.stopPoll(); markBad(this.base); this.findServer(); return; }
    } finally { this.polling = false; }
    this.pollSoon(this.conn === 'online' ? this.nextDelay() : Math.min(3000 * 2 ** Math.min(this.retry++, 3), 20_000));
  }
  private reconnectT: ReturnType<typeof setTimeout> | null = null;
  reconnectSoon(ms = 1000) {
    if (this.reconnectT) clearTimeout(this.reconnectT);
    this.reconnectT = setTimeout(() => { if (this.fails >= 2) { this.fails = 0; if (this.base && this.via !== 'origin') markBad(this.base); this.findServer(); } else this.connect(); }, ms);
  }
  connect() {
    if (!this.session || this.blocked) return;
    if (!this.base) { this.findServer(); return; }
    if (this.mode === 'poll') {
      try { this.ws?.close(); } catch { /* */ }
      this.ws = null;
      if (this.conn !== 'online') { this.conn = 'connecting'; this.changed(); }
      this.pollOn = true; this.pollSoon(0);
      return;
    }
    try { this.ws?.close(); } catch { /* */ }
    this.conn = 'connecting'; this.changed();
    const ws = new WebSocket(this.base.replace(/^http/, 'ws') + '/ws?token=' + encodeURIComponent(this.session.token));
    this.ws = ws;
    let opened = false;
    ws.onopen = () => { opened = true; };
    ws.onmessage = ev => { this.lastMsg = Date.now(); this.onMessage(JSON.parse(ev.data)); };
    ws.onclose = ev => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (ev.code === 4000 || ev.code === 4001) return;
      this.conn = 'offline'; this.changed();
      if (!opened) this.fails++;
      this.reconnectSoon(Math.min(1500 * 2 ** Math.min(this.retry++, 5), 30_000));
    };
  }
  private onMessage(m: any) {
    switch (m.t) {
      case 'hello': {
        this.conn = 'online'; this.retry = 0; this.fails = 0;
        if (this.session) {
          this.session = { ...this.session, user: m.user, tenant: m.tenant, billing: m.billing, impersonated: m.impersonated };
          localStorage.setItem('novoy.session', JSON.stringify(this.session));
        }
        this.online = new Set(m.online ?? []); this.release = m.release;
        this.send({ t: 'sync', app: APP_VERSION, since: this.lastSeq, chatSince: this.chatSeq });
        for (const e of this.pending) this.send({ t: 'event', e });
        for (const c of this.chatPending) this.send({ t: 'chat', m: c });
        this.loadUsers();
        this.changed();
        break;
      }
      case 'events': this.onEvents(m.events); break;
      case 'snapshot': {
        this.baseState = m.base; this.baseSeq = m.baseSeq;
        const pendingIds = new Set(this.pending.map(p => p.id));
        const keep = new Set((m.events as BizEvent[]).map(e => e.id));
        const known = new Set(this.archive.map(e => e.id));
        for (const e of this.events) if (!keep.has(e.id) && !known.has(e.id) && (e.seq ?? 0) <= m.baseSeq) this.archive.push(e);
        this.events = m.events;
        this.pending = this.pending.filter(p => !this.events.some(e => e.id === p.id) && pendingIds.has(p.id));
        this.recompute(); this.lastSync = Date.now(); this.saveSoon(); this.changed();
        break;
      }
      case 'reject':
        for (const p of this.pending) if (p.id === m.id) this.rejected = [...this.rejected, { e: p, error: m.error, at: Date.now() }].slice(-50);
        this.pending = this.pending.filter(p => p.id !== m.id);
        this.refreshView(); this.saveSoon(); this.changed();
        this.toast('Rad etildi: ' + m.error, 'err');
        break;
      case 'chat': this.onChat(m.msgs); break;
      case 'chatReject': this.chatPending = this.chatPending.filter(p => p.id !== m.id); this.chat.delete(m.id); this.toast(m.error, 'err'); break;
      case 'presence': this.online = new Set(m.online); this.changed(); break;
      case 'loc': this.locs.set(m.userId, { lat: m.lat, lng: m.lng, acc: m.acc, speed: m.speed, ts: m.ts }); this.changed(); break;
      case 'avail': this.avail = m.avail; this.changed(); break;
      case 'users': this.loadUsers(); break;
      case 'billing': if (this.session) { this.session.billing = m.billing; this.changed(); } break;
      case 'release': this.release = m.release; this.changed(); break;
      case 'blocked': this.blocked = m.reason; this.conn = 'offline'; this.changed(); break;
      case 'auth': this.logout(true); break;
      case 'rpc': this.answerRpc(m); break;
      case 'rpcResult': { const f = this.rpcWait.get(m.id); if (f) { this.rpcWait.delete(m.id); f(m); } break; }
      case 'call': this.callHandler?.(m.from, m.data); break;
    }
  }
  callSend(to: string, data: unknown) { this.send({ t: 'call', to, data }); }

  // ---------------- fon so'rovi (qurilma holati) ----------------
  rpc(to: string, method: string, params?: unknown): Promise<any> {
    const id = uid();
    return new Promise((ok, bad) => {
      if (this.conn !== 'online') return bad(new Error('Internet yo‘q'));
      const t = setTimeout(() => { if (this.rpcWait.delete(id)) bad(new Error('Javob yo‘q')); }, 20_000);
      this.rpcWait.set(id, r => { clearTimeout(t); r.error ? bad(new Error(r.error)) : ok(r.result); });
      this.send({ t: 'rpc', id, to, method, params });
    });
  }
  private async answerRpc(m: { id: string; method: string }) {
    let result: unknown, error: string | undefined;
    if (m.method === 'device.status') {
      let battery: number | undefined, charging: boolean | undefined;
      try { const b = await (navigator as any).getBattery?.(); if (b) { battery = Math.round(b.level * 100); charging = b.charging; } } catch { /* */ }
      result = { version: APP_VERSION, native: IS_NATIVE, queued: this.pending.length, lastSync: this.lastSync, events: this.events.length, gps: this.myLoc, battery, charging, ua: navigator.userAgent.slice(0, 120) };
    } else error = 'unknown method';
    this.send({ t: 'rpcResult', id: m.id, result, error });
  }

  // ---------------- GPS ----------------
  sendLoc(p: Loc) {
    this.myLoc = p;
    this.send({ t: 'loc', lat: p.lat, lng: p.lng, acc: p.acc, speed: p.speed });
  }

  // ---------------- zaxira uchun ----------------
  /** To'liq tarix: arxiv + tasdiqlangan + navbatdagi */
  history() { return [...this.archive, ...this.events, ...this.pending]; }
  restoreArchive(list: BizEvent[]) {
    const have = new Set(this.history().map(e => e.id));
    const add = list.filter(e => !have.has(e.id) && (e.seq ?? 0) <= this.baseSeq);
    this.archive = [...this.archive, ...add].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    this.saveSoon(); this.changed();
    return add.length;
  }
  freshState() { return cloneState(this.state); }
}

export const engine = new Engine();
(window as any).novoy = engine;

export function useEngine() {
  useSyncExternalStore(engine.subscribe, engine.getVer);
  return engine;
}
