# Catatan Keputusan

Format: `YYYY-MM-DD — Keputusan — Alasan — Dampak`. Tambahkan setiap kali implementasi menyimpang atau menambah sesuatu dari PRD.

- 2026-11-28 — Platform PWA (Next.js) + Supabase — satu codebase untuk HP & desktop, sinkron real-time gratis untuk 2 anggota, mudah dieksekusi AI agent — PRD §11, asumsi A1–A2.
- 2026-11-28 — Mode hitung paylater **tetap `excel_compat`** (dikonfirmasi pemilik produk) — belanja paylater ke kategori belanjanya, bunga ke kategori Bunga agar total bunga semua akun terlihat — pilihan mode lain tidak ditampilkan di MVP (FR-SET-02 → P2).
- 2026-11-28 — Budget hanya per kategori & subkategori, tanpa tampilan/budget per Kelompok (dikonfirmasi pemilik produk) — FR-BUD-04.
- 2026-11-28 — Quick Add: hanya 3 chip kategori teratas + "Semua"; baris "Bunga" (bukan "Bunga/biaya paylater") yang diisi lewat keypad/kalkulator; keypad multi-field (Nominal/Bunga/Cicilan) — FR-TX-02/04/07, permintaan pemilik produk.
- 2026-11-28 — Tipe akun `loan` tampil sebagai grup **Hutang**; pinjaman baru dicatat dari Pemasukan (income Pinjaman → transfer otomatis ke rekening utama) dan jadwal pembayaran otomatis jadi jadwal cicilan — FR-TX-23, BR-17, RPC `create_loan`, permintaan pemilik produk.
- 2026-11-28 — Pembayaran cicilan dipecah pokok (kategori pembayaran, default Hutang › Fintech {anggota}) + baris Bunga (porsi bunga dari jadwal) — keputusan desain agar total bunga mencakup pinjaman; bisa dinolkan per pembayaran — FR-DEBT-05/12.
- 2026-11-28 — Kontak hutang pribadi dimodelkan sebagai akun bertipe `contact` — export tetap `Transfer-Out` dengan Category = nama kontak, sama seperti data Money Manager — PRD A9.
- 2026-11-28 — "Aman dibelanjakan per hari" tidak memasukkan Kelompok HUTANG — cicilan/tagihan tetap tidak boleh "dibelanjakan" — FR-BUD-03, BR-12.
- 2026-11-28 — Sheet "Shopee Paylater" Excel rusak (#VALUE!) — golden R6 memakai reference implementation, bukan nilai Excel — `golden-values.json › paylaterShopee2026_referenceImplementation`.
- 2026-11-28 — **Stack implementasi: Vite + React SPA (bukan Next.js)** + Supabase langsung dari klien (keamanan via RLS) + **Capacitor** untuk APK Android — tidak butuh server/hosting terpisah; app yang sama jalan sebagai PWA dan APK. Menggantikan PRD §11 (Next.js/Server Actions/Vercel).
- 2026-11-28 — Login **email + password** (bukan magic link) — magic link tidak bisa membuka APK; password tidak bergantung kuota email Supabase.
- 2026-11-28 — Parser/penulis XLSX sendiri (fflate) menggantikan ExcelJS — file Tracker 4,8 MB (sheet Proses 35 MB XML) terlalu berat di HP; parser hanya membuka sheet Data, Kategori, Pengaturan.
- 2026-11-28 — Saldo akun & total dibayar hutang diambil dari view DB (`v_account_balances`, `v_debt_status`) agar memakai seluruh riwayat; klien hanya memuat transaksi 13 siklus terakhir (tahun lain dimuat saat laporan dibuka).
- 2026-11-28 — APK dibangun di GitHub Actions dan diterbitkan di Releases (`apk-latest`); tanpa secret keystore, kunci sementara dipakai (update perlu uninstall).
- 2026-12-15 — **Import/export cukup format export Money Manager** (sheet "Money Manager", 11 kolom; nama file `dd-MM-yy_dd-MM-yy.xlsx`) — permintaan pemilik produk. Export meniru file asli persis: tanggal angka bergaya `dd/MM/yyyy HH:mm:ss`, IDR & kolom K angka, Amount teks gaya Java (`37000.0`, `1.2E7`), sel teks kosong `""`, header abu + border. Import membaca sheet "Money Manager" (atau "Data"/sheet pertama); tanpa sheet Kategori/Pengaturan, pemetaan Kelompok memakai taksonomi bawaan dan tipe akun memakai akun yang sudah ada. Export CSV dihapus.
