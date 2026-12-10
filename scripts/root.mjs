// Mega root login/parolini o'rnatish yoki tiklash:  npm run root
// (server to'xtatilgan bo'lishi kerak — keyin qayta yoqing)
import readline from 'node:readline/promises';
import fs from 'node:fs';
import path from 'node:path';
import { scryptSync, randomBytes } from 'node:crypto';

const file = path.resolve(process.env.NOVOY_DATA ?? 'data', 'db.json');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const login = (await rl.question('Yangi login (masalan: firdavs): ')).trim().toLowerCase();
const pass = (await rl.question('Yangi parol (kamida 6 belgi): ')).trim();
rl.close();
if (!login || pass.length < 6) { console.log('✗ Login bo‘sh yoki parol juda qisqa'); process.exit(1); }
const salt = randomBytes(16);
const hash = 'scrypt$' + salt.toString('hex') + '$' + scryptSync(pass, salt, 32).toString('hex');
let db = { users: [], tenants: [], sessions: [], audit: [], releases: [], backups: {}, config: { registryUrl: '', registrySecret: '', tunnel: true } };
if (fs.existsSync(file)) db = JSON.parse(fs.readFileSync(file, 'utf8')); else fs.mkdirSync(path.dirname(file), { recursive: true });
let r = db.users.find(u => u.role === 'root');
if (!r) { r = { id: 'u_root', phone: '', name: 'Mega root', role: 'root', tenantId: null, active: true, createdAt: Date.now() }; db.users.push(r); }
r.login = login; r.pass = hash; r.active = true;
db.sessions = db.sessions.filter(s => s.userId !== r.id);
fs.writeFileSync(file, JSON.stringify(db));
console.log(`✓ Tayyor. Login: ${login}. Endi serverni yoqing: npm start`);
