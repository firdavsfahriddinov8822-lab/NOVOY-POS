# NOVOY POS: halol hisob va dastavka xaritasi — loyiha

Sana: 2026-12-19 · Holat: **egasi tasdiqladi (2026-12-19)** · Asos: v3.0.0 (`7aee683`)

## 1. Nima uchun

Egasi xohlagan natija:

- odamlar aldamasin, soxta zakaz va botlar ko‘paymasin;
- berilgan non **albatta yozilsin**, aks holda kassa o‘ynab ketadi;
- ilova juda oson bo‘lsin, odam o‘zi ochgisi kelsin;
- dastavchik xaritaga qarab yursin, do‘konga yetganda non yozish oynasi **o‘zi ochilsin**, yonidan o‘tib ketganda esa ishlab ketmasin. Qo‘lda ochish ham mumkin bo‘lsin.

**Muvaffaqiyat belgisi:** kechqurun egasi bitta qatorga qarab, non va pul joyidami, bo‘lmasa qancha va kimda farq borligini biladi.

**Muvaffaqiyatsizlik belgisi:** xodim ilovadan bezib, nonni yozmasdan beradi.

## 2. Asosiy qoidalar

1. **Bo‘lgan ish hech qachon to‘silmaydi.** Non jismonan berilgan bo‘lsa, yozuv qabul qilinadi. Hisobga to‘g‘ri kelmasa, belgilanadi va egasiga ko‘rinadi.
2. **Javobgarlik “oldim” deganda o‘tadi.** Bergan odam yozsa, olgan odam tasdiqlaydi. Olgan odam o‘zi yozsa, darhol hisoblanadi, chunki u o‘ziga qarz yozyapti.
3. **Buzuq yozuv hech qachon o‘tmaydi:** manfiy son, matn, cheksiz son, noma’lum tur. Oflayn bo‘lsa ham.
4. **Halol odamga ko‘pi bilan bitta ortiqcha bosish.**
5. **Kassadagi savdo hech qachon to‘xtamaydi.**
6. **Ilova ayblamaydi, farqni ko‘rsatadi.** Avtomatik jarima yo‘q.

## 3. Ko‘rib chiqilgan yo‘llar

| Yo‘l | Natija |
|---|---|
| A. Qattiq nazorat: rasm, PIN, har ishga ruxsat | Rad etildi. Odam bezib, yozmay qo‘yadi |
| **B. Ikki tomon tasdig‘i va kunlik solishtirish** | **Egasi tanladi** |
| C. Faqat xatolarni tuzatish | Rad etildi. Non berish majburiy bo‘lmaydi |

## 4. Bosqichlar

Har bosqich alohida versiya bo‘lib chiqadi va o‘zi foyda beradi.

| # | Bosqich | Versiya |
|---|---|---|
| 1 | Teshiklar va xatolar | 3.1 |
| 2 | Majburiy non berish | 3.2 |
| 3 | **Dastavka xaritasi (yangi talab)** | 3.3 |
| 4 | Kun yopish | 3.4 |
| 5 | Do‘kon tasdig‘i va taklif havolasi | 3.5 |
| 6 | Egasiga bitta javob | 3.6 |
| 7 | Telegram | 3.7 |

Xarita 3-o‘rinda: undagi oyna 2-bosqichdagi mashina hisobiga tayanadi.

---

## 5. 1-bosqich: teshiklar va xatolar

### Server
- **Yozuv shakli** bitta joyda tekshiriladi: faqat ma’lum maydonlar, son chekli va to‘g‘ri ishorali, matn 200 belgigacha, 30 qatorgacha. `__proto__` kabi kalitlar rad etiladi. Zakazda bir non ikki marta yozilsa, qo‘shib yuboriladi.
- **Oflayn yozuv:** shakli buzuq bo‘lsa, har doim rad. Hisobga to‘g‘ri kelmasa, qabul qilinadi va `late` belgisi qo‘yiladi. Bu belgini faqat server qo‘yadi. 72 soatdan eski yozuv ham belgilanadi.
- **Narx** server ro‘yxati bilan solishtiriladi (oxirgi 72 soatda amal qilgan narx ham to‘g‘ri hisoblanadi). Onlayn farq rad etiladi, oflayn farq belgilanadi.
- **Zakaz limiti** (faqat do‘kon roli): zakazda 200 tagacha, 3 ta yetkazishdan keyin 600 tagacha; filialga 3 ta ochiq zakaz; akkauntga kuniga 20 ta; sana 7 kun oldingacha.
- **Bron** yetkazish kunidan 12 soat o‘tgach bo‘shaydi. Akkaunt bloklansa, uning ochiq zakazlari bekor qilinadi.
- **Parol:** urinish akkaunt va IP bo‘yicha sanaladi, avval sanab, keyin tekshiriladi. 15 daqiqada 5 ta xato.
- Mega root paroli o‘zgarsa, eski sessiyalari yopiladi.
- Avatarlar umumiy hujjatdan alohida kalitga ko‘chadi.
- Do‘konga tannarx, retsept va ishbay narxi, dastavchikka oyliklar yuborilmaydi. Do‘konlar tarif o‘rnini egallamaydi.

### Ilova
- Kassadagi “To‘lov” tugmasi har ekranda ko‘rinadi (`.rise` animatsiyasidagi xato).
- Omborda yetmasa: **“Sexda 0 ko‘rinyapti. 200 ta pishganini ham yozaymi?”** [Ha] [Yo‘q, o‘zgartiraman].
- Foyda formulasi: un puli ikki marta ayirilmaydi.
- Smena ostidagi noto‘g‘ri “kirim qiling” maslahati va kirimdagi “Qarz qaytdi” turi olib tashlanadi. Dastavchikka “Eski qarzni oldim” qo‘shiladi.
- “Qabul qildim” summasi o‘zgartiriladigan bo‘ladi.
- GPS ishlamasa, faqat xarita ogohlantiradi. Yozuv kiritish ochiq qoladi, yozuvga “GPSsiz” belgisi tushadi.
- Rad etilgan yozuv yo‘qolmaydi: **“O‘tmagan yozuvlar”** ro‘yxatida sababi bilan turadi.
- O‘z yozuvini 2 daqiqa ichida “Bekor qilish” mumkin. Jurnalda qoladi.
- Tugmalar kamida 48 px, yozuvlar kamida 12 px, son uchun **+10 +50 +100**.

## 6. 2-bosqich: majburiy non berish

```
ISHCHI                      DASTAVCHIK
┌────────────────────────┐  ┌────────────────────────┐
│ Jasurga non berish     │  │ Dilshod sizga berdi    │
│ Patir      [−] 120 [+] │  │ Patir        120       │
│ Obi non    [−]  80 [+] │  │ Obi non       80       │
│ +10  +50  +100         │  │ Jami         200       │
│ [   200 ta berdim    ] │  │ [    Ha, oldim       ] │
│ Jasur tasdiqlaydi      │  │ [    Son boshqa      ] │
└────────────────────────┘  └────────────────────────┘
```

| Kim yozdi | Nima bo‘ladi |
|---|---|
| Beruvchi (“berdim”) | Kutadi. Non hali beruvchi hisobida, lekin boshqaga sotilmasligi uchun band |
| Oluvchi “Ha, oldim” | Non uning hisobiga o‘tadi |
| Oluvchi “Son boshqa”: 190 | 190 tasi o‘tadi, 10 tasi beruvchida qoladi va unga xabar boradi. Haqiqat kun oxirida sanaganda chiqadi |
| Oluvchi o‘zi yozdi (“200 ta oldim”) | Darhol o‘tadi. Beruvchi [To‘g‘ri] yoki [Noto‘g‘ri] deydi. “Noto‘g‘ri” egasiga belgilanadi |

- Sexga non qaytarish ham shu tartibda, faqat teskari yo‘nalishda.
- **Darvoza:** tasdiqlanmagan yuk bo‘lsa, birinchi “Yetkazish”dan oldin shu oyna chiqadi. Mashina bo‘sh bo‘lsa: “Mashinaga nechta non oldingiz?”. Oflayn ham ishlaydi.
- Yetkazish endi sex omboridan yashirincha non olmaydi.
- Ikki tomon bir yukni alohida yozsa, oluvchiga “Buni allaqachon yozganman” tugmasi chiqadi. Bir necha dastavchik bo‘lsa, hech biri oldindan tanlanmaydi.
- Pishirish saqlangach: “Kimga berasiz?”. Bu taklif, majburiy emas.

## 7. 3-bosqich: dastavka xaritasi

### 7.1 Do‘kon qo‘shishda joy
“Yangi do‘kon” oynasida joylashuv **majburiy qadam** bo‘ladi. Uch yo‘ldan biri tanlanadi:

```
┌──────────────────────────────┐
│ Do‘kon qayerda?              │
│ ┌──────────────────────────┐ │
│ │        (xarita)  📍      │ │
│ └──────────────────────────┘ │
│ Xaritani bosing yoki:        │
│ [ Hozir shu yerdaman       ] │
│ [ Dastavchik belgilaydi    ] │
└──────────────────────────────┘
```

- Belgini surib to‘g‘rilash mumkin. Do‘kon o‘zi ro‘yxatdan o‘tganda ham shu qadam bor.
- “Dastavchik belgilaydi” tanlansa yoki eski do‘konda joy bo‘lmasa, birinchi yetkazishda dastavchikdan so‘raladi: **“Do‘kon shu yerdami?” [Ha, belgila]**. Dastavchik faqat **bo‘sh** joyni to‘ldira oladi. Bor joyni faqat egasi o‘zgartiradi.

### 7.2 Dastavchik ekrani
Xarita butun ekranni egallaydi va yo‘lda ochiq turadi, ekran o‘chmaydi.

```
┌──────────────────────────────┐
│ Mashinada 140 ta   5 do‘kon  │
│                              │
│    ②Baraka        ✓Olma     │
│          🚚                  │
│   ①ABROR MARKET             │
│                 ○ Nur        │
│                        [◎]   │
├──────────────────────────────┤
│ Keyingi: Abror market · 450 m│
│ Patir 40 · Obi non 30        │
│ [ Yo‘l ↗ ]   [ Non berish ]  │
└──────────────────────────────┘
```

| Belgi | Ma’nosi |
|---|---|
| Katta, raqamli, to‘q sariq | Keyingi do‘kon |
| Raqamli | Bugun zakazi bor |
| Bo‘sh doira | Doimiy do‘kon, bugun borilmagan |
| Yashil ✓ | Bugun non berildi |

- Do‘kon nomi belgi yonida doim ko‘rinadi.
- Xarita dastavchikka ergashadi. Qo‘l bilan surilsa, ergashish to‘xtaydi, [◎] bosilsa qaytadi.
- **Belgini bosish = qo‘lda ochish.** Pastdagi “Non berish” va joyi yo‘q do‘konlar ro‘yxati ham shu oynani ochadi.
- “Yo‘l ↗” Yandex xaritani ochadi. **Ilova ichida burilishma-burilish yo‘l ko‘rsatilmaydi:** buning uchun alohida pullik xizmat kerak bo‘lishi mumkin, bu loyihaga kirmaydi.
- Ertangi zakazlar bugungi xaritada ko‘rinmaydi.

### 7.3 Yetib kelganda ochiladigan oyna

```
┌──────────────────────────────┐
│ ABROR MARKET                 │
│ Non turini tanlang           │
│ [Patir] [Obi non] [Lochira]  │
│ Patir — nechta?              │
│ [−]      40      [+]         │
│ +10  +50  +100   Mashinada 90│
│ ──────────────────────────── │
│ Patir 40 · Obi non 30        │
│ Qaytgan non: 0            ✎  │
│ Bugun          320 000 so‘m  │
│ [ 320 000 pul oldim        ] │
│ [ Pul olmadim, qarzga      ] │
│ Boshqa summa / Click         │
│            Hozir emas        │
└──────────────────────────────┘
```

Tartib: do‘kon nomi → non turi → soni. Zakaz bo‘lsa, son oldindan to‘ldirilgan. Zakaz bo‘lmasa, o‘tgan safargi son maslahat sifatida ko‘rinadi. **Oyna o‘zi ochiladi, lekin hech narsa o‘zi saqlanmaydi.**

### 7.4 Qachon o‘zi ochiladi
**Hammasi** bajarilganda:
1. do‘kon shu dastavchikning bugungi ro‘yxatida: ochiq zakazi bor yoki doimiy do‘koni va bugun borilmagan;
2. oxirgi 25 soniyadagi o‘rta nuqta do‘kondan 60 m ichida;
3. shu 25 soniyaning kamida 80 foizida tezlik 5 km/soatdan past;
4. GPS aniqligi 25 m yoki undan yaxshi.

Qayta ochilmaslik:

| Holat | Keyin |
|---|---|
| Non yozildi | Bugun o‘zi ochilmaydi. Faqat **yangi zakaz** tushsa |
| “Hozir emas” bosildi | Bugun o‘zi ochilmaydi. Qo‘lda ochiladi |
| Hech narsa yozmay ketdi (120 m) | Oyna o‘zi yopiladi. 300 m dan uzoqda 3 daqiqa bo‘lib, qaytib to‘xtasa, yana bir marta ochiladi. Kuniga ko‘pi bilan 2 marta |
| Son kiritilgan, lekin ketdi | Yopilmaydi. Qoralama saqlanadi: “Tugatilmagan: Abror market” |

Maxsus holatlar:
- **Yonma-yon do‘konlar** (bozor): masofa farqi GPS aniqligidan kichik bo‘lsa, “Qaysi do‘kon?” ro‘yxati chiqadi.
- **GPS zaif yoki tezlik ma’lum emas:** oyna ochilmaydi, pastda “Abror market yonidamisiz?” yozuvi chiqadi.
- **Internet yo‘q:** yetib kelishni aniqlash ishlaydi. Xarita rasmi ilgari ko‘rilgan joylarda chiqishi mumkin, belgilar va ro‘yxat har doim ko‘rinadi.

**Simulyatsiya** (har holat 1000 marta, GPS shovqini 8 m; haqiqiy telefonda hali sinalmagan):

| Holat | Ochildi |
|---|---|
| 40, 15 va 6 km/soat tezlikda o‘tib ketdi | 0% |
| Do‘konda 1 daqiqa yoki ko‘proq turdi | 100% |
| Svetoforda 20–45 s, do‘kondan 30 m | 100%, ketganda o‘zi yopildi |
| Solishtirish uchun: oddiy “60 m ga kirsa och” qoidasi | Har safar, noto‘g‘ri ochiladi |

Svetofor holatini joylashuvdan ajratib bo‘lmaydi. Shuning uchun oyna hech narsa saqlamaydi va ketganda yopiladi.

### 7.5 Aldashga qarshi foydasi
Har yetkazishga joy va “o‘zi / qo‘lda” belgisi qo‘shiladi. Egasi “do‘kondan 1,2 km uzoqda yozildi” degan belgini ko‘radi. Bu to‘siq emas, dastavchikdan ortiqcha ish so‘ralmaydi.

## 8. 4-bosqich: kun yopish

Oxirgi do‘kondan keyin (dastavchik) yoki yopish vaqtida (ishchi) karta o‘zi chiqadi:
1. Nechta non qoldi? → 2. Qo‘lingizdagi pulni sanang → 3. farq ko‘rinadi.

- Kutilgan summa **sanashdan keyin** ko‘rinadi. Qayta sanash mumkin, ikkala son ham saqlanadi.
- Farq hisobga yoziladi: pul farqi odam nomiga, non farqi dastavchikda uning nomiga. Sexdagi non umumiy, shuning uchun “sex, yopgan: Dilshod” deb yoziladi.
- Keyin “Pulni egasiga topshirdim”. Egasi summani tasdiqlaydi.
- Ish kuni 03:00 da boshlanadi, tungi pishirish bir kunga tushadi.
- **Kecha yopilmagan bo‘lsa**, yangi yuk berishda ikki yo‘l bor: dastavchik o‘sha yerda yopadi yoki egasi **“Bugunga ruxsat”** tugmasini bosadi. Egasi uxlab yotsa ham ish to‘xtamaydi.

### Egasi ko‘radigan yozuvlar
Limitdan oshgan yozuv **saqlanadi** va egasining “Tekshiring” ro‘yxatiga tushadi: [To‘g‘ri] yoki [Bekor]. Standart limitlar, sozlamada o‘zgaradi: chegirma 10%, xarajat 100 000 so‘m, chiqim 20 ta non, mijoz qarzi 200 000 so‘m. Yangi qarzdorga telefon raqami majburiy. Yetkazib beruvchiga pulni faqat egasi to‘laydi.

Click, Payme va karta tushumi kunlik jami bilan ko‘rsatiladi. Egasi telefoniga kelgan summa bilan solishtirib tasdiqlaydi.

## 9. 5-bosqich: do‘konlar
- O‘zi ro‘yxatdan o‘tgan do‘kon zakaz yozadi, lekin **tasdiqlanmaguncha non band bo‘lmaydi**. Egasiga karta chiqadi: nomi, telefoni, joyi, birinchi zakazi. [Tasdiqlash] [Rad etish] [Qo‘ng‘iroq].
- Bir novvoyxonada 20 tagacha kutayotgan do‘kon, 7 kundan keyin o‘chadi.
- **Taklif havolasi:** bir martalik, 7 kun amal qiladi, tasdiq kutmaydi.
- Hozirgi do‘konlar tasdiqlangan hisoblanadi.
- Yetkazilgach do‘konga: “70 ta non keldimi?” [Ha] [Yo‘q]. “Yo‘q” egasiga belgilanadi, qarz o‘zi o‘zgarmaydi. Javobsiz qolsa, yozuv kuchda qoladi.
- Non qolmagan bo‘lsa, zakaz oynasi “Ertaga ertalab”ga o‘tadi.

## 10. 6-bosqich: egasiga bitta javob
Bosh sahifaning tepasida bitta qator: **“Bugun joyida ✓”** yoki **“Tekshiring: 12 ta non, 50 000 so‘m”**. Bosilsa, sabablar ro‘yxati ochiladi: kun yopishdagi farq, limitdan oshganlar, do‘kon “yo‘q” degani, uzoqdan yozilgan yetkazish, kechikkan yozuvlar.

Boshqalarga foyda: novvoy “Bugun ishladingiz: 84 000 so‘m”, kassir va dastavchik “Hisobingiz toza ✓”, do‘kon aniq qarz va ikki bosishda qayta zakaz. Dastavchiklar reytingi oddiy ro‘yxatga aylanadi.

## 11. 7-bosqich: Telegram
- Egasiga xabar: kunlik natija, yangi do‘kon, katta farq.
- Yangi do‘kon raqamini “raqamni ulashish” bilan tasdiqlash. Kontakt yuborgan odamniki ekani tekshiriladi.
- **Egasidan kerak:** BotFather orqali bot. Token faqat Vercel sozlamasiga yoziladi, kodga yoki chatga emas.

## 12. Qilinmaydigan ishlar
Majburiy rasm, imzo yoki PIN; ball, reyting, jarima; ilova ichida burilishma-burilish navigatsiya; xaritani oldindan yuklab olish; Click/Payme avtomatik tasdig‘i; SMS; soliq integratsiyasi. Soliq bo‘yicha majburiyatni egasi maslahatchidan aniqlaydi.

---

## 13. Texnik qism (dasturchi uchun)

### Yangi yozuv turlari (`shared/types.ts`, `shared/reducer.ts`)

| Tur | Maydonlar | Kim |
|---|---|---|
| `move.offer` | `moveId, dir: load\|unload, courierId, items` | worker, admin, courier (faqat o‘zi) |
| `move.answer` | `moveId, items, dup?` | oluvchi tomon |
| `move.ack` | `moveId, ok` | beruvchi tomon |
| `shop.locate` | `shopId, lat, lng` | admin; courier faqat joy bo‘sh bo‘lsa |
| `day.close` | `day, breads, cash, first?, note?` | worker, courier, admin |
| `gate.allow` | `courierId, day` | admin |
| `cash.offer` | `offerId, amount` | worker, courier |
| `review.ok` | `eventId` | admin |
| `bank.check` | `day, method, amount` | admin |
| `shop.approve` | `shopId, ok` | admin |
| `delivery.confirm` | `deliveryId, ok, note?` | market (o‘z do‘koni) |

Qo‘shimcha ixtiyoriy maydonlar: `delivery.complete` ga `v: 2`, `at: {lat,lng,acc}`, `how: auto|manual`; `sale.create` ga `customerPhone`; `cash.handover` ga `offerId`.

`move.offer` da oluvchi yozgan bo‘lsa (`load` + courier yoki `unload` + worker/admin), `apply` darhol ko‘chiradi. Aks holda faqat `move.answer` ko‘chiradi.

### Moslik (eng muhim xavf)
- **Eski yozuv turlarining `apply` ma’nosi o‘zgarmaydi.** Teskari yozuv butun tarixni qayta hisoblaydi, ma’no o‘zgarsa eski qoldiqlar siljiydi. Yangi xatti-harakat faqat yangi turda yoki `v: 2` bilan keladi. Eski `shift.close` va `courier.load` tarixda o‘z holicha qoladi.
- Serverdagi `state`/`base` va telefondagi `base` da yangi maydonlar yo‘q. Ikkalasi o‘qilganda `normalize(state)` bo‘sh qiymat bilan to‘ldiradi.
- **Eski ilova yangi turlarni hisobga olmaydi** va boshqa qoldiq ko‘rsatadi. Shuning uchun 2 va 4-bosqich `settings.flow` kaliti bilan yoqiladi. Egasi uni hamma telefon yangilangach yoqadi, xodimlar ro‘yxatida har telefonning versiyasi ko‘rinadi. Kalit yoqilgach, eski ilovaning `courier.load` va `shift.close` yozuvlari onlayn rad etiladi: “Ilovani yangilang”.
- Tekshiruvlar `shared/` da yoziladi, `cloud/app.ts` va `server/hub.ts` bir xil ishlatadi.
- `state` o‘smasligi uchun yopilgan `moves` 7 kun, `closes` 60 kun saqlanadi. Bekor qilingan yozuv barcha yangi hisoblardan ham chiqishi kerak.

### Yetib kelish
- `shared/arrive.ts`: sof funksiya `step(state, fix, shops, now) → {state, action}`. UI va GPS dan mustaqil, 7.4 dagi holatlar testga aylanadi. Holat `localStorage` da ish kuni bo‘yicha saqlanadi, ilova qayta ochilsa yo‘qolmaydi.
- Hozirgi GPS kuzatuvi 25 m siljiganda xabar beradi, turgan mashinani ko‘rmaydi. U serverga joy yuborish uchun qoladi. Xarita ochiq paytda ikkinchi kuzatuvchi `distanceFilter: 0` bilan qo‘shiladi. Plagin kodida oraliq 1 soniya.
- 25 soniyali oynada kamida 15 ta o‘lchov bo‘lishi shart, aks holda qaror chiqarilmaydi.

### Xarita
- Yangi `src/ui/DriveMap.tsx`. `MapView` har o‘zgarishda barcha belgilarni qayta chizadi, doimiy ochiq xaritaga mos emas. `DriveMap` belgilarni `id` bo‘yicha yangilaydi. Tanlash oynalarida `MapView` qoladi, belgi suriladigan bo‘ladi.
- Xarita manbasi: OpenStreetMap. [Qoidasi](https://operations.osmfoundation.org/policies/tiles/) oldindan yuklashni taqiqlaydi va buzganni bloklaydi. Manzil `VITE_TILE_URL` bilan almashtiriladigan bo‘ladi.

### Yangi APK
Uchta narsa native: ekran o‘chmasligi, ilova orqada turganda bildirishnoma (Yandex ochiq paytda “Yetib keldingiz”), bildirishnoma ruxsati. Brauzerning ekran bloklash API si WebView da ishlashi **tasdiqlanmadi**. 3-bosqichda bitta yangi APK yig‘iladi, eski APK da xarita ishlaydi, faqat ekran o‘chishi mumkin. Mavjud imzo kaliti ichki nusxada yo‘q, tashqi papkadagi `keys/` da turibdi. U GitHub’ga qo‘shilmaydi.

### Joylash
Vercel yig‘ish buyrug‘i `npm run cloud` ni ishga tushirmaydi. Har server o‘zgarishida `api/novoy.js` qayta yig‘iladi, aks holda tuzatish saytga chiqmaydi. Commit, push va joylash har safar egasidan so‘raladi.

### Testlar
Avval test, keyin kod. Mavjud 17 ta test o‘tishi shart. Qo‘shiladi:
- firibgarlik sinovidagi 19 usul, har biri kutilgan natija bilan: rad yoki belgi;
- bitta soxta akkaunt 500 nonni band qila olmasligi;
- non berish: ikki tomon, son farqi, oflayn tartib, takror yozuv, bekor qilish;
- eski tarix yangi kodda **xuddi shu qoldiqni** berishi;
- yetib kelish: o‘tib ketish, to‘xtash, svetofor, qayta o‘tish, bozor, zaif GPS;
- brauzerda 360×740 ekranda asosiy yo‘llar.

**Haqiqiy Android telefonda egasi tekshiradi:** GPS bilan yurib ko‘rish, ekran o‘chmasligi, orqa fonda ishlash.

## 14. Mening qarorlarim (xohlasangiz o‘zgartiring)
1. Yetib kelish: 60 m va 25 soniya.
2. “Hozir emas” bosilsa, o‘sha kuni o‘zi ochilmaydi.
3. Dastavchik faqat joyi yo‘q do‘konni belgilaydi.
4. Limitdan oshgan ish to‘xtamaydi, keyin ko‘rib chiqiladi.
5. Ish kuni 03:00 da boshlanadi.
6. Zakaz limiti 200, keyin 600.
7. Yo‘l chizig‘i uchun Yandex ochiladi.
