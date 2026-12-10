import { lazy, Suspense, type ComponentType } from 'react';
import { useEngine } from './lib/engine.ts';
import { useRoute } from './ui/store.ts';
import { Layout, type NavItem } from './ui/Layout.tsx';
import { ConfirmHost } from './ui/kit.tsx';
import Login from './pages/Login.tsx';
import Blocked from './pages/Blocked.tsx';
import { CourierTracker } from './pages/courier/Route.tsx';
import type { Role } from '../shared/types.ts';
import {
  LayoutDashboard, Truck, ShoppingCart, Warehouse, ClipboardList, Store, Wallet, BarChart3, Users, ScrollText, MessageCircle, Settings,
  UserRound, Wheat, Navigation, PackagePlus, ListChecks, ShoppingBag, Package, Receipt, Building2, Server, Rocket, ShieldCheck,
} from 'lucide-react';

const LOAD = {
  dash: () => import('./pages/admin/Dashboard.tsx'),
  orders: () => import('./pages/admin/Orders.tsx'),
  pos: () => import('./pages/worker/Pos.tsx'),
  stock: () => import('./pages/admin/Stock.tsx'),
  plan: () => import('./pages/admin/Plan.tsx'),
  shops: () => import('./pages/admin/Shops.tsx'),
  finance: () => import('./pages/admin/Finance.tsx'),
  reports: () => import('./pages/admin/Reports.tsx'),
  staff: () => import('./pages/admin/Staff.tsx'),
  journal: () => import('./pages/common/Journal.tsx'),
  chat: () => import('./pages/common/Chat.tsx'),
  settings: () => import('./pages/admin/Settings.tsx'),
  profile: () => import('./pages/common/Profile.tsx'),
  bake: () => import('./pages/worker/Bake.tsx'),
  load: () => import('./pages/worker/Load.tsx'),
  cash: () => import('./pages/worker/Cash.tsx'),
  route: () => import('./pages/courier/Route.tsx'),
  stops: () => import('./pages/courier/Stops.tsx'),
  order: () => import('./pages/market/Order.tsx'),
  myorders: () => import('./pages/market/MyOrders.tsx'),
  account: () => import('./pages/market/Account.tsx'),
  tenants: () => import('./pages/root/Tenants.tsx'),
  server: () => import('./pages/root/ServerPage.tsx'),
  releases: () => import('./pages/root/Releases.tsx'),
  audit: () => import('./pages/root/Audit.tsx'),
};
const P = Object.fromEntries(Object.entries(LOAD).map(([k, f]) => [k, lazy(f)])) as unknown as { [K in keyof typeof LOAD]: ComponentType };
// oflayn ishlashi uchun barcha sahifalarni fonda oldindan yuklab qo'yamiz
setTimeout(() => Object.values(LOAD).forEach(f => f().catch(() => {})), 2500);
type K = keyof typeof P;

const I = (k: K, l: string, i: NavItem['i']): NavItem => ({ k, l, i });
const NAV: Record<Role, { items: NavItem[]; bottom: K[] }> = {
  admin: {
    items: [I('dash', 'Bosh sahifa', LayoutDashboard), I('orders', 'Buyurtmalar', Truck), I('pos', 'Kassa', ShoppingCart), I('stock', 'Ombor', Warehouse), I('plan', 'Pishirish rejasi', ClipboardList), I('shops', 'Do‘konlar', Store),
      I('finance', 'Moliya', Wallet), I('reports', 'Hisobotlar', BarChart3), I('staff', 'Xodimlar', Users), I('journal', 'Jurnal', ScrollText), I('chat', 'Chat', MessageCircle), I('settings', 'Sozlamalar', Settings), I('profile', 'Profil', UserRound)],
    bottom: ['dash', 'orders', 'pos', 'chat'],
  },
  worker: {
    items: [I('pos', 'Kassa', ShoppingCart), I('bake', 'Pishirish', Wheat), I('load', 'Dastavchikka', Truck), I('orders', 'Buyurtmalar', ClipboardList), I('cash', 'Pul', Wallet), I('chat', 'Chat', MessageCircle), I('journal', 'Tarixim', ScrollText), I('profile', 'Profil', UserRound)],
    bottom: ['pos', 'bake', 'load', 'chat'],
  },
  courier: {
    items: [I('route', 'Yo‘l', Navigation), I('load', 'Non olish', PackagePlus), I('stops', 'Bugun', ListChecks), I('cash', 'Pul', Wallet), I('chat', 'Chat', MessageCircle), I('journal', 'Tarixim', ScrollText), I('profile', 'Profil', UserRound)],
    bottom: ['route', 'load', 'stops', 'chat'],
  },
  market: {
    items: [I('order', 'Buyurtma', ShoppingBag), I('myorders', 'Buyurtmalarim', Package), I('account', 'Hisob-kitob', Receipt), I('chat', 'Chat', MessageCircle), I('profile', 'Profil', UserRound)],
    bottom: ['order', 'myorders', 'account', 'chat'],
  },
  root: {
    items: [I('tenants', 'Novvoyxonalar', Building2), I('server', 'Server', Server), I('releases', 'Yangilanishlar', Rocket), I('audit', 'Audit', ShieldCheck), I('chat', 'Yordam chat', MessageCircle), I('profile', 'Profil', UserRound)],
    bottom: ['tenants', 'server', 'chat'],
  },
};

export default function App() {
  const e = useEngine();
  const [page] = useRoute();
  if (!e.ready) return <Splash />;
  if (!e.session) return <><Login /><ConfirmHost /></>;
  if (e.blocked) return <Blocked reason={e.blocked} />;
  const nav = NAV[e.session.user.role];
  const key = (nav.items.some(i => i.k === page) ? page : nav.items[0].k) as K;
  const Comp = P[key];
  return (
    <Layout items={nav.items} bottom={nav.bottom} active={key}>
      <Suspense fallback={<div className="p-10 grid place-items-center"><span className="loading loading-spinner text-primary" /></div>}>
        <Comp key={key} />
      </Suspense>
      <ConfirmHost />
      {e.session.user.role === 'courier' && !e.session.impersonated && <CourierTracker />}
    </Layout>
  );
}

function Splash() {
  return <div className="h-full grid place-items-center"><img src="/icon.svg" className="size-20 rounded-3xl animate-pulse" alt="" /></div>;
}
