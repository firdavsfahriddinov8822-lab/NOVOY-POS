import { test } from 'node:test';
import assert from 'node:assert/strict';
import { step, later, newArrive, type Stop, type Fix } from '../shared/arrive.ts';

let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const g = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.283185 * rnd());
const LAT = 41.3, LNG = 69.24, mx = (m: number) => LNG + m / (111320 * Math.cos(LAT * Math.PI / 180)), my = (m: number) => LAT + m / 111195;
const A: Stop = { id: 'a', lat: LAT, lng: LNG, order: 'o1' };
/** x bo'ylab yo'l (metr, har soniya); ko'cha do'kondan 15 m */
const drive = (kmh: number, at: number | null = null, sec = 0) => { const p: number[] = []; let x = -900; while (x < 900) { p.push(x); if (at !== null && x >= at) { for (let i = 0; i < sec; i++) p.push(x); at = null; } x += kmh / 3.6; } return p; };
function run(path: number[], o: { stops?: Stop[]; acc?: number; sigma?: number; speed?: boolean; st?: ReturnType<typeof newArrive>; onOpen?: 'later' } = {}) {
  let st = o.st ?? newArrive('d'), t = (st.marks as any).t ?? 1e9, nx = 0, ny = 0; const sg = o.sigma ?? 8, opens: string[][] = []; let closes = 0;
  path.forEach((x, i) => {
    nx = .95 * nx + g() * sg * .312; ny = .95 * ny + g() * sg * .312;
    const v = i ? Math.abs(x - path[i - 1]) : 9; const f: Fix = { lat: my(15 + ny), lng: mx(x + nx), acc: o.acc ?? 8, speed: o.speed === false ? undefined : Math.max(0, v + g() * .3), ts: t += 1000 };
    const r = step(st, f, o.stops ?? [A], 'd'); st = r.state;
    if (r.action?.type === 'open') { opens.push(r.action.ids); if (o.onOpen) st = later(st, A); }
    if (r.action?.type === 'close') closes++;
  });
  return { opens, closes, st };
}
const many = (n: number, f: () => boolean) => { let k = 0; for (let i = 0; i < n; i++) if (f()) k++; return k / n; };

test('yonidan o‘tib ketsa hech qachon ochilmaydi', () => { for (const v of [60, 40, 15, 6]) assert.equal(many(200, () => run(drive(v)).opens.length > 0), 0, v + ' km/soat'); });
test('to‘xtasa ochiladi, ketsa o‘zi yopiladi', () => {
  for (const [at, s] of [[0, 60], [0, 180], [40, 180]]) assert.equal(many(200, () => { const r = run(drive(30, at, s)); return r.opens.length === 1 && r.closes === 1; }), 1);
});
test('“Hozir emas” dan keyin shu kuni qayta ochilmaydi, yangi zakaz tushsa ochiladi', () => {
  const p = [...drive(30, 0, 60), ...Array(300).fill(900), ...drive(30, 0, 60)]; const r = run(p, { onOpen: 'later' }); assert.equal(r.opens.length, 1);
  assert.equal(run(drive(30, 0, 60), { st: { ...r.st, win: [] }, stops: [{ ...A, order: 'o2' }] }).opens.length, 1);
});
test('yozmay ketib qaytsa yana bir marta, kuniga ko‘pi bilan 2 marta', () => {
  const back = (n: number) => { const p = drive(30, 0, 60); for (let i = 0; i < n; i++) p.push(...Array(200).fill(900), ...drive(30, 0, 60)); return p; };
  assert.equal(run(back(1)).opens.length, 2); assert.equal(run(back(4)).opens.length, 2);
  assert.equal(run([...drive(30, 0, 60), ...Array(30).fill(400), ...Array(60).fill(0)]).opens.length, 1); // tez qaytdi
});
test('yonma-yon do‘konlarda qaysi biri deb so‘raladi, uzoqdagisi qo‘shilmaydi', () => {
  const r = run(drive(30, 0, 60), { stops: [A, { id: 'b', lat: LAT, lng: mx(4) }, { id: 'c', lat: LAT, lng: mx(200) }] });
  assert.deepEqual(r.opens[0].sort(), ['a', 'b']); assert.equal(r.opens.length, 1);
});
test('GPS zaif, tezlik noma’lum yoki boshqa oyna ochiq bo‘lsa ochilmaydi', () => {
  assert.equal(run(drive(30, 0, 120), { acc: 40 }).opens.length, 0); assert.equal(run(drive(30, 0, 120), { speed: false }).opens.length, 0);
  let st = newArrive('d'), n = 0; for (let i = 0; i < 60; i++) { const r = step(st, { lat: LAT, lng: LNG, acc: 5, speed: 0, ts: 1e9 + i * 1000 }, [A], 'd', i < 40); st = r.state; if (r.action) n = i; } assert.equal(n, 40);
});
