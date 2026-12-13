// =====================================================================
//  UniRoom — umumiy sozlamalar
//  Eslatma: anonKey (publishable key) frontendda ochiq turishi normal holat,
//  ma'lumotlar xavfsizligi bazadagi RLS siyosatlari bilan ta'minlanadi
//  (qarang: supabase/schema.sql).
// =====================================================================

export const SUPABASE_CONFIG = {
  url: "https://hmpupiumkficafwnogfv.supabase.co",
  anonKey: "sb_publishable_0UqJy-9JtNEBl8gVYc_UxA_nwYQTKuU"
};

// Eslatma: bu ro'yxat supabase/schema.sql dagi bookings.time_slot CHECK
// cheklovi bilan bir xil bo'lishi shart.
export const TIME_SLOTS = [
  "08:30 - 09:50",
  "10:00 - 11:20",
  "11:30 - 12:50",
  "14:00 - 15:20",
  "15:30 - 16:50"
];

export const BOOKING_RULES = {
  maxDaysAhead: 90,       // necha kun oldindan bron qilish mumkin (SQL triggerda ham 90)
  pageSize: 15,           // dispetcher jadvalida bir sahifadagi qatorlar
  autoRefreshMs: 60000    // real-time uzilganda zaxira yangilash intervali
};



export const ROOM_TYPE_LABELS = {
  lecture: "Ma'ruza zali",
  lab: "Laboratoriya",
  computer: "Kompyuter xonasi",
  conference: "Konferensiya / Seminar"
};

export const PURPOSE_LABELS = {
  class: "O‘quv mashg‘uloti",
  event: "Tadbir"
};

export const STATUS_LABELS = {
  available: "Bo‘sh",
  booked: "Band",
  pending: "Kutilmoqda",
  approved: "Tasdiqlangan",
  rejected: "Rad etilgan",
  cancelled: "Bekor qilingan"
};

export const ROLE_LABELS = {
  user: "Foydalanuvchi",
  admin: "Administrator"
};
