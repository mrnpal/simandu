const { VILLAGES, CATEGORIES, getDb, computeStats, createReport, logChat, sanitizeReportPublic } = require('./store');

const DEFAULT_CHIPS = [
  { label: 'Lapor Pengaduan Baru', value: 'Buat laporan pengaduan' },
  { label: 'Cek Status Tiket', value: 'Cek status tiket' },
  { label: 'Syarat KTP-el & KK', value: 'Syarat buat KTP-el dan KK' },
  { label: 'Jam Layanan Kantor', value: 'Jam layanan kantor kecamatan' },
  { label: 'Statistik Laporan', value: 'Lihat statistik laporan' },
];

const VILLAGE_MATCHERS = VILLAGES.map((v) => ({
  name: v,
  regex: new RegExp(v.toLowerCase().replace(/\s+/g, '\\s*'), 'i'),
}));

function matchVillage(text) {
  const lower = text.toLowerCase();
  for (const m of VILLAGE_MATCHERS) {
    if (m.regex.test(lower)) return m.name;
  }
  const idxMatch = lower.match(/^\s*([1-7])\s*$/);
  if (idxMatch) return VILLAGES[Number(idxMatch[1]) - 1];
  return null;
}

function matchCategory(text) {
  const lower = text.toLowerCase();
  const idxMatch = lower.match(/^\s*([1-6])\s*$/);
  if (idxMatch) return CATEGORIES[Number(idxMatch[1]) - 1];

  if (/jalan|lubang|jembatan|aspal|pju|lampu|drainase|gorong|infrastruktur|trotoar|rusak/.test(lower)) {
    return 'Infrastruktur & Jalan';
  }
  if (/sampah|bau|selokan|banjir|limbah|kebersihan|lingkungan|pohon|tumpuk|kotor/.test(lower)) {
    return 'Kebersihan & Lingkungan';
  }
  if (/ktp|kk|kartu keluarga|akta|pindah|sktm|surat|domisili|adminduk|administrasi|sku|nik/.test(lower)) {
    return 'Administrasi Kependudukan';
  }
  if (/bansos|pkh|blt|dtks|kesehatan|posyandu|puskesmas|obat|bpjs|sosial|lansia|bantuan/.test(lower)) {
    return 'Kesehatan & Sosial';
  }
  if (/aman|keamanan|tertib|ketertiban|parkir|bising|ribut|ternak|malam|trantib|preman/.test(lower)) {
    return 'Ketertiban & Keamanan';
  }
  if (/aspirasi|usulan|saran|pelatihan|umkm|lainnya/.test(lower)) {
    return 'Lainnya & Aspirasi';
  }
  return null;
}

function findTicketCode(text) {
  const m = String(text || '').toUpperCase().match(/\bMLD-\d{4}-\d{3,5}\b/);
  return m ? m[0] : null;
}

function isCancel(text) {
  return /^(batal|cancel|keluar|stop|ulang|reset)$/i.test(text.trim());
}

function handleDraftFlow(message, draft) {
  const text = message.trim();
  if (isCancel(text)) {
    logChat('lapor_batal', text);
    return {
      intent: 'lapor_batal',
      reply: 'Baik, pembuatan laporan melalui chat telah dibatalkan. Ada hal lain yang bisa Si Mandu bantu?',
      chips: DEFAULT_CHIPS,
      draft: null,
    };
  }

  // Step 1: category
  if (draft.step === 'category') {
    const category = matchCategory(text);
    if (!category) {
      return {
        intent: 'lapor_kategori',
        reply:
          'Silakan pilih **kategori laporan** dengan menekan tombol di bawah atau mengetik angka 1–6 (ketik `batal` untuk menghentikan):',
        chips: CATEGORIES.map((c, i) => ({ label: `${i + 1}. ${c}`, value: c })),
        draft,
      };
    }
    draft.category = category;
    draft.step = 'village';
    return {
      intent: 'lapor_desa',
      reply: `Kategori dipilih: **${category}**.\n\nSelanjutnya, di **desa mana** lokasi kejadian atau layanan tersebut?`,
      chips: VILLAGES.map((v, i) => ({ label: `${i + 1}. ${v}`, value: v })),
      draft,
    };
  }

  // Step 2: village
  if (draft.step === 'village') {
    const village = matchVillage(text);
    if (!village) {
      return {
        intent: 'lapor_desa',
        reply: 'Maaf, nama desa belum terdeteksi. Mohon pilih salah satu dari **7 desa di Kecamatan Mlandingan**:',
        chips: VILLAGES.map((v, i) => ({ label: `${i + 1}. ${v}`, value: v })),
        draft,
      };
    }
    draft.village = village;
    draft.step = 'title';
    return {
      intent: 'lapor_judul',
      reply: `Lokasi desa: **${village}**.\n\nSekarang tuliskan **judul singkat** laporan Anda (contoh: *"Lampu jalan mati di Dusun Krajan"*).`,
      chips: [{ label: 'Batalkan Laporan', value: 'batal' }],
      draft,
    };
  }

  // Step 3: title
  if (draft.step === 'title') {
    if (text.length < 5) {
      return {
        intent: 'lapor_judul',
        reply: 'Judul laporan terlalu singkat (minimal 5 karakter). Silakan jelaskan secara singkat masalah yang ingin dilaporkan.',
        chips: [{ label: 'Batalkan Laporan', value: 'batal' }],
        draft,
      };
    }
    draft.title = text.slice(0, 140);
    draft.step = 'location';
    return {
      intent: 'lapor_lokasi',
      reply: 'Baik! Mohon tuliskan **patokan / alamat spesifik** (nama dusun, RT/RW, nama jalan, atau bangunan terdekat).',
      chips: [{ label: 'Batalkan Laporan', value: 'batal' }],
      draft,
    };
  }

  // Step 4: location
  if (draft.step === 'location') {
    if (text.length < 3) {
      return {
        intent: 'lapor_lokasi',
        reply: 'Mohon cantumkan patokan lokasi yang lebih jelas (minimal 3 karakter).',
        chips: [{ label: 'Batalkan Laporan', value: 'batal' }],
        draft,
      };
    }
    draft.location = text.slice(0, 200);
    draft.step = 'description';
    return {
      intent: 'lapor_deskripsi',
      reply: 'Sekarang ceritakan **uraian detail laporan** Anda (kondisi saat ini, sejak kapan terjadi, atau dampak yang dirasakan warga).',
      chips: [{ label: 'Batalkan Laporan', value: 'batal' }],
      draft,
    };
  }

  // Step 5: description
  if (draft.step === 'description') {
    if (text.length < 10) {
      return {
        intent: 'lapor_deskripsi',
        reply: 'Uraian terlalu singkat (minimal 10 karakter). Mohon tambahkan sedikit detail agar petugas mudah menindaklanjuti.',
        chips: [{ label: 'Batalkan Laporan', value: 'batal' }],
        draft,
      };
    }
    draft.description = text.slice(0, 1500);
    draft.step = 'reporter';
    return {
      intent: 'lapor_pelapor',
      reply:
        'Terakhir, tuliskan **nama Anda** atau pilih **Lapor sebagai Anonim** jika ingin merahasiakan identitas.',
      chips: [
        { label: 'Lapor sebagai Anonim', value: 'anonim' },
        { label: 'Batalkan Laporan', value: 'batal' },
      ],
      draft,
    };
  }

  // Step 6: reporter name / anonim -> confirm
  if (draft.step === 'reporter') {
    const isAnon = /^anonim|rahasia|tidak mau/i.test(text);
    draft.anonymous = isAnon;
    draft.reporterName = isAnon ? 'Warga Anonim' : text.slice(0, 80);
    draft.step = 'confirm';
    return {
      intent: 'lapor_konfirmasi',
      reply:
        `Mohon periksa ringkasan laporan Anda:\n` +
        `• **Judul**: ${draft.title}\n` +
        `• **Kategori**: ${draft.category}\n` +
        `• **Desa**: ${draft.village}\n` +
        `• **Lokasi**: ${draft.location}\n` +
        `• **Uraian**: ${draft.description}\n` +
        `• **Pelapor**: ${draft.reporterName}\n\n` +
        `Apakah data di atas sudah benar untuk dikirim?`,
      chips: [
        { label: 'Kirim Laporan Sekarang', value: 'ya kirim' },
        { label: 'Batalkan', value: 'batal' },
      ],
      draft,
    };
  }

  // Step 7: confirm
  if (draft.step === 'confirm') {
    if (/^(ya|iya|kirim|benar|ok|oke|setuju|ya kirim|kirim laporan)/i.test(text)) {
      const created = createReport({
        title: draft.title,
        category: draft.category,
        village: draft.village,
        location: draft.location,
        description: draft.description,
        anonymous: draft.anonymous,
        reporterName: draft.reporterName,
        source: 'chatbot',
        visibility: 'publik',
      });
      logChat('lapor_sukses', `${created.ticketCode} - ${created.category}`);
      return {
        intent: 'lapor_sukses',
        reply:
          `Laporan Anda **berhasil dikirim** dan tercatat dalam sistem Kecamatan Mlandingan!\n\n` +
          `Simpan kode tiket berikut untuk memantau perkembangan penanganan kapan saja:`,
        ticketCard: sanitizeReportPublic(created, { unmaskForExactTicket: true }),
        chips: [
          { label: `Cek ${created.ticketCode}`, value: created.ticketCode },
          { label: 'Kembali ke Menu', value: 'menu' },
        ],
        draft: null,
      };
    }
    return {
      intent: 'lapor_konfirmasi',
      reply: 'Silakan tekan **Kirim Laporan Sekarang** untuk menyimpan laporan, atau **Batalkan** jika ingin mengubah.',
      chips: [
        { label: 'Kirim Laporan Sekarang', value: 'ya kirim' },
        { label: 'Batalkan', value: 'batal' },
      ],
      draft,
    };
  }

  return {
    intent: 'lapor_batal',
    reply: 'Sesi pelaporan direset. Silakan mulai kembali jika ingin mengirim laporan.',
    chips: DEFAULT_CHIPS,
    draft: null,
  };
}

function processChatMessage(message, draft) {
  const raw = String(message || '').trim();
  if (!raw) {
    return {
      intent: 'empty',
      reply: 'Halo! Saya **Si Mandu**, asisten layanan otomatis Kecamatan Mlandingan. Ada yang bisa saya bantu hari ini?',
      chips: DEFAULT_CHIPS,
      draft: null,
    };
  }

  // If user is currently inside guided complaint filing flow
  if (draft && draft.step) {
    return handleDraftFlow(raw, draft);
  }

  const lower = raw.toLowerCase();

  // 1. Direct ticket code lookup
  const ticketCode = findTicketCode(raw);
  if (ticketCode) {
    const report = getDb().reports.find((r) => r.ticketCode.toUpperCase() === ticketCode);
    logChat('cek_status', raw);
    if (!report) {
      return {
        intent: 'cek_status_not_found',
        reply:
          `Maaf, kode tiket **${ticketCode}** tidak ditemukan di sistem kami.\n` +
          `Pastikan penulisan kode benar (contoh: \`MLD-2026-0101\`).`,
        chips: [
          { label: 'Coba MLD-2026-0101', value: 'MLD-2026-0101' },
          { label: 'Buat Laporan Baru', value: 'Buat laporan pengaduan' },
        ],
        draft: null,
      };
    }
    const lastStep = report.timeline && report.timeline.length ? report.timeline[report.timeline.length - 1] : null;
    return {
      intent: 'cek_status',
      reply:
        `Berikut status terkini untuk tiket **${report.ticketCode}**:\n` +
        `• **Status**: ${report.status}\n` +
        `• **Catatan terakhir**: ${lastStep ? lastStep.note : 'Menunggu verifikasi.'}`,
      ticketCard: sanitizeReportPublic(report, { unmaskForExactTicket: true }),
      chips: [
        { label: 'Cek Tiket Lain', value: 'Cek status tiket' },
        { label: 'Buat Laporan Baru', value: 'Buat laporan pengaduan' },
        { label: 'Menu Utama', value: 'menu' },
      ],
      draft: null,
    };
  }

  // 2. Ask to track ticket without code
  if (/cek status|lacak|pantau|perkembangan|progres|progress|no tiket|kode tiket|status laporan/.test(lower)) {
    logChat('cek_status_prompt', raw);
    return {
      intent: 'cek_status_prompt',
      reply:
        'Silakan ketik **kode tiket** Anda dengan format `MLD-2026-XXXX` (contoh: `MLD-2026-0101`).\n' +
        'Atau Anda bisa mencoba cek salah satu tiket contoh di bawah ini:',
      chips: [
        { label: 'MLD-2026-0101', value: 'MLD-2026-0101' },
        { label: 'MLD-2026-0102', value: 'MLD-2026-0102' },
        { label: 'MLD-2026-0103', value: 'MLD-2026-0103' },
        { label: 'Buat Laporan Baru', value: 'Buat laporan pengaduan' },
      ],
      draft: null,
    };
  }

  // 3. Stats / live report summary (optionally per village) — check BEFORE filing intent!
  if (/statistik|jumlah laporan|berapa laporan|berapa total|rekap|total laporan|ringkasan laporan|laporan di desa/.test(lower)) {
    const stats = computeStats();
    const village = matchVillage(raw);
    logChat('statistik', raw);
    if (village) {
      const count = stats.byVillage[village] || 0;
      const done = getDb().reports.filter((r) => r.village === village && r.status === 'Selesai').length;
      return {
        intent: 'statistik_desa',
        reply:
          `📊 **Ringkasan Laporan Desa ${village}**\n` +
          `• Total laporan tercatat: **${count}**\n` +
          `• Sudah selesai ditangani: **${done}**\n` +
          `• Sedang berjalan/menunggu: **${Math.max(0, count - done)}**\n\n` +
          `Lihat rincian lebih lengkap di tab **Lacak Status**.`,
        chips: [
          { label: 'Statistik Semua Desa', value: 'statistik laporan' },
          { label: 'Buat Laporan Baru', value: 'Buat laporan pengaduan' },
        ],
        draft: null,
      };
    }
    return {
      intent: 'statistik',
      reply:
        `📊 **Statistik Terkini SIPEMANDU Mlandingan**\n` +
        `• Total laporan masuk: **${stats.total}**\n` +
        `• Menunggu verifikasi: **${stats.waiting}**\n` +
        `• Diverifikasi & Diproses: **${stats.inProgress}**\n` +
        `• Selesai ditangani: **${stats.completed}** (${stats.completionRate}%)\n` +
        `• Rata-rata kepuasan warga: **${stats.avgRating || '-'}/5**`,
      chips: [
        { label: 'Laporan Mlandingan Kulon', value: 'laporan di desa Mlandingan Kulon' },
        { label: 'Laporan Selomukti', value: 'laporan di desa Selomukti' },
        { label: 'Buat Laporan Baru', value: 'Buat laporan pengaduan' },
      ],
      draft: null,
    };
  }

  // 4. Start conversational complaint submission
  if (/\bbuat laporan\b|\bmau lapor\b|\bingin melapor\b|\bkirim laporan\b|\blapor\b|\bmengadu\b|\bpengaduan baru\b|\bkeluhan\b|\baduan\b/.test(lower)) {
    const preCategory = matchCategory(raw);
    const preVillage = matchVillage(raw);
    logChat('lapor_mulai', raw);

    if (preCategory && preVillage) {
      return {
        intent: 'lapor_judul',
        reply:
          `Baik! Saya akan bantu mencatat laporan kategori **${preCategory}** di Desa **${preVillage}**.\n\n` +
          `Silakan tuliskan **judul singkat** laporan Anda (ketik \`batal\` kapan saja untuk berhenti).`,
        chips: [{ label: 'Batalkan Laporan', value: 'batal' }],
        draft: { step: 'title', category: preCategory, village: preVillage },
      };
    }

    if (preCategory) {
      return {
        intent: 'lapor_desa',
        reply:
          `Baik! Kita buat laporan kategori **${preCategory}**.\n\n` +
          `Di **desa mana** lokasi kejadian atau layanan tersebut?`,
        chips: VILLAGES.map((v, i) => ({ label: `${i + 1}. ${v}`, value: v })),
        draft: { step: 'village', category: preCategory },
      };
    }

    return {
      intent: 'lapor_kategori',
      reply:
        'Siap! Saya akan membantu Anda membuat laporan pengaduan resmi.\n\n' +
        'Silakan pilih **kategori pengaduan** di bawah ini (atau ketik angkanya, ketik `batal` untuk membatalkan):',
      chips: CATEGORIES.map((c, i) => ({ label: `${i + 1}. ${c}`, value: c })),
      draft: { step: 'category' },
    };
  }

  // 5. FAQ: KTP-el / KK / Akta / Adminduk
  if (/ktp|kk|kartu keluarga|akta|adminduk|pindah|domisili|e-ktp|ektp|perekaman|dukcapil/.test(lower)) {
    logChat('faq_ktp', raw);
    return {
      intent: 'faq_ktp',
      reply:
        `🪪 **Panduan Layanan KTP-el & Kartu Keluarga (KK)**\n\n` +
        `**1. Perekaman KTP-el Baru:**\n` +
        `• Berusia minimal 17 tahun atau sudah menikah\n` +
        `• Membawa fotokopi Kartu Keluarga (KK) terbaru\n` +
        `• Datang langsung untuk perekaman biometrik (tersedia layanan prioritas/jemput bola bagi lansia & disabilitas)\n\n` +
        `**2. Penerbitan / Perubahan KK:**\n` +
        `• KK asli lama & surat pengantar desa\n` +
        `• Dokumen pendukung perubahan (Akta Nikah / Kelahiran / Kematian / Ijazah)\n\n` +
        `**3. Surat Pindah / Akta Kelahiran:**\n` +
        `• Pengantar desa, KK asli, dan KTP-el pelapor\n\n` +
        `💡 *Semua layanan administrasi kependudukan di loket resmi **gratis (Rp0)**.*`,
      chips: [
        { label: 'Syarat SKTM & SKU', value: 'Syarat SKTM dan surat usaha' },
        { label: 'Jam Layanan Kantor', value: 'Jam layanan kantor kecamatan' },
        { label: 'Buat Laporan Adminduk', value: 'Buat laporan Administrasi Kependudukan' },
      ],
      draft: null,
    };
  }

  // 6. FAQ: SKTM / SKU / Surat Keterangan
  if (/sktm|sku|tidak mampu|surat usaha|nib|umkm|rekomendasi|pengantar/.test(lower)) {
    logChat('faq_surat', raw);
    return {
      intent: 'faq_surat',
      reply:
        `📄 **Syarat SKTM, SKU & Surat Keterangan**\n\n` +
        `• Surat pengantar dari RT/RW dan Pemerintah Desa setempat\n` +
        `• Fotokopi KTP-el dan Kartu Keluarga (KK)\n` +
        `• Untuk **SKTM**: dilengkapi keterangan kebutuhan (pendidikan / kesehatan / sosial)\n` +
        `• Untuk **SKU / Rekomendasi Usaha**: menyertakan nama, jenis, dan alamat usaha\n\n` +
        `Estimasi waktu pelayanan loket: **15–30 menit** bila berkas lengkap.`,
      chips: [
        { label: 'Syarat KTP-el & KK', value: 'Syarat buat KTP-el dan KK' },
        { label: 'Jam Layanan Kantor', value: 'Jam layanan kantor kecamatan' },
        { label: 'Menu Utama', value: 'menu' },
      ],
      draft: null,
    };
  }

  // 7. FAQ: Bansos / PKH / BLT / Kesehatan
  if (/bansos|pkh|blt|dtks|bpjs|bantuan|sembako|lansia|posyandu/.test(lower)) {
    logChat('faq_bansos', raw);
    return {
      intent: 'faq_bansos',
      reply:
        `🤝 **Informasi Bantuan Sosial & Kesehatan**\n\n` +
        `• Pendaftaran dan pemutakhiran data **DTKS / PKH / BLT** diajukan melalui operator desa (Musyawarah Desa) dengan membawa KTP-el & KK.\n` +
        `• Kecamatan Mlandingan memfasilitasi koordinasi dan verifikasi apabila ada warga kurang mampu yang belum terdata.\n` +
        `• Anda dapat mengirimkan pengajuan pendataan ulang melalui kategori **Kesehatan & Sosial**.`,
      chips: [
        { label: 'Lapor Masalah Bansos', value: 'Buat laporan Kesehatan & Sosial' },
        { label: 'Cek Status Tiket', value: 'Cek status tiket' },
        { label: 'Menu Utama', value: 'menu' },
      ],
      draft: null,
    };
  }

  // 8. FAQ: Jam operasional & alamat
  if (/jam|buka|tutup|alamat|lokasi|kantor|kontak|telepon|nomor|wa|whatsapp|email/.test(lower)) {
    logChat('faq_jam', raw);
    return {
      intent: 'faq_jam',
      reply:
        `🏛️ **Kantor Kecamatan Mlandingan**\n` +
        `• **Alamat**: Jl. Trebungan No. 03, Mlandingan Kulon, Kec. Mlandingan, Kab. Situbondo, Jawa Timur 68353\n\n` +
        `**Jam Pelayanan Loket:**\n` +
        `• Senin – Kamis: **07.30 – 15.30 WIB**\n` +
        `• Jumat: **07.30 – 14.30 WIB**\n` +
        `• Sabtu, Minggu & Hari Libur: Tutup\n\n` +
        `📱 *Portal pengaduan & Si Mandu aktif **24 jam / 7 hari**.*\n` +
        `*(Catatan: nomor hotline pada tampilan aplikasi adalah contoh demo/simulasi.)*`,
      chips: [
        { label: 'Daftar 7 Desa', value: 'Daftar desa di Kecamatan Mlandingan' },
        { label: 'Nomor Darurat', value: 'Nomor darurat' },
        { label: 'Buat Laporan Baru', value: 'Buat laporan pengaduan' },
      ],
      draft: null,
    };
  }

  // 9. FAQ: Daftar Desa
  if (/desa|wilayah|daftar desa|mana saja|cakupan/.test(lower)) {
    logChat('faq_desa', raw);
    return {
      intent: 'faq_desa',
      reply:
        `📍 **7 Desa di Wilayah Kecamatan Mlandingan, Kab. Situbondo:**\n` +
        VILLAGES.map((v, i) => `${i + 1}. **${v}**${v === 'Mlandingan Kulon' ? ' *(Ibu Kota Kecamatan)*' : ''}`).join('\n'),
      chips: [
        { label: 'Statistik Laporan', value: 'statistik laporan' },
        { label: 'Buat Laporan Baru', value: 'Buat laporan pengaduan' },
      ],
      draft: null,
    };
  }

  // 10. FAQ: Nomor Darurat
  if (/darurat|polisi|damkar|kebakaran|ambulans|kecelakaan|bencana|112|110|113|119/.test(lower)) {
    logChat('faq_darurat', raw);
    return {
      intent: 'faq_darurat',
      reply:
        `🚨 **Layanan Darurat Nasional:**\n` +
        `• **112** — Panggilan Darurat Terpadu (Bebas Pulsa)\n` +
        `• **110** — Kepolisian\n` +
        `• **113** — Pemadam Kebakaran\n` +
        `• **119** — Ambulans / Darurat Medis\n\n` +
        `Untuk laporan non-jiwa seperti jalan putus, banjir genangan, atau pohon tumbang, Anda bisa langsung melapor lewat sistem agar segera ditindaklanjuti dengan prioritas **Darurat/Tinggi**.`,
      chips: [
        { label: 'Lapor Kondisi Mendesak', value: 'Buat laporan Infrastruktur & Jalan' },
        { label: 'Jam Layanan Kantor', value: 'Jam layanan kantor kecamatan' },
      ],
      draft: null,
    };
  }

  // 11. FAQ: Alur / SLA / Prosedur pengaduan
  if (/alur|cara lapor|bagaimana|prosedur|berapa lama|estimasi|sla|biaya|gratis/.test(lower)) {
    logChat('faq_alur', raw);
    return {
      intent: 'faq_alur',
      reply:
        `ℹ️ **Alur & Estimasi Penanganan Pengaduan**\n` +
        `1. **Kirim Laporan** (lewat formulir web atau chatbot Si Mandu) → Anda mendapat kode tiket \`MLD-2026-XXXX\`.\n` +
        `2. **Verifikasi Petugas** (estimasi 1 hari kerja).\n` +
        `3. **Tindak Lanjut / Diproses** (koordinasi lintas seksi, desa, atau OPD Kab. Situbondo).\n` +
        `4. **Selesai & Penilaian** → Anda dapat melihat catatan penyelesaian dan memberi rating.\n\n` +
        `Seluruh layanan pelaporan **100% gratis** dan mendukung mode **Anonim**.`,
      chips: DEFAULT_CHIPS,
      draft: null,
    };
  }

  // 12. Greeting / Menu
  if (/^(halo|hai|hi|hello|assalam|selamat|pagi|siang|sore|malam|menu|bantuan|mulai|p|permisi|tes|test)/.test(lower)) {
    logChat('sapaan', raw);
    return {
      intent: 'sapaan',
      reply:
        'Halo, selamat datang di layanan otomatis **Kecamatan Mlandingan**! 👋\n\n' +
        'Saya **Si Mandu**, siap membantu Anda:\n' +
        '• Membuat laporan pengaduan langsung lewat chat\n' +
        '• Mengecek status tiket secara *real-time*\n' +
        '• Menjawab syarat KTP-el, KK, SKTM, bansos, & jam layanan\n' +
        '• Menampilkan ringkasan statistik laporan per desa',
      chips: DEFAULT_CHIPS,
      draft: null,
    };
  }

  // 13. Thank you
  if (/terima kasih|makasih|thanks|nuhun|matur|syukron/.test(lower)) {
    logChat('terima_kasih', raw);
    return {
      intent: 'terima_kasih',
      reply: 'Sama-sama! Senang bisa membantu warga Kecamatan Mlandingan. Jangan ragu menghubungi Si Mandu kapan saja. 🙏',
      chips: DEFAULT_CHIPS,
      draft: null,
    };
  }

  // 14. Fallback
  logChat('tidak_terdeteksi', raw);
  return {
    intent: 'tidak_terdeteksi',
    reply:
      'Maaf, saya belum sepenuhnya memahami pertanyaan tersebut. Saya paling jago membantu soal **pengaduan masyarakat**, **cek kode tiket**, **syarat KTP-el/KK/SKTM**, **bansos**, dan **informasi Kecamatan Mlandingan**.\n\n' +
      'Silakan pilih salah satu topik cepat di bawah ini:',
    chips: DEFAULT_CHIPS,
    draft: null,
  };
}

module.exports = {
  DEFAULT_CHIPS,
  processChatMessage,
};
