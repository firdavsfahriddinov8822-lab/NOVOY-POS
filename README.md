# NOVOY POS 3.0

Novvoyxonalar uchun to‘liq tizim: pishirish, kassa, dastavka, do‘konlar, ombor, moliya, hisobotlar, chat va qo‘ng‘iroq. Telefon ilovasi **server manzilini o‘zi topadi**, IP yoki domen so‘ramaydi.

## Qanday ishlaydi (manzil avtomatik)

```
Noutbuk (mega root server)  ──►  Cloudflare Tunnel (bepul, o‘zi ochiladi)
          │                              │  https://….trycloudflare.com
          └── manzilni yozadi ──►  Vercel: novoy-megaroot-fx.vercel.app
                                         ▲
Telefondagi ilova ── manzilni o‘qiydi ───┘  → serverga ulanadi (bitta Wi‑Fi’da bo‘lsa — Wi‑Fi orqali, tezroq)
```

- `npm start` bilan server yoqilganda o‘zi `cloudflared`ni yuklab oladi (bir marta), tunnel ochadi va manzilni Vercel’ga yozadi.
- Ilovaga Vercel manzili oldindan yozilgan. U yerdan serverning hozirgi manzilini oladi.
- Noutbuk o‘chiq bo‘lsa, telefonlar **oflayn ishlashda davom etadi**. Yozuvlar telefonda navbatda turadi va server qaytganda o‘zi yuboriladi.

## O‘rnatish (Windows, bir marta)

1. **Node.js 22.18+** o‘rnating: https://nodejs.org
2. ZIP’ni oching, papkani VS Code’da oching, terminal (PowerShell):
   ```powershell
   npm install
   powershell -ExecutionPolicy Bypass -File scripts\setup-vercel.ps1
   ```
   Skript quyidagilarni qiladi: Vercel’ga kiradi (bepul akkaunt), loyiha yaratadi va maxfiy kalit o‘rnatadi. Brauzerda **Upstash Redis**ni ulashni so‘raydi (Storage → Create → Upstash → Free → Connect, 1 daqiqa), keyin joylaydi (deploy). Natija `novoy.local.json` fayliga yoziladi.
3. Serverni yoqish (har safar):
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\start.ps1
   ```
   Birinchi marta Mega root login va parolini so‘raydi.
4. **Telefon:** `NOVOY-POS.apk`ni o‘rnating. ⚠ Eski NOVOY ilovasi bo‘lsa, **avval uni o‘chiring**: yangi ilova boshqa kalit bilan imzolangan, ustidan o‘rnatilmaydi.
5. Telefon raqam va parol bilan kiring, rol avtomatik ochiladi.

Agar Vercel `novoy-megaroot-fx` nomini bermasa, skript ogohlantiradi. U holda `novoy.config.json` dagi `registryUrl`ni o‘zgartirib, `scripts\build-apk.ps1` bilan APK’ni qayta yig‘ing. Yoki har bir telefonda kirish oynasidagi ⚙ → “Mega root manzili” maydoniga yozing.

## Rollar va imkoniyatlar

| Rol | Imkoniyatlar |
|---|---|
| **Mega root** (siz) | Novvoyxonalar, tariflar (Start / Standart / Premium), “To‘ladi” (+1/3/6/12 oy), bloklash, akkauntga “ko‘rish” rejimida kirish, parol va raqam tiklash, qurilma holati, server/tunnel/Vercel holati, yangilanish yuborish, audit, texnik yordam chati |
| **Admin** (novvoyxona egasi) | Bosh sahifa (savdo, foyda, qarz, kassa, 14 kunlik grafik), buyurtmalar + jonli xarita, kassa, ombor (non, xom ashyo, retsept, tannarx), **pishirish rejasi**, do‘konlar (xarita, maxsus narxlar, hisob-kitob), moliya (qarzlar, kimda qancha pul, **ishbay ish haqi**, pul topshirish), hisobotlar (Excel/PDF), xodimlar, jurnal (7 kun ichida teskari yozuv), sozlamalar, shifrlangan zaxira |
| **Ishchi** | Kassa (qaytim, qisman, qarzga, chegirma, chek + summa so‘z bilan), non pishdi (retsept bo‘yicha xom ashyo ayiriladi), xom ashyo kirimi (yetkazib beruvchiga qarz), chiqim, dastavchikka non berish, qarz to‘lovi, **smenani yopish** |
| **Dastavchik** | GPS bilan yo‘l (eng yaqin manzil birinchi), ovozli e’lon, Yandex navigator, yetkazish (qaytgan non, Naqd/Karta/Click/Payme, qisman, qarzga), buyurtmasiz yetkazish, non olish/qaytarish, bugungi hisob |
| **Do‘kon** | Non buyurtma (bo‘sh qolgan miqdor real vaqtda, “Takrorlash”, ertangi buyurtma), dastavchik xaritada, hisob-kitob |

Barcha rollarda: chat (matn, rasm, ovozli xabar), ilova ichida audio qo‘ng‘iroq, tungi rejim va profil.

**Obuna:** to‘lov muddatidan 3 kun oldin egasiga yopilmaydigan ogohlantirish chiqadi. Muddat o‘tgach 2 kun muhlat beriladi, keyin egasi va barcha xodimlari bloklanadi. To‘lov qilinsa, darhol ochiladi.

## Yangilanish (Telegram uslubida)

1. `package.json`dagi versiyani oshiring (3.0.0 → 3.0.1).
2. `npm run release`: `data/app/bundle-3.0.1.zip` yaratiladi.
3. Mega root → Yangilanishlar → “Yuborish”. Telefonlarda “Yangilanish keldi → Yangilash” chiqadi va ilova APK’siz yangilanadi.

Native qism (plaginlar, ruxsatlar) o‘zgarganda `scripts\build-apk.ps1` bilan yangi APK yig‘ish kerak (Android Studio kerak). Imzo kaliti `keys/novoy-release.jks` faylida, **uni yo‘qotmang**: keyingi APK’lar shu kalit bilan imzolanmasa, telefonga ustidan o‘rnatilmaydi.

## Ma’lumotlar qayerda

- **Telefonda** (IndexedDB): to‘liq tarix. Internet bo‘lmasa ham ishlaydi.
- **Serverda** (`data/`): akkauntlar, joriy hisoblar va oxirgi 30 kunlik yozuvlar (`RETENTION_DAYS`). Do‘kon faqat o‘ziga tegishli ma’lumotni oladi.
- **Zaxira:** Sozlamalar → Shifrlangan zaxira. Parol faqat sizda bo‘ladi, server uni ochib o‘qiy olmaydi.
- Parollar scrypt bilan bir tomonlama shifrlangan. Login urinishlari cheklangan.

## Halol eslatmalar

- **Bepul Cloudflare tunnel** uchun Cloudflare uzluksiz ishlashga kafolat bermaydi. Server tunnelni har 4 daqiqada tekshiradi va uzilsa qayta ochadi. Manzil o‘zgarsa, telefonlar yangisini Vercel’dan o‘zi oladi.
  Doimiy domen kerak bo‘lsa: Cloudflare’da named tunnel yarating, keyin `$env:CLOUDFLARE_TUNNEL_TOKEN="..."; $env:PUBLIC_URL="https://novoy.uz"; npm start`.
- **Noutbuk 24/7 ishlamasa**, telefonlar o‘sha paytda oflayn ishlaydi. Serverni doimiy ishlatish uchun uni VPS’ga qo‘yish mumkin (`PUBLIC_URL` bilan).
- **Qo‘ng‘iroq** turli mobil tarmoqlarda ulanmasa, TURN server kerak bo‘ladi (`VITE_TURN_URL/USER/PASS`).
- **iPhone** versiyasi uchun Mac kerak. Hozircha Android va brauzer.
- APK haqiqiy telefonda sinalmagan, chunki bu muhitda emulyator yo‘q. Birinchi o‘rnatishda GPS, mikrofon, qo‘ng‘iroq va yangilanishni tekshiring.

## Tuzilma

```
shared/   turlar, hisob-kitob (reducer), ruxsatlar, obuna — server ham, ilova ham ishlatadi
server/   index.ts, http.ts (API), hub.ts (WebSocket: sinxron, chat, GPS, RPC, qo‘ng‘iroq), tunnel.ts, db.ts, auth.ts
vercel/   mega root manzili (api/server, api/register) — Upstash Redis
src/      React + DaisyUI ilova: lib/engine.ts (oflayn-birinchi), lib/discover.ts (serverni topish), pages/{root,admin,worker,courier,market,common}
android/  Capacitor Android loyihasi · scripts/ PowerShell skriptlar · tests/ 16 ta avtomatik test
```

Testlar: `npm test` · Brauzerda ishlab chiqish: `npm start` + `npm run dev`

**Mega root parolini unutdingizmi?** Serverni to‘xtating (Ctrl+C), keyin: `npm run root -- firdavs YangiParol123` va `npm start`.
