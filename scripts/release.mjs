// npm run release → dist/ ni yangilanish paketiga aylantiradi: data/app/bundle-<versiya>.zip
// Keyin Mega root → Yangilanishlar → "Yuborish": telefonlar APK'ni qayta o'rnatmasdan yangilanadi.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';

const root = path.resolve(import.meta.dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const VERCEL = process.argv.includes('--vercel');
console.log(`→ v${version} yig'ilmoqda…`);
if (!VERCEL) execSync('npx vite build', { cwd: root, stdio: 'inherit' });
const files = {};
const walk = (dir, rel = '') => { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f), r = rel ? rel + '/' + f : f; if (fs.statSync(p).isDirectory()) walk(p, r); else files[r] = fs.readFileSync(p); } };
walk(path.join(root, 'dist'));
const out = VERCEL ? path.join(root, 'dist', 'app', `bundle-${version}.zip`) : path.join(process.env.NOVOY_DATA ?? path.join(root, 'data'), 'app', `bundle-${version}.zip`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, zipSync(files, { level: 9 }));
// APK saytga alohida qo'yiladi (yangilanish paketi ichiga kirmaydi): /app/novoy-pos.apk
const apk = path.join(root, 'apk', 'novoy-pos.apk');
if (VERCEL && fs.existsSync(apk)) fs.copyFileSync(apk, path.join(path.dirname(out), 'novoy-pos.apk'));
console.log(`✓ ${path.relative(root, out)} (${Math.round(fs.statSync(out).size / 1024)} KB)\n  Endi: Mega root → Yangilanishlar → v${version} → Yuborish`);
