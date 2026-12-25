const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const {
  UPLOAD_DIR,
  VILLAGES,
  CATEGORIES,
  STATUSES,
  PRIORITIES,
  loadDb,
  getDb,
  saveDb,
  verifyPassword,
  computeStats,
  sanitizeReportPublic,
  createReport,
} = require('./src/store');
const { DEFAULT_CHIPS, processChatMessage } = require('./src/chatbot');

const PORT = Number(process.env.PORT) || 3456;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY_BYTES = 6 * 1024 * 1024; // 6 MB for image upload payloads

// In-memory admin sessions (token -> { adminId, username, name, role, expiresAt })
const sessions = new Map();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Ukuran data melebihi batas maksimal 6 MB.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Format JSON tidak valid.'));
      }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const map = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return map;
}

function getSession(req) {
  let token = null;
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    token = auth.slice(7).trim();
  } else {
    token = parseCookies(req).sipemandu_session || null;
  }
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return { token, ...session };
}

function requireAdmin(req, res) {
  const session = getSession(req);
  if (!session) {
    sendJson(res, 401, { error: 'Silakan masuk sebagai petugas terlebih dahulu.' });
    return null;
  }
  return session;
}

function csvCell(val) {
  const str = String(val ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function serveStaticFile(res, baseDir, relPath) {
  const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(baseDir, safePath);
  if (!fullPath.startsWith(baseDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': ['.html', '.css', '.js'].includes(ext) ? 'no-cache' : 'public, max-age=3600',
    });
    fs.createReadStream(fullPath).pipe(res);
  });
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method;

  // Meta / config
  if (method === 'GET' && pathname === '/api/meta') {
    return sendJson(res, 200, {
      appName: 'SIPEMANDU Mlandingan',
      municipality: 'Kecamatan Mlandingan, Kabupaten Situbondo',
      address: 'Jl. Trebungan No. 03, Mlandingan Kulon, Kec. Mlandingan, Kab. Situbondo, Jawa Timur 68353',
      serviceHours: {
        weekday: 'Senin – Kamis: 07.30 – 15.30 WIB',
        friday: 'Jumat: 07.30 – 14.30 WIB',
        weekend: 'Sabtu, Minggu & Hari Libur: Tutup',
      },
      villages: VILLAGES,
      categories: CATEGORIES,
      statuses: STATUSES,
      priorities: PRIORITIES,
      defaultChips: DEFAULT_CHIPS,
    });
  }

  // Public stats
  if (method === 'GET' && pathname === '/api/stats') {
    return sendJson(res, 200, computeStats());
  }

  // Public reports feed (filtered)
  if (method === 'GET' && pathname === '/api/reports/public') {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const village = url.searchParams.get('village') || '';
    const category = url.searchParams.get('category') || '';
    const status = url.searchParams.get('status') || '';
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50));

    let items = getDb().reports.filter((r) => r.visibility === 'publik');
    if (village) items = items.filter((r) => r.village === village);
    if (category) items = items.filter((r) => r.category === category);
    if (status) items = items.filter((r) => r.status === status);
    if (q) {
      items = items.filter(
        (r) =>
          r.ticketCode.toLowerCase().includes(q) ||
          r.title.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.location.toLowerCase().includes(q) ||
          r.village.toLowerCase().includes(q)
      );
    }

    const total = items.length;
    const sanitized = items.slice(0, limit).map((r) => sanitizeReportPublic(r));
    return sendJson(res, 200, { total, reports: sanitized });
  }

  // Track exact ticket code (works for rahasia too if citizen holds exact code)
  const trackMatch = pathname.match(/^\/api\/reports\/track\/([A-Za-z0-9-]+)$/);
  if (method === 'GET' && trackMatch) {
    const code = trackMatch[1].toUpperCase();
    const report = getDb().reports.find((r) => r.ticketCode.toUpperCase() === code);
    if (!report) {
      return sendJson(res, 404, { error: `Tiket ${code} tidak ditemukan.` });
    }
    return sendJson(res, 200, {
      report: sanitizeReportPublic(report, { unmaskForExactTicket: true }),
    });
  }

  // Create new report
  if (method === 'POST' && pathname === '/api/reports') {
    const body = await readJsonBody(req);
    const created = createReport(body);
    return sendJson(res, 201, {
      message: 'Laporan berhasil dikirim.',
      report: sanitizeReportPublic(created, { unmaskForExactTicket: true }),
    });
  }

  // Support / upvote a public report
  const supportMatch = pathname.match(/^\/api\/reports\/([A-Za-z0-9-]+)\/support$/);
  if (method === 'POST' && supportMatch) {
    const id = supportMatch[1];
    const report = getDb().reports.find((r) => r.id === id);
    if (!report) {
      return sendJson(res, 404, { error: 'Laporan tidak ditemukan.' });
    }
    report.supportCount = (report.supportCount || 0) + 1;
    saveDb();
    return sendJson(res, 200, { id: report.id, supportCount: report.supportCount });
  }

  // Submit citizen feedback on completed report
  const feedbackMatch = pathname.match(/^\/api\/reports\/([A-Za-z0-9-]+)\/feedback$/);
  if (method === 'POST' && feedbackMatch) {
    const id = feedbackMatch[1];
    const body = await readJsonBody(req);
    const report = getDb().reports.find((r) => r.id === id);
    if (!report) {
      return sendJson(res, 404, { error: 'Laporan tidak ditemukan.' });
    }
    if (report.status !== 'Selesai') {
      return sendJson(res, 400, { error: 'Penilaian hanya dapat diberikan untuk laporan berstatus Selesai.' });
    }
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return sendJson(res, 400, { error: 'Rating harus berupa angka 1 sampai 5.' });
    }
    report.feedback = {
      rating,
      comment: String(body.comment || '').trim().slice(0, 500),
      at: new Date().toISOString(),
    };
    saveDb();
    return sendJson(res, 200, { message: 'Terima kasih atas penilaian Anda!', feedback: report.feedback });
  }

  // Chatbot endpoint
  if (method === 'POST' && pathname === '/api/chat') {
    const body = await readJsonBody(req);
    const result = processChatMessage(body.message || '', body.draft || null);
    return sendJson(res, 200, result);
  }

  // Admin auth: login
  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const admin = getDb().admins.find((a) => a.username === username);
    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      return sendJson(res, 401, { error: 'Username atau kata sandi salah.' });
    }
    const token = crypto.randomBytes(32).toString('hex');
    const sessionData = {
      adminId: admin.id,
      username: admin.username,
      name: admin.name,
      role: admin.role,
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    sessions.set(token, sessionData);
    return sendJson(
      res,
      200,
      {
        user: { username: admin.username, name: admin.name, role: admin.role },
      },
      {
        'Set-Cookie': `sipemandu_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_MS / 1000}`,
      }
    );
  }

  // Admin auth: me
  if (method === 'GET' && pathname === '/api/auth/me') {
    const session = getSession(req);
    if (!session) return sendJson(res, 200, { authenticated: false, user: null });
    return sendJson(res, 200, {
      authenticated: true,
      user: { username: session.username, name: session.name, role: session.role },
    });
  }

  // Admin auth: logout
  if (method === 'POST' && pathname === '/api/auth/logout') {
    const session = getSession(req);
    if (session) sessions.delete(session.token);
    return sendJson(
      res,
      200,
      { ok: true },
      {
        'Set-Cookie': 'sipemandu_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0',
      }
    );
  }

  // Admin: list all reports (including private details)
  if (method === 'GET' && pathname === '/api/admin/reports') {
    if (!requireAdmin(req, res)) return;
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const village = url.searchParams.get('village') || '';
    const category = url.searchParams.get('category') || '';
    const status = url.searchParams.get('status') || '';
    const priority = url.searchParams.get('priority') || '';

    let items = [...getDb().reports];
    if (village) items = items.filter((r) => r.village === village);
    if (category) items = items.filter((r) => r.category === category);
    if (status) items = items.filter((r) => r.status === status);
    if (priority) items = items.filter((r) => r.priority === priority);
    if (q) {
      items = items.filter(
        (r) =>
          r.ticketCode.toLowerCase().includes(q) ||
          r.title.toLowerCase().includes(q) ||
          r.reporterName.toLowerCase().includes(q) ||
          r.location.toLowerCase().includes(q) ||
          r.village.toLowerCase().includes(q)
      );
    }

    return sendJson(res, 200, {
      reports: items,
      stats: computeStats(),
      chatLogs: (getDb().chatLogs || []).slice(0, 50),
    });
  }

  // Admin: update report status / note / priority / visibility
  const adminReportMatch = pathname.match(/^\/api\/admin\/reports\/([A-Za-z0-9-]+)$/);
  if (method === 'PATCH' && adminReportMatch) {
    const session = requireAdmin(req, res);
    if (!session) return;
    const id = adminReportMatch[1];
    const body = await readJsonBody(req);
    const report = getDb().reports.find((r) => r.id === id);
    if (!report) return sendJson(res, 404, { error: 'Laporan tidak ditemukan.' });

    const now = new Date().toISOString();
    let changed = false;

    if (body.priority && PRIORITIES.includes(body.priority) && body.priority !== report.priority) {
      report.priority = body.priority;
      changed = true;
    }

    if (body.visibility && (body.visibility === 'publik' || body.visibility === 'rahasia')) {
      report.visibility = body.visibility;
      changed = true;
    }

    const nextStatus = body.status && STATUSES.includes(body.status) ? body.status : report.status;
    const note = String(body.note || '').trim();

    if (nextStatus !== report.status || note) {
      report.status = nextStatus;
      report.timeline.push({
        status: nextStatus,
        note: note || `Status laporan diperbarui menjadi ${nextStatus}.`,
        actor: session.name,
        at: now,
      });
      changed = true;
    }

    if (changed) {
      report.updatedAt = now;
      saveDb();
    }

    return sendJson(res, 200, { message: 'Laporan berhasil diperbarui.', report });
  }

  // Admin: delete report
  if (method === 'DELETE' && adminReportMatch) {
    if (!requireAdmin(req, res)) return;
    const id = adminReportMatch[1];
    const reports = getDb().reports;
    const idx = reports.findIndex((r) => r.id === id);
    if (idx === -1) return sendJson(res, 404, { error: 'Laporan tidak ditemukan.' });
    const [removed] = reports.splice(idx, 1);
    saveDb();
    return sendJson(res, 200, { message: `Tiket ${removed.ticketCode} dihapus.` });
  }

  // Admin: CSV export
  if (method === 'GET' && pathname === '/api/admin/export.csv') {
    if (!requireAdmin(req, res)) return;
    const headers = [
      'Kode Tiket',
      'Tanggal Masuk',
      'Judul',
      'Kategori',
      'Desa',
      'Lokasi',
      'Prioritas',
      'Status',
      'Visibilitas',
      'Sumber',
      'Pelapor',
      'No HP',
      'Dukungan',
      'Rating',
      'Pembaruan Terakhir',
    ];
    const rows = [headers.map(csvCell).join(',')];
    for (const r of getDb().reports) {
      rows.push(
        [
          r.ticketCode,
          r.createdAt,
          r.title,
          r.category,
          r.village,
          r.location,
          r.priority,
          r.status,
          r.visibility,
          r.source,
          r.anonymous ? 'Warga Anonim' : r.reporterName,
          r.reporterPhone || '',
          r.supportCount || 0,
          r.feedback ? r.feedback.rating : '',
          r.updatedAt,
        ]
          .map(csvCell)
          .join(',')
      );
    }
    const csv = '\uFEFF' + rows.join('\r\n');
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="laporan-mlandingan-${new Date().toISOString().slice(0, 10)}.csv"`,
    });
    res.end(csv);
    return;
  }

  return sendJson(res, 404, { error: 'Endpoint API tidak ditemukan.' });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }
    if (url.pathname.startsWith('/uploads/')) {
      const filename = url.pathname.slice('/uploads/'.length);
      serveStaticFile(res, UPLOAD_DIR, filename);
      return;
    }
    const target = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const full = path.join(PUBLIC_DIR, path.normalize(target));
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      serveStaticFile(res, PUBLIC_DIR, target);
    } else {
      serveStaticFile(res, PUBLIC_DIR, 'index.html');
    }
  } catch (err) {
    console.error('[Server Error]', err);
    if (!res.headersSent) {
      sendJson(res, 400, { error: err.message || 'Terjadi kesalahan pada server.' });
    } else {
      res.end();
    }
  }
});

loadDb();
server.listen(PORT, '127.0.0.1', () => {
  console.log(`SIPEMANDU Mlandingan berjalan di http://127.0.0.1:${PORT}`);
});
