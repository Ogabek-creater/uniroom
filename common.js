// =====================================================================
//  UniRoom — ikkala sahifa (index / dashboard) uchun umumiy yordamchilar
// =====================================================================
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_CONFIG } from "./config.js";

export const supabase = createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);

/* ---------- Xavfsizlik / matn ---------- */
export function escapeHtml(value = "") {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/* ---------- Toast xabarlari ---------- */
export function showToast(message, type = "info") {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove("toast-error", "toast-success");
  if (type === "error") toast.classList.add("toast-error");
  if (type === "success") toast.classList.add("toast-success");
  toast.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.remove("show"), type === "error" ? 5200 : 3400);
}

/* ---------- Sana yordamchilari (mahalliy vaqt bo'yicha) ---------- */
export function formatDateISO(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseISO(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function getTodayISO() {
  return formatDateISO(new Date());
}

export function addDaysISO(iso, days) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return formatDateISO(d);
}

export function isSundayISO(iso) {
  return parseISO(iso).getDay() === 0;
}

export function formatDateUz(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

export function getWeekDates(baseISO) {
  const d = parseISO(baseISO);
  const day = d.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMon);

  const labels = ["Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"];
  return labels.map((label, i) => {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    const dd = String(cur.getDate()).padStart(2, "0");
    const mm = String(cur.getMonth() + 1).padStart(2, "0");
    return { iso: formatDateISO(cur), label: `${label} (${dd}.${mm})` };
  });
}

/** Berilgan oraliqdagi ish kunlari (yakshanbasiz) soni */
export function countWorkDays(fromISO, toISO) {
  let count = 0;
  let cur = fromISO;
  while (cur <= toISO) {
    if (!isSundayISO(cur)) count += 1;
    cur = addDaysISO(cur, 1);
  }
  return count;
}

/** "08:30 - 09:50" juftligi boshlanish vaqti allaqachon o'tganmi (faqat bugun uchun) */
export function hasSlotStarted(dateISO, slot) {
  if (dateISO !== getTodayISO()) return false;
  const [h, m] = slot.split(" - ")[0].split(":").map(Number);
  const now = new Date();
  return h * 60 + m < now.getHours() * 60 + now.getMinutes();
}

/* ---------- Xatolarni foydalanuvchiga tushunarli qilish ---------- */
export function friendlyDbError(error) {
  if (!error) return "";
  const msg = error.message || "";
  if (error.code === "23505") {
    if (msg.includes("bookings_one_active_per_user_slot")) {
      return "Siz bu xona va vaqt uchun allaqachon faol ariza yuborgansiz.";
    }
    if (msg.includes("bookings_one_approved_per_slot")) {
      return "Bu xona va vaqt uchun boshqa ariza allaqachon tasdiqlangan.";
    }
    if (msg.includes("rooms_code_key")) return "Bunday kodli auditoriya allaqachon mavjud.";
    return "Bunday yozuv allaqachon mavjud.";
  }
  if (error.code === "23503") {
    return "Bu yozuvga bog‘liq ma’lumotlar bor (masalan, bronlar). Uni o‘chirish o‘rniga nofaol qiling.";
  }
  if (error.code === "42501" || /row-level security/i.test(msg)) {
    return msg.includes("row-level") ? "Bu amalni bajarish uchun ruxsatingiz yo‘q." : msg;
  }
  if (/Invalid login credentials/i.test(msg)) return "Email yoki parol noto‘g‘ri.";
  if (/User already registered/i.test(msg)) return "Bu email bilan allaqachon ro‘yxatdan o‘tilgan.";
  if (/Email not confirmed/i.test(msg)) return "Email manzilingiz hali tasdiqlanmagan. Pochtangizni tekshiring.";
  if (/Failed to fetch|NetworkError/i.test(msg)) return "Internet aloqasi yo‘q yoki server javob bermayapti.";
  return msg;
}

/* ---------- Profil ---------- */
export async function fetchProfile(userId) {
  const { data } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  return data ?? null;
}

/* ---------- UI yordamchilari ---------- */
export function debounce(fn, delay = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

/** Modalni ESC tugmasi yoki fon ustiga bosilganda yopish */
export function bindModalDismiss(modalEl, closeFn) {
  modalEl.addEventListener("mousedown", (e) => {
    if (e.target === modalEl) closeFn();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modalEl.classList.contains("active")) closeFn();
  });
}

/* ---------- CSV (Excelda to'g'ri ochiladi, formula in'ektsiyasidan himoyalangan) ---------- */
export function downloadCsv(filename, rows) {
  const safe = (cell) => {
    let s = String(cell ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replaceAll('"', '""')}"`;
  };
  const content = "\uFEFF" + rows.map((row) => row.map(safe).join(",")).join("\n");
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
