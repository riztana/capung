# Setup & Instalasi Capung

Capung = PWA (Vite + React) + Supabase + APK Android (Capacitor). APK & web dibangun otomatis oleh GitHub Actions setiap push ke `main`.

## 1. Buat database Supabase (±5 menit, gratis)
1. Buka https://supabase.com → **New project**. Region: **Southeast Asia (Singapore)**. Simpan password database.
2. Menu **SQL Editor** → New query → tempel seluruh isi [`supabase/migrations/20261128000000_init.sql`](../supabase/migrations/20261128000000_init.sql) → **Run**. Lalu query baru berisi [`20261128000100_grants.sql`](../supabase/migrations/20261128000100_grants.sql) → **Run** (izin tabel untuk pengguna yang login; wajib di project Supabase baru). Keduanya harus "Success".
3. Menu **Authentication → Sign In / Providers → Email**: matikan **Confirm email** (opsional, supaya bisa langsung masuk tanpa klik email).
4. Menu **Project Settings → API**: catat **Project URL** dan **anon / publishable key**. (Anon key memang publik; data dilindungi Row Level Security.)

## 2. Hubungkan ke GitHub (repo `riztana/capung`)
1. **Token**: fine-grained token yang dipakai harus punya izin pada repo `capung`:
   - **Contents: Read and write** (untuk push kode)
   - **Workflows: Read and write** (untuk push file `.github/workflows/build.yml`)
   Ubah di GitHub → Settings → Developer settings → Fine-grained tokens → token → Edit.
2. Di repo → **Settings → Secrets and variables → Actions → Variables** → tambahkan:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon/publishable key
3. Kunci tanda tangan APK tetap (**sudah terpasang 28 Nov 2026**; backup ada di `../capung-keystore` — jangan sampai hilang). Bila perlu membuat ulang:
   `node scripts/make-keystore.mjs` → tambahkan **Secrets** `ANDROID_KEYSTORE_BASE64` dan `ANDROID_KEYSTORE_PASSWORD` dari folder `../capung-keystore`.
4. (Opsional) Versi web/PWA di GitHub Pages: Settings → Pages → Source: **GitHub Actions**, lalu Variables `ENABLE_PAGES=true`. (Pages untuk repo privat butuh GitHub Pro.)
5. Push ke `main` (atau Actions → "Build Capung" → Run workflow). Tunggu ±6 menit.

## 3. Pasang di HP Android
1. Di HP buka `https://github.com/riztana/capung/releases/latest` (login GitHub bila repo privat).
2. Unduh **Capung.apk** → buka → izinkan "Instal aplikasi tidak dikenal" untuk browser/File Manager → **Instal**.
3. Alternatif tanpa APK: buka versi web (Pages) di Chrome → menu ⋮ → **Tambahkan ke layar utama**.

## 4. Pemakaian pertama
1. **Daftar** (email + password) → **Buat rumah tangga baru** (siklus default tgl 25, kategori dari Tracker).
2. Menu ☰ → **Import / Export** → pilih `Tracker_Pengeluaran.xlsx` (atau export Money Manager) → cek tipe akun → **Import**. Import ulang file yang sama aman (tidak dobel).
3. Menu ☰ → **Akun** → tiap akun: isi **Sesuaikan saldo** dengan saldo sebenarnya (data Money Manager tidak membawa saldo awal).
4. Menu ☰ → **Pengaturan → Buat kode undangan** → pasangan: Daftar → **Gabung dengan kode undangan**.
5. **Budget → ✏️** → "Isi dari rata-rata 3 bulan" → Simpan.

## 5. Pengembangan lokal
```
npm install
npx supabase start          # butuh Docker; menjalankan migrasi otomatis
cp .env.example .env.local  # isi URL http://127.0.0.1:54321 + ANON_KEY dari output supabase start
npm run dev                 # http://localhost:5173
npm test                    # unit + golden (golden butuh fixtures/private/Tracker_Pengeluaran.xlsx)
RUN_INT=1 VITE_SUPABASE_URL=… VITE_SUPABASE_ANON_KEY=… npx vitest run tests/integration
```
