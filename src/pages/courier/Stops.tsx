import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Stat, Empty } from '../../ui/kit.tsx';
import { openOrders, sumQty, lines } from '../../lib/sel.ts';
import { som, time } from '../../lib/format.ts';
import { dayKey } from '../../../shared/types.ts';

export default function Stops() {
  const e = useEngine(); const s = e.state; const me = e.me!;
  const today = dayKey(Date.now());
  const done = e.history().filter(x => x.type === 'delivery.complete' && x.by === me.id && dayKey(x.ts) === today && !s.reversed[x.id]) as Extract<ReturnType<typeof e.history>[number], { type: 'delivery.complete' }>[];
  const pays = e.history().filter(x => x.type === 'debt.pay' && x.by === me.id && dayKey(x.ts) === today && !s.reversed[x.id]);
  const delivered = done.reduce((a, x) => a + sumQty(x.items), 0);
  const returned = done.reduce((a, x) => a + sumQty(x.returned ?? []), 0);
  const collected = done.reduce((a, x) => a + x.paid, 0) + pays.reduce((a, x) => a + (x as any).amount, 0);
  const waiting = openOrders(s).filter(o => o.courierId === me.id);
  return (
    <Page title="Bugun" sub="Bugungi yetkazishlar va yig‘ilgan pul">
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Yetkazildi" value={som(delivered)} unit="dona" tone="brand" />
        <Stat label="Qaytdi" value={som(returned)} unit="dona" tone={returned ? 'warn' : undefined} />
        <Stat label="Yig‘ilgan pul" value={som(collected)} unit="so‘m" tone="ok" />
        <Stat label="Kutilayotganlar" value={waiting.length} hint={waiting.length ? `${waiting.reduce((a, o) => a + sumQty(o.items), 0)} dona` : 'Hammasi yetkazildi'} />
      </div>
      <Card title="Bugungi yetkazishlar">
        {done.length ? <div className="divide-y divide-base-300/60">{done.slice().reverse().map(x => (
          <div key={x.id} className="flex items-center gap-3 py-2.5"><span className="text-xs num opacity-50 w-12">{time(x.ts)}</span><div className="grow min-w-0"><div className="font-bold truncate">{s.shops[x.shopId]?.name}</div><div className="text-xs opacity-60 truncate">{lines(s, x.items)}</div></div><span className="num font-bold text-success">{som(x.paid)}</span></div>
        ))}</div> : <Empty title="Hali yo‘q" />}
      </Card>
    </Page>
  );
}
