# PRD — Capung: Aplikasi Pencatatan Keuangan Rumah Tangga

| | |
|---|---|
| Versi | 1.0 |
| Tanggal | 28 November 2026 |
| Status | Siap dieksekusi oleh AI coding agent |
| Dokumen terkait | [DATABASE.md](DATABASE.md) · [../db/schema.sql](../db/schema.sql) · [UI-UX.md](UI-UX.md) · [../design/prototype.html](../design/prototype.html) · [seed/taxonomy-seed.json](seed/taxonomy-seed.json) · [seed/golden-values.json](seed/golden-values.json) |

---

## 0. Cara memakai dokumen ini (untuk AI implementer)

1. **Urutan baca:** PRD.md (apa & kenapa) → DATABASE.md + `db/schema.sql` (data) → UI-UX.md + `design/prototype.html` (tampilan & interaksi) → `docs/seed/*.json` (seed & nilai acuan test).
2. **Kerjakan per milestone** di [§13](#13-rencana-implementasi-milestone). Tiap milestone punya *Definition of Done* (DoD). Jangan lanjut sebelum DoD milestone sebelumnya hijau.
3. **ID requirement:** `FR-xxx` (fungsional), `BR-xx` (aturan bisnis/perhitungan), `NFR-xx` (non-fungsional). **Prioritas:** `P0` = wajib MVP, `P1` = rilis 1.1, `P2` = nanti.
4. **Kontrak yang TIDAK BOLEH diubah:** format export sheet "Data" ([§9](#9-kontrak-format-data-export--import)) dan hasil angka laporan versi Excel ([§14 golden test](#14-strategi-testing--golden-test)). Kalau ada konflik antara dokumen ini dan kontrak itu, kontrak menang.
5. **Ambigu?** Ikuti [§15 Asumsi & keputusan](#15-asumsi--keputusan). Catat keputusan baru di `docs/DECISIONS.md`.
6. **Data asli pengguna** ada di `fixtures/private/Tracker_Pengeluaran.xlsx` (sudah di-*gitignore*). Hanya untuk test lokal — jangan pernah di-commit, di-upload, atau dikirim ke layanan luar.

---

## 1. Ringkasan

Capung adalah aplikasi web progresif (PWA, *mobile-first*) untuk rumah tangga yang mencatat pengeluaran, pemasukan, transfer, dan hutang secara cepat dari HP, dipakai bersama oleh beberapa anggota keluarga. Capung menggantikan alur "catat di Money Manager → export → tempel ke Excel" dengan satu aplikasi yang:

- **Menghasilkan data dengan format persis sheet "Data"** (format export Money Manager, 11 kolom) sehingga spreadsheet `Tracker_Pengeluaran.xlsx` yang sudah ada tetap bisa dipakai.
- **Menampilkan semua laporan yang ada di Excel** (laporan bulanan, tren, komposisi/pie, rekap & detail kategori, paylater, status data) secara langsung, plus laporan tambahan (budget vs realisasi, arus kas, kekayaan bersih, hutang, kalender, dsb.).
- **Budget per kategori** mengikuti siklus bulan gajian (mulai tanggal 25).
- **Pencatatan hutang**: paylater/kartu kredit, cicilan (KPR, pinjaman), dan hutang-piutang pribadi.

---

## 2. Latar belakang & kondisi saat ini

### 2.1 Alur saat ini

```mermaid
flowchart LR
  A[Catat di app Money Manager<br/>HP Jody & HP Rika] --> B[Export Excel dari Money Manager]
  B --> C[Ctrl+A, Ctrl+V ke sheet Data<br/>Tracker_Pengeluaran.xlsx]
  C --> D[Sheet Proses: rumus bantu<br/>siklus, status, kategori, kelompok]
  D --> E[Laporan: 12 sheet bulanan, Tren Bulanan,<br/>Pie Kategori, Rekap, Detail, Shopee Paylater]
  F[File terpisah:<br/>Pengeluaran - Budget Planning] -.-> D
```

### 2.2 Profil data (hasil analisis `Tracker_Pengeluaran.xlsx`)

| Fakta | Nilai | Implikasi desain |
|---|---|---|
| Jumlah transaksi | 7.024 baris (25 Des 2024 – 7 Nov 2026) | ±305 transaksi/bulan (±10/hari) → input harus super cepat |
| Jenis | Expense 6.535 (93%), Transfer-Out 407, Income 82 | Default form = Pengeluaran |
| Akun | 13: Jody, Rika, Shopee paylater, Dompet, Jago, BCA, Tabungan, Saham, Jenius flexi cash, Paylater (will be deleted), Syifa, Mertua, Mba Lany | Akun per anggota + akun kewajiban + kontak |
| Tujuan transfer bukan akun | Ongky, Om Gimin (+ Syifa, Mba Lany) | Perlu konsep **Kontak** untuk hutang pribadi |
| Kategori | 17 kategori pengeluaran, 9 kategori pemasukan, 91 kombinasi kategori/subkategori | Hirarki 2 level + "Kelompok" untuk laporan |
| Catatan (Note) | 894 catatan unik; teratas: "Jajan alfa" 359×, "Belanja alfa" 281×, "Makan siang" 200×, "Kereta+gojek" 157× | **Autocomplete catatan → isi kategori/akun otomatis** |
| Paylater | 1.763 baris (25%); 559 baris "Bunga" terpisah; 481 berpasangan dengan transaksi utamanya (selisih < 5 menit) | **Bunga otomatis** saat belanja pakai paylater |
| Rasio bunga paylater | median 9,4% (p10 8%, p90 17,7%) | Saran default 9,5% per akun, bisa diubah |
| Jam pencatatan terpadat | 07–08, 12, 20 | Pengingat harian default 21:00 |
| Siklus bulan | Mulai tanggal 25 (Jan = 25 Des – 24 Jan) | Semua laporan & budget per **bulan siklus** |
| Kapasitas Excel | 12.000 baris; terpakai 7.024 | Excel akan penuh ±16 bulan lagi |

### 2.3 Masalah yang diselesaikan

1. **Dua alat & langkah manual** — laporan baru bisa dilihat setelah export–tempel.
2. **Sinkronisasi berbayar** di Money Manager, padahal dua orang mencatat.
3. **Budget di file terpisah**, tidak terlihat saat mencatat.
4. **Bunga paylater dicatat manual** sebagai baris kedua (559 baris) — rawan lupa/salah hitung.
5. **Hutang tidak punya tampilan** sisa, jadwal, jatuh tempo, total bunga.
6. **Sheet "Shopee Paylater" rusak** (semua sel `#VALUE!`).
7. **Aturan transfer berbasis daftar nama manual** (akun baru seperti Jago/BCA harus ditambah ke daftar agar tidak terhitung "Utang Personal").
8. **Pengecekan "Belum dipetakan"** manual.
9. **Kapasitas Excel** terbatas dan berat (sheet Proses ±35 MB XML).

---

## 3. Tujuan, non-tujuan, dan metrik

### 3.1 Tujuan
- **G1 — Catat < 5 detik.** Transaksi berulang (catatan yang pernah dipakai) bisa disimpan dalam ≤ 3 ketukan.
- **G2 — Paritas data.** Export menghasilkan sheet "Data" identik dengan format Money Manager; import data lama 100% tanpa kehilangan.
- **G3 — Paritas laporan.** Semua angka laporan versi Excel tereproduksi persis (lihat golden test).
- **G4 — Budget terlihat saat mencatat** dan di beranda.
- **G5 — Hutang terkendali:** sisa hutang, jatuh tempo, dan bunga terlihat jelas; pengingat sebelum jatuh tempo.
- **G6 — Dipakai berdua** dengan sinkronisasi real-time gratis.

### 3.2 Non-tujuan (di luar cakupan)
- Sinkronisasi otomatis rekening bank/e-wallet (open banking).
- Multi-mata-uang (skema siap, UI tidak di MVP).
- Pelacakan portofolio investasi detail (harga saham, dsb.).
- Pembukuan usaha/pajak.
- OCR struk (P2), aplikasi native (PWA dulu).

### 3.3 Metrik keberhasilan
| Metrik | Target |
|---|---|
| Median waktu catat transaksi berulang (buka FAB → tersimpan) | ≤ 5 detik |
| % transaksi yang diisi lewat saran/recents | ≥ 70% |
| Golden test laporan | 100% lulus |
| Round-trip import→export 7.024 baris | 100% identik |
| Transaksi "Belum dipetakan" setelah 1 bulan | 0 |
| Kedua anggota aktif mencatat di hari ke-30 | Ya |

---

## 4. Pengguna & persona

Rumah tangga dengan ≥ 2 anggota dewasa yang sama-sama mencatat (dalam data: **Jody** dan **Rika**), serta tanggungan yang muncul sebagai kategori pengeluaran (anak-anak, bapak, mertua).

| Persona | Kebutuhan utama | Frekuensi |
|---|---|---|
| **Pencatat harian** (semua anggota) | Catat jajan, transport, belanja secepat mungkin, sering saat di jalan (KRL/ojek, sinyal tidak stabil) | 5–15×/hari |
| **Pengelola keuangan** (yang merawat Excel) | Atur kategori, budget bulanan, cek laporan, pantau hutang & paylater, export ke Excel | Mingguan & awal siklus |

**Jobs-to-be-done**
- "Saat aku baru bayar sesuatu, aku ingin mencatatnya dalam hitungan detik supaya tidak lupa."
- "Saat awal siklus gajian, aku ingin menetapkan budget per kategori berdasarkan rata-rata bulan lalu."
- "Saat akan belanja, aku ingin tahu sisa budget kategori itu."
- "Saat tagihan paylater/cicilan mendekati jatuh tempo, aku ingin diingatkan dan tahu berapa yang harus dibayar."
- "Di akhir bulan, aku ingin melihat laporan yang sama seperti di Excel tanpa export–tempel."

---

## 5. Ringkasan riset & prinsip desain

Riset dilakukan terhadap aplikasi pencatat keuangan populer (Money Manager by Realbyte — yang dipakai sekarang, YNAB, Monarch, Copilot, Money Lover, Wallet, Spendee, Finku), studi kasus UX fintech, dan panduan aksesibilitas. Sumber di [§17](#17-referensi).

| Temuan | Sumber | Prinsip yang diturunkan |
|---|---|---|
| Hambatan terbesar aplikasi manual adalah **beban input**; pengguna berhenti setelah beberapa minggu bila mencatat terasa repot | Product Hunt (Vitmora, Cartlens), Indie Hackers, MEXC/Trackii | **P1. Input secepat kirim chat** — sedikit field, default cerdas |
| Aplikasi terbaik menyarankan transaksi mirip sebelumnya untuk mengisi deskripsi & kategori (klaim "< 5 detik") | App Store listing expense trackers 2026 | **P2. Autofill dari riwayat** — catatan → kategori, akun, nominal terakhir |
| Kalkulator di field nominal, pembuatan akun/kategori langsung dari form, tombol + mengambang | App Store listings, Expensify blog | **P3. Semua dalam satu layar** — keypad dengan kalkulator & tombol "000" |
| Pengguna Money Manager menyukai **kalender**, statistik, budget; mengeluh kurva belajar, iklan, sinkronisasi berbayar | Ulasan App Store/Google Play Realbyte | **P4. Pertahankan yang disukai** (kalender, stats) tanpa kerumitan |
| Untuk pasangan, aplikasi unggulan memberi **login masing-masing** dan dasbor bersama dengan sinkronisasi real-time | NerdWallet, Penny Hoarder, Fool (Monarch, YNAB Together) | **P5. Rumah tangga bersama** — tiap anggota login sendiri, data satu |
| Dasbor budget yang berguna menjawab: periode, sisa, rencana, realisasi, dan aksi berikutnya; status rollover/akhir bulan perlu dirancang; warna tidak boleh jadi satu-satunya penanda | screensdesign.com, YNAB progress bars | **P6. Budget yang menjawab "masih boleh belanja berapa?"** — sisa, sisa/hari, label teks + warna |
| Angka "aman dibelanjakan" (safe-to-spend) per hari ditampilkan pertama | Dollarwise, Safe To Spend | Kartu "Sisa per hari" di beranda |
| Aplikasi hutang: pengingat sebelum jatuh tempo, progres pelunasan, dukungan BNPL/cicilan, simulasi bayar ekstra | App Store listings debt payoff | **P7. Hutang = sisa + jadwal + pengingat** |
| Aplikasi keuangan terasa menghakimi; nada hangat membantu retensi | Catatmak case study | **P8. Nada ramah, tidak menghakimi** (pengeluaran tidak berwarna merah; merah hanya untuk "lewat budget") |
| Keypad angka wajib untuk input nominal; screen reader sering salah membaca simbol mata uang; uji di ukuran teks terbesar | UXPin, Toptal, Usablenet, Klivvr, Virgin Money | **P9. Aksesibel** — label ARIA lengkap "Rp 45.000", target sentuh ≥ 44px, dukung teks besar |
| Tren aplikasi lokal (Money Lover, Wallet, Spendee): sinkron multi-perangkat, budget, pengingat tagihan, grafik | Popbela, IDN Times, Jurnal.id, romisaputra.com | Fitur dasar yang diharapkan pengguna Indonesia |

---

## 6. Ruang lingkup & rilis

| Modul | P0 (MVP) | P1 (1.1) | P2 (nanti) |
|---|---|---|---|
| Auth & rumah tangga | Login email magic link + Google, buat/gabung rumah tangga, undang anggota | — | PIN/biometrik |
| Akun | CRUD, tipe aset/kewajiban/kontak, saldo, sesuaikan saldo | Urutkan drag | — |
| Kategori & Kelompok | Hirarki 2 level, Kelompok laporan, aturan pemetaan, kesehatan data | Gabung kategori | — |
| Transaksi | Quick add, keypad+kalkulator, saran catatan, recents, bunga paylater, transfer, edit/hapus/undo, daftar + filter + cari, kalender, **offline create** | Berulang, edit massal | Split, foto struk, OCR |
| Budget | Default + override per siklus **per kategori & subkategori**, progres, sisa/hari, saran dari rata-rata, salin bulan lalu | Rollover, notifikasi 80/100%, proyeksi | — |
| Hutang | 3 jenis hutang, akun bertipe **Hutang**, **pinjaman baru lewat Pemasukan + jadwal otomatis**, ringkasan, detail, jadwal cicilan, tombol bayar (pokok + Bunga), tandai lunas | Pengingat jatuh tempo | Simulasi pelunasan, snowball/avalanche |
| Laporan | R1–R7 (paritas Excel) | R8–R15 + export tabel laporan | PDF |
| Import/Export | Import Money Manager / Tracker xlsx, export "Data" xlsx & CSV | Backup/restore JSON | Isi langsung template Tracker |
| Notifikasi | — | Pengingat harian, budget, jatuh tempo (Web Push) | — |
| PWA | Installable, cache shell | — | — |

---

## 7. Kebutuhan fungsional

### 7.1 Onboarding, autentikasi & rumah tangga (FR-ONB)

| ID | Prioritas | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-ONB-01 | P0 | Login dengan email (magic link/OTP) atau Google | Pengguna baru & lama bisa masuk; sesi bertahan ≥ 30 hari di perangkat yang sama |
| FR-ONB-02 | P0 | Buat rumah tangga: nama, **tanggal mulai siklus** (1–28, default 25, dijelaskan "biasanya tanggal gajian"), zona waktu (default Asia/Jakarta) | Rumah tangga tersimpan; pembuat menjadi `owner` |
| FR-ONB-03 | P0 | Pilih titik mulai: **"Pindahkan data dari Money Manager / Tracker Excel"** (ke wizard import FR-IO-01) atau **"Mulai baru"** (seed kategori & kelompok default dari `taxonomy-seed.json`, lalu buat akun) | Kedua jalur berakhir di Beranda dengan minimal 1 akun |
| FR-ONB-04 | P0 | Undang anggota via tautan/kode (berlaku 7 hari, sekali pakai) | Anggota yang bergabung melihat data yang sama secara real-time |
| FR-ONB-05 | P0 | Setiap anggota memilih **akun default** (mis. Jody → akun "Jody") | Quick add memakai akun default anggota yang login |
| FR-ONB-06 | P1 | Ajakan *install* PWA & izin notifikasi **setelah transaksi ke-3** (bukan di awal) | Prompt muncul sekali; bisa ditunda |
| FR-ONB-07 | P0 | Peran: `owner` (semua, termasuk kelola anggota & hapus rumah tangga) dan `member` (semua kecuali itu) | RLS menolak aksi terlarang |

### 7.2 Akun / dompet (FR-ACC)

Tipe akun dan perilakunya:

| Tipe (`account_type`) | Contoh di data | Sifat | Masuk total aset? | Muncul di |
|---|---|---|---|---|
| `cash` | Dompet | Aset milik sendiri | Ya | Akun |
| `bank` | BCA, Jago | Aset | Ya | Akun |
| `ewallet` | GoPay, OVO | Aset | Ya | Akun |
| `personal` | Jody, Rika (dompet/rekening per anggota) | Aset | Ya | Akun |
| `savings` | Tabungan | Aset | Ya | Akun |
| `investment` | Saham | Aset | Ya | Akun |
| `paylater` | Shopee paylater, Jenius flexi cash | **Kewajiban** (saldo negatif = hutang) | Kewajiban | Akun + Hutang |
| `credit_card` | — | Kewajiban | Kewajiban | Akun + Hutang |
| `loan` — label UI **"Hutang"** | Gopay pinjam, KPR BCA, Fintech Rika | **Kewajiban**; sisa hutang = total jadwal pembayaran − yang sudah dibayar (BR-11) | Kewajiban | Akun (grup **Hutang**) + Hutang |
| `contact` | Ongky, Om Gimin, Syifa, Mba Lany | **Kontak** (pihak luar); saldo negatif = saya berhutang, positif = dia berhutang | Piutang/hutang | Hutang |

| ID | Prio | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-ACC-01 | P0 | CRUD akun: nama (unik per rumah tangga, tanpa beda huruf besar/kecil), tipe, ikon (emoji), warna, pemilik (anggota, opsional), saldo awal, "masuk total", arsip | Nama duplikat ditolak dengan pesan jelas |
| FR-ACC-02 | P0 | Daftar akun dikelompokkan: Kas & Bank, Tabungan & Investasi, Paylater & Kartu Kredit, **Hutang**; total aset, total kewajiban, kekayaan bersih. Akun grup Hutang menampilkan **sisa hutang** (negatif) dan cicilan berikutnya | Saldo sesuai BR-10 |
| FR-ACC-08 | P0 | **Rekening utama**: setiap anggota menandai satu akun aset sebagai rekening utama (= akun default FR-ONB-05). Dipakai sebagai tujuan default pencairan pinjaman (FR-TX-23) dan sumber default pembayaran cicilan | Bisa diganti per transaksi |
| FR-ACC-03 | P0 | Detail akun: saldo, daftar transaksi akun, grafik saldo 6 bulan | — |
| FR-ACC-04 | P0 | **Sesuaikan saldo**: masukkan saldo sebenarnya → sistem membuat transaksi `Adjustment` (BR-14) | Saldo akun = angka yang dimasukkan |
| FR-ACC-05 | P0 | Akun `paylater`/`credit_card`: limit kredit, **bunga default %** (untuk saran bunga per transaksi), tanggal cetak tagihan, tanggal jatuh tempo | Field tampil hanya untuk tipe kewajiban |
| FR-ACC-06 | P0 | Ganti nama akun: riwayat ikut; tampilkan peringatan "Export memakai nama baru. Jika memakai Tracker Excel, perbarui daftar akun di sheet Pengaturan." | Peringatan tampil |
| FR-ACC-07 | P1 | Urutkan akun dengan drag | Urutan tersimpan |

### 7.3 Kategori & Kelompok (FR-CAT)

**Konsep** (dipetakan dari Excel):
- **Kategori** (level 1) & **Subkategori** (level 2) = "Category" & "Subcategory" Money Manager; inilah yang diekspor.
- **Kelompok** = pengelompokan laporan (RUMAH, BAPAK, HUTANG, …) dari sheet "Kategori".
- **Label laporan ("Kategori" di laporan Excel)** = nama subkategori (atau kategori bila tanpa subkategori), bisa di-*override*.

| ID | Prio | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-CAT-01 | P0 | Pohon kategori 2 level, terpisah untuk Pengeluaran & Pemasukan; ikon emoji, warna, urutan | Nama unik per induk |
| FR-CAT-02 | P0 | CRUD **Kelompok** (nama, warna, urutan). Setiap kategori/subkategori punya Kelompok; subkategori mewarisi Kelompok induk bila kosong | Laporan memakai urutan Kelompok |
| FR-CAT-03 | P0 | Override **label laporan** per kategori/subkategori | — |
| FR-CAT-04 | P0 | **Aturan pemetaan manual** (`report_rules`): jika kategori = X [dan catatan = Y] → label & Kelompok tertentu (setara "PEMETAAN MANUAL" di sheet Kategori) | Aturan diprioritaskan sesuai BR-05 |
| FR-CAT-05 | P0 | Kategori sistem (tidak bisa dihapus): **Bunga** (pengeluaran, Kelompok "Pemakaian Paylater"), **Adjustment** (pemasukan & pengeluaran), **Pinjaman** (pemasukan) | Ditandai ikon gembok |
| FR-CAT-06 | P0 | Hapus kategori hanya bila tanpa transaksi; jika ada, wajib **gabung** ke kategori lain (pindahkan transaksi) atau arsipkan | Tidak ada transaksi yatim |
| FR-CAT-07 | P0 | **Kesehatan data**: daftar transaksi yang ter-resolve ke "Belum dipetakan" + perbaikan 1 ketukan (pilih Kelompok) | Setelah perbaikan, hitungan = 0 |
| FR-CAT-08 | P0 | Seed default: jalur import → dari data + sheet Kategori; jalur baru → `taxonomy-seed.json` (bisa dipangkas) | — |

### 7.4 Pencatatan transaksi (FR-TX)

| ID | Prio | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-TX-01 | P0 | **Quick Add** dari tombol ＋ (FAB) di semua layar utama; membuka *bottom sheet* dengan tipe default **Pengeluaran**; segmen [Pengeluaran · Pemasukan · Transfer] | Sheet terbuka < 300 ms |
| FR-TX-02 | P0 | **Keypad nominal kustom**: 0–9, **000**, hapus, operator + − × ÷ (kalkulator), nominal tampil besar berformat "Rp 45.000" saat diketik. Keypad melayani **field angka yang sedang aktif**: Nominal (default), **Bunga** (FR-TX-07), **Cicilan** (FR-TX-23). Ketuk sebuah field → field itu aktif (garis tepi primary), keypad menulis ke field itu; tiap field menyimpan ekspresi kalkulatornya sendiri. Tidak memakai keyboard angka bawaan HP | `12000+3500` → tersimpan 15.500; ketuk Bunga lalu `60500−55000` → Bunga 5.500 |
| FR-TX-03 | P0 | **Saran dari catatan**: mengetik catatan menampilkan maks. 5 saran (prefix lalu fuzzy) dari riwayat 180 hari: "Jajan alfa · Hiburan › Jajan makanan · Rika · terakhir Rp 50.000". Memilih saran mengisi kategori, subkategori, akun; nominal terakhir tampil sebagai chip (ketuk untuk pakai) | Ketik "jaj" memunculkan "Jajan alfa" bila pernah dipakai |
| FR-TX-04 | P0 | **Chip kategori**: hanya **3 subkategori paling sering** dipakai 30 hari terakhir oleh anggota tsb. (per tipe transaksi), lalu langsung tombol **"Semua"** yang membuka pemilih 2 level + pencarian. Jika kategori terpilih (dari "Semua" atau saran catatan) tidak termasuk 3 teratas, ia tampil sebagai chip pertama (aktif) menggantikan chip ketiga — tetap **3 chip + Semua** | Tidak pernah lebih dari 3 chip kategori |
| FR-TX-05 | P0 | Akun default = akun default anggota; bila anggota mengganti akun 2× berturut-turut untuk catatan yang sama, saran berikutnya memakai akun itu | — |
| FR-TX-06 | P0 | Tanggal & jam default = sekarang; chip cepat "Hari ini", "Kemarin", pemilih tanggal | Disimpan sebagai `timestamptz` |
| FR-TX-07 | P0 | **Bunga** (BR-13): baris berlabel **"Bunga"** muncul bila (a) akun pengeluaran bertipe `paylater`/`credit_card`, atau (b) transaksi adalah pembayaran cicilan hutang (FR-DEBT-05). Field Bunga adalah field keypad (FR-TX-02) sehingga bunga bisa **dihitung manual dengan kalkulator**; di sebelahnya chip saran (mis. "9,5% → Rp 5.500", ketuk untuk pakai) dan teks "Total tagihan Rp X". Bunga 0 = tidak dibuat baris Bunga | Bunga > 0 menyimpan 2 transaksi tertaut; ekspor 2 baris; bunga selalu berkategori **Bunga** sehingga total bunga semua akun bisa dijumlahkan |
| FR-TX-08 | P0 | **Transfer**: dari akun → ke akun/kontak. Label dinamis: ke paylater = "Bayar tagihan", ke kontak = "Bayar hutang / Pinjamkan", dari kontak = "Terima pinjaman / pengembalian" | Tidak bisa transfer ke akun yang sama |
| FR-TX-09 | P0 | **Umpan balik budget inline**: setelah kategori dipilih tampil "Sisa budget Jajan makanan: Rp 280 rb dari Rp 3,5 jt · 6 hari lagi" | Angka = BR-12 |
| FR-TX-10 | P0 | Tombol **Simpan** dan **Simpan & tambah lagi**; setelah simpan: toast "Tersimpan · Batalkan" 5 detik | Batalkan menghapus permanen transaksi tsb. (dan bunganya) |
| FR-TX-11 | P0 | Edit semua field; hapus = *soft delete* ke **Sampah** (30 hari, bisa dipulihkan) | Transaksi terhapus tidak dihitung & tidak diekspor |
| FR-TX-12 | P0 | **Daftar transaksi**: dikelompokkan per hari dengan total harian, ringkasan siklus (pemasukan, pengeluaran, selisih), *infinite scroll* tervirtualisasi | 10.000 transaksi tetap mulus (60 fps) |
| FR-TX-13 | P0 | **Filter & cari**: periode (bulan siklus/rentang), tipe, akun, kategori, Kelompok, anggota pencatat, nominal min–maks; pencarian teks di catatan/kategori/akun | Hasil < 300 ms untuk 10.000 baris |
| FR-TX-14 | P0 | **Tampilan kalender** bulan siklus: total pengeluaran per hari (intensitas warna), ketuk hari → daftar | — |
| FR-TX-15 | P0 | **Offline create**: transaksi baru tersimpan di IndexedDB (outbox) saat offline, tampil dengan ikon "belum tersinkron", dikirim otomatis saat online; idempotent via `client_uuid` | Tidak ada duplikat setelah sinkron ulang |
| FR-TX-16 | P0 | Atribusi: setiap transaksi menyimpan `created_by`/`updated_by`; ditampilkan "dicatat Rika · 08:14" | — |
| FR-TX-17 | P0 | Validasi ramah: nominal > 0, kategori wajib untuk pengeluaran/pemasukan, akun wajib | Pesan dalam Bahasa Indonesia di dekat field |
| FR-TX-18 | P0 | Duplikat transaksi (geser/menu) → membuka Quick Add terisi dengan tanggal sekarang | — |
| FR-TX-19 | P1 | **Transaksi berulang**: harian/mingguan/bulanan (tanggal X)/tahunan; mode *auto-post* atau *ingatkan*; contoh: Aqua galon, SPP, IPL, langganan streaming | Transaksi dibuat sesuai jadwal di zona waktu rumah tangga |
| FR-TX-20 | P1 | Edit massal: pilih banyak → ganti kategori/akun/hapus | — |
| FR-TX-23 | P0 | **Pinjaman baru lewat Pemasukan** (BR-17): di tab Pemasukan, bila akun yang dipilih bertipe **Hutang** (`loan`), chip kategori diganti teks "Kategori: Pinjaman (otomatis)" dan muncul: **"Diteruskan ke"** [rekening utama ▾] serta seksi **"Jadwal pembayaran"**: Cicilan per bayar (field keypad), Berapa kali (stepper, default 12), Frekuensi (Bulanan default / Mingguan / Sekali bayar), Jatuh tempo pertama (default tanggal yang sama bulan depan), opsi **"Atur manual"** untuk jadwal tidak rata (daftar baris tanggal + nominal yang bisa diedit). Pratinjau: total yang harus dibayar, total bunga (= total jadwal − pokok) dan %, 3 tanggal pertama. Simpan → (1) Pemasukan kategori Pinjaman di akun Hutang, (2) transfer otomatis akun Hutang → rekening tujuan, (3) data hutang + jadwal pembayaran otomatis | Pinjam Rp 5.000.000, cicilan Rp 500.000 × 12 bulanan → saldo Jody +5 jt, akun Hutang tampil sisa Rp 6.000.000, jadwal 12 baris, total bunga Rp 1.000.000 (20%) |
| FR-TX-21 | P2 | Split transaksi (satu struk, banyak kategori) → diekspor sebagai beberapa baris | — |
| FR-TX-22 | P2 | Foto struk & OCR | — |

### 7.5 Budget per kategori (FR-BUD)

| ID | Prio | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-BUD-01 | P0 | Tetapkan budget untuk **kategori atau subkategori pengeluaran**: (a) **default** yang berlaku tiap siklus, (b) **override** untuk siklus tertentu | Budget efektif sesuai BR-12 |
| FR-BUD-02 | P0 | Daftar budget siklus berjalan: ikon, nama, bar progres (terpakai vs budget), "Sisa Rp X" / "Lewat Rp X", persen. Status: **Aman** < 80%, **Waspada** 80–100%, **Lewat** > 100% — warna **dan** label teks | Tidak bergantung warna saja |
| FR-BUD-03 | P0 | Ringkasan atas: total budget, total terpakai, sisa, **"aman dibelanjakan per hari"** = (budget − terpakai − pengeluaran tanpa budget) ÷ hari tersisa di siklus, minimal 0. **Tidak termasuk Kelompok HUTANG** (cicilan & tagihan adalah kewajiban tetap, ditampilkan terpisah di FR-BUD-12) agar angka harian tidak menyesatkan | Contoh prototipe: (23,5 jt − 6,807 jt) ÷ 27 hari ≈ Rp 610.667/hari |
| FR-BUD-04 | P0 | Budget **hanya per kategori dan subkategori** (pohon induk → sub, bisa dibuka/tutup). **Tidak ada budget per Kelompok** — Kelompok hanya dipakai di laporan | Tidak ada toggle Per Kelompok di layar Budget |
| FR-BUD-05 | P0 | **Mode atur budget**: input nominal inline dengan saran: siklus lalu, rata-rata 3 siklus, rata-rata 6 siklus (ketuk untuk pakai); tombol **"Salin dari bulan lalu"** dan **"Isi semua dari rata-rata 3 bulan"** | — |
| FR-BUD-06 | P0 | Bagian **"Tanpa budget"**: pengeluaran siklus ini di kategori yang tidak punya budget | — |
| FR-BUD-07 | P0 | Detail budget kategori: tren 6 siklus (budget vs realisasi), daftar transaksi, edit nominal | — |
| FR-BUD-08 | P0 | Validasi hirarki: bila induk & anak sama-sama punya budget, tampilkan "Belum dialokasikan Rp X" (induk − Σ anak) atau peringatan jika Σ anak > induk | — |
| FR-BUD-09 | P1 | **Rollover** per kategori: sisa (atau kelebihan, opsional) siklus lalu ditambahkan ke siklus ini | Rumus BR-12 |
| FR-BUD-10 | P1 | **Proyeksi akhir siklus**: laju = terpakai ÷ hari berjalan × total hari; tampil "Diperkirakan Rp X di akhir siklus" | — |
| FR-BUD-11 | P1 | Notifikasi saat kategori mencapai 80% dan 100% (sekali per kategori per siklus) | — |
| FR-BUD-12 | P1 | Seksi **"Kewajiban tetap"**: cicilan terjadwal dari modul Hutang pada siklus ini (dibayar/belum) | — |

### 7.6 Hutang & piutang (FR-DEBT)

**Jenis hutang** (`debt_kind`):

| Jenis | Contoh di data | Sisa hutang dihitung dari | Pembayaran dicatat sebagai | Diekspor sebagai |
|---|---|---|---|---|
| `credit_line` — Paylater/Kartu kredit/Flexi cash | Shopee paylater, Jenius flexi cash | Saldo akun kewajiban terkait (negatif) | Transfer dari akun aset → akun paylater | `Transfer-Out`, Category = nama akun paylater |
| `installment` — Cicilan (KPR, pinjaman bank/fintech), tertaut ke **akun bertipe Hutang** | KPR BCA, KPR sampurna, GoPay pinjam | Total jadwal (atau sisa awal) − Σ pembayaran tertaut (pokok + Bunga) | Pengeluaran **pokok** dengan kategori pembayaran (mis. Hutang › Fintech Jody / Hutang › KPR) + catatan (nama hutang) **dan** baris **Bunga** tertaut bila porsi bunga > 0 | `Expense` pokok + `Expense` kategori `Bunga`; pencairan = `Income` Pinjaman + `Transfer-Out` (BR-17) |
| `personal` — Hutang/piutang pribadi | Ongky, Syifa, Om Gimin, Mba Lany | Saldo akun kontak (negatif = saya berhutang; positif = dia berhutang) | Transfer antara akun sendiri ↔ akun kontak | `Transfer-Out`, Category = nama kontak (atau Account = kontak bila uang masuk) |

| ID | Prio | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-DEBT-01 | P0 | Buat hutang via wizard sesuai jenis. Field umum: nama, arah (`payable` hutang / `receivable` piutang), tanggal mulai, catatan, label laporan, Kelompok laporan (default HUTANG). `installment`: pemberi pinjaman, pokok, sisa awal saat mulai dicatat, tenor (bulan), cicilan/bulan, tanggal jatuh tempo (hari ke-), bunga % (info), kategori pembayaran + catatan default. `credit_line`: pilih/buat akun paylater, limit, bunga default %, tanggal tagihan & jatuh tempo. `personal`: pilih/buat kontak | Jadwal cicilan dibuat otomatis untuk `installment` |
| FR-DEBT-02 | P0 | **Ringkasan Hutang**: total hutang, total piutang, cicilan/tagihan siklus ini (sudah/belum bayar), jatuh tempo terdekat, total bunga dibayar tahun ini | Angka = BR-11 |
| FR-DEBT-03 | P0 | Kartu per hutang: sisa, bar progres terbayar, jatuh tempo berikut, status (Lancar / Jatuh tempo ≤ 3 hari / Terlambat / Lunas) | — |
| FR-DEBT-04 | P0 | Detail: sisa, total dibayar, total bunga, **jadwal cicilan** (ke-n, tanggal, nominal, status), riwayat transaksi tertaut; untuk `credit_line`: pemakaian & bunga siklus ini, limit terpakai % | Status cicilan dihitung FIFO (BR-11) |
| FR-DEBT-05 | P0 | Tombol **Bayar** → Quick Add terisi sesuai jenis (transfer/expense, catatan default, sumber = rekening utama), otomatis tertaut `debt_id`. Untuk `installment`: Nominal = porsi **pokok** cicilan berikutnya, field **Bunga** = porsi bunganya (bisa diubah dengan keypad); tersimpan sebagai pengeluaran pokok + baris Bunga | Setelah simpan, sisa berkurang sebesar pokok + bunga; cicilan berstatus Lunas |
| FR-DEBT-11 | P0 | **Pinjaman baru** bisa dibuat dari Pemasukan (FR-TX-23) atau dari menu Hutang ＋ (wizard yang sama). Akun Hutang boleh punya lebih dari satu pinjaman (top-up) — masing-masing jadwal sendiri | — |
| FR-DEBT-12 | P0 | Pembagian pokok/bunga per cicilan: pokok = pokok pinjaman ÷ jumlah cicilan (dibulatkan ke rupiah, selisih pembulatan di cicilan terakhir); bunga = nominal cicilan − pokok. Untuk jadwal manual, bunga dibagi proporsional terhadap nominal tiap baris. Hutang lama tanpa data pokok (mis. KPR hasil import) → bunga 0 kecuali diisi | Σ pokok semua cicilan = pokok pinjaman |
| FR-DEBT-06 | P0 | **Pinjam / pinjamkan** (personal): "Terima pinjaman dari Ongky Rp X ke akun Jody" = transfer kontak → akun; "Pinjamkan ke Syifa" = transfer akun → kontak | Saldo kontak sesuai |
| FR-DEBT-07 | P0 | Tandai lunas (otomatis saat sisa = 0) & arsip | Hutang lunas pindah ke tab "Lunas" |
| FR-DEBT-08 | P0 | Input tagihan manual untuk `credit_line` (nominal tagihan + jatuh tempo per periode) | Muncul di ringkasan & Beranda |
| FR-DEBT-09 | P1 | Pengingat H-3, H-1, dan hari H jatuh tempo (bisa diatur per hutang) | Notifikasi push |
| FR-DEBT-10 | P2 | Simulasi bayar ekstra → tanggal lunas baru; urutan snowball/avalanche | — |

### 7.7 Laporan (FR-RPT)

**Ketentuan umum semua laporan (FR-RPT-00, P0):**
- Dihitung oleh **satu report engine** (pure TypeScript) sesuai BR-03…BR-09; tidak ada logika perhitungan di komponen UI.
- Filter standar: **Tahun** (default = tahun bulan-siklus transaksi terbaru, seperti Excel), **Bulan siklus** (Januari…Desember + "Setahun penuh" bila relevan), **Akun**, **Anggota pencatat**. Filter tersimpan per laporan.
- Setiap angka/sel/irisan grafik bisa diketuk → daftar transaksi yang membentuknya (*drill-down*).
- Format: tabel memakai angka penuh "55.641.000"; grafik memakai singkatan "55,6 jt", "450 rb"; persen 1 desimal "12,4%".
- Tabel lebar (matriks 12 bulan) memakai kolom pertama *sticky* dan scroll horizontal di HP; di desktop tampil penuh.
- State kosong dengan ajakan aksi ("Belum ada pengeluaran di periode ini").
- P1: tombol **Export tabel laporan ke .xlsx**.

#### Paritas Excel (P0)

**R1 — Laporan Bulanan** *(setara 12 sheet "Januari" … "Desember")*
- Judul "Pengeluaran {Bulan} {Tahun}", periode "25 Des 2025 s/d 24 Jan 2026", **Total**, **Jumlah transaksi**.
- Tabel transaksi berstatus *Dihitung* (BR-04), urut tanggal menurun: No, Tanggal, Akun, Category (MM), Subcategory (MM), Catatan, Jumlah (Rp), Tipe, Kategori (label laporan), Kelompok. Bisa diurutkan & difilter per kolom.
- Ringkasan per **Kelompok**: Kelompok, Jumlah, % dari total — semua Kelompok sesuai urutan, termasuk yang 0.
- Golden: Januari 2026 → total 55.641.000, 359 transaksi, baris #1 = Bunga 61.000 "Bakso enggal" (Shopee paylater), ringkasan per Kelompok (lihat `golden-values.json › laporanBulananJanuari2026`).

**R2 — Tren Bulanan** *(setara sheet "Tren Bulanan")*
- Tabel 12 bulan: Bulan, Mulai, Sampai, Total Pengeluaran, Transaksi, vs Bulan Lalu (%). Baris bawah: Total, Rata-rata/bulan (BR-07), Tertinggi (bulan & nilai).
- Grafik batang "Total pengeluaran per bulan".
- Seksi **Pergerakan per kelompok/kategori**: pilih Kelompok → pilih Kategori di Kelompok itu → tabel Bulan, total Kelompok, total Kategori, Porsi kategori (= kategori ÷ kelompok); grafik garis 2 seri.
- Golden: `trenBulanan2026` & `trenPergerakanHiburan_JajanMakanan2026`.

**R3 — Komposisi Pengeluaran** *(setara sheet "Pie Kategori")*
- Pilih bulan siklus (atau setahun). Total. **Peringkat kategori**: #, Kategori, Kelompok, Jumlah, % (hanya > 0, urut menurun).
- Donut "Pengeluaran per kategori": 8 terbesar + "Kategori lainnya". Donut "Pengeluaran per kelompok": 8 terbesar + "Kelompok lainnya" (BR-09).
- Golden: November 2026 → total 15.765.000; #1 Medicine 1.953.000 (MERTUA); #2 Jajan makanan 1.355.500.

**R4 — Rekap Kategori** *(setara sheet "Rekap Kategori")*
- Matriks **PER KELOMPOK**: baris Kelompok (urut), kolom Januari…Desember, Total, Rata-rata (BR-07), baris TOTAL.
- Matriks **PER KATEGORI**: Kelompok, Kategori, Januari…Desember, Total, Rata-rata.
- Opsi *heatmap* sel. Golden: `rekapPerKelompok2026` (mis. HUTANG total 234.502.000, rata-rata 21.318.363,64).

**R5 — Detail Kategori** *(setara sheet "Detail Category")*
- Matriks hirarkis: baris Kelompok → baris Kategori → "Subtotal {Kelompok}"; kolom bulan, Total, Rata-rata, % total. Kelompok bisa dibuka/tutup; "Buka semua".
- Golden: KPR BCA Januari 10.000.000; Subtotal HUTANG Januari 22.280.000; % total Subtotal HUTANG 43,5%.

**R6 — Paylater & Kartu Kredit** *(setara sheet "Shopee Paylater" — di Excel rusak `#VALUE!`, di aplikasi wajib benar)*
- Filter: akun kewajiban (default Shopee paylater) **atau "Semua akun paylater"** (gabungan), bulan siklus / setahun.
- Kartu tambahan **"Total bunga semua akun"** = Σ transaksi kategori **Bunga** dari semua akun (paylater + pembayaran pinjaman) pada periode terpilih, dengan rincian per akun.
- Ringkasan: Pemakaian (tanpa bunga), Bunga, Total pemakaian + bunga, Bunga terhadap pemakaian (%), Pembayaran tagihan (transfer ke akun ini), Jumlah transaksi. **Tambahan:** sisa tagihan saat ini & limit terpakai.
- Tabel per bulan (12 baris + Total): Pemakaian, Bunga, Total, Pembayaran tagihan, Transaksi.
- Tabel "Kategori yang dipakai (tanpa bunga)": Kategori, Kelompok, Jumlah, % dari pemakaian.
- Grafik: donut "Komposisi pemakaian + bunga"; garis "Pemakaian vs pembayaran tagihan per bulan"; garis "Bunga per bulan".
- Golden: `paylaterShopee2026_referenceImplementation` (mis. Jan 2026 pemakaian 9.974.500, bunga 905.000, pembayaran 336.000, 158 transaksi).

**R7 — Kesehatan Data** *(setara "STATUS DATA" di sheet Pengaturan)*
- Jumlah transaksi; dihitung sebagai pengeluaran; transfer internal (diabaikan); bukan pengeluaran (pemasukan); **belum dipetakan** (jumlah & nominal, tombol perbaiki); *(baru)* dugaan duplikat (akun, nominal, catatan sama dalam 2 menit); transaksi belum tersinkron.
- Golden: 7.024 / 6.573 / 369 / belum dipetakan 2 baris Rp 34.000.

#### Laporan tambahan

| Kode | Prio | Laporan | Isi |
|---|---|---|---|
| R8 | P1 | **Budget vs Realisasi** | Per siklus: budget, realisasi, selisih, % per kategori; matriks 12 bulan per Kelompok; grafik batang berpasangan |
| R9 | P1 | **Arus Kas** | Per bulan: pemasukan (tanpa Adjustment & transfer), pengeluaran **basis kas** (lihat BR-06 catatan), selisih, *savings rate*; batang + garis |
| R10 | P1 | **Saldo & Kekayaan Bersih** | Saldo tiap akun; total aset, kewajiban, piutang/hutang kontak, kekayaan bersih; tren akhir tiap siklus |
| R11 | P1 | **Laporan Hutang** | Sisa per hutang, dibayar tahun ini, bunga dibayar tahun ini (Bunga + porsi bunga cicilan), jadwal 30 hari ke depan, progres pelunasan |
| R12 | P1 | **Per Anggota & Akun** | Pengeluaran per akun dan per anggota pencatat; komposisi Kelompok per anggota |
| R13 | P1 | **Kalender & Pola** | Heatmap harian; rata-rata per hari dalam minggu; distribusi jam |
| R14 | P1 | **Top Catatan & Kebiasaan** | Catatan terbanyak (frekuensi & total), rata-rata per transaksi, tren; deteksi pengeluaran rutin (catatan sama tiap bulan) |
| R15 | P1 | **Perbandingan Tahun** | Per bulan & per Kelompok: tahun ini vs tahun lalu; kumulatif YTD |

### 7.8 Import & Export (FR-IO)

| ID | Prio | Kebutuhan | Kriteria penerimaan |
|---|---|---|---|
| FR-IO-01 | P0 | **Wizard import** file `.xlsx`/`.xls`/`.csv` berformat sheet "Data" (§9). Langkah: (1) unggah; (2) cek kolom & pratinjau 20 baris + hitungan per tipe; (3) **pemetaan akun**: setiap nama di kolom Account dan tujuan Transfer-Out → pilih tipe (heuristik awal, lihat §9.4) & saldo saat ini; (4) **kategori & Kelompok**: dibuat otomatis dari data, Kelompok diisi dari sheet Kategori (bila ada) atau `taxonomy-seed.json`; daftar yang belum terpetakan ditampilkan; (5) **pasangan bunga**: ringkasan baris Bunga yang ditautkan; (6) konfirmasi; (7) hasil + tombol **Batalkan import** | 7.024 baris fixture ter-import < 30 detik |
| FR-IO-02 | P0 | Bila file yang diunggah adalah **Tracker_Pengeluaran.xlsx** lengkap, baca juga sheet **Kategori** (Kelompok, daftar kategori, pemetaan manual) dan **Pengaturan** (tanggal siklus, daftar transfer fintech, label kategori transfer) | Pengaturan rumah tangga terisi otomatis |
| FR-IO-03 | P0 | **Anti duplikat**: import ulang file yang sama tidak membuat duplikat (kunci BR-16) | Import kedua kali: 0 baris baru |
| FR-IO-04 | P0 | **Export "Data"** ke `.xlsx` (sheet bernama `Data`) dan `.csv`: filter rentang tanggal (default: semua), akun; nama file `Capung_Data_{yyyyMMdd}-{yyyyMMdd}.xlsx` | Lolos round-trip test §14 |
| FR-IO-05 | P1 | Export tabel laporan R1–R15 ke `.xlsx` | — |
| FR-IO-06 | P1 | Backup penuh JSON (semua tabel rumah tangga) & restore ke rumah tangga baru | — |
| FR-IO-07 | P2 | Isi langsung template Tracker: unggah `Tracker_Pengeluaran.xlsx`, aplikasi mengganti isi sheet Data dan mengembalikan file (sheet lain utuh) | — |

### 7.9 Notifikasi (FR-NOTIF, P1)

| ID | Kebutuhan |
|---|---|
| FR-NOTIF-01 | Pengingat harian (default 21:00, bisa diubah/dimatikan per anggota) hanya bila anggota belum mencatat hari itu |
| FR-NOTIF-02 | Budget 80% & 100% (sekali per kategori per siklus) |
| FR-NOTIF-03 | Jatuh tempo hutang H-3, H-1, H (per hutang) |
| FR-NOTIF-04 | Ringkasan awal siklus (tgl 25): total siklus lalu vs budget, ajakan atur budget |
| FR-NOTIF-05 | Web Push (VAPID) untuk PWA terpasang; fallback badge di aplikasi |

### 7.10 Pengaturan (FR-SET)

| ID | Prio | Kebutuhan |
|---|---|---|
| FR-SET-01 | P0 | Tanggal mulai siklus (1–28) + pratinjau "Januari 2026 = 25 Des 2025 – 24 Jan 2026" |
| FR-SET-02 | P2 | **Mode hitung paylater** (BR-06). **Diputuskan: tetap *Seperti Excel*.** MVP tidak menampilkan pilihan mode — Pengaturan hanya menampilkan info "Mode hitung: Seperti Excel". Kolom DB tetap ada untuk masa depan |
| FR-SET-03 | P0 | Label laporan: label transfer ke paylater (default dari import, mis. "Fintech Jody"), label transfer ke kontak ("Utang Personal"), Kelompok hutang (HUTANG), label & Kelompok belum terpetakan ("Belum dipetakan"/"LAINNYA") |
| FR-SET-04 | P0 | Tema terang/gelap/sistem; **mode privasi** (sembunyikan nominal di beranda, ketuk untuk lihat) |
| FR-SET-05 | P0 | Anggota: daftar, undang, keluarkan (owner), akun default saya |
| FR-SET-06 | P0 | Data: import, export, sampah, hapus rumah tangga (konfirmasi ketik nama) |
| FR-SET-07 | P1 | Preferensi notifikasi |
| FR-SET-08 | P2 | Kunci aplikasi (PIN/WebAuthn) |

---

## 8. Aturan bisnis & mesin perhitungan (BR)

**BR-01 — Uang.** Semua nominal disimpan sebagai **bilangan bulat rupiah** (`bigint`), selalu > 0; arah ditentukan oleh tipe transaksi. Tampilan memakai `Intl.NumberFormat('id-ID')` → "Rp 1.250.000". Input menolak desimal (IDR tanpa sen).

**BR-02 — Waktu.** `occurred_at` disimpan `timestamptz`. Semua perhitungan periode memakai **zona waktu rumah tangga** (default `Asia/Jakarta`). Export menulis waktu lokal rumah tangga.

**BR-03 — Bulan siklus.** Dengan `S` = tanggal mulai siklus (1–28):
- Label bulan siklus untuk tanggal lokal `d`: jika `S > 1` dan `day(d) ≥ S` → bulan berikutnya dari bulan `d`; selain itu bulan `d`. (Persis rumus Excel `DATE(YEAR,MONTH+IF(AND(S>1,DAY>=S),1,0),1)`.)
- Rentang label (Y, M): `S = 1` → tgl 1 s/d akhir bulan M. `S > 1` → tanggal `S` bulan M−1 s/d tanggal `S−1` bulan M.
- "Setahun penuh" tahun Y = gabungan label Januari…Desember Y (S > 1: 25 Des Y−1 s/d 24 Des Y).
- Contoh S = 25: transaksi 24 Jan 2026 23:59 → **Januari 2026**; 25 Jan 2026 00:00 → **Februari 2026**.

**BR-04 — Status hitung transaksi** (setara kolom "Status" sheet Proses):

| Kondisi | Status | Masuk laporan pengeluaran? |
|---|---|---|
| Terhapus (`deleted_at`) | — | Tidak (tidak diekspor juga) |
| `expense` dengan kategori sistem Adjustment | Penyesuaian | Tidak |
| `expense` di akun kewajiban & mode = *Kas* | Ditagih kemudian | Tidak |
| `expense` lainnya | **Dihitung** | Ya |
| `income` | Bukan pengeluaran | Tidak |
| `transfer` ke akun aset milik sendiri (cash/bank/ewallet/personal/savings/investment) | Transfer internal | Tidak |
| `transfer` ke akun kewajiban (paylater/credit_card/loan) & mode = *Akrual* | Transfer internal | Tidak |
| `transfer` ke akun kewajiban & mode ≠ *Akrual* | **Dihitung** | Ya |
| `transfer` ke akun kontak | **Dihitung** | Ya |

Catatan paritas: Excel menganggap transfer "internal" berdasarkan daftar nama (Dompet, Jody, Rika, Saham, Tabungan). Di aplikasi ditentukan otomatis oleh tipe akun tujuan. Untuk data fixture hasilnya identik (tidak ada transfer ke Jago/BCA).

**BR-05 — Resolusi Kategori & Kelompok laporan** untuk transaksi berstatus *Dihitung*, urutan prioritas (urutan pertama yang cocok menang):
1. `transfer` ke akun kewajiban → label = `accounts.report_label` ?? `settings.liability_transfer_label` (mis. "Fintech Jody"); Kelompok = `settings.debt_report_group_id` (HUTANG).
2. `transfer` ke kontak → label = `debts.report_label` (bila kontak tertaut hutang dan diisi) ?? `settings.contact_transfer_label` ("Utang Personal"); Kelompok = HUTANG.
3. **Aturan manual** (`report_rules`) dengan `category_id` = kategori transaksi **dan** `note_equals` = catatan (trim, tanpa beda huruf besar/kecil).
4. Aturan manual dengan `category_id` cocok dan `note_equals` kosong.
5. Transaksi tertaut hutang (`debt_id`) dengan `debts.report_label` terisi → label itu; Kelompok = `debts.report_group_id` ?? HUTANG.
6. Kategori transaksi: label = `categories.report_label` ?? `categories.name`; Kelompok = `categories.report_group_id` ?? Kelompok induk.
7. Bila Kelompok masih kosong → label `settings.unmapped_label` ("Belum dipetakan"), Kelompok `settings.unmapped_group` ("LAINNYA").

Pseudo-code acuan ada di DATABASE.md §6. Import data lama membangun `categories.report_group_id` dan `report_rules` dengan algoritma pencocokan nama Excel (subkategori → kategori → catatan, tanpa beda huruf besar/kecil; nama kembar → Kelompok pertama) sehingga hasilnya sama persis dengan Excel. Contoh aturan yang terbentuk dari fixture: Hiburan (tanpa sub) → "Jajan makanan"/HIBURAN; Transport (tanpa sub) → "Transport"/TRAVEL; Hutang › KPR + catatan "KPR BCA" → "KPR BCA"/HUTANG; + "KPR sampurna" → "KPR sampurna"/HUTANG.

**BR-06 — Mode hitung paylater** (`liability_counting_mode`):

| Mode | Belanja di akun paylater | Bunga | Transfer bayar tagihan | Kegunaan |
|---|---|---|---|---|
| `excel_compat` (**default**) | Dihitung | Dihitung | Dihitung (label "Fintech …") | Sama persis dengan Excel → golden test |
| `accrual` | Dihitung | Dihitung | Internal | Tanpa hitung ganda; pengeluaran diakui saat belanja |
| `cash` | Tidak | Tidak | Dihitung | Pengeluaran diakui saat tagihan dibayar |

> **Keputusan pemilik produk (28 Nov 2026): tetap `excel_compat`.** Belanja dengan akun paylater dicatat ke kategori belanjanya (mis. Kebutuhan Rumah › Groceries); bunganya dicatat sebagai kategori tersendiri **Bunga** sehingga total bunga semua akun paylater (dan pinjaman) bisa dijumlahkan. Mode `accrual`/`cash` hanya disimpan di skema (P2). Catatan: mode ini menghitung belanja paylater **dan** pembayaran tagihannya; R9 Arus Kas tetap memakai basis kas.

**BR-07 — Rata-rata per bulan.** Total tahun ÷ **jumlah bulan siklus di tahun itu yang punya pengeluaran dihitung > 0** (bukan per baris/kelompok). Contoh 2026: 11 bulan → HUTANG 234.502.000 ÷ 11 = 21.318.363,64. Jika 0 bulan → 0.

**BR-08 — vs Bulan Lalu.** `(total_M − total_{M−1}) ÷ total_{M−1}`. Januari dibandingkan Desember tahun sebelumnya bila ada datanya (Excel mengosongkan Januari — perbedaan ini diperbolehkan); kosong bila pembagi 0.

**BR-09 — Top-N + lainnya.** Donut: 8 entri terbesar (> 0) + satu entri "… lainnya" berisi sisanya (hanya bila > 0). Seri seri berurutan menurun; tie-break berdasarkan urutan Kelompok/kategori.

**BR-10 — Saldo akun.** `saldo = saldo_awal + Σ income + Σ transfer masuk − Σ expense − Σ transfer keluar` (transaksi tidak terhapus). Akun kewajiban: saldo negatif = hutang. Kontak: negatif = saya berhutang, positif = piutang. **Akun bertipe Hutang (`loan`)**: saldo transaksinya 0 setelah pencairan (pemasukan lalu diteruskan), sehingga yang **ditampilkan** di daftar akun & dipakai di kekayaan bersih adalah `−Σ sisa hutang` pinjaman yang tertaut (BR-11).

**BR-11 — Sisa hutang.**
- `credit_line`: `max(0, −saldo akun paylater)`.
- `personal`: `−saldo akun kontak` (positif = hutang saya; negatif ditampilkan sebagai piutang).
- `installment`: `opening_outstanding − Σ pembayaran tertaut setelah start_date` (minimal 0). Pembayaran = semua `expense` tertaut `debt_id` (pokok **dan** baris Bunga) serta transfer **ke** akun hutang; transaksi pencairan (pemasukan Pinjaman & transfer keluar dari akun hutang) **tidak** dihitung sebagai pembayaran. Untuk pinjaman dari FR-TX-23, `opening_outstanding` = Σ nominal jadwal.
- Status cicilan (FIFO): urutkan jadwal; akumulasi pembayaran mengisi cicilan terlama dulu → *Lunas* / *Sebagian* / *Jatuh tempo* (≤ 3 hari) / *Terlambat* (lewat tanggal, belum lunas) / *Akan datang*.

**BR-12 — Budget efektif & rollover.** `budget(p, c) = override(p, c) ?? default(c) ?? 0`. Realisasi = Σ transaksi *Dihitung* di subtree kategori `c` pada periode `p` (mengikuti mode BR-06). Rollover (P1, bila aktif): `budget_rollover(p) = budget(p) + max(0, budget_rollover(p−1) − realisasi(p−1))` (opsi "bawa kelebihan" membuat kelebihan mengurangi budget berikutnya); rantai berhenti pada periode pertama rollover diaktifkan. Sisa/hari (beranda & budget) = `max(0, Σbudget − Σrealisasi − Σpengeluaran tanpa budget) ÷ hari tersisa` (termasuk hari ini), **tanpa** kategori/transaksi yang ter-resolve ke Kelompok HUTANG.

**BR-13 — Bunga.** (a) Paylater: bila akun transaksi `expense` bertipe `paylater`/`credit_card` dan `default_interest_pct > 0`, nilai awal field Bunga = `round_up_to_500(nominal × pct ÷ 100)` dan ikut berubah saat nominal berubah — **kecuali** pengguna sudah mengetik di field Bunga (nilai manual dipertahankan). (b) Pembayaran cicilan: nilai awal = porsi bunga cicilan (FR-DEBT-12). Saat simpan dengan Bunga > 0, dibuat **transaksi kedua**: `expense`, akun sama dengan transaksi utama, kategori sistem **Bunga** (tanpa subkategori), catatan sama, `occurred_at` = transaksi utama + 1 detik, `linked_txn_id` → transaksi utama, `debt_id` sama (bila ada). Edit/hapus transaksi utama menawarkan ikut mengubah/menghapus bunganya. Total bunga semua akun = Σ transaksi kategori Bunga.

**BR-17 — Pencairan pinjaman (FR-TX-23).** Satu aksi simpan membuat, dalam satu transaksi DB: (1) `income` akun Hutang, kategori sistem **Pinjaman**, nominal P, catatan; (2) `transfer` akun Hutang → rekening tujuan, nominal P, `occurred_at` +1 detik, `linked_txn_id` → (1), `linked_role='disbursement'`; (3) `debts` (`kind=installment`, `account_id` = akun Hutang, `principal_amount` = P, `opening_outstanding` = Σ jadwal, `payment_style='expense'`, `payment_category_id` = default Hutang › Fintech {nama anggota} bila ada, `payment_note` = nama akun Hutang); (4) `debt_installments` dari jadwal (FR-DEBT-12). (1) dan (2) tertaut `debt_id`. Di laporan pengeluaran keduanya tidak dihitung (pemasukan & transfer internal), sama dengan perilaku Excel.

**BR-14 — Adjustment.** Sesuaikan saldo: selisih positif → `income` kategori Adjustment, selisih negatif → `expense` kategori Adjustment; catatan "Adjustment". Tidak dihitung di laporan pengeluaran maupun pemasukan (tetap diekspor). *(Fixture berisi 10 baris Income Adjustment.)*

**BR-15 — Persen & pembulatan.** Hitung dengan presisi penuh; bulatkan hanya saat tampil (persen 1 desimal; rata-rata ke rupiah terdekat di UI, 2 desimal di golden test).

**BR-16 — Kunci duplikat import.** `sha256(household_id | tanggal-lokal dibulatkan ke detik | akun | tipe | nominal | category | subcategory | note)`. Disimpan di `transactions.import_hash` (unik per rumah tangga). Baris berbeda yang identik penuh dalam satu file diberi akhiran urutan (`#2`, `#3`) agar tidak hilang.

---

## 9. Kontrak format "Data" (export & import)

### 9.1 Struktur file export

- Format: `.xlsx` sama persis dengan export aplikasi Money Manager — sheet tunggal **`Money Manager`**, nama file `dd-MM-yy_dd-MM-yy.xlsx` (rentang tanggal). Amount (kolom I) berupa teks gaya Java (`37000.0`, `1.2E7`); sel teks kosong ditulis `""`. (Diubah 15 Des 2026, lihat DECISIONS.md.)
- Baris 1 = header **persis** berikut (11 kolom; nama "Account" muncul dua kali):

| Kol | Header | Isi | Tipe sel |
|---|---|---|---|
| A | `Date` | Tanggal & jam lokal rumah tangga sebagai **serial Excel** (`(epoch_ms_lokal ÷ 86.400.000) + 25569`), format tampilan `dd/mm/yyyy hh:mm:ss` | Angka |
| B | `Account` | Nama akun sumber | Teks |
| C | `Category` | Expense/Income: nama kategori **level 1**. Transfer: **nama akun/kontak tujuan** | Teks |
| D | `Subcategory` | Nama subkategori (level 2) bila ada; kosong bila tidak / transfer | Teks / kosong |
| E | `Note` | Catatan; kosong bila tidak ada | Teks / kosong |
| F | `IDR` | Nominal dalam mata uang dasar (bilangan bulat > 0) | Angka |
| G | `Income/Expense` | `Expense` · `Income` · `Transfer-Out` | Teks |
| H | `Description` | Deskripsi panjang (opsional); kosong bila tidak ada | Teks / kosong |
| I | `Amount` | Nominal dalam mata uang transaksi (= F untuk IDR) | Angka |
| J | `Currency` | `IDR` | Teks |
| K | `Account` | Nominal dalam mata uang akun (= F untuk IDR) | Angka |

- Satu transaksi = satu baris; **transfer = satu baris `Transfer-Out`** (tidak ada `Transfer-In`), sama seperti fixture.
- Baris diurutkan `occurred_at` **menurun** (terbaru di atas); tie-break `created_at` menurun.
- Sel kosong benar-benar kosong (bukan string kosong). Angka ditulis sebagai angka (bukan teks).
- Transaksi terhapus/sampah tidak diekspor. Transaksi belum tersinkron diekspor dari perangkat yang memilikinya hanya setelah sinkron.
- ⚠️ ExcelJS menganggap objek `Date` sebagai UTC → **tulis serial angka langsung** dari waktu lokal (jangan objek `Date`).

### 9.2 Pemetaan transaksi aplikasi → baris

| Transaksi di aplikasi | B Account | C Category | D Subcategory | E Note | G |
|---|---|---|---|---|---|
| Pengeluaran kategori induk › sub | akun | induk | sub | catatan | `Expense` |
| Pengeluaran langsung ke kategori induk | akun | induk | *(kosong)* | catatan | `Expense` |
| Bunga paylater otomatis | akun paylater | `Bunga` | *(kosong)* | catatan transaksi utama | `Expense` |
| Pemasukan | akun | induk | sub/kosong | catatan | `Income` |
| Transfer antar akun / bayar tagihan paylater | akun asal | nama akun tujuan | *(kosong)* | catatan | `Transfer-Out` |
| Bayar hutang pribadi / pinjamkan | akun asal | nama kontak | *(kosong)* | catatan | `Transfer-Out` |
| Terima pinjaman / pengembalian dari kontak | **nama kontak** | akun tujuan | *(kosong)* | catatan | `Transfer-Out` |
| Bayar cicilan (`installment`, gaya expense) — pokok | akun asal | kategori pembayaran induk (mis. `Hutang`) | sub (mis. `KPR` / `Fintech Jody`) | catatan default (mis. `KPR BCA` / `Gopay pinjam`) | `Expense` |
| Bayar cicilan — porsi bunga (bila > 0) | akun asal | `Bunga` | *(kosong)* | catatan sama | `Expense` |
| Pencairan pinjaman (FR-TX-23) — baris 1 | akun Hutang | `Pinjaman` | *(kosong)* | catatan | `Income` |
| Pencairan pinjaman — baris 2 | akun Hutang | rekening tujuan (mis. `Jody`) | *(kosong)* | catatan | `Transfer-Out` |
| Sesuaikan saldo | akun | `Adjustment` | *(kosong)* | `Adjustment` | `Income`/`Expense` |

### 9.3 Contoh baris (dari fixture)

```
Date              Account          Category         Subcategory     Note        IDR      Income/Expense Description Amount   Currency Account
46333.3839215509  Rika             Kebutuhan Rumah  Dapur           Bu ana      50000    Expense                    50000    IDR      50000
46332.394994375   Shopee paylater  Bunga                            Bpjs bapak  30000    Expense                    30000    IDR      30000
46332.3948535301  Shopee paylater  Bapak            BPJS            Bpjs bapak  300000   Expense                    300000   IDR      300000
46331.5142489005  Rika             Jody                                         300000   Transfer-Out               300000   IDR      300000
46318.1605421644  Jody             💰 Salary        Gaji                        23300000 Income                     23300000 IDR      23300000
```

Emoji di nama kategori (💰 Salary, 🏅 Bonus, 🤑 Allowance) **harus dipertahankan** apa adanya.

### 9.4 Aturan import

- Kolom dikenali dari header (bukan posisi). "Account" pertama = nama akun; "Account" terakhir = nominal mata uang akun. Wajib: Date, Account, Category, IDR (atau Amount), Income/Expense.
- `Date`: terima serial Excel (angka) **atau** teks `dd/mm/yyyy[ HH:mm[:ss]]` (seperti rumus Proses). Diartikan sebagai waktu lokal rumah tangga.
- Tipe: `Expense`, `Income`, `Transfer-Out` (Category = tujuan). `Transfer-In`: lewati bila ada pasangan Transfer-Out (akun & nominal sama, selisih ≤ 1 menit); bila tidak, buat transfer dengan arah dibalik. `Income Balance`/`Expense Balance` (Modified Bal. Money Manager) → Adjustment. Tipe lain → ditolak dengan nomor baris.
- **Heuristik tipe akun** (bisa diubah di wizard): nama mengandung `paylater|flexi|kredit|credit|spaylater|kredivo|akulaku` → `paylater`; `dompet|cash|tunai` → `cash`; `tabungan|saving` → `savings`; `saham|reksadana|invest` → `investment`; `pinjam|kpr|kta|loan|cicilan` → `loan` (Hutang); `bca|bni|bri|mandiri|jago|jenius|seabank|blu` → `bank`; `gopay|ovo|dana|shopeepay` → `ewallet`; nama yang **hanya** muncul sebagai tujuan transfer → `contact`; nama yang sama dengan nama anggota → `personal`; sisanya → tanya pengguna. Akun bernama "…(will be deleted)" disarankan diarsipkan.
- Kategori: pasangan unik (Category, Subcategory) per tipe → pohon kategori. Kategori `Bunga` dipetakan ke kategori sistem Bunga; `Adjustment` ke sistem Adjustment; `Pinjaman` (Income) ke sistem Pinjaman.
- Kelompok & aturan manual: jika ada sheet Kategori → pakai; jika tidak → `taxonomy-seed.json`; algoritma pencocokan seperti BR-05 catatan.
- **Penautan bunga**: setiap `Expense` kategori `Bunga` dicarikan transaksi `Expense` non-Bunga di akun sama, catatan sama, selisih waktu ≤ 5 menit (terdekat); bila ketemu → `linked_txn_id`. Fixture: 481 dari 559 tertaut; sisanya tetap berdiri sendiri.
- Saldo awal akun = saldo saat ini (input pengguna) − arus bersih hasil import.
- Semua baris dalam satu `import_batch`; **Batalkan import** menghapus seluruh batch.

---

## 10. Kebutuhan non-fungsional

| ID | Aspek | Kebutuhan |
|---|---|---|
| NFR-01 | Performa | TTI Beranda < 2,5 s di 4G (Moto G Power-class); Quick Add terbuka < 300 ms; simpan transaksi terasa instan (optimistic); laporan tahunan 10.000 baris < 500 ms |
| NFR-02 | Offline | Shell app & data 2 siklus terakhir di-cache; create transaksi offline (FR-TX-15); edit/hapus butuh online (tampilkan pesan) |
| NFR-03 | Sinkron | Perubahan anggota lain muncul ≤ 3 detik (Supabase Realtime) |
| NFR-04 | Keamanan | Row Level Security di semua tabel berbasis keanggotaan rumah tangga; service role key hanya di server; HTTPS; CSP ketat; tidak ada data keuangan di URL/query string/log |
| NFR-05 | Privasi | Tanpa analytics pihak ketiga di MVP; data di region Singapura; hapus rumah tangga = hapus permanen semua data dalam 30 hari |
| NFR-06 | Aksesibilitas | WCAG 2.2 AA: kontras ≥ 4.5:1, target sentuh ≥ 44×44 px, semua kontrol berlabel ARIA, nominal dibacakan "45.000 rupiah", mendukung teks 200%, `prefers-reduced-motion` |
| NFR-07 | Kompatibilitas | Chrome Android 110+, Safari iOS 16.4+ (Web Push butuh PWA terpasang), desktop Chrome/Edge/Safari/Firefox terbaru |
| NFR-08 | Responsif | 360 px (HP) s/d 1440 px (desktop: sidebar + tabel lebar) |
| NFR-09 | Lokalisasi | UI Bahasa Indonesia; format id-ID; struktur i18n siap (semua teks di file pesan) |
| NFR-10 | Keandalan | Backup harian otomatis (Supabase PITR/daily); export kapan saja |
| NFR-11 | Kualitas kode | TypeScript strict, ESLint, Prettier; cakupan test report engine & IO ≥ 90% |

---

## 11. Arsitektur & tech stack

| Lapisan | Pilihan | Alasan |
|---|---|---|
| Framework | **Next.js 15 (App Router) + React 19 + TypeScript strict** | Satu codebase web/PWA, server actions, sangat dikenal AI agent |
| UI | **Tailwind CSS v4 + shadcn/ui (Radix) + lucide-react** | Komponen aksesibel, mudah dikustom |
| Font | **Plus Jakarta Sans** (Tokotype, Indonesia) dengan `tabular-nums` untuk angka | Identitas lokal, angka rata |
| Backend/DB | **Supabase**: Postgres 15, Auth (magic link + Google), RLS, Realtime, Edge Functions + pg_cron | Gratis untuk skala rumah tangga, sinkron real-time, keamanan baris |
| Akses data | `@supabase/ssr` + tipe hasil `supabase gen types`; tulis via Server Actions; baca via TanStack Query | Tipe aman, optimistic update |
| Validasi | **Zod** (satu skema untuk form & server) + react-hook-form | — |
| Report engine | **Pure TypeScript** di `lib/reporting` (tanpa I/O) | Satu sumber kebenaran, mudah di-golden-test |
| Grafik | **Recharts** | Cukup untuk bar/line/donut |
| Excel | **ExcelJS** (baca & tulis), Papa Parse (CSV) | Tulis serial tanggal & format sel |
| Offline | Serwist (service worker) + **Dexie** (IndexedDB outbox) | PWA & antrean offline |
| Tanggal | date-fns + @date-fns/tz | Zona waktu rumah tangga |
| Test | **Vitest** (unit & golden), **Playwright** (e2e mobile), axe-core | — |
| Hosting | Vercel (web) + Supabase cloud region `ap-southeast-1` | — |

```mermaid
flowchart LR
  subgraph Device[HP / Desktop]
    UI[Next.js PWA<br/>React + TanStack Query] --> OB[(Dexie outbox<br/>IndexedDB)]
    UI --> RE[Report engine<br/>pure TS]
  end
  UI -- Server Actions / Route Handlers --> API[Next.js server<br/>Vercel]
  OB -- sync saat online --> API
  API -- supabase-js + RLS --> DB[(Supabase Postgres)]
  DB -- Realtime per household --> UI
  CRON[pg_cron + Edge Function] -- Web Push --> Device
  CRON --> DB
```

**Alur laporan:** server memuat transaksi tahun terpilih (± 4.000 baris/tahun) + master data → `reportEngine.compute(reportId, filters, data)` → hasil JSON ke klien. Engine yang sama dipakai di klien untuk Beranda/Budget (siklus berjalan) agar responsif offline.

---

## 12. Struktur proyek

```
catatat/
├─ CLAUDE.md                     # instruksi kerja untuk AI agent
├─ README.md
├─ docs/  PRD.md  DATABASE.md  UI-UX.md  DECISIONS.md  seed/{taxonomy-seed.json, golden-values.json}
├─ design/prototype.html         # prototipe klik (acuan visual)
├─ db/schema.sql                 # sumber DDL → disalin ke supabase/migrations/0001_init.sql
├─ fixtures/private/             # data asli (gitignored)
├─ supabase/  config.toml  migrations/  seed.sql
├─ src/
│  ├─ app/
│  │  ├─ (auth)/masuk/page.tsx
│  │  ├─ (app)/layout.tsx              # bottom nav (HP) / sidebar (desktop) + FAB
│  │  ├─ (app)/beranda/page.tsx
│  │  ├─ (app)/transaksi/page.tsx      # list + kalender
│  │  ├─ (app)/budget/page.tsx
│  │  ├─ (app)/laporan/page.tsx        # galeri laporan
│  │  ├─ (app)/laporan/[kode]/page.tsx # r1..r15
│  │  ├─ (app)/hutang/{page.tsx,[id]/page.tsx}
│  │  ├─ (app)/akun/{page.tsx,[id]/page.tsx}
│  │  ├─ (app)/kategori/page.tsx
│  │  ├─ (app)/data/{import,export,kesehatan,sampah}/page.tsx
│  │  └─ (app)/pengaturan/page.tsx
│  ├─ components/{ui,money,tx,budget,debt,report,charts,layout}/
│  ├─ lib/
│  │  ├─ money.ts  period.ts  suggest.ts
│  │  ├─ reporting/{classify.ts, resolve.ts, aggregate.ts, reports/r01-bulanan.ts … r15-yoy.ts, index.ts}
│  │  ├─ io/{mm-import.ts, mm-export.ts, account-heuristics.ts, interest-linker.ts}
│  │  ├─ budget/  debt/
│  │  ├─ db/{client.ts, server.ts, queries/*.ts, types.gen.ts}
│  │  └─ offline/{outbox.ts, sync.ts}
│  └─ messages/id.json
└─ tests/{unit, golden, io, e2e}
```

---

## 13. Rencana implementasi (milestone)

Setiap milestone: buat branch, commit kecil, jalankan `pnpm lint && pnpm typecheck && pnpm test` sebelum selesai.

**M0 — Fondasi (P0)**
- Next.js + TS strict + Tailwind v4 + shadcn/ui + ESLint/Prettier + Vitest + Playwright; Supabase CLI lokal (`supabase start`).
- Font, token desain dari UI-UX.md §3 ke `globals.css`; komponen `Money` (format id-ID), `AmountKeypad`.
- DoD: `pnpm dev` jalan; halaman kosong dengan layout nav sesuai prototipe; CI lokal hijau.

**M1 — Database, auth, rumah tangga (P0)**
- Salin `db/schema.sql` → `supabase/migrations/0001_init.sql`; `supabase db reset` sukses; generate types.
- Login (magic link + Google), onboarding buat/gabung rumah tangga, undangan, akun default anggota.
- DoD: test RLS (pengguna rumah tangga A tidak bisa membaca/menulis data B) lulus; FR-ONB-01..05, 07.

**M2 — Akun, kategori, Kelompok (P0)**
- CRUD akun (FR-ACC-01..06), saldo (view `v_account_balances`), sesuaikan saldo.
- CRUD kategori 2 level, Kelompok, label laporan, aturan manual, kategori sistem, seed default.
- DoD: FR-ACC & FR-CAT P0; unit test `lib/period.ts` (BR-03, termasuk batas 24/25 dan S=1).

**M3 — Pencatatan transaksi (P0)**
- Quick Add sheet (keypad+kalkulator, saran catatan, recents, akun default, tanggal, bunga paylater, transfer, umpan balik budget placeholder), simpan & tambah lagi, undo, edit, sampah.
- Daftar transaksi + filter + cari + kalender; atribusi; outbox offline.
- DoD: e2e "catat transaksi berulang ≤ 3 ketukan" & "offline → online tanpa duplikat" lulus; FR-TX P0.

**M4 — Import & Export (P0)**
- `mm-import.ts` (parser, heuristik akun, kategori, Kelompok dari sheet Kategori/seed, aturan manual, penautan bunga, hash duplikat, batch & rollback) + wizard UI.
- `mm-export.ts` (xlsx & csv sesuai §9).
- DoD: **round-trip test** (§14.2) & **idempotency test** lulus pada fixture; import 7.024 baris < 30 detik.

**M5 — Report engine & laporan paritas Excel (P0)**
- `classify.ts` (BR-04/06), `resolve.ts` (BR-05), `aggregate.ts`, R1–R7 + UI tabel/grafik + drill-down.
- DoD: **semua golden test** (§14.1) lulus; R6 tidak ada error; UI sesuai prototipe.

**M6 — Budget (P0)**
- Default/override per kategori & subkategori, progres, sisa/hari, mode atur + saran, salin bulan lalu, tanpa budget, detail; umpan balik inline di Quick Add.
- DoD: unit test BR-12; FR-BUD P0.

**M7 — Hutang (P0)**
- Wizard 3 jenis, akun bertipe Hutang, **pinjaman baru dari Pemasukan + jadwal otomatis** (FR-TX-23, BR-17), ringkasan, detail, jadwal & status FIFO, tombol bayar (pokok + Bunga), pinjam/pinjamkan, tagihan manual, lunas/arsip; kartu di Beranda.
- DoD: unit test BR-11, BR-17, FR-DEBT-12; e2e (a) pinjam Rp 5 jt cicilan 500 rb × 12 → rekening +5 jt, sisa hutang 6 jt, 12 jadwal, export `Income Pinjaman` + `Transfer-Out`; (b) bayar cicilan → sisa berkurang 500 rb, export pokok + `Bunga`; (c) bayar cicilan KPR mengurangi sisa & ekspor `Expense Hutang/KPR "KPR BCA"`.

**M8 — Beranda & polish P0**
- Beranda lengkap (UI-UX §5.1), mode privasi, tema gelap, state kosong/error/loading, aksesibilitas (axe 0 pelanggaran serius), PWA installable.
- DoD: Lighthouse PWA & a11y ≥ 90; checklist UI-UX §9.

**M9 — P1**
- R8–R15, export tabel laporan, transaksi berulang, rollover, proyeksi, notifikasi Web Push (harian, budget, jatuh tempo), backup/restore JSON, edit massal.

---

## 14. Strategi testing & golden test

### 14.1 Golden test laporan (wajib, M5)
1. Import `fixtures/private/Tracker_Pengeluaran.xlsx` (sheet Data + Kategori + Pengaturan) ke rumah tangga test dengan `cycle_start_day = 25`, mode `excel_compat`.
2. Jalankan engine untuk tahun 2026 dan bandingkan dengan `docs/seed/golden-values.json`:

| Kunci golden | Laporan | Toleransi |
|---|---|---|
| `dataset` | R7 | eksak |
| `trenBulanan2026` (12 bulan total & transaksi, vs bulan lalu Feb–Nov, total 538.920.200, rata-rata 48.992.745,45, tertinggi Oktober) | R2 | uang eksak, persen 1e-6 |
| `trenPergerakanHiburan_JajanMakanan2026` | R2 | eksak / 1e-6 |
| `pieKategoriNovember2026` (ranking 34 kategori, donut top-8 + lainnya) | R3 | eksak |
| `rekapPerKelompok2026` (19 Kelompok × 12 bulan, total, rata-rata) | R4/R5 | eksak / 0,01 |
| `laporanBulananJanuari2026` | R1 | eksak |
| `paylaterShopee2026_referenceImplementation` | R6 | eksak |
| `expenseTotalsPerCycle2025_referenceImplementation` | R2 tahun 2025 | eksak |

Contoh nilai: Januari 2026 = **55.641.000 / 359**; Februari 29.951.000 / 306; Oktober 73.101.000 / 319; November 15.765.000 / 160.

### 14.2 Round-trip export
Import fixture → export semua → bandingkan dengan sheet Data fixture per sel: kolom B–K identik; kolom A selisih ≤ 1 detik; jumlah baris 7.024; urutan tanggal menurun (baris dengan timestamp sama boleh bertukar).

### 14.3 Unit test minimal
`period.ts` (BR-03 batas tanggal, S=1, akhir tahun), `money.ts` (format/parse/kalkulator keypad), `classify.ts` (semua baris tabel BR-04 × 3 mode), `resolve.ts` (7 langkah BR-05), budget BR-12, hutang BR-11, `suggest.ts` (prefix & fuzzy, ranking frekuensi+recency), heuristik akun, penautan bunga (481 tertaut di fixture), hash duplikat.

### 14.4 E2E (Playwright, viewport 390×844)
Onboarding → import fixture kecil (200 baris) → catat dari saran ≤ 3 ketukan → transaksi paylater membuat baris bunga (bunga diubah lewat keypad) → budget berubah → pinjaman baru dari Pemasukan → bayar cicilan → export & unduh → offline create → online sync.

### 14.5 Aksesibilitas & performa
axe-core di setiap halaman utama (0 pelanggaran *serious/critical*); benchmark engine 10.000 baris < 500 ms di Node.

---

## 15. Asumsi & keputusan

| # | Asumsi/keputusan | Alternatif bila ingin diubah |
|---|---|---|
| A1 | **PWA mobile-first** (Android & iOS lewat "Tambahkan ke Layar Utama") + web desktop; tanpa app store | React Native/Expo atau Flutter (skema DB tetap berlaku) |
| A2 | **Supabase cloud** sebagai backend (gratis untuk skala ini), region Singapura | Self-host Supabase / Postgres sendiri |
| A3 | Hanya **IDR** di MVP | Kolom currency sudah ada |
| A4 | Semua anggota rumah tangga setara (owner hanya untuk kelola anggota) | Peran *view-only* |
| A5 | Siklus mulai tgl **25**, bisa diubah 1–28 | — |
| A6 | Mode paylater **Seperti Excel** — *dikonfirmasi pemilik produk 28 Nov 2026*; pilihan mode lain tidak ditampilkan di MVP | — |
| A10 | Budget hanya per kategori & subkategori — *dikonfirmasi 28 Nov 2026* | — |
| A11 | Pinjaman baru dicatat sebagai Pemasukan di akun bertipe Hutang lalu otomatis diteruskan ke rekening utama; jadwal pembayaran otomatis jadi jadwal cicilan — *permintaan pemilik produk 28 Nov 2026* | — |
| A7 | Setelah migrasi, Money Manager tidak dipakai lagi; sinkron dua arah dengan Money Manager **tidak** didukung (hanya import satu arah) | — |
| A8 | Label "Fintech Jody", "Utang Personal", nama Kelompok mengikuti Excel saat import; bisa diganti di Pengaturan | — |
| A9 | Kontak (Ongky, dsb.) dimodelkan sebagai akun bertipe `contact` agar ekspor tetap `Transfer-Out` dengan Category = nama kontak | — |

**Pertanyaan terbuka untuk pemilik produk** (tidak memblokir MVP):
1. Perlukah anggota *view-only* (mis. anak) di masa depan?
2. ~~Budget per Kelompok?~~ → **Tidak.** Budget per kategori & subkategori saja (A10).
3. ~~Mode paylater?~~ → **Tetap Seperti Excel** (A6).
4. Perlu dukungan beberapa rumah tangga per pengguna (mis. mengelola keuangan orang tua terpisah)? Skema sudah mendukung.
5. Kelompok laporan untuk kategori **Bunga** masih bernama "Pemakaian Paylater" (dari Excel), padahal kini juga berisi bunga pinjaman. Ganti nama jadi "Bunga"? (Bisa diubah di layar Kategori & Kelompok kapan saja.)

---

## 16. Risiko & mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Format export berubah tanpa sengaja | Tracker Excel rusak | Round-trip test di CI; kontrak §9 dikunci |
| Hitung ganda paylater membingungkan | Keputusan salah | Info mode di R6 & Pengaturan; R9 basis kas |
| Konflik edit dua anggota | Data tertimpa | *Last-write-wins* per transaksi + `updated_at` + atribusi; create offline tidak konflik (UUID) |
| Web Push iOS terbatas | Pengingat tidak sampai | Wajib PWA terpasang; badge & banner dalam aplikasi |
| Kebocoran data keuangan | Privasi | RLS + test RLS, tanpa analytics, fixture gitignored |
| Pengguna berhenti mencatat | Data bolong | Input < 5 dtk, saran catatan, pengingat 21:00, tagihan berulang |
| Import salah petakan Kelompok | Laporan beda | Wizard menampilkan daftar terpetakan & belum; golden test |

---

## 17. Referensi

Riset UX & pasar (diakses 28 Nov 2026):
- Expensify — *The best personal expense tracker apps in 2026*: https://use.expensify.com/blog/personal-expense-tracker-apps
- CNBC Select — *Best expense tracker apps*: https://www.cnbc.com/select/best-expense-tracker-apps/
- Monavo (App Store) — entri satu baris: https://apps.apple.com/app/id6760919542
- TrackWise (App Store) — swipe to add: https://apps.apple.com/py/app/expense-tracker-trackwise/id6746856759?l=en-GB
- Product Hunt — *Why do most people stop using expense tracking apps after a few weeks*: https://www.producthunt.com/p/vitmora/why-do-most-people-stop-using-expense-tracking-apps-after-a-few-weeks
- Product Hunt — *The real reason budgeting apps don't stick: data entry*: https://www.producthunt.com/p/cartlens/the-real-reason-budgeting-apps-don-t-stick-it-s-not-motivation-it-s-data-entry
- Indie Hackers — *Manual net worth app, UX friction*: https://www.indiehackers.com/post/shipped-a-manual-net-worth-app-no-bank-sync-what-ux-friction-would-you-expect-a0c2afe8e2
- Catatmak case study (Contra): https://contra.com/p/gEOqRMeL-catatmak-everyday-financial-tracking-app
- MEXC News — wawancara Trackii: https://www.mexc.com/news/1146454
- NerdWallet — *The Best Budget Apps for 2026*: https://www.nerdwallet.com/blog/finance/budgeting-saving-tools/
- The Penny Hoarder — *Best Budgeting Apps for Couples 2026*: https://www.thepennyhoarder.com/budgeting/best-budgeting-apps-couples/
- The Motley Fool — *Monarch Money vs YNAB*: https://www.fool.com/money/personal-finance/monarch-money-vs-ynab
- WalletHub — *YNAB vs Monarch vs Copilot*: https://wallethub.com/edu/b/ynab-vs-monarch-vs-copilot-vs-wallethub/150687
- YNAB — *Progress Bars guide*: https://support.ynab.com/en_us/progress-bars-a-guide-SkDEhot09.md
- screensdesign — *Budget app dashboard design*: https://screensdesign.com/articles/budget-app-dashboard-design/
- Eleken — *Budget app design*: https://eleken.co/blog-posts/budget-app-design
- Dollarwise (App Store): https://apps.apple.com/app/id6739215932
- Safe To Spend (App Store): https://apps.apple.com/us/app/-/id6758524287
- Debt Payoff Planner (App Store): https://apps.apple.com/us/app/-/id6744280524
- Debt Free — Pay Off Debt Faster (App Store): https://apps.apple.com/us/app/debt-free-pay-off-debt-faster/id407366192
- Money Manager Expense & Budget (Realbyte, App Store): https://apps.apple.com/us/app/id564730202
- Money Manager (AppFollow, ulasan Android): https://apps.appfollow.io/android/money-manager-expense-budget/com.realbyteapps.moneymanagerfree?country=lt
- Popbela — *Aplikasi manajemen keuangan terbaik 2026*: https://www.popbela.com/career/working-life/aplikasi-manajemen-keuangan-terbaik-2026-00-rxg23-3vjlpg
- IDN Times — *Aplikasi pengatur keuangan*: https://www.idntimes.com/tech/trend/aplikasi-pengatur-keuangan-c1c2-01-7gl5r-sfp686
- Jurnal.id — *Ciri-ciri aplikasi keuangan android user friendly*: https://www.jurnal.id/id/blog/ciri-ciri-aplikasi-keuangan-android-user-friendly
- romisaputra.com — *10 Aplikasi Pencatat Keuangan Terbaik 2026*: https://www.romisaputra.com/2026/01/10-aplikasi-pencatat-keuangan-terbaik.html
- Finku (App Store): https://apps.apple.com/id/app/finku-budget-money-manager/id1587320325
- UXPin — *Fintech design UX tips*: https://www.uxpin.com/studio/blog/fintech-design/
- Toptal — *Mastering fintech UX*: https://www.toptal.com/designers/ux/mastering-fintech-ux-case-study
- Virgin Money — *Inclusive design updates*: https://design.virginmoney.com/stories/our-latest-inclusive-design-updates/
- Usablenet — *Mobile banking accessibility for screen readers*: https://blog.usablenet.com/enhancing-mobile-banking-accessibility-for-screen-readers
- Klivvr — *Designing mobile-first fintech experiences*: https://products-by-klivvr.pages.dev/products/klivvr-consumer-app/articles/mobile-first-fintech-ux
- Netguru — *Fintech app accessibility*: https://www.netguru.com/blog/fintech-app-accessibility

Sumber data internal: `Tracker_Pengeluaran.xlsx` (21 sheet: Data, Proses, Kategori, Pengaturan, Tren Bulanan, Pie Kategori, Shopee Paylater, Rekap Kategori, Detail Category, Januari–Desember; 7 grafik).
