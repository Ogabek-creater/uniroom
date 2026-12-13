import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_CONFIG, STATUS_LABELS } from "./config.js";

const supabase = createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);

const state = {
  user: null,
  profile: null,
  rooms: [],
  myBookings: [],
  allBookings: []
};

const $ = (id) => document.getElementById(id);

const el = {
  navActions: $("navActions"),
  dashNavLink: $("dashNavLink"),
  dashTitle: $("dashTitle"),
  dashSubtitle: $("dashSubtitle"),
  guestNotice: $("guestNotice"),
  dashContent: $("dashContent"),
  myBookingsBody: $("myBookingsBody"),
  adminArea: $("adminArea"),
  adminStatusFilter: $("adminStatusFilter"),
  adminBookingsBody: $("adminBookingsBody"),
  addRoomForm: $("addRoomForm"),
  occupancyBars: $("occupancyBars"),
  toast: $("toast"),

  // Pending bronni tahrirlash modali
  editBookingModal: $("editBookingModal"),
  editBookingForm: $("editBookingForm"),
  editBookingId: $("editBookingId"),
  editBookingRoomCapacity: $("editBookingRoomCapacity"),
  editBookingPurpose: $("editBookingPurpose"),
  editBookingTitle: $("editBookingTitle"),
  editBookingGroup: $("editBookingGroup"),
  editBookingAttendees: $("editBookingAttendees"),
  closeEditBookingModal: $("closeEditBookingModal"),
  cancelEditBookingBtn: $("cancelEditBookingBtn"),

  // Auditoriyani tahrirlash modali (admin)
  editRoomModal: $("editRoomModal"),
  editRoomForm: $("editRoomForm"),
  editRoomId: $("editRoomId"),
  editRoomModalTitle: $("editRoomModalTitle"),
  editRoomName: $("editRoomName"),
  editRoomBuilding: $("editRoomBuilding"),
  editRoomFloor: $("editRoomFloor"),
  editRoomCapacity: $("editRoomCapacity"),
  editRoomType: $("editRoomType"),
  editRoomComputers: $("editRoomComputers"),
  editRoomNotes: $("editRoomNotes"),
  editRoomProjector: $("editRoomProjector"),
  editRoomAc: $("editRoomAc"),
  editRoomActive: $("editRoomActive"),
  closeEditRoomModal: $("closeEditRoomModal"),
  cancelEditRoomBtn: $("cancelEditRoomBtn")
};

function showToast(msg, type = "info") {
  if (!el.toast) return;
  el.toast.textContent = msg;
  el.toast.dataset.type = type;
  el.toast.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.toast.classList.remove("show"), 3200);
}

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderStatusBadge(status) {
  const map = {
    approved: "badge-available",
    rejected: "badge-booked",
    cancelled: "badge-booked",
    pending: "badge-pending"
  };
  const cls = map[status] || "badge-pending";
  return `<span class="badge ${cls}">${STATUS_LABELS[status] || status}</span>`;
}

function isCurrentUserAdmin() {
  return state.profile?.role === "admin";
}

async function loadData() {
  const { data: { session } } = await supabase.auth.getSession();
  state.user = session?.user ?? null;

  if (!state.user) {
    if (el.guestNotice) el.guestNotice.style.display = "block";
    if (el.dashContent) el.dashContent.style.display = "none";
    if (el.adminArea) el.adminArea.style.display = "none";
    if (el.navActions) {
      el.navActions.innerHTML = `<a href="./index.html" class="btn btn-primary btn-sm" style="text-decoration:none;">Kirish</a>`;
    }
    return;
  }

  if (el.guestNotice) el.guestNotice.style.display = "none";
  if (el.dashContent) el.dashContent.style.display = "block";

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", state.user.id)
    .single();
  state.profile = profile;

  const isAdmin = isCurrentUserAdmin();
  const displayName = state.profile?.full_name || state.user.email;

  if (el.dashNavLink) {
    el.dashNavLink.textContent = isAdmin ? "Admin / Kabinet" : "Mening kabinetim";
  }

  if (el.navActions) {
    el.navActions.innerHTML = `
      <span class="user-chip">${escapeHtml(displayName)}${isAdmin ? " (Admin)" : " (Foydalanuvchi)"}</span>
      <button class="btn btn-outline btn-sm" id="logoutBtn" type="button">Chiqish</button>
    `;
    $("logoutBtn")?.addEventListener("click", async () => {
      await supabase.auth.signOut();
      window.location.href = "./index.html";
    });
  }

  if (isAdmin) {
    if (el.dashTitle) el.dashTitle.textContent = "Dispetcher va Administrator boshqaruv paneli";
    if (el.dashSubtitle) el.dashSubtitle.textContent = "Bron so‘rovlarini tasdiqlang, auditoriyalar fondini boshqaring va yuklamani kuzating.";
    if (el.adminArea) el.adminArea.style.display = "block";
  } else {
    if (el.dashTitle) el.dashTitle.textContent = "Shaxsiy kabinet";
    if (el.dashSubtitle) el.dashSubtitle.textContent = "Faqat siz yuborgan bron so‘rovlari shu yerda ko‘rsatiladi.";
    if (el.adminArea) el.adminArea.style.display = "none";
  }

  // 1. Har doim faqat joriy foydalanuvchining o'z bronlari yuklanadi
  const { data: myBookings, error: myErr } = await supabase
    .from("bookings")
    .select("*, rooms(code, name, building, capacity)")
    .eq("user_id", state.user.id)
    .order("booking_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (myErr) {
    showToast("Bronlarni yuklashda xato: " + myErr.message, "error");
  }
  state.myBookings = (myBookings || []).filter((b) => String(b.user_id) === String(state.user.id));
  renderMyBookings();

  // 2. Barcha bronlar va xonalar statistikasi FAQAT ADMIN uchun yuklanadi
  if (isAdmin) {
    const [{ data: rooms }, { data: allBookings }] = await Promise.all([
      supabase.from("rooms").select("*").order("code"),
      supabase
        .from("bookings")
        .select("*, rooms(code, name, building, capacity), profiles(full_name, department)")
        .order("booking_date", { ascending: false })
        .order("created_at", { ascending: false })
    ]);

    state.rooms = rooms || [];
    state.allBookings = allBookings || [];
    renderAdminBookings();
    renderOccupancyStats();
  } else {
    state.rooms = [];
    state.allBookings = [];
    if (el.adminBookingsBody) el.adminBookingsBody.innerHTML = "";
    if (el.occupancyBars) el.occupancyBars.innerHTML = "";
  }
}

function renderMyBookings() {
  if (!el.myBookingsBody) return;

  const mine = (state.myBookings || []).filter((b) => String(b.user_id) === String(state.user?.id));

  if (!mine.length) {
    el.myBookingsBody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);">Sizda hali bron so‘rovlari mavjud emas.</td></tr>`;
    return;
  }

  el.myBookingsBody.innerHTML = mine.map((b) => {
    const roomLabel = b.rooms ? `${b.rooms.code} — ${b.rooms.name}` : "Auditoriya";
    const purposeLabel = b.purpose_type === "event" ? "Tadbir" : "O‘quv mashg‘uloti";
    const canEdit = b.status === "pending";
    const canCancel = isCurrentUserAdmin()
      ? (b.status === "pending" || b.status === "approved")
      : b.status === "pending";

    const reasonNote = b.status === "rejected" && b.rejection_reason
      ? `<br/><span class="cell-meta" style="color:var(--danger);">Sabab: ${escapeHtml(b.rejection_reason)}</span>`
      : "";

    const actionButtons = [];
    if (canEdit) {
      actionButtons.push(`<button class="btn btn-outline btn-sm" type="button" data-edit-booking-id="${b.id}">Tahrirlash</button>`);
    }
    if (canCancel) {
      actionButtons.push(`<button class="btn btn-outline btn-sm" type="button" data-cancel-id="${b.id}">Bekor qilish</button>`);
    }

    return `
      <tr>
        <td><strong>${escapeHtml(roomLabel)}</strong></td>
        <td>${escapeHtml(b.booking_date)}<br/><span class="cell-meta">${escapeHtml(b.time_slot)}</span></td>
        <td><span class="cell-meta">${purposeLabel}:</span><br/><strong>${escapeHtml(b.title)}</strong></td>
        <td>${escapeHtml(b.group_or_org || "-")}</td>
        <td>${renderStatusBadge(b.status)}${reasonNote}</td>
        <td>
          ${actionButtons.length
            ? `<div class="action-group">${actionButtons.join("")}</div>`
            : `<span class="cell-meta">—</span>`}
        </td>
      </tr>
    `;
  }).join("");

  el.myBookingsBody.querySelectorAll("[data-edit-booking-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const booking = state.myBookings.find((item) => String(item.id) === String(btn.dataset.editBookingId));
      if (booking) openEditBookingModal(booking);
    });
  });

  el.myBookingsBody.querySelectorAll("[data-cancel-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const { error } = await supabase
        .from("bookings")
        .update({ status: "cancelled" })
        .eq("id", btn.dataset.cancelId)
        .eq("user_id", state.user.id);

      if (error) {
        showToast("Bekor qilishda xato: " + error.message, "error");
        return;
      }
      showToast("Bron bekor qilindi", "success");
      await loadData();
    });
  });
}

function closeEditBookingModalFn() {
  el.editBookingModal?.classList.remove("active");
  el.editBookingForm?.reset();
}

function openEditBookingModal(booking) {
  if (!el.editBookingModal) {
    showToast("Tahrirlash oynasi topilmadi — dashboard.html ga editBookingModal qo‘shing", "error");
    return;
  }
  if (!booking || booking.status !== "pending" || String(booking.user_id) !== String(state.user?.id)) {
    showToast("Faqat o‘zingizning kutilayotgan (pending) arizangizni tahrirlashingiz mumkin", "error");
    return;
  }

  const room = state.rooms.find((r) => r.id === booking.room_id);
  if (el.editBookingId) el.editBookingId.value = booking.id;
  if (el.editBookingRoomCapacity) el.editBookingRoomCapacity.value = room?.capacity || booking.rooms?.capacity || "";
  if (el.editBookingPurpose) el.editBookingPurpose.value = booking.purpose_type || "class";
  if (el.editBookingTitle) el.editBookingTitle.value = booking.title || "";
  if (el.editBookingGroup) el.editBookingGroup.value = booking.group_or_org || "";
  if (el.editBookingAttendees) el.editBookingAttendees.value = booking.attendees ?? "";

  el.editBookingModal.classList.add("active");
}

el.closeEditBookingModal?.addEventListener("click", closeEditBookingModalFn);
el.cancelEditBookingBtn?.addEventListener("click", closeEditBookingModalFn);

el.editBookingForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const bookingId = el.editBookingId?.value;
  if (!bookingId || !state.user) return;

  const attendeesVal = el.editBookingAttendees?.value ? Number(el.editBookingAttendees.value) : null;
  const maxCap = Number(el.editBookingRoomCapacity?.value || 0);
  if (maxCap > 0 && attendeesVal && attendeesVal > maxCap) {
    showToast(`Ishtirokchilar soni xona sig‘imidan (${maxCap}) oshmasligi kerak`, "error");
    return;
  }

  const { error } = await supabase
    .from("bookings")
    .update({
      purpose_type: el.editBookingPurpose?.value || "class",
      title: el.editBookingTitle?.value.trim() || "",
      group_or_org: el.editBookingGroup?.value.trim() || "",
      attendees: attendeesVal
    })
    .eq("id", bookingId)
    .eq("user_id", state.user.id)
    .eq("status", "pending");

  if (error) {
    showToast("Tahrirlashda xato: " + error.message, "error");
    return;
  }

  closeEditBookingModalFn();
  showToast("Ariza yangilandi", "success");
  await loadData();
});

function renderAdminBookings() {
  if (!isCurrentUserAdmin() || !el.adminBookingsBody) return;

  const filter = el.adminStatusFilter?.value || "all";
  const list = filter === "all"
    ? state.allBookings
    : state.allBookings.filter((b) => b.status === filter);

  if (!list.length) {
    el.adminBookingsBody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);">Ushbu filtr bo‘yicha arizalar yo‘q.</td></tr>`;
    return;
  }

  el.adminBookingsBody.innerHTML = list.map((b) => {
    const userLabel = b.profiles
      ? `${b.profiles.full_name} (${b.profiles.department || "—"})`
      : "Foydalanuvchi";
    const roomLabel = b.rooms ? `${b.rooms.code} (${b.rooms.building})` : "Xona";

    return `
      <tr>
        <td>${escapeHtml(userLabel)}</td>
        <td><strong>${escapeHtml(roomLabel)}</strong></td>
        <td>${escapeHtml(b.booking_date)}<br/><span class="cell-meta">${escapeHtml(b.time_slot)}</span></td>
        <td><strong>${escapeHtml(b.title)}</strong><br/><span class="cell-meta">${escapeHtml(b.group_or_org || "")}</span></td>
        <td>${renderStatusBadge(b.status)}</td>
        <td>
          <div class="action-group">
            ${b.status !== "approved"
              ? `<button class="btn btn-success btn-sm" type="button" data-approve-id="${b.id}">Tasdiqlash</button>`
              : ""}
            ${b.status !== "rejected"
              ? `<button class="btn btn-danger btn-sm" type="button" data-reject-id="${b.id}">Rad etish</button>`
              : ""}
          </div>
        </td>
      </tr>
    `;
  }).join("");

  el.adminBookingsBody.querySelectorAll("[data-approve-id]").forEach((btn) => {
    btn.addEventListener("click", () => updateBookingStatus(btn.dataset.approveId, "approved"));
  });

  el.adminBookingsBody.querySelectorAll("[data-reject-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const reason = prompt("Rad etish sababini kiriting (ixtiyoriy):") ?? "";
      updateBookingStatus(btn.dataset.rejectId, "rejected", reason.trim());
    });
  });
}

async function updateBookingStatus(bookingId, newStatus, rejectionReason = "") {
  if (!isCurrentUserAdmin()) {
    showToast("Ruxsat yo‘q: bu amal faqat administrator uchun!", "error");
    return;
  }

  const updatePayload = { status: newStatus };
  if (newStatus === "rejected") {
    updatePayload.rejection_reason = rejectionReason || null;
  }

  const { error } = await supabase
    .from("bookings")
    .update(updatePayload)
    .eq("id", bookingId);

  if (error) {
    if (error.code === "23505") {
      showToast("Xatolik: Bu xona va vaqt uchun boshqa ariza allaqachon tasdiqlangan!", "error");
    } else {
      showToast("Xatolik: " + error.message, "error");
    }
    return;
  }

  showToast(newStatus === "approved" ? "Bron tasdiqlandi!" : "Bron rad etildi", "success");
  await loadData();
}

function renderOccupancyStats() {
  if (!isCurrentUserAdmin() || !el.occupancyBars) return;

  const approved = state.allBookings.filter((b) => b.status === "approved");
  const maxCount = Math.max(
    1,
    ...state.rooms.map((r) => approved.filter((b) => b.room_id === r.id).length)
  );

  el.occupancyBars.innerHTML = state.rooms.map((room) => {
    const count = approved.filter((b) => b.room_id === room.id).length;
    const pct = Math.round((count / maxCount) * 100);
    const activeLabel = room.is_active ? "Faol" : "Nofaol";

    return `
      <div class="bar-row">
        <div class="bar-top" style="gap:10px; align-items:center; flex-wrap:wrap;">
          <span>${escapeHtml(room.code)} — ${escapeHtml(room.name)} <strong>(${activeLabel})</strong></span>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span>${count} ta tasdiqlangan bron (${pct}%)</span>
            <button type="button" class="btn btn-outline btn-sm" data-edit-room-id="${room.id}">Tahrirlash</button>
            <button type="button" class="btn btn-outline btn-sm" data-toggle-room="${room.id}" data-next-active="${!room.is_active}">
              ${room.is_active ? "Nofaol qilish" : "Faollashtirish"}
            </button>
          </div>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${pct}%;"></div>
        </div>
      </div>
    `;
  }).join("");

  el.occupancyBars.querySelectorAll("[data-edit-room-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const room = state.rooms.find((r) => String(r.id) === String(btn.dataset.editRoomId));
      if (room) openEditRoomModal(room);
    });
  });

  el.occupancyBars.querySelectorAll("[data-toggle-room]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const nextVal = btn.dataset.nextActive === "true";
      const { error } = await supabase
        .from("rooms")
        .update({ is_active: nextVal })
        .eq("id", btn.dataset.toggleRoom);

      if (error) {
        showToast("Holatni o‘zgartirishda xato: " + error.message, "error");
        return;
      }
      showToast(nextVal ? "Auditoriya faollashtirildi" : "Auditoriya vaqtincha nofaol qilindi", "success");
      await loadData();
    });
  });
}

function closeEditRoomModalFn() {
  el.editRoomModal?.classList.remove("active");
  el.editRoomForm?.reset();
}

function openEditRoomModal(room) {
  if (!el.editRoomModal) {
    showToast("Tahrirlash oynasi topilmadi — dashboard.html ga editRoomModal qo‘shing", "error");
    return;
  }
  if (!isCurrentUserAdmin() || !room) {
    showToast("Ruxsat yo‘q: faqat administrator auditoriyani tahrirlay oladi", "error");
    return;
  }

  if (el.editRoomId) el.editRoomId.value = room.id;
  if (el.editRoomModalTitle) el.editRoomModalTitle.textContent = `Tahrirlash: ${room.code}`;
  if (el.editRoomName) el.editRoomName.value = room.name || "";
  if (el.editRoomBuilding) el.editRoomBuilding.value = room.building || "";
  if (el.editRoomFloor) el.editRoomFloor.value = room.floor ?? 1;
  if (el.editRoomCapacity) el.editRoomCapacity.value = room.capacity ?? 20;
  if (el.editRoomType) el.editRoomType.value = room.room_type || "lecture";
  if (el.editRoomComputers) el.editRoomComputers.value = room.has_computers ?? 0;
  if (el.editRoomNotes) el.editRoomNotes.value = room.notes || "";
  if (el.editRoomProjector) el.editRoomProjector.checked = Boolean(room.has_projector);
  if (el.editRoomAc) el.editRoomAc.checked = Boolean(room.has_ac);
  if (el.editRoomActive) el.editRoomActive.checked = Boolean(room.is_active);

  el.editRoomModal.classList.add("active");
}

el.closeEditRoomModal?.addEventListener("click", closeEditRoomModalFn);
el.cancelEditRoomBtn?.addEventListener("click", closeEditRoomModalFn);

el.editRoomForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isCurrentUserAdmin()) {
    showToast("Ruxsat yo‘q: faqat administrator auditoriyani o‘zgartira oladi", "error");
    return;
  }

  const roomId = el.editRoomId?.value;
  if (!roomId) return;

  const { error } = await supabase
    .from("rooms")
    .update({
      name: el.editRoomName?.value.trim() || "",
      building: el.editRoomBuilding?.value.trim() || "",
      floor: Number(el.editRoomFloor?.value ?? 1),
      capacity: Number(el.editRoomCapacity?.value ?? 20),
      room_type: el.editRoomType?.value || "lecture",
      has_computers: Number(el.editRoomComputers?.value ?? 0),
      notes: el.editRoomNotes?.value.trim() || null,
      has_projector: Boolean(el.editRoomProjector?.checked),
      has_ac: Boolean(el.editRoomAc?.checked),
      is_active: Boolean(el.editRoomActive?.checked)
    })
    .eq("id", roomId);

  if (error) {
    showToast("Auditoriyani yangilashda xato: " + error.message, "error");
    return;
  }

  closeEditRoomModalFn();
  showToast("Auditoriya ma’lumotlari yangilandi", "success");
  await loadData();
});

el.adminStatusFilter?.addEventListener("change", renderAdminBookings);

el.addRoomForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isCurrentUserAdmin()) {
    showToast("Ruxsat yo‘q: faqat administrator auditoriya qo‘sha oladi!", "error");
    return;
  }

  const newRoom = {
    code: $("roomCode")?.value.trim() || "",
    name: $("roomName")?.value.trim() || "",
    building: $("roomBuilding")?.value.trim() || "",
    floor: Number($("roomFloor")?.value || 1),
    capacity: Number($("roomCapacity")?.value || 20),
    room_type: $("roomType")?.value || "lecture",
    has_computers: Number($("roomComputers")?.value || 0),
    has_projector: Boolean($("roomProjector")?.checked),
    has_ac: Boolean($("roomAc")?.checked)
  };

  const { error } = await supabase.from("rooms").insert(newRoom);
  if (error) {
    showToast("Auditoriya qo‘shishda xato: " + error.message, "error");
    return;
  }

  el.addRoomForm.reset();
  showToast("Yangi auditoriya qo‘shildi!", "success");
  await loadData();
});

loadData();