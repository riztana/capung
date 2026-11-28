# Capung — Catatan Pengeluaran

Aplikasi pencatatan keuangan rumah tangga (PWA + APK Android) pengganti alur *Money Manager → export → Tracker Excel*.

- **Catat cepat**: keypad kalkulator, saran dari catatan lama, 3 kategori teratas + Semua, bunga paylater otomatis, offline.
- **Budget per kategori & subkategori** dengan siklus gajian (default tgl 25) dan "aman dibelanjakan per hari".
- **Laporan** sama persis dengan Tracker Excel (Bulanan, Tren, Komposisi, Rekap, Detail, Paylater, Kesehatan Data) + Arus Kas, Bunga, Per Anggota, Top Catatan.
- **Hutang**: paylater, cicilan (pinjaman baru lewat Pemasukan → jadwal otomatis), hutang-piutang pribadi.
- **Import/Export** format sheet "Data" (Money Manager) — export bisa langsung ditempel ke Tracker Excel.
- Dipakai berdua (kode undangan), sinkron real-time lewat Supabase.

**Mulai:** baca [docs/SETUP.md](docs/SETUP.md) — buat Supabase, isi variabel GitHub, unduh APK dari Releases.

| Path | Isi |
|---|---|
| `src/` | Aplikasi (Vite + React + TypeScript) |
| `src/lib/` | Logika murni: uang/keypad, siklus, report engine, budget, import/export xlsx |
| `supabase/migrations/` | Skema database (RLS, `create_household`, `create_loan`) |
| `tests/` | Unit, golden (angka = Excel), integrasi Supabase lokal |
| `.github/workflows/build.yml` | Test → build web → APK Android → GitHub Releases |
| [docs/PRD.md](docs/PRD.md) · [docs/DATABASE.md](docs/DATABASE.md) · [docs/UI-UX.md](docs/UI-UX.md) · [docs/DECISIONS.md](docs/DECISIONS.md) | Dokumen produk & desain |
| [design/prototype.html](design/prototype.html) | Prototipe klik |
