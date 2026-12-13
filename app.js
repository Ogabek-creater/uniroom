// =====================================================================
//  UniRoom — Monitoring sahifasi (index.html)
// =====================================================================
import { TIME_SLOTS, ROOM_TYPE_LABELS, BOOKING_RULES } from "./config.js";
import {
  supabase,
  escapeHtml,
  showToast,
  getTodayISO,
  addDaysISO,
  isSundayISO,
  getWeekDates,
  hasSlotStarted,
  friendlyDbError,
  fetchProfile,
  debounce,
  bindModalDismiss,
  downloadCsv,
  formatDateUz
} from "./common.js";

const state = {
  rooms: [],
  bookings: [],          // tanlangan sana bo'yicha
  weeklyBookings: [],    // tanlangan hafta bo'yicha
  user: null,
  profile: null,
  isRegisterMode: false,
  viewMode: "cards",     // 'cards' | 'matrix' | 'weekly'
  detailRoomId: null,
  submitting: false,
  bookingBlocked: false,
  realtimeOk: false
};

const $ = (id) => document.getElementById(id);

const el = {
  navActions: $("navActions"),
  roomsGrid: $("roomsGrid"),
  matrixSection: $("matrixSection"),
  matrixTable: $("matrixTable"),
  weeklySection: $("weeklySection"),
  weeklyRoomSelect: $("weeklyRoomSelect"),
  weeklyRangeLabel: $("weeklyRangeLabel"),
  weeklyTable: $("weeklyTable"),
  weeklyPrevBtn: $("weeklyPrevBtn"),
  weeklyNextBtn: $("weeklyNextBtn"),

  viewCardsBtn: $("viewCardsBtn"),
  viewMatrixBtn: $("viewMatrixBtn"),
  viewWeeklyBtn: $("viewWeeklyBtn"),

  statTotalRooms: $("statTotalRooms"),
  statFreeRooms: $("statFreeRooms"),
  statBookedRooms: $("statBookedRooms"),
  statPendingCount: $("statPendingCount"),

  filterDate: $("filterDate"),
  filterSlot: $("filterSlot"),
  filterBuilding: $("filterBuilding"),
  filterType: $("filterType"),
  filterCapacity: $("filterCapacity"),
  filterSearch: $("filterSearch"),
  filterProjector: $("filterProjector"),
  filterAc: $("filterAc"),
  filterOnlyFree: $("filterOnlyFree"),
  resetFiltersBtn: $("resetFiltersBtn"),
  exportCsvBtn: $("exportCsvBtn"),
  printBtn: $("printBtn"),

  detailModal: $("detailModal"),
  detailModalTitle: $("detailModalTitle"),
  detailModalBody: $("detailModalBody"),
  closeDetailModal: $("closeDetailModal"),
  closeDetailBtn: $("closeDetailBtn"),
  detailBookNowBtn: $("detailBookNowBtn"),

  bookingModal: $("bookingModal"),
  bookingModalTitle: $("bookingModalTitle"),
  closeBookingModal: $("closeBookingModal"),
  cancelBookingBtn: $("cancelBookingBtn"),
  submitBookingBtn: $("submitBookingBtn"),
  bookingForm: $("bookingForm"),
  bookingRoomId: $("bookingRoomId"),
  bookingDate: $("bookingDate"),
  bookingSlot: $("bookingSlot"),
  conflictAlert: $("conflictAlert"),
  bookingPurpose: $("bookingPurpose"),
  bookingTitle: $("bookingTitle"),
  bookingGroup: $("bookingGroup"),
  bookingAttendees: $("bookingAttendees"),
  capacityHint: $("capacityHint"),

  authModal: $("authModal"),
  authModalTitle: $("authModalTitle"),
  closeAuthModal: $("closeAuthModal"),
  authForm: $("authForm"),
  registerNameField: $("registerNameField"),
  registerDeptField: $("registerDeptField"),
  authFullName: $("authFullName"),
  authDept: $("authDept"),
  authEmail: $("authEmail"),
  authPassword: $("authPassword"),
  toggleAuthModeBtn: $("toggleAuthModeBtn"),
  submitAuthBtn: $("submitAuthBtn"),
  forgotPasswordBtn: $("forgotPasswordBtn"),

  recoveryModal: $("recoveryModal"),
  recoveryForm: $("recoveryForm"),
  recoveryPassword: $("recoveryPassword"),
  closeRecoveryModal: $("closeRecoveryModal"),

  archModal: $("archModal"),
  openArchBtn: $("openArchBtn"),
  closeArchModal: $("closeArchModal"),
  closeArchBtn: $("closeArchBtn")
};

/* =====================================================================
 *  Boshlang'ich sozlash
 * ===================================================================== */
function initTimeSlots() {
  if (!el.filterSlot || !el.bookingSlot) return;
  TIME_SLOTS.forEach((slot) => {
    el.filterSlot.append(new Option(slot, slot));
    el.bookingSlot.append(new Option(slot, slot));
  });
}

/* =====================================================================
 *  Autentifikatsiya
 * ===================================================================== */
async function loadSessionAndProfile() {
  const { data: { session } } = await supabase.auth.getSession();
  state.user = session?.user ?? null;
  state.profile = state.user ? await fetchProfile(state.user.id) : null;
  renderNavbar();
}

function renderNavbar() {
  if (!el.navActions) return;

  const live = `<span class="user-chip ${state.realtimeOk ? "chip-live" : "chip-offline"}" id="liveIndicator">${
    state.realtimeOk ? "● Real-time faol" : "○ Real-time ulanmoqda"
  }</span>`;

  if (state.user) {
    const name = state.profile?.full_name || state.user.email;
    const roleBadge = state.profile?.role === "admin" ? " (Admin)" : "";
    el.navActions.innerHTML = `
      ${live}
      <span class="user-chip">${escapeHtml(name)}${roleBadge}</span>
      <a href="./dashboard.html" class="btn btn-primary btn-sm" style="text-decoration:none;">Kabinet</a>
      <button class="btn btn-outline btn-sm" id="logoutBtn" type="button">Chiqish</button>
    `;
    $("logoutBtn")?.addEventListener("click", async () => {
      await supabase.auth.signOut();
      showToast("Tizimdan chiqildi");
    });
  } else {
    el.navActions.innerHTML = `
      ${live}
      <button class="btn btn-outline btn-sm" id="openAuthBtn" type="button">Kirish / Ro‘yxatdan o‘tish</button>
    `;
    $("openAuthBtn")?.addEventListener("click", () => openAuthModal(false));
  }
}

function openAuthModal(register = false) {
  if (!el.authModal) return;
  state.isRegisterMode = register;
  if (el.authModalTitle) el.authModalTitle.textContent = register ? "Ro‘yxatdan o‘tish" : "Tizimga kirish";
  if (el.submitAuthBtn) el.submitAuthBtn.textContent = register ? "Ro‘yxatdan o‘tish" : "Kirish";
  if (el.toggleAuthModeBtn) {
    el.toggleAuthModeBtn.textContent = register ? "Kirish sahifasiga qaytish" : "Ro‘yxatdan o‘tish";
  }
  if (el.registerNameField) el.registerNameField.style.display = register ? "flex" : "none";
  if (el.registerDeptField) el.registerDeptField.style.display = register ? "flex" : "none";
  if (el.authFullName) el.authFullName.required = register;
  if (el.forgotPasswordBtn) el.forgotPasswordBtn.style.display = register ? "none" : "block";
  el.authModal.classList.add("active");
}

function closeAuthModalFn() {
  if (!el.authModal) return;
  el.authModal.classList.remove("active");
  el.authForm?.reset();
}

el.closeAuthModal?.addEventListener("click", closeAuthModalFn);
el.toggleAuthModeBtn?.addEventListener("click", () => openAuthModal(!state.isRegisterMode));
if (el.authModal) bindModalDismiss(el.authModal, closeAuthModalFn);

el.authForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = el.authEmail?.value.trim() || "";
  const password = el.authPassword?.value || "";
  if (el.submitAuthBtn) el.submitAuthBtn.disabled = true;

  try {
    if (state.isRegisterMode) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: el.authFullName?.value.trim() || "",
            department: el.authDept?.value.trim() || ""
          }
        }
      });
      if (error) throw error;

      closeAuthModalFn();
      if (data.session) {
        showToast("Hisob yaratildi! Tizimga kirdingiz.", "success");
      } else {
        showToast("Hisob yaratildi. Emailingizga yuborilgan havola orqali manzilni tasdiqlang.", "success");
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      closeAuthModalFn();
      showToast("Xush kelibsiz!", "success");
    }
  } catch (error) {
    showToast(friendlyDbError(error), "error");
  } finally {
    if (el.submitAuthBtn) el.submitAuthBtn.disabled = false;
  }
});

el.forgotPasswordBtn?.addEventListener("click", async () => {
  const email = el.authEmail?.value.trim() || "";
  if (!email) {
    showToast("Avval email manzilingizni kiriting", "error");
    el.authEmail?.focus();
    return;
  }
  const redirectTo = window.location.origin + window.location.pathname;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) {
    showToast(friendlyDbError(error), "error");
    return;
  }
  showToast("Parolni tiklash havolasi emailingizga yuborildi", "success");
});

function closeRecoveryModalFn() {
  if (!el.recoveryModal) return;
  el.recoveryModal.classList.remove("active");
  el.recoveryForm?.reset();
}

el.closeRecoveryModal?.addEventListener("click", closeRecoveryModalFn);
if (el.recoveryModal) bindModalDismiss(el.recoveryModal, closeRecoveryModalFn);

el.recoveryForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await supabase.auth.updateUser({ password: el.recoveryPassword?.value || "" });
  if (error) {
    showToast(friendlyDbError(error), "error");
    return;
  }
  closeRecoveryModalFn();
  showToast("Parol muvaffaqiyatli yangilandi", "success");
});

function closeArchModalFn() {
  el.archModal?.classList.remove("active");
}

el.openArchBtn?.addEventListener("click", () => el.archModal?.classList.add("active"));
el.closeArchModal?.addEventListener("click", closeArchModalFn);
el.closeArchBtn?.addEventListener("click", closeArchModalFn);
if (el.archModal) bindModalDismiss(el.archModal, closeArchModalFn);

/* =====================================================================
 *  Ma'lumotlarni yuklash
 * ===================================================================== */
async function fetchRooms() {
  const { data, error } = await supabase
    .from("rooms")
    .select("*")
    .eq("is_active", true)
    .order("building", { ascending: true })
    .order("code", { ascending: true });

  if (error) {
    if (el.roomsGrid) {
      el.roomsGrid.innerHTML = `<div class="empty-state">Auditoriyalarni yuklab bo‘lmadi: ${escapeHtml(friendlyDbError(error))}</div>`;
    }
    showToast("Auditoriyalarni yuklashda xato: " + friendlyDbError(error), "error");
    return false;
  }

  state.rooms = data || [];
  if (!state.rooms.length) {
    showToast("Auditoriyalar jadvali bo‘sh — supabase/schema.sql skriptini ishga tushiring", "error");
  }
  populateBuildingFilter();
  populateWeeklyRoomSelect();
  return true;
}

function populateBuildingFilter() {
  if (!el.filterBuilding) return;
  const current = el.filterBuilding.value;
  const buildings = [...new Set(state.rooms.map((r) => r.building))];
  el.filterBuilding.innerHTML = `<option value="all">Barcha binolar</option>`;
  buildings.forEach((b) => el.filterBuilding.append(new Option(b, b)));
  if (buildings.includes(current)) el.filterBuilding.value = current;
}

function populateWeeklyRoomSelect() {
  if (!el.weeklyRoomSelect) return;
  const current = el.weeklyRoomSelect.value;
  el.weeklyRoomSelect.innerHTML = state.rooms
    .map((r) => `<option value="${r.id}">${escapeHtml(r.code)} — ${escapeHtml(r.name)} (${escapeHtml(r.building)})</option>`)
    .join("");
  if (current && state.rooms.some((r) => r.id === current)) el.weeklyRoomSelect.value = current;
}

async function fetchBookingsOn(dateStr) {
  const { data, error } = await supabase
    .from("bookings")
    .select("*")
    .eq("booking_date", dateStr)
    .in("status", ["pending", "approved"]);

  if (error) {
    showToast("Bron ma’lumotlarini olishda xato: " + friendlyDbError(error), "error");
    return null;
  }
  return data || [];
}

async function fetchBookingsForDate(dateStr) {
  const data = await fetchBookingsOn(dateStr);
  if (data) state.bookings = data;
}

async function fetchWeeklyBookings(baseDateStr) {
  const week = getWeekDates(baseDateStr);
  const startIso = week[0].iso;
  const endIso = week[week.length - 1].iso;
  if (el.weeklyRangeLabel) {
    el.weeklyRangeLabel.textContent = `${formatDateUz(startIso)} — ${formatDateUz(endIso)}`;
  }

  const { data, error } = await supabase
    .from("bookings")
    .select("*")
    .gte("booking_date", startIso)
    .lte("booking_date", endIso)
    .in("status", ["pending", "approved"]);

  if (error) {
    showToast("Haftalik jadvalni yuklashda xato: " + friendlyDbError(error), "error");
    return;
  }
  state.weeklyBookings = data || [];
}

/** Joriy ko'rinishga mos ma'lumotlarni qayta yuklab, ekranni yangilaydi */
async function refreshData() {
  const date = el.filterDate?.value || getTodayISO();
  const tasks = [fetchBookingsForDate(date)];
  if (state.viewMode === "weekly") tasks.push(fetchWeeklyBookings(date));
  await Promise.all(tasks);
  renderAll();
}

/* =====================================================================
 *  Filtrlash va hisoblash
 * ===================================================================== */
function getRoomBookings(roomId) {
  return state.bookings.filter((b) => b.room_id === roomId);
}

function isRoomBookedForSelectedSlot(roomId, selectedSlot) {
  const roomBookings = getRoomBookings(roomId);
  if (selectedSlot === "all") return roomBookings.some((b) => b.status === "approved");
  return roomBookings.some((b) => b.status === "approved" && b.time_slot === selectedSlot);
}

function getFilteredRooms() {
  const selectedSlot = el.filterSlot?.value || "all";
  const building = el.filterBuilding?.value || "all";
  const type = el.filterType?.value || "all";
  const minCap = Number(el.filterCapacity?.value || 0);
  const query = (el.filterSearch?.value || "").trim().toLowerCase();

  return state.rooms.filter((room) => {
    if (building !== "all" && room.building !== building) return false;
    if (type !== "all" && room.room_type !== type) return false;
    if (minCap > 0 && room.capacity < minCap) return false;
    if (el.filterProjector?.checked && !room.has_projector) return false;
    if (el.filterAc?.checked && !room.has_ac) return false;

    if (query) {
      const hay = `${room.code} ${room.name} ${room.building}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }

    if (el.filterOnlyFree?.checked && isRoomBookedForSelectedSlot(room.id, selectedSlot)) return false;
    return true;
  });
}

/* =====================================================================
 *  Ko'rinishlar
 * ===================================================================== */
function renderStats(filteredRooms) {
  const selectedSlot = el.filterSlot?.value || "all";
  const bookedCount = filteredRooms.filter((r) => isRoomBookedForSelectedSlot(r.id, selectedSlot)).length;

  if (el.statTotalRooms) el.statTotalRooms.textContent = state.rooms.length;
  if (el.statFreeRooms) el.statFreeRooms.textContent = filteredRooms.length - bookedCount;
  if (el.statBookedRooms) el.statBookedRooms.textContent = bookedCount;
  if (el.statPendingCount) {
    el.statPendingCount.textContent = state.bookings.filter((b) => b.status === "pending").length;
  }
}

function renderAll() {
  const filtered = getFilteredRooms();
  renderStats(filtered);
  renderCards(filtered);
  renderMatrix(filtered);
  renderWeekly();
}

function renderCards(filtered) {
  if (!el.roomsGrid) return;

  if (!filtered.length) {
    el.roomsGrid.innerHTML = `<div class="empty-state">Tanlangan filtrlarga mos auditoriya topilmadi.</div>`;
    return;
  }

  const selectedSlot = el.filterSlot?.value || "all";

  el.roomsGrid.innerHTML = filtered.map((room) => {
    const roomBookings = getRoomBookings(room.id);
    const approvedBookings = roomBookings.filter((b) => b.status === "approved");
    const pendingCount = roomBookings.filter((b) => b.status === "pending").length;
    const isBooked = isRoomBookedForSelectedSlot(room.id, selectedSlot);

    const statusBadge = isBooked
      ? `<span class="badge badge-booked">Band</span>`
      : `<span class="badge badge-available">Bo‘sh</span>`;

    const specs = [
      `<span class="spec-pill">Sig‘im: ${room.capacity} kishi</span>`,
      `<span class="spec-pill">${room.floor}-qavat</span>`,
      room.has_projector ? `<span class="spec-pill">Proyektor</span>` : "",
      room.has_ac ? `<span class="spec-pill">Konditsioner</span>` : "",
      room.has_computers > 0 ? `<span class="spec-pill">${room.has_computers} ta PK</span>` : ""
    ].filter(Boolean).join("");

    const slotTags = TIME_SLOTS.map((slot) => {
      const taken = approvedBookings.some((b) => b.time_slot === slot);
      const waiting = !taken && roomBookings.some((b) => b.status === "pending" && b.time_slot === slot);
      const cls = taken ? "slot-taken" : waiting ? "slot-pending" : "slot-free";
      return `<span class="slot-tag ${cls}">${slot}</span>`;
    }).join("");

    const first = approvedBookings[0];
    let hint = first
      ? `Band: ${escapeHtml(first.title)} (${escapeHtml(first.time_slot)})`
      : "Tanlangan sanada tasdiqlangan bandlik yo‘q";
    if (pendingCount) hint += ` • ${pendingCount} ta ariza kutilmoqda`;

    return `
      <article class="room-card">
        <div>
          <div class="room-top">
            <div>
              <span class="room-code">${escapeHtml(room.code)} • ${escapeHtml(room.building)}</span>
              <h3 class="room-title">${escapeHtml(room.name)}</h3>
              <div class="room-sub">${ROOM_TYPE_LABELS[room.room_type] || escapeHtml(room.room_type)}</div>
            </div>
            ${statusBadge}
          </div>
          <div class="room-specs" style="margin-top: 12px;">${specs}</div>
          <div class="slot-list" style="margin-top: 14px;">${slotTags}</div>
        </div>
        <div class="room-footer">
          <div class="booked-info">${hint}</div>
          <div class="room-actions-row">
            <button class="btn btn-outline btn-sm" type="button" data-detail-room="${room.id}">Pasport</button>
            <button class="btn btn-primary btn-sm" type="button" data-book-room="${room.id}">Bron</button>
          </div>
        </div>
      </article>
    `;
  }).join("");

  el.roomsGrid.querySelectorAll("[data-book-room]").forEach((btn) => {
    btn.addEventListener("click", () => openBookingModal(btn.dataset.bookRoom));
  });
  el.roomsGrid.querySelectorAll("[data-detail-room]").forEach((btn) => {
    btn.addEventListener("click", () => openDetailModal(btn.dataset.detailRoom));
  });
}

function renderMatrix(filtered) {
  if (!el.matrixTable) return;

  if (!filtered.length) {
    el.matrixTable.innerHTML = `<tbody><tr><td style="padding:28px;text-align:center;">Auditoriya topilmadi.</td></tr></tbody>`;
    return;
  }

  const headHtml = `
    <thead><tr>
      <th>Auditoriya</th>
      ${TIME_SLOTS.map((slot) => `<th>${slot}</th>`).join("")}
    </tr></thead>`;

  const bodyHtml = filtered.map((room) => {
    const roomBookings = getRoomBookings(room.id);

    const cells = TIME_SLOTS.map((slot) => {
      const approved = roomBookings.find((b) => b.time_slot === slot && b.status === "approved");
      if (approved) {
        return `
          <td class="matrix-cell-booked">
            <span class="cell-title">${escapeHtml(approved.title)}</span>
            <span class="cell-meta">${escapeHtml(approved.group_or_org || "Band")}</span>
          </td>`;
      }
      const pending = roomBookings.find((b) => b.time_slot === slot && b.status === "pending");
      if (pending) {
        return `
          <td class="matrix-cell-pending" data-matrix-book="${room.id}" data-matrix-slot="${slot}" style="cursor:pointer;">
            <span class="cell-title">Ariza kutilmoqda</span>
            <span class="cell-meta">+ So‘rov qoldirish</span>
          </td>`;
      }
      return `<td class="matrix-cell-free" data-matrix-book="${room.id}" data-matrix-slot="${slot}">+ Bo‘sh (Bron)</td>`;
    }).join("");

    return `
      <tr>
        <td>
          <strong>${escapeHtml(room.code)}</strong> — ${escapeHtml(room.name)}<br/>
          <span class="cell-meta">${escapeHtml(room.building)}, ${room.capacity} o‘rin</span>
        </td>
        ${cells}
      </tr>`;
  }).join("");

  el.matrixTable.innerHTML = `${headHtml}<tbody>${bodyHtml}</tbody>`;

  el.matrixTable.querySelectorAll("[data-matrix-book]").forEach((cell) => {
    cell.addEventListener("click", () => openBookingModal(cell.dataset.matrixBook, cell.dataset.matrixSlot));
  });
}

function renderWeekly() {
  if (!el.weeklyTable || !el.weeklyRoomSelect) return;
  const roomId = el.weeklyRoomSelect.value;
  if (!roomId) return;

  const weekDays = getWeekDates(el.filterDate?.value || getTodayISO());
  if (el.weeklyRangeLabel) {
    el.weeklyRangeLabel.textContent = `${formatDateUz(weekDays[0].iso)} — ${formatDateUz(weekDays[weekDays.length - 1].iso)}`;
  }

  const headHtml = `
    <thead><tr>
      <th>Juftlik</th>
      ${weekDays.map((d) => `<th>${d.label}</th>`).join("")}
    </tr></thead>`;

  const bodyHtml = TIME_SLOTS.map((slot) => {
    const dayCells = weekDays.map((d) => {
      const approved = state.weeklyBookings.find(
        (b) => b.room_id === roomId && b.booking_date === d.iso && b.time_slot === slot && b.status === "approved"
      );
      if (approved) {
        return `
          <td class="matrix-cell-booked">
            <span class="cell-title">${escapeHtml(approved.title)}</span>
            <span class="cell-meta">${escapeHtml(approved.group_or_org || "Tasdiqlangan")}</span>
          </td>`;
      }
      const pending = state.weeklyBookings.find(
        (b) => b.room_id === roomId && b.booking_date === d.iso && b.time_slot === slot && b.status === "pending"
      );
      if (pending) {
        return `
          <td class="matrix-cell-pending" data-weekly-book="${roomId}" data-weekly-date="${d.iso}" data-weekly-slot="${slot}" style="cursor:pointer;">
            <span class="cell-title">Kutilmoqda</span>
            <span class="cell-meta">${escapeHtml(pending.title)}</span>
          </td>`;
      }
      return `<td class="matrix-cell-free" data-weekly-book="${roomId}" data-weekly-date="${d.iso}" data-weekly-slot="${slot}">+ Bo‘sh</td>`;
    }).join("");

    return `<tr><td><strong>${slot}</strong></td>${dayCells}</tr>`;
  }).join("");

  el.weeklyTable.innerHTML = `${headHtml}<tbody>${bodyHtml}</tbody>`;

  el.weeklyTable.querySelectorAll("[data-weekly-book]").forEach((cell) => {
    cell.addEventListener("click", () => {
      openBookingModal(cell.dataset.weeklyBook, cell.dataset.weeklySlot, cell.dataset.weeklyDate);
    });
  });
}

function setViewMode(mode) {
  state.viewMode = mode;
  el.viewCardsBtn?.classList.toggle("active", mode === "cards");
  el.viewMatrixBtn?.classList.toggle("active", mode === "matrix");
  el.viewWeeklyBtn?.classList.toggle("active", mode === "weekly");

  if (el.roomsGrid) el.roomsGrid.style.display = mode === "cards" ? "grid" : "none";
  if (el.matrixSection) el.matrixSection.style.display = mode === "matrix" ? "block" : "none";
  if (el.weeklySection) el.weeklySection.style.display = mode === "weekly" ? "block" : "none";
}

el.viewCardsBtn?.addEventListener("click", () => setViewMode("cards"));
el.viewMatrixBtn?.addEventListener("click", () => setViewMode("matrix"));
el.viewWeeklyBtn?.addEventListener("click", async () => {
  setViewMode("weekly");
  await fetchWeeklyBookings(el.filterDate?.value || getTodayISO());
  renderWeekly();
});
el.weeklyRoomSelect?.addEventListener("change", renderWeekly);

async function shiftWeek(deltaDays) {
  if (!el.filterDate) return;
  el.filterDate.value = addDaysISO(el.filterDate.value || getTodayISO(), deltaDays);
  await refreshData();
}
el.weeklyPrevBtn?.addEventListener("click", () => shiftWeek(-7));
el.weeklyNextBtn?.addEventListener("click", () => shiftWeek(7));

/* =====================================================================
 *  Auditoriya pasporti
 * ===================================================================== */
function openDetailModal(roomId) {
  if (!el.detailModal || !el.detailModalBody) return;
  const room = state.rooms.find((r) => r.id === roomId);
  if (!room) return;
  state.detailRoomId = room.id;

  const dateVal = el.filterDate?.value || getTodayISO();
  const roomBookings = getRoomBookings(room.id);

  if (el.detailModalTitle) el.detailModalTitle.textContent = `${room.code} — ${room.name}`;

  const timelineHtml = TIME_SLOTS.map((slot) => {
    const approved = roomBookings.find((b) => b.time_slot === slot && b.status === "approved");
    const pending = roomBookings.find((b) => b.time_slot === slot && b.status === "pending");

    let statusText = `<span class="badge badge-available">Bo‘sh</span>`;
    let infoText = "Bron qilish mumkin";

    if (approved) {
      statusText = `<span class="badge badge-booked">Tasdiqlangan</span>`;
      infoText = `${escapeHtml(approved.title)} (${escapeHtml(approved.group_or_org || "—")})`;
    } else if (pending) {
      statusText = `<span class="badge badge-pending">Kutilmoqda</span>`;
      infoText = `${escapeHtml(pending.title)} (Ariza)`;
    }

    return `
      <div class="timeline-item">
        <div><strong>${slot}</strong><br/><span class="cell-meta">${infoText}</span></div>
        ${statusText}
      </div>`;
  }).join("");

  el.detailModalBody.innerHTML = `
    <div class="detail-grid">
      <div><strong>Bino:</strong> ${escapeHtml(room.building)}</div>
      <div><strong>Qavat:</strong> ${room.floor}-qavat</div>
      <div><strong>Turi:</strong> ${ROOM_TYPE_LABELS[room.room_type] || escapeHtml(room.room_type)}</div>
      <div><strong>Sig‘im:</strong> ${room.capacity} kishi</div>
      <div><strong>Proyektor:</strong> ${room.has_projector ? "Mavjud" : "Yo‘q"}</div>
      <div><strong>Konditsioner:</strong> ${room.has_ac ? "Mavjud" : "Yo‘q"}</div>
      <div><strong>Kompyuterlar:</strong> ${room.has_computers} ta</div>
      <div><strong>Sana:</strong> ${escapeHtml(formatDateUz(dateVal))}</div>
    </div>
    ${room.notes ? `<p style="font-size:0.84rem;color:var(--text-muted);"><strong>Izoh:</strong> ${escapeHtml(room.notes)}</p>` : ""}
    <div style="display:flex;flex-direction:column;gap:8px;">
      <strong style="font-size:0.88rem;">${escapeHtml(formatDateUz(dateVal))} sanasi bo‘yicha juftliklar:</strong>
      ${timelineHtml}
    </div>`;

  el.detailModal.classList.add("active");
}

function closeDetailModalFn() {
  el.detailModal?.classList.remove("active");
}

el.closeDetailModal?.addEventListener("click", closeDetailModalFn);
el.closeDetailBtn?.addEventListener("click", closeDetailModalFn);
if (el.detailModal) bindModalDismiss(el.detailModal, closeDetailModalFn);
el.detailBookNowBtn?.addEventListener("click", () => {
  const id = state.detailRoomId;
  closeDetailModalFn();
  if (id) openBookingModal(id);
});

/* =====================================================================
 *  Bron qilish
 * ===================================================================== */
function setBookingRoom(room) {
  if (el.bookingRoomId) el.bookingRoomId.value = room.id;
  if (el.bookingModalTitle) el.bookingModalTitle.textContent = `Bron qilish: ${room.code} — ${room.name}`;
  if (el.bookingAttendees) el.bookingAttendees.max = room.capacity;
  if (el.capacityHint) el.capacityHint.textContent = `(xona sig‘imi: ${room.capacity})`;
}

let conflictToken = 0;

async function checkConflictAndAlternatives() {
  const token = ++conflictToken;
  const roomId = el.bookingRoomId?.value;
  const dateVal = el.bookingDate?.value;
  const slotVal = el.bookingSlot?.value;
  if (!roomId || !dateVal || !slotVal) return;

  const messages = [];
  let blocked = false;
  const today = getTodayISO();

  if (dateVal < today) {
    messages.push("<strong>Diqqat:</strong> O‘tib ketgan sanaga bron qilib bo‘lmaydi.");
    blocked = true;
  } else if (isSundayISO(dateVal)) {
    messages.push("<strong>Diqqat:</strong> Yakshanba — dam olish kuni, bron qilinmaydi.");
    blocked = true;
  } else if (hasSlotStarted(dateVal, slotVal)) {
    messages.push("<strong>Diqqat:</strong> Bu juftlik vaqti allaqachon boshlangan.");
    blocked = true;
  } else if (dateVal > addDaysISO(today, BOOKING_RULES.maxDaysAhead)) {
    messages.push(`<strong>Diqqat:</strong> Bron faqat ${BOOKING_RULES.maxDaysAhead} kun oldindan qilinadi.`);
    blocked = true;
  }

  const dayBookings = dateVal === (el.filterDate?.value || today)
    ? state.bookings
    : (await fetchBookingsOn(dateVal)) || [];
  if (token !== conflictToken) return;

  const sameSlot = (b) => b.booking_date === dateVal && b.time_slot === slotVal;
  const approvedConflict = dayBookings.find((b) => b.room_id === roomId && sameSlot(b) && b.status === "approved");
  const pendingConflict = dayBookings.find((b) => b.room_id === roomId && sameSlot(b) && b.status === "pending");

  if (approvedConflict) {
    messages.push(`<strong>Diqqat:</strong> Tanlangan vaqtda bu xona <em>"${escapeHtml(approvedConflict.title)}"</em> uchun tasdiqlangan holda band.`);
    blocked = true;
  } else if (pendingConflict) {
    messages.push(`<strong>Eslatma:</strong> Bu vaqt uchun avval ariza yuborilgan (<em>"${escapeHtml(pendingConflict.title)}"</em>). Dispetcher faqat bittasini tasdiqlaydi.`);
  }

  let altHtml = "";
  if (approvedConflict || pendingConflict) {
    const need = Number(el.bookingAttendees?.value || 0);
    const alternatives = state.rooms
      .filter((r) => {
        if (r.id === roomId || r.capacity < need) return false;
        return !dayBookings.some((b) => b.room_id === r.id && sameSlot(b) && b.status === "approved");
      })
      .sort((a, b) => a.capacity - b.capacity)
      .slice(0, 4);

    altHtml = alternatives.length
      ? `<div class="cell-meta" style="margin-top:8px;">Muqobil bo‘sh xonalar:</div>
         <div class="alt-rooms-list">${alternatives.map((a) =>
           `<button type="button" class="alt-chip" data-pick-alt="${a.id}">${escapeHtml(a.code)} (${a.capacity} o‘rin)</button>`
         ).join("")}</div>`
      : `<div class="cell-meta" style="margin-top:6px;">Bu vaqtda boshqa bo‘sh auditoriyalar qolmagan.</div>`;
  }

  state.bookingBlocked = blocked;
  if (el.submitBookingBtn) el.submitBookingBtn.disabled = blocked || state.submitting;

  if (!el.conflictAlert) return;
  if (!messages.length) {
    el.conflictAlert.style.display = "none";
    el.conflictAlert.innerHTML = "";
    return;
  }

  el.conflictAlert.innerHTML = `${messages.join("<br/>")}${altHtml}`;
  el.conflictAlert.style.display = "block";

  el.conflictAlert.querySelectorAll("[data-pick-alt]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const altRoom = state.rooms.find((r) => r.id === chip.dataset.pickAlt);
      if (!altRoom) return;
      setBookingRoom(altRoom);
      checkConflictAndAlternatives();
      showToast(`${altRoom.code} auditoriyasi tanlandi`);
    });
  });
}

function openBookingModal(roomId, presetSlot = null, presetDate = null) {
  if (!el.bookingModal) return;
  if (!state.user) {
    showToast("Auditoriyani bron qilish uchun avval tizimga kiring");
    openAuthModal(false);
    return;
  }

  const room = state.rooms.find((r) => r.id === roomId);
  if (!room) return;

  const today = getTodayISO();
  setBookingRoom(room);

  if (el.bookingDate) {
    el.bookingDate.min = today;
    el.bookingDate.max = addDaysISO(today, BOOKING_RULES.maxDaysAhead);
    let date = presetDate || el.filterDate?.value || today;
    if (date < today) date = today;
    el.bookingDate.value = date;
  }

  if (el.bookingSlot) {
    if (presetSlot) el.bookingSlot.value = presetSlot;
    else if (el.filterSlot?.value && el.filterSlot.value !== "all") el.bookingSlot.value = el.filterSlot.value;
  }

  if (state.profile?.department && el.bookingGroup && !el.bookingGroup.value) {
    el.bookingGroup.value = state.profile.department;
  }

  checkConflictAndAlternatives();
  el.bookingModal.classList.add("active");
}

function closeBookingModalFn() {
  if (!el.bookingModal) return;
  el.bookingModal.classList.remove("active");
  if (el.conflictAlert) {
    el.conflictAlert.style.display = "none";
    el.conflictAlert.innerHTML = "";
  }
  el.bookingForm?.reset();
  if (el.submitBookingBtn) el.submitBookingBtn.disabled = false;
}

el.closeBookingModal?.addEventListener("click", closeBookingModalFn);
el.cancelBookingBtn?.addEventListener("click", closeBookingModalFn);
if (el.bookingModal) bindModalDismiss(el.bookingModal, closeBookingModalFn);
el.bookingDate?.addEventListener("change", checkConflictAndAlternatives);
el.bookingSlot?.addEventListener("change", checkConflictAndAlternatives);
el.bookingAttendees?.addEventListener("input", debounce(checkConflictAndAlternatives, 180));

el.bookingForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.user || state.submitting) return;

  await checkConflictAndAlternatives();
  if (state.bookingBlocked) {
    showToast("Tanlangan vaqt uchun bron qilib bo‘lmaydi. Ogohlantirishni o‘qing.", "error");
    return;
  }

  const room = state.rooms.find((r) => r.id === el.bookingRoomId?.value);
  const attendees = el.bookingAttendees?.value ? Number(el.bookingAttendees.value) : null;
  if (room && attendees && attendees > room.capacity) {
    showToast(`Ishtirokchilar soni xona sig‘imidan (${room.capacity}) oshib ketdi`, "error");
    return;
  }

  const payload = {
    room_id: el.bookingRoomId?.value,
    user_id: state.user.id,
    booking_date: el.bookingDate?.value,
    time_slot: el.bookingSlot?.value,
    purpose_type: el.bookingPurpose?.value,
    title: el.bookingTitle?.value.trim() || "",
    group_or_org: el.bookingGroup?.value.trim() || "",
    attendees,
    status: "pending"
  };

  state.submitting = true;
  if (el.submitBookingBtn) {
    el.submitBookingBtn.disabled = true;
    el.submitBookingBtn.textContent = "Yuborilmoqda...";
  }

  const { error } = await supabase.from("bookings").insert(payload);

  state.submitting = false;
  if (el.submitBookingBtn) {
    el.submitBookingBtn.textContent = "So‘rov yuborish";
    el.submitBookingBtn.disabled = false;
  }

  if (error) {
    showToast("Bron yuborishda xato: " + friendlyDbError(error), "error");
    return;
  }

  closeBookingModalFn();
  showToast("Bron so‘rovi yuborildi (dispetcher tasdiqlashi kutilmoqda)", "success");
  await refreshData();
});

/* =====================================================================
 *  Filtrlar, Eksport va Realtime
 * ===================================================================== */
document.querySelectorAll("#quickChips .quick-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#quickChips .quick-chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");

    if (el.filterType) el.filterType.value = "all";
    if (el.filterCapacity) el.filterCapacity.value = "";
    if (el.filterProjector) el.filterProjector.checked = false;
    if (el.filterAc) el.filterAc.checked = false;
    if (el.filterOnlyFree) el.filterOnlyFree.checked = false;
    if (el.filterSlot) el.filterSlot.value = "all";

    const preset = chip.dataset.preset;
    if (preset === "free-now" && el.filterOnlyFree) {
      el.filterOnlyFree.checked = true;
    } else if (preset === "large" && el.filterCapacity) {
      el.filterCapacity.value = "50";
    } else if (preset === "computer" && el.filterType) {
      el.filterType.value = "computer";
    } else if (preset === "comfort" && el.filterProjector && el.filterAc) {
      el.filterProjector.checked = true;
      el.filterAc.checked = true;
    } else if (preset === "morning" && el.filterSlot && TIME_SLOTS[0]) {
      el.filterSlot.value = TIME_SLOTS[0];
    } else if (preset === "afternoon" && el.filterSlot && TIME_SLOTS[3]) {
      el.filterSlot.value = TIME_SLOTS[3];
    }

    renderAll();
  });
});

const onFilterChange = () => renderAll();

[
  el.filterSlot,
  el.filterBuilding,
  el.filterType,
  el.filterProjector,
  el.filterAc,
  el.filterOnlyFree
].forEach((input) => input?.addEventListener("change", onFilterChange));

[el.filterCapacity, el.filterSearch].forEach((input) => {
  input?.addEventListener("input", debounce(onFilterChange, 150));
});

el.filterDate?.addEventListener("change", async () => {
  if (!el.filterDate.value) {
    el.filterDate.value = getTodayISO();
  }
  await refreshData();
});

el.resetFiltersBtn?.addEventListener("click", async () => {
  if (el.filterDate) el.filterDate.value = getTodayISO();
  if (el.filterSlot) el.filterSlot.value = "all";
  if (el.filterBuilding) el.filterBuilding.value = "all";
  if (el.filterType) el.filterType.value = "all";
  if (el.filterCapacity) el.filterCapacity.value = "";
  if (el.filterSearch) el.filterSearch.value = "";
  if (el.filterProjector) el.filterProjector.checked = false;
  if (el.filterAc) el.filterAc.checked = false;
  if (el.filterOnlyFree) el.filterOnlyFree.checked = false;
  document.querySelectorAll("#quickChips .quick-chip").forEach((c, idx) => {
    c.classList.toggle("active", idx === 0);
  });
  await refreshData();
});

el.exportCsvBtn?.addEventListener("click", () => {
  const filtered = getFilteredRooms();
  const dateStr = el.filterDate?.value || getTodayISO();
  const rows = [
    ["Sana", "Kod", "Auditoriya", "Bino", "Qavat", "Sigim", "Turi", "Tasdiqlangan bronlar"]
  ];

  filtered.forEach((r) => {
    const approved = getRoomBookings(r.id)
      .filter((b) => b.status === "approved")
      .map((b) => `${b.time_slot}: ${b.title} (${b.group_or_org || "-"})`)
      .join(" | ");

    rows.push([
      dateStr,
      r.code,
      r.name,
      r.building,
      r.floor,
      r.capacity,
      ROOM_TYPE_LABELS[r.room_type] || r.room_type,
      approved || "Bo‘sh"
    ]);
  });

  downloadCsv(`auditoriyalar-monitoring-${dateStr}.csv`, rows);
  showToast("CSV hisobot yuklab olindi", "success");
});

el.printBtn?.addEventListener("click", () => window.print());

function subscribeRealtime() {
  supabase
    .channel("public-bookings-realtime")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "bookings" },
      debounce(async () => {
        await refreshData();
      }, 200)
    )
    .subscribe((status) => {
      state.realtimeOk = status === "SUBSCRIBED";
      renderNavbar();
    });
}

/* =====================================================================
 *  Ishga tushirish (Init)
 * ===================================================================== */
(async function init() {
  initTimeSlots();
  if (el.filterDate) el.filterDate.value = getTodayISO();

  supabase.auth.onAuthStateChange(async (event) => {
    await loadSessionAndProfile();
    if (event === "PASSWORD_RECOVERY" && el.recoveryModal) {
      el.recoveryModal.classList.add("active");
    }
  });

  await loadSessionAndProfile();
  const roomsLoaded = await fetchRooms();
  await fetchBookingsForDate(el.filterDate?.value || getTodayISO());
  if (state.viewMode === "weekly") {
    await fetchWeeklyBookings(el.filterDate?.value || getTodayISO());
  }
  renderAll();
  if (roomsLoaded) {
    subscribeRealtime();
  }
})();