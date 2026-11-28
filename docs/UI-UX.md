# UI/UX — Desain Antarmuka Capung

Acuan visual interaktif: [`design/prototype.html`](../design/prototype.html) (buka di browser; tampilan HP 390×844). Requirement yang dirujuk ada di [PRD.md](PRD.md). Bila prototipe dan dokumen ini berbeda, **dokumen ini yang berlaku**.

---

## 1. Prinsip desain

| # | Prinsip | Wujud di UI |
|---|---|---|
| U1 | **Catat secepat kirim chat** | FAB ＋ selalu ada; sheet Quick Add terbuka dengan keypad aktif; default Pengeluaran + akun default anggota + waktu sekarang |
| U2 | **Riwayat bekerja untuk pengguna** | Saran catatan mengisi kategori & akun; chip recents; nominal terakhir satu ketukan |
| U3 | **Satu layar, tanpa pindah halaman** | Kategori, akun, tanggal, bunga paylater dipilih di dalam sheet (sub-sheet), bukan halaman baru |
| U4 | **Selalu tunjukkan konsekuensi** | Setelah pilih kategori: sisa budget; setelah pilih akun paylater: total tagihan + bunga |
| U5 | **Angka yang menjawab pertanyaan** | Beranda: "Sisa per hari", bukan sekadar total; Hutang: "Bayar sebelum 5 Des" |
| U6 | **Tenang, tidak menghakimi** | Pengeluaran berwarna teks biasa dengan tanda minus; merah hanya untuk *lewat budget* & *terlambat* |
| U7 | **Familiar bagi pengguna Excel** | Nama laporan, kolom, urutan Kelompok, istilah (Kelompok, Kategori, Siklus) sama dengan Tracker Excel |
| U8 | **Aksesibel sejak awal** | Kontras AA, target ≥ 44 px, label ARIA, warna tak pernah jadi satu-satunya penanda |

---

## 2. Arsitektur informasi & navigasi

```mermaid
flowchart TD
  NAV{{Navigasi utama}} --> B[Beranda]
  NAV --> T[Transaksi<br/>Daftar · Kalender]
  NAV --> ADD((＋ Catat))
  NAV --> BU[Budget]
  NAV --> L[Laporan]
  B --> AK[Akun & saldo]
  B --> H[Hutang & Piutang]
  B --> KD[Kesehatan data]
  L --> R1[R1 Bulanan] & R2[R2 Tren] & R3[R3 Komposisi] & R4[R4 Rekap] & R5[R5 Detail] & R6[R6 Paylater] & R7[R7 Kesehatan] & R8_15[R8–R15 Tambahan]
  M[Menu ☰ / avatar] --> AK & H & KAT[Kategori & Kelompok] & REC[Transaksi berulang] & IO[Import / Export] & ANG[Anggota] & SET[Pengaturan] & SAMPAH[Sampah]
```

**HP (< 1024 px):** bottom navigation 5 slot — **Beranda · Transaksi · ＋ · Budget · Laporan**. Tombol ＋ di tengah (56 px, menonjol). Menu ☰ (kiri atas di Beranda) membuka drawer: Akun, Hutang, Kategori & Kelompok, Transaksi berulang, Import/Export, Anggota, Pengaturan, Sampah. Hutang juga bisa dicapai 1 ketukan dari kartu "Tagihan & cicilan" di Beranda.

**Desktop (≥ 1024 px):** sidebar kiri 240 px berisi semua item di atas (Beranda, Transaksi, Budget, Laporan, Hutang, Akun, Kategori, Import/Export, Pengaturan) + tombol "＋ Catat transaksi" (shortcut `N`). Quick Add tampil sebagai dialog 480 px. Laporan memakai lebar penuh (matriks 12 bulan tanpa scroll).

**Pemilih periode global**: chip di header "Desember 2026 · 25 Nov–24 Des" dengan panah ‹ ›; dipakai Beranda, Transaksi, Budget. Laporan punya filter sendiri.

---

## 3. Design tokens

### 3.1 Warna

| Token | Terang | Gelap | Pemakaian |
|---|---|---|---|
| `--bg` | `#F6F7F5` | `#0E1412` | Latar aplikasi |
| `--surface` | `#FFFFFF` | `#151C19` | Kartu, sheet |
| `--surface-2` | `#EEF1ED` | `#1C2521` | Field, chip, baris zebra |
| `--border` | `#E1E5DF` | `#2A3530` | Garis pemisah |
| `--text` | `#15201B` | `#E8EEEA` | Teks utama & nominal pengeluaran |
| `--text-2` | `#56625C` | `#A3AFA8` | Teks sekunder |
| `--text-3` | `#86918B` | `#76827B` | Placeholder, label kecil (hanya ≥ 13 px tebal) |
| `--primary` | `#0F766E` | `#2DD4BF` | Aksi utama, FAB, progres aman |
| `--primary-soft` | `#DDF3EF` | `#123B36` | Latar chip aktif |
| `--on-primary` | `#FFFFFF` | `#04201C` | Teks di atas primary |
| `--income` | `#15803D` | `#4ADE80` | Nominal pemasukan (+) |
| `--warn` | `#B45309` | `#FBBF24` | Status *Waspada*, jatuh tempo dekat |
| `--danger` | `#C62828` | `#F87171` | *Lewat budget*, *Terlambat*, hapus |
| `--info` | `#1D4ED8` | `#60A5FA` | Info, tautan |

**Palet kategori/Kelompok (12)** untuk ikon & grafik — urut dipakai sesuai `sort_order` Kelompok:
`#0F766E` teal · `#D97706` amber · `#BE185D` rose · `#4338CA` indigo · `#65A30D` lime · `#EA580C` orange · `#0284C7` sky · `#A21CAF` fuchsia · `#059669` emerald · `#7C3AED` violet · `#CA8A04` yellow · `#475569` slate. Grafik selalu disertai label/legenda teks.

### 3.2 Tipografi
Font **Plus Jakarta Sans** (fallback `system-ui`). Semua angka `font-variant-numeric: tabular-nums`.

| Token | Ukuran/tinggi baris | Bobot | Pemakaian |
|---|---|---|---|
| `display` | 34/40 | 700 | Nominal di Quick Add |
| `amount-lg` | 28/34 | 700 | Angka utama kartu Beranda |
| `title` | 20/28 | 700 | Judul layar |
| `headline` | 16/22 | 600 | Judul kartu, nama baris |
| `body` | 15/22 | 400 | Teks umum |
| `caption` | 13/18 | 500 | Info sekunder, tanggal |
| `overline` | 11/14 | 700, huruf besar, +0.06em | Label seksi |

### 3.3 Spasi, radius, bayangan, gerak
- Spasi kelipatan 4: 4 · 8 · 12 · 16 · 20 · 24 · 32. Padding layar 16 px (HP) / 24 px (desktop).
- Radius: chip 999 px · field 12 px · kartu 16 px · sheet 24 px (sudut atas).
- Bayangan kartu: `0 1px 2px rgb(0 0 0 / .05)`; sheet: `0 -8px 32px rgb(0 0 0 / .18)`.
- Gerak: 150–250 ms `cubic-bezier(.2,.8,.2,1)`; sheet slide-up 250 ms; nonaktif bila `prefers-reduced-motion`.
- Ikon: lucide (garis 1.75 px) untuk UI; **emoji** untuk kategori & akun (bisa dipilih pengguna).

### 3.4 Format angka & tanggal
| Konteks | Format | Contoh |
|---|---|---|
| Nominal penuh | `Rp 1.250.000` | Tabel, detail |
| Nominal ringkas (grafik, chip) | `1,25 jt` · `450 rb` · `1,2 M` | Sumbu grafik |
| Pengeluaran di daftar | `−Rp 45.000` (warna teks) | |
| Pemasukan | `+Rp 23.300.000` (hijau) | |
| Transfer | `Rp 300.000` + ikon ⇄ (abu) | |
| Persen | `12,4%` | |
| Tanggal | `Jum, 28 Nov` · `28/11/2026 08:14` | |
| Periode siklus | `Desember 2026 · 25 Nov–24 Des` | |

---

## 4. Komponen inti

| Komponen | Spesifikasi |
|---|---|
| **AmountKeypad** | Grid 4×4: `1 2 3 ÷` / `4 5 6 ×` / `7 8 9 −` / `000 0 ⌫ +`; tombol ≥ 64×46 px; **selalu menempel di bawah sheet** (footer tetap, tidak ikut scroll) bersama tombol Simpan; tekan-tahan ⌫ = hapus semua; hasil dibulatkan ke rupiah; maks Rp 999.999.999.999. **Multi-field:** keypad menulis ke field angka yang aktif — Nominal (default), Bunga, atau Cicilan. Field aktif bergaris tepi `--primary` dan menampilkan ekspresinya sendiri ("60.500 − 55.000"); ketuk field lain untuk pindah. Tidak memakai keyboard bawaan HP. ARIA: `role="group"`, tiap tombol berlabel ("tiga", "hapus"); nominal `aria-live="polite"` dibacakan "15.500 rupiah" |
| **MoneyText** | Format id-ID; varian `full`/`compact`; prop `sign`; `aria-label` lengkap; mode privasi → `Rp •••••` |
| **SuggestionList** | Di bawah field catatan; maks 5 baris: ikon kategori, catatan (bagian yang cocok ditebalkan), "Hiburan › Jajan makanan · Rika", chip "Rp 50.000" di kanan (ketuk = isi nominal). Navigasi keyboard ↑↓ Enter |
| **CategoryPicker** | **3 chip** subkategori paling sering + tombol **"☰ Semua"** (bila kategori terpilih di luar 3 teratas, tampil sebagai chip pertama yang aktif). Nama kategori yang sudah diawali emoji (mis. "💰 Salary") tidak diberi ikon tambahan. Sheet "Semua": cari; grid ikon kategori induk (4 kolom); ketuk induk → daftar subkategori + opsi "Tanpa subkategori"; tombol "+ Kategori baru" |
| **AccountChip / AccountPicker** | Chip "👛 Rika"; sheet daftar akun per grup dengan saldo; akun kewajiban bertanda "Paylater"; kontak hanya muncul di Transfer |
| **DateChip** | "Hari ini, 08:14"; sheet: Hari ini / Kemarin / kalender + jam |
| **BungaRow** | Label cukup **"Bunga"**. Muncul untuk akun paylater/kartu kredit dan saat membayar cicilan hutang. Isi: field nominal Bunga (field keypad — ketuk lalu hitung dengan kalkulator), chip saran "9,5% → Rp 5.500" (ketuk = pakai), tombol ✕ (jadikan 0), teks "Total tagihan Rp 60.500". Nilai yang diketik manual tidak ditimpa saat nominal utama berubah |
| **LoanSchedule** | Muncul di Pemasukan bila akun bertipe Hutang: "Kategori: Pinjaman (otomatis)", "Diteruskan ke [👛 Jody ▾] · rekening utama", field **Cicilan** (field keypad), stepper **Berapa kali** (− 12 +), chip frekuensi Bulanan/Mingguan/Sekali, chip **Mulai bayar** (tanggal), tautan "Atur manual"; pratinjau "Total bayar Rp 6.000.000 · bunga Rp 1.000.000 (20%)" + 3 tanggal pertama |
| **BudgetHint** | Satu baris di Quick Add: bar mini + "Sisa Rp 280 rb dari Rp 3,5 jt · 6 hari lagi"; berubah warna sesuai status setelah nominal dimasukkan (pratinjau) |
| **BudgetBar** | Bar 8 px radius penuh; isi = terpakai/budget; > 100% isi penuh merah + segmen garis; label kanan "Sisa Rp X" / "Lewat Rp X"; badge teks status (Aman/Waspada/Lewat) |
| **TxRow** | 64 px: ikon kategori (40 px bulat berwarna) · baris 1 catatan (atau nama subkategori) · baris 2 "Jajan makanan · Rika · 08:14" · nominal kanan; ikon kecil ☁︎̸ bila belum sinkron, 🔗 bila punya baris bunga; geser kiri: Duplikat · Hapus |
| **DayHeader** | "Jum, 28 Nov" kiri · total pengeluaran hari itu kanan; sticky |
| **PeriodSwitcher** | ‹ Desember 2026 › + subjudul rentang tanggal; ketuk = pilih bulan/tahun |
| **StatCard** | Judul overline, angka `amount-lg`, sub-info, aksi opsional |
| **DebtCard** | Nama + jenis; sisa (besar); bar progres terbayar; "Jatuh tempo 5 Des · Rp 8,8 jt"; badge status; tombol "Bayar" |
| **ReportTable** | Kolom pertama sticky; header sticky; angka rata kanan tabular; baris total tebal; sel bisa diketuk (drill-down); opsi heatmap (intensitas `--primary` 0–30%) |
| **Charts** | Bar (tren), Line (pergerakan, paylater), Donut (komposisi; tengah = total); tooltip ketuk; legenda teks; maks 9 irisan (BR-09) |
| **BottomSheet** | Handle, judul, tombol tutup; tinggi otomatis s/d 92%; fokus terkunci di dalam; Esc/geser turun menutup (dengan konfirmasi bila ada isian) |
| **Toast Undo** | "Tersimpan · Batalkan" 5 detik, di atas bottom nav; `role="status"` |
| **EmptyState** | Ilustrasi sederhana (emoji besar), kalimat, satu tombol aksi |
| **SegmentedControl** | 2–3 opsi, tinggi 40 px, `role="tablist"` |

---

## 5. Spesifikasi layar

### 5.1 S03 — Beranda
Tujuan: menjawab "masih aman belanja berapa?" dan "ada tagihan apa?" dalam satu pandang.

```
┌─────────────────────────────────────┐
│ ☰  Halo, Jody          👁  (avatar) │
│ ‹ Desember 2026 · 25 Nov–24 Des ›   │
├─────────────────────────────────────┤
│ PENGELUARAN SIKLUS INI              │
│ Rp 6.245.000                        │
│ dari budget Rp 42.000.000           │
│ ████░░░░░░░░░░░░░░░░  15%           │
│ Aman dibelanjakan  Rp 1.324.000/hari│
│ hari ke-4 dari 30 · 27 hari lagi    │
├─────────────────────────────────────┤
│ TAGIHAN & CICILAN TERDEKAT    Semua›│
│ 🛍 Shopee paylater  5 Des  Rp 8,8 jt│
│ 🏠 KPR BCA         10 Des  Rp 5 jt  │
├─────────────────────────────────────┤
│ BUDGET PERLU PERHATIAN        Semua›│
│ Anak-anak   ███████████ Lewat 105%  │
│ Bills       █████████░░ Waspada 85% │
├─────────────────────────────────────┤
│ SALDO                         Akun ›│
│ Aset 48,2 jt · Hutang 12,6 jt       │
│ Kekayaan bersih Rp 35.600.000       │
├─────────────────────────────────────┤
│ TRANSAKSI TERBARU             Semua›│
│ 🍿 Jajan alfa   Jajan makanan  −50rb│
│ 🚆 Kereta+gojek Kendaraan umum −15rb│
├─────────────────────────────────────┤
│ [Beranda][Transaksi] (＋) [Budget][Laporan]
└─────────────────────────────────────┘
```
- Banner kuning di atas kartu bila Kesehatan Data punya "Belum dipetakan" > 0 ("2 transaksi belum masuk Kelompok · Perbaiki").
- Banner abu "3 transaksi menunggu sinkron" saat offline.
- Ikon 👁 = mode privasi (sembunyikan nominal).
- State kosong (rumah tangga baru): kartu "Catat transaksi pertamamu" + "Pindahkan data dari Money Manager".

### 5.2 S04 — Quick Add (Pengeluaran)
```
┌──────────── handle ─────────────────┐
│ [Pengeluaran] Pemasukan  Transfer  ✕│
│                                     │
│          Rp 45.000                  │  ← display, aria-live
│          12.000 + 33.000            │  ← ekspresi (bila ada)
│ ┌─────────────────────────────────┐ │
│ │ ✏️ Catatan…  "jaj"              │ │
│ └─────────────────────────────────┘ │
│  🍿 Jajan alfa  · Hiburan › Jajan…  [Rp 50.000]
│  🍿 Jajan kantor · Transport › Ma…  [Rp 10.000]
│ [🍿Jajan makanan][🚆Kendaraan umum][🍜Makan/jajan][☰ Semua]
│ [👛 Rika ▾]  [📅 Hari ini, 08:14 ▾] │
│ ▁▁▁ Sisa budget Jajan makanan Rp 280 rb · 6 hari │
├──────── footer tetap ───────────────┤
│ ┌───┬───┬───┬───┐                   │
│ │ 1 │ 2 │ 3 │ ÷ │                   │
│ │ 4 │ 5 │ 6 │ × │                   │
│ │ 7 │ 8 │ 9 │ − │                   │
│ │000│ 0 │ ⌫ │ + │                   │
│ └───┴───┴───┴───┘                   │
│ [ Simpan & lagi ]  [   Simpan   ]   │
└─────────────────────────────────────┘
```
- Urutan fokus: nominal (keypad) → catatan → kategori → akun → tanggal → Simpan.
- Memilih saran: kategori, subkategori, akun terisi; kursor kembali ke nominal bila nominal 0; bila nominal sudah diisi → langsung bisa Simpan. **Jalur tercepat: ＋ → ketuk saran (nominal terakhir) → Simpan = 3 ketukan.**
- Akun paylater dipilih → `BungaRow` muncul: "Bunga [Rp 5.500] (9,5% → Rp 5.500) ✕ · Total tagihan Rp 60.500". Ketuk field Bunga → keypad pindah ke Bunga (mis. ketik `60500−55000`); ketuk nominal besar → kembali ke Nominal.

**Varian Pemasukan dari akun Hutang (pinjaman baru):**
```
│ Pengeluaran [Pemasukan] Transfer  ✕ │
│          Rp 5.000.000               │  ← field Nominal
│ ✏️ Pinjam modal                      │
│ [📱 Gopay pinjam ▾] [📅 Hari ini ▾]  │
│ Kategori: Pinjaman (otomatis)        │
│ Diteruskan ke [👛 Jody ▾] rekening utama │
│ JADWAL PEMBAYARAN                    │
│ Cicilan [Rp 500.000]  Berapa kali [−] 12 [+] │
│ [Bulanan][Mingguan][Sekali]  Mulai [10 Jan 2027 ▾] │
│ Total bayar Rp 6.000.000 · bunga Rp 1.000.000 (20%) │
│ 10 Jan · 10 Feb · 10 Mar …  Atur manual ›│
├──────── footer tetap: keypad + Simpan ┤
```
- Tombol Simpan nonaktif sampai nominal > 0 dan kategori terpilih; pesan bantu muncul di bawah field yang kurang.
- Setelah simpan: sheet tertutup (atau reset untuk "Simpan & lagi"), toast Undo, getar ringan (`navigator.vibrate(10)`).

**Varian Pemasukan:** recents kategori pemasukan (Gaji, Lemburan, Bonus); nominal hijau.
**Varian Transfer:** baris "Dari [👛 Rika ▾] → Ke [👛 Jody ▾]"; tujuan bisa akun atau kontak (dengan label dinamis "Bayar tagihan Shopee paylater", "Bayar hutang ke Ongky", "Terima pinjaman dari Ongky"); tanpa kategori; bila tujuan terkait hutang, tampil "Sisa hutang setelah ini Rp X".

### 5.3 S05 — Transaksi
- Header: PeriodSwitcher, ikon 🔍, ikon filter (badge jumlah filter aktif), toggle **Daftar | Kalender**.
- Ringkasan siklus: Pemasukan · Pengeluaran · Selisih (3 kolom).
- Chip filter cepat: Semua · Pengeluaran · Pemasukan · Transfer · Paylater · Belum sinkron.
- Daftar: DayHeader sticky + TxRow; baris bunga ditampilkan **menempel** di bawah transaksi utamanya ("↳ Bunga Rp 4.500").
- Kalender: grid 7 kolom dari tanggal 25 s/d 24; tiap sel: tanggal + total ringkas; intensitas warna = besaran; ketuk → daftar hari itu di bawah grid.
- Sheet Filter: tipe, akun (multi), kategori (pohon multi), Kelompok, anggota pencatat, rentang nominal, rentang tanggal kustom; tombol Reset & Terapkan.
- Detail/Edit (S06): layout sama dengan Quick Add, ditambah info "dicatat Rika · 28 Nov 08:14 · diubah Jody", tombol Duplikat, Hapus (ke Sampah), dan tautan ke transaksi bunga/hutang terkait.

### 5.4 S07 — Budget
```
┌─────────────────────────────────────┐
│ Budget        ‹ Desember 2026 ›  ✏️  │
│ ┌─ Ringkasan ─────────────────────┐ │
│ │ Terpakai Rp 6,2 jt / 42 jt      │ │
│ │ ████░░░░░░░░░░  15%             │ │
│ │ Sisa Rp 35,8 jt · Rp 1,3 jt/hari│ │
│ └─────────────────────────────────┘ │
│ 🏠 Kebutuhan Rumah        Aman      │
│ ███░░░░░░░  Rp 820 rb / 3,5 jt      │
│   ↳ Groceries   Rp 410 rb / 1,7 jt  │
│   ↳ Dapur       Rp 260 rb / 1,3 jt  │
│ 🎒 Anak-anak              Lewat     │
│ ██████████▌ Lewat Rp 230 rb         │
│ …                                   │
│ TANPA BUDGET                        │
│ 🎁 Sosial · Kado        Rp 205.000  │
└─────────────────────────────────────┘
```
- Budget **hanya per kategori & subkategori** (tidak ada tampilan/budget per Kelompok). Kategori induk dapat dibuka/tutup untuk melihat subkategori.
- Ketuk baris → S09 Detail budget (tren 6 siklus bar berpasangan budget vs realisasi, daftar transaksi, edit nominal, toggle rollover [P1]).
- ✏️ → S08 **Atur budget**: daftar semua kategori pengeluaran dengan input nominal inline; di bawah tiap input chip saran "Bulan lalu 3,4 jt · Rata² 3 bln 3,1 jt · Rata² 6 bln 3,0 jt"; aksi atas: "Salin dari bulan lalu", "Isi dari rata-rata 3 bulan", toggle "Berlaku untuk bulan ini saja / Setiap bulan" (override vs default). Total di sticky footer + perbandingan dengan rata-rata pemasukan.
- Seksi "Kewajiban tetap" [P1]: cicilan bulan ini dari modul Hutang.

### 5.5 S10 — Hutang & Piutang
```
┌─────────────────────────────────────┐
│ Hutang & Piutang                 ＋ │
│ Total hutang     Rp 327.574.500     │
│ Piutang          Rp 0               │
│ Bulan ini harus bayar Rp 17,3 jt    │
│ [Aktif] [Lunas]                     │
│ PAYLATER & KARTU                    │
│ 🛍 Shopee paylater    Jatuh tempo 5 Des
│   Sisa Rp 8.812.500  ███████░ 59% limit
│   Bunga siklus ini Rp 869.500 [Bayar]│
│ CICILAN                              │
│ 🏠 KPR BCA   cicilan 38/120  10 Des  │
│   Sisa Rp 312.000.000 ███░░░░ 32%    │
│ PRIBADI                              │
│ 🤝 Ongky  Saya berhutang Rp 1.000.000│
└─────────────────────────────────────┘
```
- ＋ → S12 wizard: pilih jenis (3 kartu dengan contoh) → isian sesuai jenis → ringkasan → simpan (jadwal cicilan dibuat otomatis).
- S11 Detail: header sisa + progres; tab **Jadwal** (daftar cicilan dengan status badge FIFO), **Riwayat** (transaksi tertaut), **Info** (pengaturan, cara pembayaran diekspor, label laporan). Tombol utama "Bayar Rp 5.000.000" → Quick Add terisi.
- Badge status: Lancar (abu), Jatuh tempo ≤ 3 hari (kuning + teks), Terlambat (merah + teks), Lunas (hijau).

### 5.6 S13/S14 — Laporan
- **S13 Galeri**: grid kartu 2 kolom (HP) / 4 kolom (desktop). Seksi "Seperti di Excel" (R1–R7, ikon 📗) dan "Laporan tambahan" (R8–R15). Tiap kartu: ikon, nama, satu angka pratinjau (mis. "Okt tertinggi 73,1 jt").
- **S14 Template laporan**: header (judul + ⓘ penjelasan + tombol Export ⤓) → bar filter (chip Tahun, Bulan, Akun, Anggota) → konten (kartu angka ringkasan → grafik → tabel). Semua angka bisa diketuk → daftar transaksi terfilter (sheet).
- Layout per laporan:

| Laporan | Susunan konten |
|---|---|
| R1 Bulanan | Kartu Total & Jumlah transaksi → donut kecil per Kelompok + tabel Kelompok/Jumlah/% → tabel transaksi (kolom sesuai PRD; HP: baris ringkas 2 baris, desktop: 10 kolom) |
| R2 Tren | Kartu Total/Rata-rata/Tertinggi → bar 12 bulan → tabel bulanan → seksi Pergerakan (2 dropdown + line chart + tabel) |
| R3 Komposisi | Pemilih bulan → 2 donut (Kategori, Kelompok) dalam tab → tabel peringkat |
| R4 Rekap | Toggle Per Kelompok / Per Kategori → matriks heatmap |
| R5 Detail | Matriks hirarkis dengan baris Kelompok yang bisa dilipat + Subtotal |
| R6 Paylater | Pemilih akun → kartu 6 angka (+ sisa & limit) → line Pemakaian vs Pembayaran → line Bunga → tabel per bulan → donut komposisi → tabel kategori dipakai |
| R7 Kesehatan | Daftar metrik dengan ikon status; "Belum dipetakan" → daftar + tombol "Pilih Kelompok" |

### 5.7 Layar pendukung
- **S15 Akun**: total aset/kewajiban/kekayaan bersih; grup akun **Kas & Bank · Tabungan & Investasi · Paylater & Kartu Kredit · Hutang** (grup Hutang menampilkan sisa hutang negatif + "cicilan berikut 10 Des · Rp 500 rb"; tombol "＋ Pinjaman baru"); tiap baris saldo; ketuk → detail (saldo, grafik, transaksi, "Sesuaikan saldo", pengaturan paylater).
- **S16 Kategori & Kelompok**: tab Pengeluaran/Pemasukan/Kelompok; pohon dengan drag urut; tiap baris menunjukkan Kelompok (chip berwarna); edit: nama, ikon, warna, Kelompok, label laporan; "Gabung ke…"; tab Aturan pemetaan.
- **S17 Import wizard** (7 langkah, progress bar atas): Unggah → Pratinjau → Akun (tabel nama · tipe [dropdown] · saldo saat ini) → Kategori & Kelompok (daftar terpetakan + "perlu dicek", mis. nama kembar "Buku") → Bunga (481 ditautkan) → Konfirmasi (ringkasan angka) → Selesai (tombol "Lihat laporan" & "Batalkan import").
- **S18 Export**: rentang tanggal (preset: Semua · Tahun ini · Siklus ini · Kustom), akun, format (.xlsx/.csv), tombol Unduh; catatan "Format sama dengan sheet Data di Tracker Excel — tempel ke sel A1".
- **S19 Kesehatan data** = R7.
- **S20 Pengaturan**: Rumah tangga (nama, siklus dengan pratinjau, zona waktu), Perhitungan (info "Mode hitung: Seperti Excel" tanpa pilihan, label laporan), Tampilan (tema, privasi), Notifikasi, Anggota, Data, Tentang.

---

## 6. Alur pengguna utama

**F1 — Catat jajan berulang (target ≤ 3 ketukan, ≤ 5 detik)**
```mermaid
sequenceDiagram
  actor U as Pengguna
  participant S as Quick Add
  U->>S: Ketuk ＋
  S-->>U: Keypad aktif, akun default, waktu sekarang
  U->>S: Ketik "jaj" di catatan (atau ketuk chip recents)
  S-->>U: Saran "Jajan alfa · Hiburan › Jajan makanan · Rp 50.000"
  U->>S: Ketuk chip Rp 50.000 pada saran
  S-->>U: Semua terisi + sisa budget
  U->>S: Simpan
  S-->>U: Toast "Tersimpan · Batalkan"
```

**F2 — Belanja pakai paylater:** ＋ → nominal 300.000 → saran "Bpjs bapak" (akun Shopee paylater) → baris Bunga muncul (saran 9,5% → Rp 28.500) → ketuk field Bunga, ketik `30000` di keypad → Simpan → 2 baris tersimpan (Bapak › BPJS + Bunga), di daftar tampil menempel.

**F8 — Pinjaman baru:** ＋ → Pemasukan → akun [Gopay pinjam] (tipe Hutang) → nominal 5.000.000 → Diteruskan ke Jody → ketuk Cicilan, ketik 500.000 → 12× bulanan mulai 10 Jan → Simpan → saldo Jody +5 jt, akun Gopay pinjam −6 jt (sisa), 12 jadwal muncul di Hutang & "Kewajiban tetap" Budget.

**F3 — Awal siklus (tgl 25):** notifikasi ringkasan siklus lalu → Budget → ✏️ Atur → "Isi dari rata-rata 3 bulan" → sesuaikan beberapa → Simpan (setiap bulan).

**F4 — Bayar tagihan paylater:** Beranda kartu Tagihan → Shopee paylater → Bayar → Transfer dari Jody → Shopee paylater Rp 8.812.500 → Simpan → sisa 0, status Lunas siklus ini.

**F5 — Bayar KPR:** Hutang → KPR BCA → Bayar Rp 5.000.000 → Quick Add (Pengeluaran Hutang › KPR, catatan "KPR BCA", akun default) → Simpan → cicilan ke-38 Lunas.

**F6 — Pindah dari Money Manager:** Onboarding → "Pindahkan data" → unggah Tracker_Pengeluaran.xlsx → wizard → selesai → Laporan R2 menampilkan angka sama dengan Excel.

**F7 — Export ke Excel:** Menu → Import/Export → Export → Semua → .xlsx → buka Tracker → sheet Data → Ctrl+A Delete → tempel di A1.

---

## 7. Microcopy & nada

| Situasi | Teks |
|---|---|
| Tombol utama | "Simpan", "Simpan & lagi", "Bayar", "Atur budget" |
| Toast simpan | "Tersimpan · Batalkan" |
| Budget aman | "Aman · sisa Rp 2,1 jt" |
| Budget waspada | "Waspada · sisa Rp 280 rb untuk 6 hari" |
| Budget lewat | "Lewat Rp 230 rb — tidak apa, sesuaikan budget bulan depan?" |
| Jatuh tempo | "Bayar sebelum Jum, 5 Des" / "Terlambat 2 hari" |
| Offline | "Kamu sedang offline. Transaksi tetap tersimpan dan akan dikirim otomatis." |
| Kosong (transaksi) | "Belum ada transaksi di siklus ini. Ketuk ＋ untuk mencatat." |
| Validasi | "Isi nominal dulu ya", "Pilih kategori" |
| Hapus | "Dipindahkan ke Sampah · Batalkan" |
| Mode paylater ⓘ | "Seperti Excel: belanja paylater **dan** pembayaran tagihannya sama-sama dihitung sebagai pengeluaran. Pilih Akrual agar tidak terhitung dua kali." |

Gunakan "kamu" (akrab, netral), kalimat pendek, tanpa jargon akuntansi kecuali yang sudah dipakai pengguna (Kelompok, Kategori, Siklus, Paylater, Bunga).

---

## 8. Aksesibilitas

- Kontras teks ≥ 4.5:1 (token di §3 sudah memenuhi pada `--surface`); teks `--text-3` hanya untuk ≥ 13 px tebal.
- Target sentuh ≥ 44×44 px; jarak antar target ≥ 8 px.
- Semua ikon-tombol punya `aria-label`; nominal dibacakan lengkap ("minus 45.000 rupiah, Jajan alfa, Hiburan, 08.14").
- Status budget/hutang selalu berupa **teks + warna + ikon**.
- Bottom sheet & dialog: fokus terkunci, `aria-modal`, Esc menutup, fokus kembali ke pemicu.
- Grafik punya tabel padanan & `aria-describedby` ringkasan ("Oktober tertinggi 73,1 juta").
- Mendukung zoom teks 200% tanpa terpotong (keypad tetap 4 kolom; layout lain reflow).
- `prefers-reduced-motion` mematikan animasi sheet & bar; `prefers-color-scheme` untuk tema sistem.

---

## 9. Checklist QA UI (Definition of Done M8)

- [ ] Semua layar S03–S20 sesuai spesifikasi pada 360, 390, 768, 1280 px.
- [ ] Tema terang & gelap tanpa teks tak terbaca.
- [ ] Jalur F1 ≤ 3 ketukan (e2e).
- [ ] Semua state: loading (skeleton), kosong, error (dengan "Coba lagi"), offline.
- [ ] axe-core: 0 pelanggaran *serious/critical*.
- [ ] Angka di seluruh UI memakai `MoneyText` (tidak ada format manual).
- [ ] Mode privasi menyembunyikan semua nominal di Beranda, Akun, Hutang.
- [ ] Lighthouse PWA & Accessibility ≥ 90.
