# UniRoom — Universitet auditoriyalarini onlayn bron qilish va monitoring tizimi

Namangan davlat texnologiyalar universiteti, "Raqamli texnologiyalar" kafedrasi — *Web-tizimlar* fanidan kurs loyihasi.

**Texnologiyalar:** HTML5, CSS3, JavaScript (ES modules, frameworksiz) • Supabase (PostgreSQL, Auth, Realtime, RLS)

## Imkoniyatlar
- Auditoriyalar bandligini **real vaqtda** kuzatish: kartochkalar, kunlik matritsa, haftalik jadval (hafta bo'ylab navigatsiya)
- Filtrlash: sana, juftlik, bino, tur, sig'im, jihozlar, faqat bo'sh xonalar; CSV eksport va chop etish
- Ro'yxatdan o'tish / kirish / parolni tiklash (Supabase Auth)
- Bron so'rovi: o'quv mashg'uloti yoki tadbir, ishtirokchilar soni va sig'im nazorati
- Ziddiyatlarni aniqlash va **muqobil bo'sh xonalarni taklif qilish**
- Foydalanuvchi kabineti: arizalar holati, rad etish sababi, bekor qilish
- Dispetcher/Admin paneli: arizalarni tasdiqlash/rad etish (sabab bilan), qidiruv va sahifalash, CSV hisobot,
  auditoriyalar CRUD (tahrirlash, nofaol qilish, o'chirish), foydalanuvchi rollari, bandlik statistikasi
- Xavfsizlik: RLS siyosatlari, server tomonidagi biznes-qoidalar (triggerlar), XSS himoyasi, CSV-injection himoyasi

## O'rnatish (VS Code)
1. **Supabase**: loyihangizni oching → *SQL Editor* → `supabase/schema.sql` faylini to'liq joylab **Run** bosing.
2. **Auth sozlamalari** (*Authentication → URL Configuration*): `Site URL` va `Redirect URLs` ga saytingiz manzilini qo'shing
   (masalan `http://127.0.0.1:5501/` va `http://127.0.0.1:5501/index.html`). Tezkor sinash uchun
   *Authentication → Providers → Email* da "Confirm email" ni vaqtincha o'chirib qo'yish mumkin.
3. `config.js` dagi `url` va `anonKey` o'z loyihangizniki ekanini tekshiring.
4. VS Code'da **Live Server** kengaytmasi bilan `index.html` ni oching (port 5501 `.vscode/settings.json` da berilgan).
   Modullar ishlashi uchun `file://` emas, aynan server orqali oching.
5. Saytda ro'yxatdan o'ting, so'ng SQL Editor'da o'zingizni admin qiling:
   ```sql
   update public.profiles set role = 'admin' where email = 'sizning@emailingiz.uz';
   ```
6. Sahifani yangilang — *Kabinet / Admin* bo'limida admin panel ochiladi.

## Fayllar tuzilmasi
```
index.html        Monitoring va bron sahifasi
dashboard.html    Kabinet va admin paneli
app.js            Monitoring sahifasi mantig'i
dashboard.js      Kabinet / admin mantig'i
common.js         Umumiy yordamchilar (Supabase klienti, sana, xatolar, CSV...)
config.js         Sozlamalar va matn yorliqlari
styles.css        Uslublar (glassmorphism, responsiv, print)
supabase/schema.sql   Jadvallar, triggerlar, RLS, real-time, boshlang'ich ma'lumotlar
docs/             ER-diagramma, talablar va test senariylari
```

## Joylashtirish (deploy)
Statik sayt — GitHub Pages, Netlify yoki Vercel'ga to'g'ridan-to'g'ri yuklash mumkin (build kerak emas).
Joylagach, saytingiz manzilini Supabase *Redirect URLs* ro'yxatiga qo'shishni unutmang.
