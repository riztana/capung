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
