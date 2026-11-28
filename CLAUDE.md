# Capung — instruksi untuk AI coding agent

Aplikasi PWA pencatatan keuangan rumah tangga (Next.js + Supabase). Bahasa UI & dokumen: **Bahasa Indonesia**.

## Sebelum menulis kode
1. Baca berurutan: `docs/PRD.md` → `docs/DATABASE.md` + `db/schema.sql` → `docs/UI-UX.md` (+ buka `design/prototype.html`).
2. Kerjakan milestone di PRD §13 **berurutan** (M0 → M9). Jangan mulai milestone berikut sebelum DoD milestone sekarang lulus.
3. Catat setiap keputusan yang menyimpang/menambah dari PRD di `docs/DECISIONS.md` (tanggal, keputusan, alasan).

## Kontrak yang tidak boleh dilanggar
- **Format export sheet "Data"** (PRD §9): 11 kolom persis `Date, Account, Category, Subcategory, Note, IDR, Income/Expense, Description, Amount, Currency, Account`; satu transfer = satu baris `Transfer-Out`; tanggal = serial Excel waktu lokal (tulis angka, bukan objek `Date`).
- **Angka laporan = Excel**: semua golden test (`docs/seed/golden-values.json`, PRD §14) wajib lulus di mode `excel_compat`.
- Semua perhitungan laporan/budget/hutang ada di `src/lib/reporting`, `src/lib/budget`, `src/lib/debt` sebagai fungsi murni. Komponen UI tidak menghitung.
- Uang = integer rupiah (`bigint`/`number` bulat). Format tampilan hanya lewat komponen/fungsi `MoneyText`/`lib/money.ts`.
- Periode = **bulan siklus** (default mulai tgl 25, zona `Asia/Jakarta`) — pakai `lib/period.ts`, jangan hitung manual.

## Data pribadi
- `fixtures/private/` berisi data keuangan asli pengguna (sudah di `.gitignore`). Pakai hanya untuk test lokal. **Jangan** di-commit, di-upload, ditempel ke issue/PR/log, atau dikirim ke layanan luar.
- Test yang memakai fixture harus `skip` otomatis bila file tidak ada (CI publik).

## Perintah (setelah M0)
```
pnpm dev            # Next.js
supabase start      # Postgres/Auth lokal
supabase db reset   # jalankan migrasi + seed
pnpm test           # Vitest (unit + golden + io)
pnpm test:golden    # golden test laporan saja
pnpm e2e            # Playwright (viewport 390x844)
pnpm lint && pnpm typecheck
```

## Konvensi
- TypeScript strict, tanpa `any`. Validasi input dengan Zod (skema dipakai bersama form & server action).
- Nama file/kode dalam bahasa Inggris; teks UI di `src/messages/id.json`.
- Migrasi DB baru = file baru di `supabase/migrations/`; perbarui `db/schema.sql` agar tetap mencerminkan skema terkini.
- Setiap fitur P0 punya test; bug yang ditemukan → tambahkan test regresi dulu.
