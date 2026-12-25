import { initChatbot } from './chatbot-ui.js';
import { initAdmin } from './admin-ui.js';
import {
  CATEGORY_DESCS,
  CATEGORY_ICONS,
  apiJson,
  copyText,
  escapeHtml,
  formatDateShort,
  formatDateTime,
  priorityBadge,
  showToast,
  statusBadge,
} from './utils.js';

const SUPPORTED_KEY = 'sipemandu_supported_ids';

let meta = null;
let chatbotApi = null;
let adminApi = null;
let supportedSet = loadSupportedIds();
let uploadedImageData = null;

function loadSupportedIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem(SUPPORTED_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

function saveSupportedIds() {
  try {
    localStorage.setItem(SUPPORTED_KEY, JSON.stringify([...supportedSet]));
  } catch {
    // ignore
  }
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.hidden = true;
  document.body.style.overflow = '';
}

function switchView(viewName, { pushHash = true } = {}) {
  const valid = ['beranda', 'lapor', 'lacak', 'chatbot', 'admin'];
  const target = valid.includes(viewName) ? viewName : 'beranda';

  document.querySelectorAll('.view').forEach((v) => {
    v.classList.toggle('active', v.getAttribute('data-view') === target);
  });
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-nav') === target);
  });

  // Hide mobile drawer
  const mobileNav = document.getElementById('mobileNav');
  const mobileBtn = document.getElementById('mobileMenuBtn');
  if (mobileNav && !mobileNav.hidden) {
    mobileNav.hidden = true;
    mobileBtn?.setAttribute('aria-expanded', 'false');
  }

  // Hide floating chat widget when already inside dedicated chatbot page
  const widget = document.getElementById('chatWidget');
  if (widget) widget.style.display = target === 'chatbot' ? 'none' : 'flex';

  if (pushHash) window.location.hash = target;
  window.scrollTo({ top: 0, behavior: 'instant' });

  if (target === 'beranda') loadHomeData();
  if (target === 'lacak') loadPublicReports();
  if (target === 'admin' && adminApi) adminApi.refreshIfOpen();
}

function renderReportCard(r) {
  const isSup = supportedSet.has(r.id);
  const srcPill = r.source === 'chatbot' ? `<span class="source-pill">via Si Mandu</span>` : '';
  return `
    <article class="report-card">
      <div class="report-card-top">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="ticket-mono">${escapeHtml(r.ticketCode)}</span>
          ${srcPill}
        </div>
        ${statusBadge(r.status)}
      </div>
      <h3>${escapeHtml(r.title)}</h3>
      <p class="report-excerpt">${escapeHtml(r.description)}</p>
      <div class="report-meta">
        <span>📍 Desa ${escapeHtml(r.village)}</span>
        <span>🏷️ ${escapeHtml(r.category)}</span>
        <span>📅 ${formatDateShort(r.createdAt)}</span>
      </div>
      <div class="report-card-footer">
        <button type="button" class="support-btn${isSup ? ' supported' : ''}" data-support-id="${escapeHtml(r.id)}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="${isSup ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
            <path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>
          </svg>
          <span>Dukung (<span data-support-count="${escapeHtml(r.id)}">${r.supportCount || 0}</span>)</span>
        </button>
        <button type="button" class="btn btn-outline btn-sm" data-view-ticket="${escapeHtml(r.ticketCode)}">
          Detail &amp; Timeline
        </button>
      </div>
    </article>
  `;
}

async function loadHomeData() {
  try {
    const [stats, feed] = await Promise.all([
      apiJson('/api/stats'),
      apiJson('/api/reports/public?limit=4'),
    ]);

    document.getElementById('statTotal').textContent = stats.total;
    document.getElementById('statProgress').textContent = stats.inProgress;
    document.getElementById('statCompleted').textContent = `${stats.completed}`;
    document.getElementById('statRating').textContent = stats.avgRating ? `${stats.avgRating} / 5` : '—';

    const recentList = document.getElementById('homeRecentList');
    recentList.innerHTML = feed.reports.length
      ? feed.reports.map(renderReportCard).join('')
      : `<div class="empty-state">Belum ada laporan publik. Jadilah warga pertama yang menyampaikan aspirasi!</div>`;

    const maxVillage = Math.max(1, ...Object.values(stats.byVillage || {}));
    const villageBars = document.getElementById('homeVillageBars');
    villageBars.innerHTML = meta.villages
      .map((v) => {
        const count = stats.byVillage[v] || 0;
        const pct = Math.round((count / maxVillage) * 100);
        return `
          <button type="button" class="vbar-btn" data-filter-village="${escapeHtml(v)}">
            <div class="vbar-head">
              <span>${escapeHtml(v)}</span>
              <span>${count} laporan</span>
            </div>
            <div class="vbar-track"><div class="vbar-fill" style="width:${pct}%"></div></div>
          </button>`;
      })
      .join('');
  } catch (err) {
    console.error(err);
  }
}

async function loadPublicReports() {
  const params = new URLSearchParams();
  const q = document.getElementById('pubFilterQ').value.trim();
  const village = document.getElementById('pubFilterVillage').value;
  const category = document.getElementById('pubFilterCategory').value;
  const status = document.getElementById('pubFilterStatus').value;

  if (q) params.set('q', q);
  if (village) params.set('village', village);
  if (category) params.set('category', category);
  if (status) params.set('status', status);

  const grid = document.getElementById('publicReportsGrid');
  const metaEl = document.getElementById('publicResultsCount');
  try {
    const data = await apiJson(`/api/reports/public?${params.toString()}`);
    metaEl.textContent = `Menampilkan ${data.reports.length} laporan publik${data.total > data.reports.length ? ` dari ${data.total}` : ''}.`;
    grid.innerHTML = data.reports.length
      ? data.reports.map(renderReportCard).join('')
      : `<div class="empty-state" style="grid-column:1/-1;">Tidak ditemukan laporan publik yang sesuai dengan filter.</div>`;
  } catch (err) {
    metaEl.textContent = err.message;
  }
}

function buildReportDetailHtml(r) {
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

  let feedbackHtml = '';
  if (r.status === 'Selesai') {
    if (r.feedback) {
      feedbackHtml = `
        <div class="feedback-box">
          <h4>Penilaian Kepuasan Warga</h4>
          <div style="color:#f59e0b;font-size:20px;margin-bottom:4px;">${'★'.repeat(r.feedback.rating)}${'☆'.repeat(5 - r.feedback.rating)} <span style="color:var(--text);font-size:13px;font-weight:700;">(${r.feedback.rating}/5)</span></div>
          ${r.feedback.comment ? `<p style="margin:0;font-size:13.5px;">"${escapeHtml(r.feedback.comment)}"</p>` : ''}
        </div>`;
    } else {
      feedbackHtml = `
        <form class="feedback-box" data-feedback-form="${escapeHtml(r.id)}">
          <h4>Beri Penilaian Penyelesaian Laporan</h4>
          <div class="star-row" data-star-value="5">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star-btn active" data-star="${n}" aria-label="Bintang ${n}">★</button>`).join('')}
          </div>
          <div class="field" style="margin-bottom:10px;">
            <input type="text" name="comment" placeholder="Tulis komentar singkat mengenai penanganan (opsional)" maxlength="400" />
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Kirim Penilaian</button>
        </form>`;
    }
  }

  return `
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
      ${statusBadge(r.status)}
      ${priorityBadge(r.priority)}
      <span class="source-pill${r.source === 'chatbot' ? '' : ' source-web'}">${r.source === 'chatbot' ? 'Via Si Mandu' : 'Via Web'}</span>
      <button type="button" class="btn btn-outline btn-sm" style="margin-left:auto;" data-copy-ticket="${escapeHtml(r.ticketCode)}">Salin Kode Tiket</button>
    </div>

    <div class="detail-grid">
      <div><strong>Desa / Wilayah</strong>${escapeHtml(r.village)}</div>
      <div><strong>Kategori</strong>${escapeHtml(r.category)}</div>
      <div><strong>Lokasi Spesifik</strong>${escapeHtml(r.location)}</div>
      <div><strong>Pelapor</strong>${escapeHtml(r.reporterName)}</div>
      <div><strong>Tanggal Masuk</strong>${formatDateTime(r.createdAt)}</div>
      <div><strong>Pembaruan Terakhir</strong>${formatDateTime(r.updatedAt)}</div>
    </div>

    <p><strong>Uraian Laporan:</strong><br />${escapeHtml(r.description)}</p>
    ${r.imageUrl ? `<div><strong>Foto Bukti:</strong><br /><img src="${escapeHtml(r.imageUrl)}" class="detail-photo" alt="Foto bukti laporan" /></div>` : ''}

    <h3 style="margin:20px 0 12px;font-size:15.5px;">Timeline Riwayat Penanganan</h3>
    <div class="timeline">${timelineHtml}</div>
    ${feedbackHtml}
  `;
}

function wireFeedbackForm(container, onSaved) {
  const form = container.querySelector('[data-feedback-form]');
  if (!form) return;
  const starRow = form.querySelector('.star-row');
  starRow.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-star]');
    if (!btn) return;
    const val = Number(btn.getAttribute('data-star'));
    starRow.setAttribute('data-star-value', String(val));
    starRow.querySelectorAll('.star-btn').forEach((s) => {
      s.classList.toggle('active', Number(s.getAttribute('data-star')) <= val);
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = form.getAttribute('data-feedback-form');
    const rating = Number(starRow.getAttribute('data-star-value') || 5);
    const comment = form.querySelector('[name="comment"]').value.trim();
    try {
      await apiJson(`/api/reports/${encodeURIComponent(id)}/feedback`, {
        method: 'POST',
        body: { rating, comment },
      });
      showToast('Terima kasih! Penilaian Anda telah disimpan.');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function openTicketModal(ticketCode) {
  try {
    const { report } = await apiJson(`/api/reports/track/${encodeURIComponent(ticketCode)}`);
    document.getElementById('reportModalCode').textContent = report.ticketCode;
    document.getElementById('reportModalTitle').textContent = report.title;
    const body = document.getElementById('reportModalBody');
    body.innerHTML = buildReportDetailHtml(report);
    wireFeedbackForm(body, () => {
      openTicketModal(ticketCode);
      loadHomeData();
    });
    openModal('reportModal');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function trackTicketInline(code) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return;
  switchView('lacak');
  document.getElementById('exactTicketInput').value = clean;
  const wrap = document.getElementById('exactTrackResult');
  wrap.hidden = false;
  wrap.innerHTML = `<div class="panel-card track-highlight-card"><p class="muted">Mencari tiket ${escapeHtml(clean)}...</p></div>`;
  try {
    const { report } = await apiJson(`/api/reports/track/${encodeURIComponent(clean)}`);
    wrap.innerHTML = `
      <div class="panel-card track-highlight-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:10px;">
          <div>
            <span class="ticket-mono">${escapeHtml(report.ticketCode)}</span>
            <h2 style="margin:6px 0 0;font-size:20px;">${escapeHtml(report.title)}</h2>
          </div>
          <button type="button" class="icon-btn" id="closeTrackHighlightBtn" aria-label="Tutup hasil pencarian">✕</button>
        </div>
        ${buildReportDetailHtml(report)}
      </div>`;
    wrap.querySelector('#closeTrackHighlightBtn')?.addEventListener('click', () => {
      wrap.hidden = true;
    });
    wireFeedbackForm(wrap, () => trackTicketInline(clean));
  } catch (err) {
    wrap.innerHTML = `<div class="panel-card track-highlight-card" style="border-color:var(--red-700);">
      <p style="margin:0;color:var(--red-700);font-weight:600;">${escapeHtml(err.message)}</p>
    </div>`;
  }
}

async function handleSupportClick(reportId) {
  if (supportedSet.has(reportId)) {
    showToast('Anda sudah mendukung laporan ini.');
    return;
  }
  try {
    const res = await apiJson(`/api/reports/${encodeURIComponent(reportId)}/support`, { method: 'POST' });
    supportedSet.add(reportId);
    saveSupportedIds();
    document.querySelectorAll(`[data-support-count="${reportId}"]`).forEach((el) => {
      el.textContent = res.supportCount;
    });
    document.querySelectorAll(`[data-support-id="${reportId}"]`).forEach((btn) => {
      btn.classList.add('supported');
    });
    showToast('Terima kasih atas dukungan Anda!');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function initReportForm() {
  const form = document.getElementById('reportForm');
  const formCard = document.getElementById('reportFormCard');
  const successCard = document.getElementById('reportSuccessCard');
  const errorBox = document.getElementById('reportFormError');
  const anonCheck = document.getElementById('repAnonymous');
  const nameField = document.getElementById('reporterNameField');
  const phoneField = document.getElementById('reporterPhoneField');
  const identityNote = document.getElementById('identityNote');
  const descInput = document.getElementById('repDescription');
  const descCount = document.getElementById('descCharCount');

  const uploadZone = document.getElementById('uploadZone');
  const fileInput = document.getElementById('repImage');
  const uploadPlaceholder = document.getElementById('uploadPlaceholder');
  const uploadPreview = document.getElementById('uploadPreview');
  const uploadPreviewImg = document.getElementById('uploadPreviewImg');
  const removeImageBtn = document.getElementById('removeImageBtn');

  let lastCreatedCode = '';

  anonCheck.addEventListener('change', () => {
    const isAnon = anonCheck.checked;
    nameField.hidden = isAnon;
    identityNote.textContent = isAnon
      ? 'Identitas nama Anda disembunyikan sebagai "Warga Anonim". Nomor HP tetap opsional bagi petugas.'
      : 'Nomor HP hanya dapat dilihat oleh petugas resmi untuk keperluan konfirmasi tindak lanjut.';
    phoneField.hidden = false;
  });

  descInput.addEventListener('input', () => {
    descCount.textContent = `${descInput.value.length} / 2000`;
  });

  function clearImage() {
    uploadedImageData = null;
    fileInput.value = '';
    uploadPlaceholder.hidden = false;
    uploadPreview.hidden = true;
    uploadPreviewImg.src = '';
  }

  function handleFile(file) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      showToast('Format foto harus JPG, PNG, atau WebP.', 'error');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      showToast('Ukuran foto maksimal 3 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      uploadedImageData = reader.result;
      uploadPreviewImg.src = reader.result;
      uploadPlaceholder.hidden = true;
      uploadPreview.hidden = false;
    };
    reader.readAsDataURL(file);
  }

  uploadZone.addEventListener('click', (e) => {
    if (e.target.closest('#removeImageBtn')) return;
    fileInput.click();
  });
  fileInput.addEventListener('change', () => handleFile(fileInput.files[0]));
  uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadZone.classList.add('dragover');
  });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('dragover');
    handleFile(e.dataTransfer.files[0]);
  });
  removeImageBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    clearImage();
  });

  form.addEventListener('reset', () => {
    setTimeout(() => {
      clearImage();
      descCount.textContent = '0 / 2000';
      errorBox.hidden = true;
      nameField.hidden = false;
    }, 0);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.hidden = true;
    const submitBtn = document.getElementById('submitReportBtn');
    submitBtn.disabled = true;
    try {
      const payload = {
        title: document.getElementById('repTitle').value.trim(),
        category: document.getElementById('repCategory').value,
        village: document.getElementById('repVillage').value,
        location: document.getElementById('repLocation').value.trim(),
        priority: document.getElementById('repPriority').value || undefined,
        visibility: document.getElementById('repVisibility').value,
        description: descInput.value.trim(),
        anonymous: anonCheck.checked,
        reporterName: document.getElementById('repName').value.trim(),
        reporterPhone: document.getElementById('repPhone').value.trim(),
        imageData: uploadedImageData || undefined,
        source: 'web',
      };
      const res = await apiJson('/api/reports', { method: 'POST', body: payload });
      const r = res.report;
      lastCreatedCode = r.ticketCode;

      document.getElementById('createdTicketCode').textContent = r.ticketCode;
      document.getElementById('createdTicketMeta').textContent =
        `${r.category} • Desa ${r.village} • Prioritas ${r.priority} • ${formatDateTime(r.createdAt)}`;

      formCard.hidden = true;
      successCard.hidden = false;
      form.reset();
      showToast(`Laporan terkirim! Kode tiket: ${r.ticketCode}`);
      loadHomeData();
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
    }
  });

  document.getElementById('copyCreatedTicketBtn').addEventListener('click', () => copyText(lastCreatedCode));
  document.getElementById('trackCreatedTicketBtn').addEventListener('click', () => trackTicketInline(lastCreatedCode));
  document.getElementById('printReceiptBtn').addEventListener('click', () => window.print());
  document.getElementById('newAnotherReportBtn').addEventListener('click', () => {
    successCard.hidden = true;
    formCard.hidden = false;
  });
}

function populateSelects() {
  const repCat = document.getElementById('repCategory');
  const repVil = document.getElementById('repVillage');
  const pubVil = document.getElementById('pubFilterVillage');
  const pubCat = document.getElementById('pubFilterCategory');
  const pubStat = document.getElementById('pubFilterStatus');

  meta.categories.forEach((c) => {
    repCat.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`);
    pubCat.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`);
  });
  meta.villages.forEach((v) => {
    repVil.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`);
    pubVil.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`);
  });
  meta.statuses.forEach((s) => {
    pubStat.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`);
  });

  // Home Category Cards
  const grid = document.getElementById('homeCategoryGrid');
  grid.innerHTML = meta.categories
    .map(
      (c) => `
    <button type="button" class="cat-card" data-pick-category="${escapeHtml(c)}">
      <div class="cat-icon">${CATEGORY_ICONS[c] || ''}</div>
      <div>
        <h3>${escapeHtml(c)}</h3>
        <p>${escapeHtml(CATEGORY_DESCS[c] || '')}</p>
      </div>
    </button>`
    )
    .join('');
}

async function bootstrap() {
  meta = await apiJson('/api/meta');
  populateSelects();
  initReportForm();

  chatbotApi = initChatbot({
    defaultChips: meta.defaultChips,
    onTicketCreated: () => loadHomeData(),
    onTrackTicket: (code) => trackTicketInline(code),
  });

  adminApi = initAdmin({
    meta,
    openModal,
    closeModal,
    onDataChanged: () => {
      loadHomeData();
      loadPublicReports();
    },
  });

  // Global navigation & delegated click actions
  document.addEventListener('click', (e) => {
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      e.preventDefault();
      switchView(navBtn.getAttribute('data-nav'));
      return;
    }

    const closeBtn = e.target.closest('[data-close-modal]');
    if (closeBtn) {
      closeModal(closeBtn.getAttribute('data-close-modal'));
      return;
    }

    if (e.target.classList.contains('modal-backdrop')) {
      closeModal(e.target.id);
      return;
    }

    const sampleBtn = e.target.closest('[data-track-sample]');
    if (sampleBtn) {
      trackTicketInline(sampleBtn.getAttribute('data-track-sample'));
      return;
    }

    const catCard = e.target.closest('[data-pick-category]');
    if (catCard) {
      const cat = catCard.getAttribute('data-pick-category');
      document.getElementById('repCategory').value = cat;
      document.getElementById('reportSuccessCard').hidden = true;
      document.getElementById('reportFormCard').hidden = false;
      switchView('lapor');
      return;
    }

    const vBtn = e.target.closest('[data-filter-village]');
    if (vBtn) {
      document.getElementById('pubFilterVillage').value = vBtn.getAttribute('data-filter-village');
      switchView('lacak');
      return;
    }

    const supportBtn = e.target.closest('[data-support-id]');
    if (supportBtn) {
      handleSupportClick(supportBtn.getAttribute('data-support-id'));
      return;
    }

    const viewTicketBtn = e.target.closest('[data-view-ticket]');
    if (viewTicketBtn) {
      openTicketModal(viewTicketBtn.getAttribute('data-view-ticket'));
      return;
    }

    const copyBtn = e.target.closest('[data-copy-ticket]');
    if (copyBtn) {
      copyText(copyBtn.getAttribute('data-copy-ticket'));
    }
  });

  // Escape closes modals
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal('reportModal');
      closeModal('adminModal');
    }
  });

  // Mobile nav toggle
  const mobileBtn = document.getElementById('mobileMenuBtn');
  const mobileNav = document.getElementById('mobileNav');
  mobileBtn.addEventListener('click', () => {
    const isHidden = mobileNav.hidden;
    mobileNav.hidden = !isHidden;
    mobileBtn.setAttribute('aria-expanded', String(isHidden));
  });

  // Hero quick track
  document.getElementById('heroQuickTrackForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = document.getElementById('heroTicketInput').value.trim();
    if (!val) {
      showToast('Masukkan kode tiket terlebih dahulu.', 'error');
      return;
    }
    trackTicketInline(val);
  });

  // Exact track form on Lacak view
  document.getElementById('exactTrackForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = document.getElementById('exactTicketInput').value.trim();
    if (!val) return;
    trackTicketInline(val);
  });

  // Public filter listeners
  let pubTimer = null;
  document.getElementById('pubFilterQ').addEventListener('input', () => {
    clearTimeout(pubTimer);
    pubTimer = setTimeout(loadPublicReports, 200);
  });
  ['pubFilterVillage', 'pubFilterCategory', 'pubFilterStatus'].forEach((id) => {
    document.getElementById(id).addEventListener('change', loadPublicReports);
  });
  document.getElementById('pubFilterResetBtn').addEventListener('click', () => {
    document.getElementById('pubFilterQ').value = '';
    document.getElementById('pubFilterVillage').value = '';
    document.getElementById('pubFilterCategory').value = '';
    document.getElementById('pubFilterStatus').value = '';
    loadPublicReports();
  });

  // Hash routing
  window.addEventListener('hashchange', () => {
    const h = window.location.hash.replace('#', '') || 'beranda';
    switchView(h, { pushHash: false });
  });

  const initialHash = window.location.hash.replace('#', '') || 'beranda';
  switchView(initialHash, { pushHash: false });
  if (initialHash !== 'beranda') loadHomeData();
}

bootstrap().catch((err) => {
  console.error('Gagal memuat aplikasi:', err);
  showToast('Gagal terhubung ke server aplikasi.', 'error');
});
