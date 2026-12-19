# NOVOY POS 3.0

Novvoyxonalar uchun to‘liq tizim: pishirish, kassa, dastavka, do‘konlar, ombor, moliya, hisobotlar, chat va qo‘ng‘iroq. Telefon ilovasi **server manzilini o‘zi topadi**, IP yoki domen so‘ramaydi.

## Qanday ishlaydi — server Vercel’da (noutbuk shart emas)

```
Telefon ilovasi (Wi‑Fi yoki mobil internet) ──►  https://novoy-pos.vercel.app  (server + sayt)
                                                         │
                                                  Upstash Redis (ma’lumotlar)
```

- Server **Vercel**’da ishlaydi, noutbuk yoqilmaydi. Manzil ilovaga oldindan yozilgan, foydalanuvchi IP yoki domen kiritmaydi.
- Ilova serverdan har 4 soniyada yangiliklarni so‘raydi (qo‘ng‘iroq paytida har 1 soniyada).
- **Oflayn:** internet bo‘lmasa, yozuvlar telefonda saqlanadi. Internet kelishi bilan saytga o‘zi yuboriladi.
- Saytni brauzerda ochib ham ishlatish mumkin: https://novoy-pos.vercel.app

## O‘rnatish (bir marta, 5 daqiqa)

1. **Vercel → novoy-pos loyihasi → Storage → Create Database → Upstash (Redis) → Free → Connect.**
2. **Settings → Environment Variables** bo‘limiga qo‘shing:
   | Nomi | Qiymati |
   |---|---|
   | `MEGAROOT_LOGIN` | `firdavs` |
   | `MEGAROOT_PASSWORD` | o‘zingizning kuchli parolingiz |
   | `MEGAROOT_PHONE` | telefon raqamingiz (ixtiyoriy, masalan `901234567`) |
3. **Deployments → Redeploy.** Har `git push`dan keyin Vercel o‘zi qayta joylaydi.
4. Telefonga `NOVOY-POS.apk` o‘rnating (eski NOVOY bo‘lsa, avval uni o‘chiring). Keyin telefon raqam yoki login va parol bilan kiring.

Parolni unutsangiz: Vercel’da `MEGAROOT_PASSWORD`ni o‘zgartirib, Redeploy qiling. Yangi parol darhol ishlaydi.

### Noutbuk rejimi (ixtiyoriy, eski usul)
`npm start` — server noutbukda ishlaydi (WebSocket, Cloudflare tunnel). Faqat Vercel ishlatmasangiz kerak bo‘ladi.

## Rollar va imkoniyatlar

| Rol | Imkoniyatlar |
|---|---|
| **Mega root** (siz) | Novvoyxonalar, tariflar (Start / Standart / Premium), “To‘ladi” (+1/3/6/12 oy), bloklash, akkauntga “ko‘rish” rejimida kirish, parol va raqam tiklash, qurilma holati, server/tunnel/Vercel holati, yangilanish yuborish, audit, texnik yordam chati |
| **Admin** (novvoyxona egasi) | Bosh sahifa (savdo, foyda, qarz, kassa, 14 kunlik grafik), buyurtmalar + jonli xarita, kassa, ombor (non, xom ashyo, retsept, tannarx), **pishirish rejasi**, do‘konlar (xarita, maxsus narxlar, hisob-kitob), moliya (qarzlar, kimda qancha pul, **ishbay ish haqi**, pul topshirish), hisobotlar (Excel/PDF), xodimlar, jurnal (7 kun ichida teskari yozuv), sozlamalar, shifrlangan zaxira |
| **Ishchi** | Kassa (qaytim, qisman, qarzga, chegirma, chek + summa so‘z bilan), non pishdi (retsept bo‘yicha xom ashyo ayiriladi), xom ashyo kirimi (yetkazib beruvchiga qarz), chiqim, dastavchikka non berish, qarz to‘lovi, **smenani yopish** |
| **Dastavchik** | GPS bilan yo‘l (eng yaqin manzil birinchi), ovozli e’lon, Yandex navigator, yetkazish (qaytgan non, Naqd/Karta/Click/Payme, qisman, qarzga), buyurtmasiz yetkazish, non olish/qaytarish, bugungi hisob |
| **Do‘kon** | Non buyurtma (bo‘sh qolgan miqdor real vaqtda, “Takrorlash”, ertangi buyurtma), dastavchik xaritada, hisob-kitob |

Barcha rollarda: chat (matn, rasm, ovozli xabar), ilova ichida audio qo‘ng‘iroq, tungi rejim va profil.

**Do‘konlar o‘zi ro‘yxatdan o‘tadi:** kirish oynasida **“Do‘kon akkaunti ochish”** tugmasini bosib, novvoyxona kodini, do‘kon nomini, telefonini, parolini va joylashuvini kiritadi. Kodni admin **Sozlamalar → Do‘konlar uchun kod** bo‘limida beradi va istalgan vaqtda o‘zgartira oladi. Do‘kon faqat o‘z do‘koni uchun non buyurtma qila oladi, chati faqat dastavchik va admin bilan. Bitta akkauntga 4 tagacha filial qo‘shiladi.

**Dastavchik GPS’i doim yoqiq:** ilova fonda yoki yopiq bo‘lsa ham joylashuv yuboriladi (telefonda “NOVOY dastavka” bildirishnomasi turadi). GPS o‘chirilsa yoki ruxsat berilmasa, ilova ogohlantiradi, yozuvlar “GPSsiz” deb belgilanadi. Admin xaritada “GPS ma’lumoti kelmayapti” ogohlantirishini ko‘radi.

**Obuna:** to‘lov muddatidan 3 kun oldin egasiga yopilmaydigan ogohlantirish chiqadi. Muddat o‘tgach 2 kun muhlat beriladi, keyin egasi va barcha xodimlari bloklanadi. To‘lov qilinsa, darhol ochiladi.

## Yangilanish (Telegram uslubida)

1. `package.json`dagi versiyani oshiring (3.0.0 → 3.0.1).
2. Noutbukda `npm run release` — `data/app/bundle-3.0.1.zip` yaratiladi.
3. Mega root → **Yangilanishlar → “Noutbukdan fayl yuklash”** → shu zip (yoki yangi `.apk`) → **Yuborish**.
4. Telefonlarda “Yangilanish keldi → Yangilash” chiqadi. Ilova APK’ni qayta o‘rnatmasdan yangilanadi.

## Mega root — to‘liq huquq

- Istalgan akkauntga **kirib ishlash** (ko‘rish rejimi emas, yozish ham mumkin).
- Rol o‘zgartirish, bloklash, butunlay o‘chirish. Novvoyxonani barcha ma’lumotlari bilan o‘chirish.
- Tarif chegarasisiz foydalanuvchi qo‘shish.
- **Audit:** har bir kirish, chiqish va muvaffaqiyatsiz urinish (noto‘g‘ri parol) yoziladi. Har yozuvda **haqiqiy IP**, shahar va qurilma (Android ilova, brauzer, Windows…) ko‘rinadi.

Native qism (plaginlar, ruxsatlar) o‘zgarganda `scripts\build-apk.ps1` bilan yangi APK yig‘ish kerak (Android Studio kerak). Imzo kaliti `keys/novoy-release.jks` faylida, **uni yo‘qotmang**: keyingi APK’lar shu kalit bilan imzolanmasa, telefonga ustidan o‘rnatilmaydi.

## Ma’lumotlar qayerda

- **Telefonda** (IndexedDB): to‘liq tarix. Internet bo‘lmasa ham ishlaydi.
- **Serverda** (Upstash Redis): akkauntlar, joriy hisoblar va oxirgi 5000 ta yozuv. Eskilari umumiy hisobga yig‘iladi. Do‘kon faqat o‘ziga tegishli ma’lumotni oladi.
- **Zaxira:** Sozlamalar → Shifrlangan zaxira. Parol faqat sizda bo‘ladi, server uni ochib o‘qiy olmaydi.
- Parollar scrypt bilan bir tomonlama shifrlangan. Login urinishlari cheklangan.

## Halol eslatmalar

- **Vercel bepul tarifi:** oyiga taxminan 1 mln so‘rov. 10–15 ta telefon uchun yetadi. Ko‘paysa, ilova o‘zi sekinroq so‘raydi (8 s), yoki Vercel Pro’ga o‘tasiz.
- **Upstash bepul:** 256 MB va kuniga 10 000 buyruq (2025 limitlari). Ko‘p faol novvoyxonalarda pullik tarif ($0.2/100k buyruq) kerak bo‘lishi mumkin.
- (Noutbuk rejimi) **Bepul Cloudflare tunnel** uchun Cloudflare uzluksiz ishlashga kafolat bermaydi. Server tunnelni har 4 daqiqada tekshiradi va uzilsa qayta ochadi. Manzil o‘zgarsa, telefonlar yangisini Vercel’dan o‘zi oladi.
  Doimiy domen kerak bo‘lsa: Cloudflare’da named tunnel yarating, keyin `$env:CLOUDFLARE_TUNNEL_TOKEN="..."; $env:PUBLIC_URL="https://novoy.uz"; npm start`.
- **Noutbuk 24/7 ishlamasa**, telefonlar o‘sha paytda oflayn ishlaydi. Serverni doimiy ishlatish uchun uni VPS’ga qo‘yish mumkin (`PUBLIC_URL` bilan).
- **Qo‘ng‘iroq** turli mobil tarmoqlarda ulanmasa, TURN server kerak bo‘ladi (`VITE_TURN_URL/USER/PASS`).
- **iPhone** versiyasi uchun Mac kerak. Hozircha Android va brauzer.
- APK haqiqiy telefonda sinalmagan, chunki bu muhitda emulyator yo‘q. Birinchi o‘rnatishda GPS, mikrofon, qo‘ng‘iroq va yangilanishni tekshiring.

## Tuzilma

```
shared/   turlar, hisob-kitob (reducer), ruxsatlar, obuna — server ham, ilova ham ishlatadi
server/   index.ts, http.ts (API), hub.ts (WebSocket: sinxron, chat, GPS, RPC, qo‘ng‘iroq), tunnel.ts, db.ts, auth.ts
cloud/    Vercel serveri (app.ts) → api/novoy.js ga yig‘iladi (npm run cloud) · Upstash Redis
src/      React + DaisyUI ilova: lib/engine.ts (oflayn-birinchi), lib/discover.ts (serverni topish), pages/{root,admin,worker,courier,market,common}
android/  Capacitor Android loyihasi · scripts/ PowerShell skriptlar · tests/ 16 ta avtomatik test
```

Testlar: `npm test` · Brauzerda ishlab chiqish: `npm start` + `npm run dev`

**Mega root parolini unutdingizmi?** Serverni to‘xtating (Ctrl+C), keyin: `npm run root -- firdavs YangiParol123` va `npm start`.
