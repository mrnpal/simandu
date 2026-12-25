import {
  apiJson,
  escapeHtml,
  formatDateTime,
  priorityBadge,
  showToast,
  statusBadge,
} from './utils.js';

const STATUS_COLORS = {
  Menunggu: '#64748b',
  Diverifikasi: '#2563eb',
  Diproses: '#d97706',
  Selesai: '#0e755e',
  Ditolak: '#dc2626',
};

const INTENT_LABELS = {
  cek_status: 'Cek Status Tiket',
  cek_status_prompt: 'Minta Panduan Lacak',
  cek_status_not_found: 'Tiket Tidak Ditemukan',
  lapor_mulai: 'Mulai Lapor via Chat',
  lapor_sukses: 'Berhasil Lapor via Chat',
  lapor_batal: 'Batalkan Lapor',
  faq_ktp: 'FAQ KTP-el & KK',
  faq_surat: 'FAQ SKTM & SKU',
  faq_bansos: 'FAQ Bansos & DTKS',
  faq_jam: 'Jam & Alamat Kantor',
  faq_desa: 'Daftar 7 Desa',
  faq_darurat: 'Nomor Darurat',
  faq_alur: 'Alur & SLA Pengaduan',
  statistik: 'Statistik Umum',
  statistik_desa: 'Statistik per Desa',
  sapaan: 'Sapaan / Menu',
  terima_kasih: 'Terima Kasih',
  tidak_terdeteksi: 'Belum Terdeteksi',
};

export function initAdmin({ meta, onDataChanged, openModal, closeModal }) {
  const loginWrap = document.getElementById('adminLoginWrap');
  const dashboardWrap = document.getElementById('adminDashboardWrap');
  const loginForm = document.getElementById('adminLoginForm');
  const loginError = document.getElementById('loginError');
  const welcomeText = document.getElementById('adminWelcomeText');
  const logoutBtn = document.getElementById('adminLogoutBtn');
  const refreshBtn = document.getElementById('adminRefreshBtn');

  const kpiGrid = document.getElementById('adminKpiGrid');
  const tbody = document.getElementById('adminReportsTbody');

  const filterQ = document.getElementById('admFilterQ');
  const filterStatus = document.getElementById('admFilterStatus');
  const filterVillage = document.getElementById('admFilterVillage');
  const filterPriority = document.getElementById('admFilterPriority');

  let currentUser = null;
  let cachedReports = [];
  let cachedStats = null;
  let cachedChatLogs = [];

  // Populate filter selects
  meta.statuses.forEach((s) => filterStatus.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`));
  meta.villages.forEach((v) => filterVillage.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`));
  meta.priorities.forEach((p) => filterPriority.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`));

  function setAuthenticated(user) {
    currentUser = user;
    if (user) {
      loginWrap.hidden = true;
      dashboardWrap.hidden = false;
      welcomeText.textContent = `Masuk sebagai ${user.name} (${user.role})`;
    } else {
      loginWrap.hidden = false;
      dashboardWrap.hidden = true;
    }
  }

  async function checkSessionAndLoad() {
    try {
      const me = await apiJson('/api/auth/me');
      if (me.authenticated && me.user) {
        setAuthenticated(me.user);
        await loadAdminData();
      } else {
        setAuthenticated(null);
      }
    } catch {
      setAuthenticated(null);
    }
  }

  async function loadAdminData() {
    if (!currentUser) return;
    const params = new URLSearchParams();
    if (filterQ.value.trim()) params.set('q', filterQ.value.trim());
    if (filterStatus.value) params.set('status', filterStatus.value);
    if (filterVillage.value) params.set('village', filterVillage.value);
    if (filterPriority.value) params.set('priority', filterPriority.value);

    try {
      const data = await apiJson(`/api/admin/reports?${params.toString()}`);
      cachedReports = data.reports || [];
      cachedStats = data.stats || null;
      cachedChatLogs = data.chatLogs || [];
      renderKpis();
      renderTable();
      renderAnalytics();
      renderChatLogs();
    } catch (err) {
      if (err.status === 401) {
        setAuthenticated(null);
      } else {
        showToast(err.message, 'error');
      }
    }
  }

  function renderKpis() {
    if (!cachedStats) return;
    const s = cachedStats;
    const items = [
      { label: 'Total Masuk', val: s.total },
      { label: 'Menunggu', val: s.waiting },
      { label: 'Diverifikasi', val: s.verified },
      { label: 'Diproses', val: s.processingOnly },
      { label: 'Selesai', val: `${s.completed} (${s.completionRate}%)` },
      { label: 'Chat Si Mandu', val: s.chatTotal },
    ];
    kpiGrid.innerHTML = items
      .map(
        (i) => `
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(i.label)}</div>
        <div class="kpi-value">${escapeHtml(i.val)}</div>
      </div>`
      )
      .join('');
  }

  function renderTable() {
    if (!cachedReports.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:30px;color:var(--text-muted)">Tidak ada laporan sesuai filter yang dipilih.</td></tr>`;
      return;
    }

    tbody.innerHTML = cachedReports
      .map((r) => {
        const sourceClass = r.source === 'chatbot' ? 'source-pill' : 'source-pill source-web';
        const sourceLabel = r.source === 'chatbot' ? 'Chatbot' : 'Web';
        const visLabel = r.visibility === 'rahasia' ? ' • Rahasia' : '';
        return `
        <tr>
          <td>
            <span class="ticket-mono">${escapeHtml(r.ticketCode)}</span>
            <div class="table-sub">${formatDateTime(r.createdAt)}</div>
          </td>
          <td>
            <div class="table-title">${escapeHtml(r.title)}</div>
            <div class="table-sub">${escapeHtml(r.reporterName)}${visLabel}</div>
          </td>
          <td>${escapeHtml(r.category)}</td>
          <td>${escapeHtml(r.village)}</td>
          <td>${priorityBadge(r.priority)}</td>
          <td>${statusBadge(r.status)}</td>
          <td><span class="${sourceClass}">${sourceLabel}</span></td>
          <td>
            <button type="button" class="btn btn-primary btn-sm" data-adm-manage="${escapeHtml(r.id)}">Kelola</button>
          </td>
        </tr>`;
      })
      .join('');
  }

  function renderDonut(byStatus) {
    const entries = Object.entries(byStatus || {});
    const total = entries.reduce((sum, [, v]) => sum + v, 0);
    if (!total) return '<p class="muted">Belum ada data laporan.</p>';

    const size = 160;
    const stroke = 24;
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    const segments = entries
      .filter(([, v]) => v > 0)
      .map(([status, val]) => {
        const len = (val / total) * circumference;
        const seg = `<circle
          cx="${size / 2}"
          cy="${size / 2}"
          r="${radius}"
          fill="transparent"
          stroke="${STATUS_COLORS[status] || '#0e755e'}"
          stroke-width="${stroke}"
          stroke-dasharray="${len} ${circumference - len}"
          stroke-dashoffset="${-offset}"
          transform="rotate(-90 ${size / 2} ${size / 2})"
        />`;
        offset += len;
        return seg;
      })
      .join('');

    const legend = entries
      .map(
        ([status, val]) => `
        <div class="legend-row">
          <span class="legend-label">
            <span class="legend-swatch" style="background:${STATUS_COLORS[status] || '#0e755e'}"></span>
            ${escapeHtml(status)}
          </span>
          <strong>${val} (${Math.round((val / total) * 100)}%)</strong>
        </div>`
      )
      .join('');

    return `
      <div class="donut-wrap">
        <svg viewBox="0 0 ${size} ${size}" width="160" height="160" role="img" aria-label="Diagram donat status laporan">
          <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="transparent" stroke="#eef3f1" stroke-width="${stroke}" />
          ${segments}
          <text x="50%" y="48%" text-anchor="middle" font-size="24" font-weight="800" fill="#052e25">${total}</text>
          <text x="50%" y="62%" text-anchor="middle" font-size="11" fill="#526660">Total Tiket</text>
        </svg>
        <div class="legend-list">${legend}</div>
      </div>`;
  }

  function renderHbars(map, labelFn = (k) => k) {
    const entries = Object.entries(map || {}).sort((a, b) => b[1] - a[1]);
    if (!entries.length) return '<p class="muted">Belum ada data.</p>';
    const max = Math.max(1, ...entries.map(([, v]) => v));
    return `<div class="hbar-list">${entries
      .map(
        ([k, v]) => `
      <div class="hbar-row">
        <div class="hbar-meta">
          <span>${escapeHtml(labelFn(k))}</span>
          <strong>${v}</strong>
        </div>
        <div class="hbar-track"><div class="hbar-fill" style="width:${Math.round((v / max) * 100)}%"></div></div>
      </div>`
      )
      .join('')}</div>`;
  }

  function renderVillageCols(byVillage) {
    const entries = Object.entries(byVillage || {});
    const max = Math.max(1, ...entries.map(([, v]) => v));
    return `<div class="col-chart">${entries
      .map(
        ([village, val]) => `
      <div class="col-item">
        <span class="col-val">${val}</span>
        <div class="col-bar-wrap">
          <div class="col-bar" style="height:${Math.max(val ? 8 : 0, Math.round((val / max) * 100))}%"></div>
        </div>
        <span class="col-name">${escapeHtml(village)}</span>
      </div>`
      )
      .join('')}</div>`;
  }

  function renderAnalytics() {
    if (!cachedStats) return;
    document.getElementById('chartStatusDonut').innerHTML = renderDonut(cachedStats.byStatus);
    document.getElementById('chartCategoryBars').innerHTML = renderHbars(cachedStats.byCategory);
    document.getElementById('chartVillageCols').innerHTML = renderVillageCols(cachedStats.byVillage);
  }

  function renderChatLogs() {
    if (!cachedStats) return;
    document.getElementById('chatIntentBars').innerHTML = renderHbars(
      cachedStats.intentCounts,
      (k) => INTENT_LABELS[k] || k
    );

    const listEl = document.getElementById('chatLogsList');
    if (!cachedChatLogs.length) {
      listEl.innerHTML = '<p class="muted">Belum ada riwayat interaksi chatbot.</p>';
      return;
    }
    listEl.innerHTML = cachedChatLogs
      .map(
        (log) => `
      <div class="chat-log-item">
        <div class="chat-log-head">
          <strong>${escapeHtml(INTENT_LABELS[log.intent] || log.intent)}</strong>
          <span>${formatDateTime(log.at)}</span>
        </div>
        <div>${escapeHtml(log.message)}</div>
      </div>`
      )
      .join('');
  }

  function openManageModal(reportId) {
    const r = cachedReports.find((item) => item.id === reportId);
    if (!r) return;

    document.getElementById('adminModalCode').textContent = r.ticketCode;
    document.getElementById('adminModalTitle').textContent = r.title;

    const timelineHtml = (r.timeline || [])
      .map(
        (t, idx, arr) => `
        <div class="tl-item${idx === arr.length - 1 ? ' latest' : ''}">
          <span class="tl-dot"></span>
          <div class="tl-head">
            ${statusBadge(t.status)}
            <span class="tl-time">${formatDateTime(t.at)}</span>
          </div>
          <p class="tl-note">${escapeHtml(t.note)}</p>
          <span class="tl-actor">Oleh: ${escapeHtml(t.actor)}</span>
        </div>`
      )
      .join('');

    const body = document.getElementById('adminModalBody');
    body.innerHTML = `
      <div class="detail-grid">
        <div><strong>Kategori</strong>${escapeHtml(r.category)}</div>
        <div><strong>Desa</strong>${escapeHtml(r.village)}</div>
        <div><strong>Lokasi</strong>${escapeHtml(r.location)}</div>
        <div><strong>Pelapor</strong>${escapeHtml(r.reporterName)}${r.anonymous ? ' (Anonim)' : ''}</div>
        <div><strong>No. HP / WA</strong>${escapeHtml(r.reporterPhone || '-')}</div>
        <div><strong>Dukungan Warga</strong>${r.supportCount || 0} dukungan • Sumber: ${escapeHtml(r.source || 'web')}</div>
      </div>

      <p><strong>Uraian Laporan:</strong><br />${escapeHtml(r.description)}</p>
      ${r.imageUrl ? `<div><strong>Foto Bukti:</strong><br /><img src="${escapeHtml(r.imageUrl)}" class="detail-photo" alt="Foto bukti laporan" /></div>` : ''}

      <form id="adminUpdateForm" class="admin-action-panel">
        <div class="form-grid">
          <div class="field">
            <label for="admEditStatus">Perbarui Status</label>
            <select id="admEditStatus">
              ${meta.statuses
                .map((s) => `<option value="${escapeHtml(s)}"${s === r.status ? ' selected' : ''}>${escapeHtml(s)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field">
            <label for="admEditPriority">Prioritas</label>
            <select id="admEditPriority">
              ${meta.priorities
                .map((p) => `<option value="${escapeHtml(p)}"${p === r.priority ? ' selected' : ''}>${escapeHtml(p)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field field-full">
            <label for="admEditVisibility">Visibilitas Publik</label>
            <select id="admEditVisibility">
              <option value="publik"${r.visibility === 'publik' ? ' selected' : ''}>Publik (ditampilkan di portal warga)</option>
              <option value="rahasia"${r.visibility === 'rahasia' ? ' selected' : ''}>Rahasia (khusus petugas &amp; pemilik tiket)</option>
            </select>
          </div>
          <div class="field field-full">
            <label for="admEditNote">Catatan Tindak Lanjut / Tanggapan Resmi</label>
            <textarea id="admEditNote" rows="3" placeholder="Tuliskan hasil survei, koordinasi OPD/desa, atau penjelasan penyelesaian..."></textarea>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:6px;">
          <button type="button" class="btn btn-danger-outline btn-sm" id="admDeleteReportBtn">Hapus Laporan</button>
          <button type="submit" class="btn btn-primary">Simpan Pembaruan</button>
        </div>
      </form>

      <h3 style="margin:20px 0 12px;font-size:15.5px;">Riwayat Timeline</h3>
      <div class="timeline">${timelineHtml}</div>
    `;

    body.querySelector('#adminUpdateForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiJson(`/api/admin/reports/${encodeURIComponent(r.id)}`, {
          method: 'PATCH',
          body: {
            status: body.querySelector('#admEditStatus').value,
            priority: body.querySelector('#admEditPriority').value,
            visibility: body.querySelector('#admEditVisibility').value,
            note: body.querySelector('#admEditNote').value.trim(),
          },
        });
        showToast(`Tiket ${r.ticketCode} berhasil diperbarui.`);
        closeModal('adminModal');
        await loadAdminData();
        if (typeof onDataChanged === 'function') onDataChanged();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    body.querySelector('#admDeleteReportBtn').addEventListener('click', async () => {
      if (!window.confirm(`Hapus permanen laporan ${r.ticketCode}?`)) return;
      try {
        await apiJson(`/api/admin/reports/${encodeURIComponent(r.id)}`, { method: 'DELETE' });
        showToast(`Tiket ${r.ticketCode} telah dihapus.`);
        closeModal('adminModal');
        await loadAdminData();
        if (typeof onDataChanged === 'function') onDataChanged();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    openModal('adminModal');
  }

  // Event listeners
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.hidden = true;
    try {
      const res = await apiJson('/api/auth/login', {
        method: 'POST',
        body: {
          username: document.getElementById('loginUsername').value.trim(),
          password: document.getElementById('loginPassword').value,
        },
      });
      setAuthenticated(res.user);
      loginForm.reset();
      showToast(`Selamat datang, ${res.user.name}.`);
      await loadAdminData();
    } catch (err) {
      loginError.textContent = err.message;
      loginError.hidden = false;
    }
  });

  logoutBtn.addEventListener('click', async () => {
    await apiJson('/api/auth/logout', { method: 'POST' });
    setAuthenticated(null);
    showToast('Anda telah keluar dari panel petugas.');
  });

  refreshBtn.addEventListener('click', () => {
    loadAdminData();
    showToast('Data dashboard diperbarui.');
  });

  let searchTimer = null;
  filterQ.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadAdminData, 200);
  });
  [filterStatus, filterVillage, filterPriority].forEach((el) => el.addEventListener('change', loadAdminData));

  tbody.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-adm-manage]');
    if (btn) openManageModal(btn.getAttribute('data-adm-manage'));
  });

  // Subtabs
  document.querySelectorAll('[data-admin-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const name = tab.getAttribute('data-admin-tab');
      document.querySelectorAll('[data-admin-tab]').forEach((t) => t.classList.toggle('active', t === tab));
      document.getElementById('adminTab-reports').hidden = name !== 'reports';
      document.getElementById('adminTab-analytics').hidden = name !== 'analytics';
      document.getElementById('adminTab-chatbot-logs').hidden = name !== 'chatbot-logs';
    });
  });

  return {
    refreshIfOpen: () => checkSessionAndLoad(),
  };
}
