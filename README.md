# Capung

Aplikasi pencatatan keuangan rumah tangga (PWA, mobile-first) pengganti alur *Money Manager → export → Tracker Excel*. Menghasilkan data berformat sheet **Data** (format export Money Manager), menampilkan semua laporan Tracker Excel, budget per kategori, dan pencatatan hutang.

## Isi repositori (tahap desain)

| Path | Isi |
|---|---|
| [docs/PRD.md](docs/PRD.md) | Product Requirements: tujuan, fitur (FR), aturan perhitungan (BR), kontrak format export, arsitektur, milestone, strategi test |
| [docs/DATABASE.md](docs/DATABASE.md) | Desain data: ERD, kamus tabel, view/fungsi, kontrak report engine, RLS |
| [db/schema.sql](db/schema.sql) | DDL PostgreSQL/Supabase siap jalan (sudah diuji) |
| [docs/UI-UX.md](docs/UI-UX.md) | Prinsip, navigasi, design tokens, komponen, spesifikasi layar, alur, microcopy, aksesibilitas |
| [design/prototype.html](design/prototype.html) | Prototipe klik (buka di browser) |
| [docs/seed/taxonomy-seed.json](docs/seed/taxonomy-seed.json) | 19 Kelompok, 96 Kategori, pemetaan 91 kombinasi kategori Money Manager → Kelompok |
| [docs/seed/golden-values.json](docs/seed/golden-values.json) | Angka hasil rumus Excel 2026 untuk golden test |
| `fixtures/private/` | Data asli (gitignored) |
| [CLAUDE.md](CLAUDE.md) | Instruksi untuk AI coding agent |

## Mulai implementasi dengan AI agent

Buka folder ini di Claude Code lalu minta:

> Baca CLAUDE.md dan docs/PRD.md, lalu kerjakan Milestone M0 sampai DoD-nya lulus.

Lanjutkan per milestone (M1, M2, …) sesuai PRD §13.
