const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const VILLAGES = [
  'Alas Bayur',
  'Campoan',
  'Mlandingan Kulon',
  'Selomukti',
  'Sumber Pinang',
  'Sumberanyar',
  'Trebungan',
];

const CATEGORIES = [
  'Infrastruktur & Jalan',
  'Kebersihan & Lingkungan',
  'Administrasi Kependudukan',
  'Kesehatan & Sosial',
  'Ketertiban & Keamanan',
  'Lainnya & Aspirasi',
];

const STATUSES = ['Menunggu', 'Diverifikasi', 'Diproses', 'Selesai', 'Ditolak'];
const PRIORITIES = ['Rendah', 'Sedang', 'Tinggi', 'Darurat'];

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function ensureDirs() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function createSeedData() {
  const daysAgo = (d, h = 9, m = 0) => {
    const dt = new Date(Date.now() - d * 86400000);
    dt.setHours(h, m, 0, 0);
    return dt.toISOString();
  };

  return {
    meta: {
      nextNumber: 109,
      createdAt: new Date().toISOString(),
    },
    admins: [
      {
        id: 'adm-1',
        username: 'admin',
        name: 'Petugas Pelayanan Kecamatan Mlandingan',
        role: 'Admin Kecamatan',
        passwordHash: hashPassword('mlandingan2026'),
      },
      {
        id: 'adm-2',
        username: 'sekcam',
        name: 'Sekretaris Kecamatan (Verifikator)',
        role: 'Verifikator',
        passwordHash: hashPassword('verifikator2026'),
      },
    ],
    reports: [
      {
        id: 'rep-1',
        ticketCode: 'MLD-2026-0101',
        title: 'Jalan berlubang cukup dalam di pertigaan arah pasar',
        category: 'Infrastruktur & Jalan',
        village: 'Mlandingan Kulon',
        location: 'Jl. Raya Trebungan dekat Simpang Tiga Pasar Mlandingan, RT 02 / RW 01',
        description:
          'Terdapat beberapa lubang jalan dengan kedalaman sekitar 12–15 cm yang tertutup air saat hujan sehingga membahayakan pengendara sepeda motor pada malam hari.',
        priority: 'Tinggi',
        status: 'Diproses',
        visibility: 'publik',
        anonymous: false,
        reporterName: 'Hendra Wijaya',
        reporterPhone: '081234567801',
        source: 'web',
        imageUrl: null,
        supportCount: 24,
        createdAt: daysAgo(6, 8, 25),
        updatedAt: daysAgo(2, 14, 10),
        timeline: [
          {
            status: 'Menunggu',
            note: 'Laporan diterima oleh sistem SIPEMANDU Kecamatan Mlandingan.',
            actor: 'Sistem Otomatis',
            at: daysAgo(6, 8, 25),
          },
          {
            status: 'Diverifikasi',
            note: 'Tim trantib dan kasi pembangunan telah melakukan survei awal lokasi.',
            actor: 'Petugas Pelayanan',
            at: daysAgo(4, 10, 15),
          },
          {
            status: 'Diproses',
            note: 'Usulan penambalan darurat telah diteruskan dan sedang dijadwalkan bersama Dinas PUPP Kabupaten Situbondo.',
            actor: 'Sekretaris Kecamatan',
            at: daysAgo(2, 14, 10),
          },
        ],
        feedback: null,
      },
      {
        id: 'rep-2',
        ticketCode: 'MLD-2026-0102',
        title: 'Lampu penerangan jalan umum (PJU) padam di jalur utama',
        category: 'Infrastruktur & Jalan',
        village: 'Selomukti',
        location: 'Dusun Krajan RT 04 / RW 02 sepanjang 200 meter sebelum balai desa',
        description:
          'Empat titik lampu PJU mati sejak lima hari lalu. Jalur ini ramai dilalui warga dan pelajar pada pagi buta maupun malam hari.',
        priority: 'Sedang',
        status: 'Selesai',
        visibility: 'publik',
        anonymous: false,
        reporterName: 'Siti Aminah',
        reporterPhone: '085233445566',
        source: 'web',
        imageUrl: null,
        supportCount: 18,
        createdAt: daysAgo(12, 19, 40),
        updatedAt: daysAgo(5, 11, 20),
        timeline: [
          {
            status: 'Menunggu',
            note: 'Laporan masuk melalui portal warga.',
            actor: 'Sistem Otomatis',
            at: daysAgo(12, 19, 40),
          },
          {
            status: 'Diverifikasi',
            note: 'Dilakukan pendataan nomor tiang PJU bersama perangkat Desa Selomukti.',
            actor: 'Petugas Pelayanan',
            at: daysAgo(10, 9, 5),
          },
          {
            status: 'Diproses',
            note: 'Teknisi listrik telah mengganti komponen lampu dan kabel sambungan.',
            actor: 'Petugas Teknis',
            at: daysAgo(6, 15, 30),
          },
          {
            status: 'Selesai',
            note: 'Keempat titik lampu PJU sudah menyala normal kembali. Terima kasih atas laporannya.',
            actor: 'Petugas Pelayanan',
            at: daysAgo(5, 11, 20),
          },
        ],
        feedback: {
          rating: 5,
          comment: 'Respon sangat cepat dan sekarang jalan sudah terang kembali. Terima kasih!',
          at: daysAgo(4, 20, 5),
        },
      },
      {
        id: 'rep-3',
        ticketCode: 'MLD-2026-0103',
        title: 'Saluran drainase tersumbat sampah di dekat jembatan kecil',
        category: 'Kebersihan & Lingkungan',
        village: 'Trebungan',
        location: 'Dusun Barat RT 01 / RW 03 dekat jembatan penghubung',
        description:
          'Tumpukan sampah plastik dan ranting menyumbat aliran drainase sehingga air meluap ke bahu jalan saat hujan turun deras.',
        priority: 'Tinggi',
        status: 'Diverifikasi',
        visibility: 'publik',
        anonymous: true,
        reporterName: 'Warga Anonim',
        reporterPhone: '',
        source: 'chatbot',
        imageUrl: null,
        supportCount: 15,
        createdAt: daysAgo(4, 7, 50),
        updatedAt: daysAgo(3, 13, 0),
        timeline: [
          {
            status: 'Menunggu',
            note: 'Laporan dikirim melalui asisten otomatis Si Mandu.',
            actor: 'Si Mandu Chatbot',
            at: daysAgo(4, 7, 50),
          },
          {
            status: 'Diverifikasi',
            note: 'Laporan terverifikasi. Koordinasi kerja bakti bersama Pemerintah Desa Trebungan dijadwalkan akhir pekan ini.',
            actor: 'Petugas Pelayanan',
            at: daysAgo(3, 13, 0),
          },
        ],
        feedback: null,
      },
      {
        id: 'rep-4',
        ticketCode: 'MLD-2026-0104',
        title: 'Permohonan kejelasan antrean perekaman KTP-el bagi lansia',
        category: 'Administrasi Kependudukan',
        village: 'Campoan',
        location: 'Loket Pelayanan Terpadu Kecamatan Mlandingan / Dusun Tengah',
        description:
          'Orang tua saya berusia 78 tahun kesulitan datang mengantre lama di kantor kecamatan. Mohon informasi jadwal layanan jemput bola atau jalur prioritas.',
        priority: 'Sedang',
        status: 'Selesai',
        visibility: 'publik',
        anonymous: false,
        reporterName: 'Abdul Rahman',
        reporterPhone: '081998877665',
        source: 'web',
        imageUrl: null,
        supportCount: 11,
        createdAt: daysAgo(9, 10, 12),
        updatedAt: daysAgo(7, 15, 45),
        timeline: [
          {
            status: 'Menunggu',
            note: 'Laporan diterima oleh sistem.',
            actor: 'Sistem Otomatis',
            at: daysAgo(9, 10, 12),
          },
          {
            status: 'Diverifikasi',
            note: 'Diteruskan ke Kasi Pelayanan Umum Kecamatan Mlandingan.',
            actor: 'Petugas Pelayanan',
            at: daysAgo(9, 11, 20),
          },
          {
            status: 'Diproses',
            note: 'Dijadwalkan layanan perekaman keliling untuk warga lansia dan disabilitas wilayah Desa Campoan.',
            actor: 'Kasi Pelayanan Umum',
            at: daysAgo(8, 9, 0),
          },
          {
            status: 'Selesai',
            note: 'Perekaman KTP-el atas nama warga terkait telah selesai dilakukan di kediaman.',
            actor: 'Petugas Adminduk',
            at: daysAgo(7, 15, 45),
          },
        ],
        feedback: {
          rating: 5,
          comment: 'Sangat membantu bagi keluarga kami yang memiliki orang tua lansia.',
          at: daysAgo(6, 16, 10),
        },
      },
      {
        id: 'rep-5',
        ticketCode: 'MLD-2026-0105',
        title: 'Tumpukan sampah belum diangkut di tepi lahan kosong',
        category: 'Kebersihan & Lingkungan',
        village: 'Sumberanyar',
        location: 'RT 03 / RW 01 sebelah timur lapangan desa',
        description:
          'Warga mengeluhkan bau tidak sedap akibat tumpukan sampah rumah tangga yang menggunung di lahan kosong dekat permukiman.',
        priority: 'Sedang',
        status: 'Menunggu',
        visibility: 'publik',
        anonymous: false,
        reporterName: 'Dewi Lestari',
        reporterPhone: '082133221100',
        source: 'web',
        imageUrl: null,
        supportCount: 9,
        createdAt: daysAgo(1, 16, 15),
        updatedAt: daysAgo(1, 16, 15),
        timeline: [
          {
            status: 'Menunggu',
            note: 'Laporan diterima dan menunggu verifikasi petugas kecamatan.',
            actor: 'Sistem Otomatis',
            at: daysAgo(1, 16, 15),
          },
        ],
        feedback: null,
      },
      {
        id: 'rep-6',
        ticketCode: 'MLD-2026-0106',
        title: 'Usulan pendataan ulang penerima bantuan sosial lansia kurang mampu',
        category: 'Kesehatan & Sosial',
        village: 'Alas Bayur',
        location: 'Dusun Timur RT 02 / RW 02',
        description:
          'Terdapat beberapa keluarga lansia hidup seorang diri yang belum terdata sebagai penerima bantuan sosial tahun berjalan.',
        priority: 'Tinggi',
        status: 'Diproses',
        visibility: 'publik',
        anonymous: false,
        reporterName: 'M. Yusuf',
        reporterPhone: '087712349876',
        source: 'web',
        imageUrl: null,
        supportCount: 21,
        createdAt: daysAgo(5, 11, 5),
        updatedAt: daysAgo(2, 9, 40),
        timeline: [
          {
            status: 'Menunggu',
            note: 'Laporan diterima oleh sistem.',
            actor: 'Sistem Otomatis',
            at: daysAgo(5, 11, 5),
          },
          {
            status: 'Diverifikasi',
            note: 'Berkas awal diterima dan dicocokkan dengan data DTKS Desa Alas Bayur.',
            actor: 'Petugas Kesra',
            at: daysAgo(3, 14, 22),
          },
          {
            status: 'Diproses',
            note: 'Operator desa bersama pendamping PKH sedang melakukan verifikasi lapangan.',
            actor: 'Petugas Kesra',
            at: daysAgo(2, 9, 40),
          },
        ],
        feedback: null,
      },
      {
        id: 'rep-7',
        ticketCode: 'MLD-2026-0107',
        title: 'Parkir kendaraan bermotor menghambat akses keluar masuk sekolah',
        category: 'Ketertiban & Keamanan',
        village: 'Sumber Pinang',
        location: 'Depan gerbang sekolah dasar Dusun Krajan saat jam pulang sekolah',
        description:
          'Pada jam pulang sekolah sering terjadi penumpukan kendaraan yang parkir sembarangan sehingga membahayakan keselamatan siswa.',
        priority: 'Rendah',
        status: 'Selesai',
        visibility: 'publik',
        anonymous: true,
        reporterName: 'Warga Anonim',
        reporterPhone: '',
        source: 'chatbot',
        imageUrl: null,
        supportCount: 12,
        createdAt: daysAgo(15, 12, 30),
        updatedAt: daysAgo(8, 10, 0),
        timeline: [
          {
            status: 'Menunggu',
            note: 'Laporan dikirim melalui asisten otomatis Si Mandu.',
            actor: 'Si Mandu Chatbot',
            at: daysAgo(15, 12, 30),
          },
          {
            status: 'Diverifikasi',
            note: 'Diteruskan ke Kasi Trantib Kecamatan Mlandingan.',
            actor: 'Petugas Pelayanan',
            at: daysAgo(13, 8, 45),
          },
          {
            status: 'Diproses',
            note: 'Koordinasi dengan pihak sekolah dan Babinkamtibmas untuk penertiban area parkir.',
            actor: 'Kasi Trantib',
            at: daysAgo(11, 13, 20),
          },
          {
            status: 'Selesai',
            note: 'Telah dipasang rambu imbauan dan penataan ulang titik antar-jemput bersama pihak sekolah.',
            actor: 'Kasi Trantib',
            at: daysAgo(8, 10, 0),
          },
        ],
        feedback: {
          rating: 4,
          comment: 'Sudah jauh lebih tertib saat jam pulang sekolah.',
          at: daysAgo(7, 17, 15),
        },
      },
      {
        id: 'rep-8',
        ticketCode: 'MLD-2026-0108',
        title: 'Aspirasi penambahan jadwal pelatihan UMKM digital untuk pemuda desa',
        category: 'Lainnya & Aspirasi',
        village: 'Mlandingan Kulon',
        location: 'Pendopo Kantor Kecamatan Mlandingan',
        description:
          'Banyak pelaku usaha rumahan di Mlandingan membutuhkan pendampingan pemasaran online, pengemasan produk, dan pengurusan NIB.',
        priority: 'Rendah',
        status: 'Diverifikasi',
        visibility: 'publik',
        anonymous: false,
        reporterName: 'Rina Kusuma',
        reporterPhone: '085645671234',
        source: 'web',
        imageUrl: null,
        supportCount: 27,
        createdAt: daysAgo(3, 15, 0),
        updatedAt: daysAgo(1, 10, 30),
        timeline: [
          {
            status: 'Menunggu',
            note: 'Aspirasi warga diterima oleh sistem.',
            actor: 'Sistem Otomatis',
            at: daysAgo(3, 15, 0),
          },
          {
            status: 'Diverifikasi',
            note: 'Aspirasi telah dicatat sebagai bahan perencanaan forum Musrenbang Kecamatan berikutnya.',
            actor: 'Sekretaris Kecamatan',
            at: daysAgo(1, 10, 30),
          },
        ],
        feedback: null,
      },
    ],
    chatLogs: [
      {
        id: 'chat-1',
        intent: 'cek_status',
        message: 'Cek status MLD-2026-0101',
        at: daysAgo(1, 9, 15),
      },
      {
        id: 'chat-2',
        intent: 'faq_ktp',
        message: 'Syarat buat KTP baru apa saja?',
        at: daysAgo(1, 10, 42),
      },
      {
        id: 'chat-3',
        intent: 'faq_jam',
        message: 'Jam buka kantor kecamatan',
        at: daysAgo(0, 8, 5),
      },
      {
        id: 'chat-4',
        intent: 'lapor_mulai',
        message: 'Mau lapor jalan rusak',
        at: daysAgo(0, 11, 20),
      },
    ],
  };
}

let db = null;

function loadDb() {
  ensureDirs();
  if (!fs.existsSync(DB_PATH)) {
    db = createSeedData();
    saveDb();
  } else {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      db = JSON.parse(raw);
      if (!db.admins || !db.reports || !db.meta) {
        throw new Error('Invalid DB structure');
      }
      if (!Array.isArray(db.chatLogs)) db.chatLogs = [];
    } catch {
      db = createSeedData();
      saveDb();
    }
  }
  return db;
}

function saveDb() {
  ensureDirs();
  const tmpPath = DB_PATH + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function getDb() {
  if (!db) loadDb();
  return db;
}

function generateTicketCode() {
  const data = getDb();
  const num = data.meta.nextNumber || 109;
  data.meta.nextNumber = num + 1;
  const year = new Date().getFullYear();
  return `MLD-${year}-${String(num).padStart(4, '0')}`;
}

function detectPriority(text, explicitPriority) {
  if (explicitPriority && PRIORITIES.includes(explicitPriority)) {
    return explicitPriority;
  }
  const lower = (text || '').toLowerCase();
  if (/darurat|kebakaran|banjir besar|longsor|ambruk|korban|kecelakaan|putus total|listrik putus|bahaya besar/.test(lower)) {
    return 'Darurat';
  }
  if (/lubang dalam|meluap|tersumbat|bahaya|mendesak|sakit|lansia|bantuan sosial|pungli|rawan/.test(lower)) {
    return 'Tinggi';
  }
  if (/aspirasi|usulan|saran|pelatihan|rencana/.test(lower)) {
    return 'Rendah';
  }
  return 'Sedang';
}

function maskName(name, isAnonymous) {
  if (isAnonymous || !name) return 'Warga Anonim';
  const parts = String(name).trim().split(/\s+/);
  return parts
    .map((p) => (p.length <= 2 ? p[0] + '*' : p.slice(0, 2) + '*'.repeat(Math.min(4, p.length - 2))))
    .join(' ');
}

function sanitizeReportPublic(report, { unmaskForExactTicket = false } = {}) {
  return {
    id: report.id,
    ticketCode: report.ticketCode,
    title: report.title,
    category: report.category,
    village: report.village,
    location: report.location,
    description: report.description,
    priority: report.priority,
    status: report.status,
    visibility: report.visibility,
    anonymous: report.anonymous,
    reporterName: report.anonymous
      ? 'Warga Anonim'
      : unmaskForExactTicket
        ? report.reporterName
        : maskName(report.reporterName, false),
    source: report.source || 'web',
    imageUrl: report.imageUrl || null,
    supportCount: report.supportCount || 0,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
    timeline: report.timeline || [],
    feedback: report.feedback || null,
  };
}

function saveBase64Image(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Format foto harus berupa PNG, JPG, atau WebP.');
  }
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 3 * 1024 * 1024) {
    throw new Error('Ukuran foto maksimal 3 MB.');
  }
  ensureDirs();
  const filename = `bukti-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const dest = path.join(UPLOAD_DIR, filename);
  fs.writeFileSync(dest, buffer);
  return `/uploads/${filename}`;
}

function computeStats() {
  const reports = getDb().reports;
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  const byVillage = Object.fromEntries(VILLAGES.map((v) => [v, 0]));
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  const byPriority = Object.fromEntries(PRIORITIES.map((p) => [p, 0]));

  let ratingSum = 0;
  let ratingCount = 0;
  let responseHoursSum = 0;
  let responseCount = 0;
  let totalSupport = 0;

  for (const r of reports) {
    byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    byVillage[r.village] = (byVillage[r.village] || 0) + 1;
    byCategory[r.category] = (byCategory[r.category] || 0) + 1;
    byPriority[r.priority] = (byPriority[r.priority] || 0) + 1;
    totalSupport += r.supportCount || 0;

    if (r.feedback && typeof r.feedback.rating === 'number') {
      ratingSum += r.feedback.rating;
      ratingCount += 1;
    }

    if (r.timeline && r.timeline.length >= 2) {
      const start = new Date(r.timeline[0].at).getTime();
      const firstAction = new Date(r.timeline[1].at).getTime();
      if (firstAction >= start) {
        responseHoursSum += (firstAction - start) / 3600000;
        responseCount += 1;
      }
    }
  }

  const chatLogs = getDb().chatLogs || [];
  const intentCounts = {};
  for (const log of chatLogs) {
    intentCounts[log.intent] = (intentCounts[log.intent] || 0) + 1;
  }

  return {
    total: reports.length,
    waiting: byStatus.Menunggu || 0,
    verified: byStatus.Diverifikasi || 0,
    inProgress: (byStatus.Diverifikasi || 0) + (byStatus.Diproses || 0),
    processingOnly: byStatus.Diproses || 0,
    completed: byStatus.Selesai || 0,
    rejected: byStatus.Ditolak || 0,
    completionRate: reports.length ? Math.round(((byStatus.Selesai || 0) / reports.length) * 100) : 0,
    avgRating: ratingCount ? Number((ratingSum / ratingCount).toFixed(1)) : 0,
    ratingCount,
    avgResponseHours: responseCount ? Math.round(responseHoursSum / responseCount) : 24,
    totalSupport,
    chatTotal: chatLogs.length,
    byStatus,
    byVillage,
    byCategory,
    byPriority,
    intentCounts,
  };
}

function logChat(intent, message) {
  const data = getDb();
  if (!Array.isArray(data.chatLogs)) data.chatLogs = [];
  data.chatLogs.unshift({
    id: `chat-${crypto.randomBytes(4).toString('hex')}`,
    intent,
    message: String(message || '').slice(0, 180),
    at: new Date().toISOString(),
  });
  if (data.chatLogs.length > 150) {
    data.chatLogs.length = 150;
  }
  saveDb();
}

function createReport(payload) {
  const data = getDb();
  const title = String(payload.title || '').trim();
  const category = String(payload.category || '').trim();
  const village = String(payload.village || '').trim();
  const location = String(payload.location || '').trim();
  const description = String(payload.description || '').trim();
  const anonymous = Boolean(payload.anonymous);
  const visibility = payload.visibility === 'rahasia' ? 'rahasia' : 'publik';
  const reporterName = anonymous ? 'Warga Anonim' : String(payload.reporterName || '').trim() || 'Warga';
  const reporterPhone = String(payload.reporterPhone || '').trim();
  const source = payload.source === 'chatbot' ? 'chatbot' : 'web';

  if (title.length < 5) throw new Error('Judul laporan minimal 5 karakter.');
  if (!CATEGORIES.includes(category)) throw new Error('Kategori laporan tidak valid.');
  if (!VILLAGES.includes(village)) throw new Error('Desa harus dipilih dari 7 desa di Kecamatan Mlandingan.');
  if (location.length < 3) throw new Error('Lokasi spesifik wajib diisi.');
  if (description.length < 10) throw new Error('Uraian laporan minimal 10 karakter.');

  const imageUrl = payload.imageData ? saveBase64Image(payload.imageData) : null;
  const now = new Date().toISOString();
  const ticketCode = generateTicketCode();
  const priority = detectPriority(`${title} ${description}`, payload.priority);

  const report = {
    id: `rep-${crypto.randomBytes(5).toString('hex')}`,
    ticketCode,
    title: title.slice(0, 140),
    category,
    village,
    location: location.slice(0, 200),
    description: description.slice(0, 2000),
    priority,
    status: 'Menunggu',
    visibility: anonymous ? 'publik' : visibility,
    anonymous,
    reporterName: reporterName.slice(0, 80),
    reporterPhone: reporterPhone.slice(0, 25),
    source,
    imageUrl,
    supportCount: 0,
    createdAt: now,
    updatedAt: now,
    timeline: [
      {
        status: 'Menunggu',
        note:
          source === 'chatbot'
            ? 'Laporan diterima melalui Asisten Otomatis Si Mandu.'
            : 'Laporan diterima oleh sistem SIPEMANDU Kecamatan Mlandingan.',
        actor: source === 'chatbot' ? 'Si Mandu Chatbot' : 'Sistem Otomatis',
        at: now,
      },
    ],
    feedback: null,
  };

  data.reports.unshift(report);
  saveDb();
  return report;
}

module.exports = {
  DATA_DIR,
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
  logChat,
};
