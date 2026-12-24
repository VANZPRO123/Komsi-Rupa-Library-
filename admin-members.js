/* KOMSI RUPA LIBRARY — presentasi daftar anggota admin. */
(() => {
  "use strict";
  window.KomsiRupaAdminMembers = {
    render({ users, page, pageSize, hasMore, hasPrevious, escapeHtml }) {
      if (!users.length) return '<p class="dashboard-empty">Belum ada akun anggota lain.</p>';
      const rows = users.map(user => `<div class="dashboard-member-row">
        <strong>${escapeHtml(user.display_name || "Anggota KOMSI")}</strong>
        <span>${escapeHtml(user.email || "Email tidak tersedia")}</span>
        <span>${user.created_at ? new Date(user.created_at).toLocaleDateString("id-ID",{day:"numeric",month:"short",year:"numeric"}) : "—"}</span>
        <span><button type="button" class="text-button" data-delete-member="${escapeHtml(user.id)}" data-member-email="${escapeHtml(user.email || "")}" style="color:#a04b38">Hapus akun</button></span>
      </div>`).join("");
      return `<div class="dashboard-member-table">
        <div class="dashboard-member-row dashboard-member-head"><span>Nama anggota</span><span>Email</span><span>Bergabung</span><span>Aksi</span></div>
        ${rows}
      </div>
      <div class="dashboard-member-pagination" style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px">
        <span style="font-size:12px;color:#777">Halaman ${page} · ${users.length} anggota ditampilkan</span>
        <div style="display:flex;gap:8px">
          <button type="button" class="dashboard-refresh" data-member-page="${page - 1}" ${hasPrevious ? "" : "disabled"}>← Sebelumnya</button>
          <button type="button" class="dashboard-refresh" data-member-page="${page + 1}" ${hasMore ? "" : "disabled"}>Berikutnya →</button>
        </div>
      </div>`;
    }
  };
})();