# UniRoom — loyiha hujjatlari (kurs ishi uchun materiallar)

## 1. Funksional talablar
| Kod | Talab | Rol |
|---|---|---|
| F1 | Auditoriyalar ro'yxati va bandligini real vaqtda ko'rish | Mehmon, foydalanuvchi, admin |
| F2 | Sana, juftlik, bino, tur, sig'im va jihoz bo'yicha filtrlash | Hamma |
| F3 | Ro'yxatdan o'tish, kirish, parolni tiklash | Hamma |
| F4 | Mashg'ulot yoki tadbir uchun bron so'rovi yuborish | Foydalanuvchi |
| F5 | Ziddiyat aniqlansa muqobil xonalar taklif qilinishi | Foydalanuvchi |
| F6 | O'z arizalarini kuzatish va bekor qilish | Foydalanuvchi |
| F7 | Arizani tasdiqlash / sabab bilan rad etish | Admin |
| F8 | Auditoriyalar fondini boshqarish (CRUD, faol/nofaol) | Admin |
| F9 | Foydalanuvchi rollarini boshqarish | Admin |
| F10 | Bandlik statistikasi va CSV hisobotlar | Admin |

## 2. Nofunksional talablar
Xavfsizlik (RLS, server tekshiruvlari) • Real-time yangilanish • Responsiv interfeys • Tezkorlik (frameworksiz, CDN orqali yagona kutubxona) • Qulaylik (klaviatura, ESC bilan modalni yopish, fokus ko'rsatkichi).

## 3. Ma'lumotlar bazasi (ER-diagramma)
```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "1:1"
  PROFILES ||--o{ BOOKINGS : "yuboradi"
  ROOMS ||--o{ BOOKINGS : "band qilinadi"
  PROFILES { uuid id PK
    text full_name
    text department
    text email
    text role "user | admin" }
  ROOMS { uuid id PK
    text code UK
    text name
    text building
    int floor
    int capacity
    text room_type
    bool has_projector
    bool has_ac
    int has_computers
    bool is_active }
  BOOKINGS { uuid id PK
    uuid room_id FK
    uuid user_id FK
    date booking_date
    text time_slot
    text purpose_type "class | event"
    text title
    text group_or_org
    int attendees
    text status "pending | approved | rejected | cancelled"
    text rejection_reason }
```

## 4. Ariza holatlari (state diagram)
```mermaid
stateDiagram-v2
  [*] --> pending: foydalanuvchi yuboradi
  pending --> approved: admin tasdiqlaydi
  pending --> rejected: admin rad etadi / boshqa ariza tasdiqlandi
  pending --> cancelled: foydalanuvchi bekor qiladi
  approved --> cancelled: foydalanuvchi bekor qiladi
  approved --> rejected: admin qaytarib oladi
  rejected --> approved: admin qayta tasdiqlaydi
```

## 5. Server tomonidagi biznes-qoidalar (triggerlar / indekslar)
1. Bir xona + sana + juftlik uchun faqat bitta **tasdiqlangan** bron (qisman unikal indeks).
2. Bir foydalanuvchi bir xona/vaqtga ikkita faol ariza yubora olmaydi.
3. O'tib ketgan sana/vaqt, yakshanba, 90 kundan keyingi sana — rad etiladi.
4. Ishtirokchilar soni xona sig'imidan oshmasligi kerak.
5. Oddiy foydalanuvchi faqat o'z arizasini bekor qila oladi; rolni faqat admin o'zgartiradi.
6. Ariza tasdiqlanganda shu vaqtga yuborilgan boshqa kutilayotgan arizalar avtomatik rad etiladi.

## 6. Test senariylari
| № | Senariy | Kutilgan natija |
|---|---|---|
| T1 | Mehmon monitoring sahifasini ochadi | Xonalar va bandlik ko'rinadi, "Bron" bosilsa kirish oynasi ochiladi |
| T2 | Noto'g'ri parol bilan kirish | "Email yoki parol noto'g'ri" xabari |
| T3 | Yangi foydalanuvchi ro'yxatdan o'tadi | Profil avtomatik yaratiladi (role = user) |
| T4 | O'tgan sanaga bron qilish | Forma ogohlantiradi, tugma bloklanadi; server ham rad etadi |
| T5 | Yakshanbaga bron qilish | Ogohlantirish, bloklanadi |
| T6 | Sig'imdan ortiq ishtirokchi kiritish | Xato xabari |
| T7 | Band vaqtga bron qilish | Ogohlantirish va muqobil xonalar chiplari |
| T8 | Bir xil arizani ikki marta yuborish | "Allaqachon faol ariza yuborgansiz" |
| T9 | Admin arizani tasdiqlaydi | Holat "Tasdiqlangan", monitoringda xona "Band" (real-time) |
| T10 | Admin bitta vaqtga ikkita arizadan birini tasdiqlaydi | Ikkinchisi avtomatik rad etiladi |
| T11 | Admin sabab bilan rad etadi | Foydalanuvchi kabinetida sabab ko'rinadi |
| T12 | Oddiy foydalanuvchi brauzer konsolida o'z rolini admin qilishga urinadi | RLS/trigger xatosi |
| T13 | Admin bronlari bor xonani o'chiradi | Xato, "nofaol qiling" tavsiyasi |
| T14 | Telefon ekranida ochish | Interfeys moslashadi |
