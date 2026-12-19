import { useMemo, useState } from 'react';
import { useEngine } from '../../lib/engine.ts';
import { Page, Card, Stat, Seg, Bars, Empty } from '../../ui/kit.tsx';
import { periodReport, profitOf } from '../../lib/sel.ts';
import { som, todayKey, shiftDay, dayLabel } from '../../lib/format.ts';
import { downloadFile } from '../../lib/native.ts';
import { PAY_LABEL, type PayMethod } from '../../../shared/types.ts';
import { FileSpreadsheet, Printer } from 'lucide-react';

type P = 'today' | 'yesterday' | 'week' | 'month' | 'custom';
export default function Reports() {
  const e = useEngine(); const s = e.state;
  const [p, setP] = useState<P>('week');
  const [from, setFrom] = useState(shiftDay(todayKey(), -29));
  const [to, setTo] = useState(todayKey());
  const range: [string, string] = p === 'today' ? [todayKey(), todayKey()] : p === 'yesterday' ? [shiftDay(todayKey(), -1), shiftDay(todayKey(), -1)] : p === 'week' ? [shiftDay(todayKey(), -6), todayKey()] : p === 'month' ? [shiftDay(todayKey(), -29), todayKey()] : [from, to];
  const r = useMemo(() => periodReport(e.history(), s, range[0], range[1]), [e.ver, range[0], range[1]]);
  const days: string[] = []; for (let d = range[0]; d <= range[1] && days.length < 62; d = shiftDay(d, 1)) days.push(d);
  const profit = profitOf(r);

  const csv = () => {
    const rows: (string | number)[][] = [[`${s.settings.name} — hisobot ${range[0]} — ${range[1]}`], [], ['Ko‘rsatkich', 'Qiymat'],
      ['Savdo', r.sales], ['Kelgan pul', r.collected], ['Qarzga', r.toDebt], ['Xarajatlar', r.expenses], ['Tannarx', Math.round(r.cogs)], ['Sof foyda', Math.round(profit)], ['Pishgan non', r.baked], ['Kassada sotilgan', r.sold], ['Yetkazilgan', r.delivered], ['Qaytgan', r.returned], ['Chiqim (buzilgan)', r.writeoff], [],
      ['Non turi', 'Pishdi', 'Sotildi', 'Summa'], ...Object.entries(r.byBread).map(([k, v]) => [s.breads[k]?.name ?? k, v.baked, v.qty, v.sum]), [],
      ['Dastavchik', 'Berildi', 'Yetkazdi', 'Qaytdi', 'Yig‘di'], ...Object.entries(r.byCourier).map(([k, v]) => [e.nameOf(k), v.given, v.delivered, v.returned, v.collected]), [],
      ['Do‘kon', 'Non', 'Summa', 'To‘ladi', 'Joriy qarz'], ...Object.entries(r.byShop).map(([k, v]) => [s.shops[k]?.name ?? k, v.qty, v.sum, v.paid, s.shopDebt[k] ?? 0]), [],
      ['Xarajat turi', 'Summa'], ...Object.entries(r.byExpense), [], ['Kun', 'Savdo', 'Xarajat'], ...days.map(d => [d, r.byDay[d]?.sales ?? 0, r.byDay[d]?.expenses ?? 0])];
    const text = '﻿' + rows.map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    downloadFile(`novoy-hisobot-${range[0]}_${range[1]}.csv`, text, 'text/csv;charset=utf-8');
  };

  return (
    <Page title="Hisobotlar" sub={`${dayLabel(range[0])} — ${dayLabel(range[1])}`} wide actions={<>
      <button className="btn btn-sm" onClick={csv}><FileSpreadsheet size={16} />Excel</button>
      <button className="btn btn-sm" onClick={() => window.print()}><Printer size={16} />PDF</button></>}>
      <Seg value={p} onChange={setP} items={[['today', 'Bugun'], ['yesterday', 'Kecha'], ['week', '7 kun'], ['month', '30 kun'], ['custom', 'Tanlash']]} />
      {p === 'custom' && <div className="flex gap-2"><input type="date" className="input" value={from} onChange={x => setFrom(x.target.value)} /><input type="date" className="input" value={to} onChange={x => setTo(x.target.value)} /></div>}
      <div className="print-area space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Savdo" value={som(r.sales)} unit="so‘m" tone="brand" />
          <Stat label="Kelgan pul" value={som(r.collected)} unit="so‘m" tone="ok" />
          <Stat label="Xarajatlar" value={som(r.expenses)} unit="so‘m" tone="bad" />
          <Stat label="Sof foyda" value={som(profit)} unit="so‘m" tone={profit >= 0 ? 'ok' : 'bad'} hint={`Tannarx: ${som(r.cogs)}`} />
          <Stat label="Pishgan non" value={som(r.baked)} unit="dona" />
          <Stat label="Sotilgan + yetkazilgan" value={som(r.sold + r.delivered)} unit="dona" />
          <Stat label="Qaytgan" value={som(r.returned)} unit="dona" tone="warn" />
          <Stat label="Qarzga ketdi" value={som(r.toDebt)} unit="so‘m" tone="warn" />
        </div>
        {days.length > 1 && <Card title="Kunlar bo‘yicha"><Bars data={days.slice(-31).map(d => ({ label: dayLabel(d).split(' ')[0], a: r.byDay[d]?.sales ?? 0, b: r.byDay[d]?.expenses ?? 0 }))} /></Card>}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Table title="Non turlari" head={['Non', 'Pishdi', 'Sotildi', 'Summa']} rows={Object.entries(r.byBread).sort((a, b) => b[1].sum - a[1].sum).map(([k, v]) => [s.breads[k]?.name ?? '?', som(v.baked), som(v.qty), som(v.sum)])} />
          <Table title="Dastavchiklar" head={['Dastavchik', 'Berildi', 'Yetkazdi', 'Qaytdi', 'Yig‘di']} rows={Object.entries(r.byCourier).map(([k, v]) => [e.nameOf(k), som(v.given), som(v.delivered), som(v.returned), som(v.collected)])} />
          <Table title="Do‘konlar" head={['Do‘kon', 'Non', 'Summa', 'To‘ladi', 'Qarz']} rows={Object.entries(r.byShop).sort((a, b) => b[1].sum - a[1].sum).map(([k, v]) => [s.shops[k]?.name ?? '?', som(v.qty), som(v.sum), som(v.paid), som(s.shopDebt[k] ?? 0)])} />
          <div className="space-y-4">
            <Table title="Xarajatlar" head={['Turi', 'Summa']} rows={Object.entries(r.byExpense).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, som(v)])} />
            <Table title="To‘lov turlari" head={['Turi', 'Summa']} rows={Object.entries(r.byMethod).map(([k, v]) => [PAY_LABEL[k as PayMethod] ?? k, som(v)])} />
          </div>
        </div>
      </div>
    </Page>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <Card title={title} pad={false}>
      {rows.length ? <div className="overflow-x-auto px-2 pb-2"><table className="table table-sm"><thead><tr>{head.map((h, i) => <th key={h} className={i ? 'text-right' : ''}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'text-right num' : 'font-semibold'}>{c}</td>)}</tr>)}</tbody></table></div> : <Empty title="Ma’lumot yo‘q" />}
    </Card>
  );
}
