# 1-bosqich (v3.1): teshiklar va xatolar — ish rejasi

**Goal:** Buzuq/soxta yozuvlar serverdan o'tmasin, kassani siljitadigan ilova xatolari yo'qolsin.
**Spec:** docs/superpowers/specs/2026-12-19-nazorat-va-dastavka-xaritasi-design.md, 5-bo'lim.
**Bajarish:** shu sessiyada, test → kod. Commit/push/joylash egasidan so'raladi.

## Global cheklovlar
- Eski yozuv turlarining `apply` ma'nosi o'zgarmaydi. Eski `state` da yangi maydon yo'q → `normalize()`.
- Qoidalar `shared/` da, `cloud/app.ts` va `server/hub.ts` bir xil ishlatadi.
- Server o'zgarsa `npm run cloud`.

## Vazifalar
- [x] 1. `shared/guard.ts`: `cleanEvent(raw): BizEvent` — ma'lum maydonlar, sonlar, matn ≤200, ≤30 qator, taqiqlangan kalitlar, takror qatorlarni qo'shish. `orderLimit(a, e, s, now): string|null`. Test: tests/guard.test.ts
- [x] 2. `shared/reducer.ts`: `normalize`, narx tarixi va tekshiruvi, bron muddati, `viewFor(a,e,s)`, `sanitize`, supplier to'lovi faqat admin, arxiv do'kon. Test: shu fayl
- [x] 3. Serverlar: `late` belgisi, 2 daqiqalik o'z yozuvini bekor qilish, blokda zakaz bekor, login limiti, avatar alohida, root sessiyalari, tarif. Test: tests/abuse.test.ts
- [x] 4. Ilova: o'tmagan yozuvlar, bekor qilish, yetmagan nonni pishirish bilan yozish, foyda, matnlar, GPS banner, o'lchamlar
- [x] 5. Versiya 3.1.0, `npm run cloud`, build, 360×740 brauzer tekshiruvi

## Review Focus
- soati noto'g'ri telefon; oflayn kechasi; narx o'zgargan paytda oflayn savdo; eski `state` bilan yangi kod; bir zumda 50 ta login urinishi.

## Holat (2026-12-19)
1-bosqich (v3.1), 2-bosqich (v3.2, `move.*`, `settings.flow`) va 3-bosqich (v3.3, `shared/arrive.ts`, `DriveMap`, `shop.locate`) kodda tayyor.
Qoldi: 3-bosqichning Android qismi (ekran o'chmasligi, orqa fon bildirishnomasi; SDK kerak), 4–7-bosqichlar.
