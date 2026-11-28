# DATABASE — Desain Struktur Data Capung

DDL lengkap & siap jalan: [`db/schema.sql`](../db/schema.sql) (PostgreSQL 15+/Supabase). Dokumen ini menjelaskan *kenapa* dan *bagaimana memakainya*. Requirement yang dirujuk (FR/BR) ada di [PRD.md](PRD.md).

> **Status validasi:** `db/schema.sql` sudah dijalankan pada PostgreSQL (PGlite) dengan stub skema `auth` ala Supabase. Diverifikasi: semua DDL terpasang; `cycle_period`/`cycle_range` sesuai BR-03; constraint menolak transfer ke akun sama, kategori salah jenis, nominal 0, kategori level 3, budget kategori pemasukan, nama akun duplikat; RLS: non-anggota melihat 0 baris & tidak bisa insert, anggota yang bergabung lewat undangan melihat semua data rumah tangga; `v_export_data` menghasilkan serial tanggal Excel waktu lokal; `create_loan` (pinjam Rp 5 jt, cicilan 500 rb × 12) → rekening +5 jt, akun Hutang saldo 0, sisa hutang 6 jt, 12 jadwal dengan Σ pokok 5 jt & Σ bunga 1 jt; bayar 1 cicilan (pokok 416.667 + Bunga 83.333) → sisa 5,5 jt; export 4 baris sesuai PRD §9.2; menolak akun non-Hutang, jadwal < pokok, dan tujuan bukan akun aset.

---

## 1. Prinsip desain

| # | Prinsip | Implementasi |
|---|---|---|
| D1 | **Multi-tenant per rumah tangga** | Semua tabel bisnis punya `household_id`; FK komposit `(household_id, id)` mencegah relasi lintas rumah tangga |
| D2 | **Uang = bilangan bulat rupiah** | `bigint`, selalu > 0; arah ditentukan `type` (BR-01) |
| D3 | **Satu baris = satu baris export** | Transfer disimpan 1 baris (asal → tujuan) = 1 baris `Transfer-Out`; bunga paylater = baris tersendiri yang ditautkan (`linked_txn_id`) |
| D4 | **Nama = kontrak export** | Nama akun & kategori unik (case-insensitive) dan dipakai apa adanya (termasuk emoji) di kolom Account/Category/Subcategory |
| D5 | **Tidak menyimpan angka turunan** | Saldo, sisa hutang, status cicilan, realisasi budget dihitung (view / report engine) |
| D6 | **Soft delete transaksi** | `deleted_at` (Sampah 30 hari); semua view & laporan mengecualikannya |
| D7 | **Idempoten** | `client_uuid` (outbox offline) & `import_hash` (import ulang) unik per rumah tangga |
| D8 | **Keamanan di database** | RLS di semua tabel; insert rumah tangga/anggota hanya via fungsi `security definer` |

---

## 2. ERD

```mermaid
erDiagram
  households ||--o{ household_members : "punya"
  households ||--o{ household_invites : "undangan"
  households ||--o{ report_groups : "Kelompok"
  households ||--o{ accounts : ""
  households ||--o{ categories : ""
  households ||--o{ transactions : ""
  households ||--o{ debts : ""
  households ||--o{ budget_defaults : ""
  households ||--o{ budget_overrides : ""
  households ||--o{ import_batches : ""
  households ||--o{ recurring_rules : ""
  report_groups ||--o{ categories : "report_group_id"
  report_groups ||--o{ report_rules : ""
  categories ||--o{ categories : "parent_id (maks 2 level)"
  categories ||--o{ report_rules : "category_id"
  categories ||--o{ transactions : "category_id"
  categories ||--o{ budget_defaults : ""
  categories ||--o{ budget_overrides : ""
  accounts ||--o{ transactions : "account_id (asal)"
  accounts ||--o{ transactions : "to_account_id (tujuan transfer)"
  accounts ||--o| debts : "akun paylater / kontak"
  debts ||--o{ debt_installments : "jadwal"
  debts ||--o{ transactions : "debt_id (pembayaran)"
  transactions ||--o| transactions : "linked_txn_id (bunga)"
  import_batches ||--o{ transactions : ""
  recurring_rules ||--o{ transactions : ""
  household_members }o--|| accounts : "default_account_id"
```

---

## 3. Enum

| Enum | Nilai | Catatan |
|---|---|---|
| `member_role` | `owner`, `member` | FR-ONB-07 |
| `account_type` | `cash`, `bank`, `ewallet`, `personal`, `savings`, `investment`, `paylater`, `credit_card`, `loan`, `contact` | Kolom turunan `is_liability` (paylater/credit_card/loan) & `is_contact`. `loan` tampil sebagai **"Hutang"** di UI |
| `category_kind` | `expense`, `income` | Harus sama dengan `transactions.type` (trigger) |
| `txn_type` | `expense`, `income`, `transfer` | Export: `Expense`/`Income`/`Transfer-Out` |
| `txn_source` | `app`, `import`, `recurring`, `adjustment`, `interest` | Asal baris |
| `liability_mode` | `excel_compat`, `accrual`, `cash` | BR-06 |
| `debt_kind` | `credit_line`, `installment`, `personal` | FR-DEBT |
| `debt_direction` | `payable`, `receivable` | Hutang / piutang |
| `debt_status` | `active`, `paid_off`, `archived` | |
| `payment_style` | `transfer`, `expense` | Cara pembayaran hutang dicatat & diekspor |
| `recur_freq` | `daily`, `weekly`, `monthly`, `yearly` | |
| `import_status` | `previewed`, `completed`, `rolled_back`, `failed` | |

---

## 4. Kamus tabel

### 4.1 `households` — rumah tangga & pengaturan perhitungan
| Kolom | Tipe | Keterangan |
|---|---|---|
| `cycle_start_day` | smallint 1–28 (default 25) | BR-03 |
| `timezone` | text (default `Asia/Jakarta`) | BR-02 |
| `liability_counting_mode` | liability_mode (default `excel_compat`) | BR-06 |
| `liability_transfer_label` | text (default `Fintech`; import Tracker → `Fintech Jody`) | Label laporan transfer ke akun kewajiban |
| `contact_transfer_label` | text (`Utang Personal`) | Label transfer ke kontak |
| `unmapped_label` | text (`Belum dipetakan`) | |
| `debt_report_group_id` / `unmapped_report_group_id` | uuid → report_groups | HUTANG / LAINNYA (dibuat `create_household`) |
| `daily_reminder_time` | time (21:00) | FR-NOTIF-01 |

### 4.2 `household_members`, `household_invites`
- PK `(household_id, user_id)`; `display_name` dipakai di atribusi "dicatat Rika"; `default_account_id` = akun default Quick Add; preferensi notifikasi per anggota.
- Undangan: `code` 6–16 karakter acak (gunakan alfabet tanpa huruf ambigu), kedaluwarsa 7 hari, sekali pakai; diterima via `accept_invite(code, display_name)`.

### 4.3 `report_groups` — Kelompok laporan
`name` unik (case-insensitive), `sort_order` = urutan baris di semua laporan (urutan Excel: HUTANG, RUMAH, BAPAK, TRANSPORT, ANAK-ANAK, BILLS & UTILITIES, KENDARAAN, PERAWATAN DIRI, HIBURAN, SHOPPING, SOSIAL, MERTUA, INVESTASI, LEBARAN, TRAVEL, Loan, Personal Loan, Pemakaian Paylater, LAINNYA). `is_system` untuk HUTANG, Pemakaian Paylater, LAINNYA (tidak bisa dihapus).

### 4.4 `accounts`
| Kolom | Keterangan |
|---|---|
| `name` | Unik per rumah tangga (case-insensitive); persis yang diekspor |
| `type` | Lihat PRD §7.2; `contact` = pihak luar (Ongky, dsb.); `loan` = akun **Hutang** (Gopay pinjam, KPR BCA) — saldo transaksinya 0 setelah pencairan, yang ditampilkan adalah −sisa hutang dari `v_debt_status` (BR-10) |
| `initial_balance` | Boleh negatif (mis. hutang awal paylater). Saat import: `saldo_saat_ini − arus_bersih_import` |
| `default_interest_pct` | Saran bunga per transaksi (BR-13), mis. 9,5 |
| `credit_limit`, `statement_day`, `due_day` | Akun kewajiban |
| `report_label` | Override label BR-05 langkah 1 (mis. Jenius flexi cash → "Fintech Jody") |
| `include_in_totals`, `archived_at`, `sort_order`, `owner_user_id` | |

### 4.5 `categories`
| Kolom | Keterangan |
|---|---|
| `kind` | expense / income |
| `parent_id` | null = level 1 (Category MM); terisi = level 2 (Subcategory MM). Trigger: maks 2 level, jenis sama |
| `name` | Unik per (kind, parent); emoji dipertahankan (`💰 Salary`) |
| `report_group_id` | Kelompok; null pada subkategori = warisi induk |
| `report_label` | Label "Kategori" di laporan; null = `name` |
| `system_key` | `interest` (Bunga), `adjustment` (expense & income), `loan_received` (Pinjaman); unik per kind |

### 4.6 `report_rules` — pemetaan manual (BR-05 langkah 3–4)
Cocok **persis** pada `category_id` transaksi (aturan pada induk tidak berlaku untuk anaknya) dan opsional `note_equals` (trim + lower). Contoh dari import fixture:

| category | note_equals | report_label | Kelompok |
|---|---|---|---|
| Hiburan (level 1) | — | Jajan makanan | HIBURAN |
| Transport (level 1) | — | Transport | TRAVEL |
| Hutang › KPR | KPR BCA | KPR BCA | HUTANG |
| Hutang › KPR | KPR sampurna | KPR sampurna | HUTANG |

### 4.7 `transactions`
| Kolom | Export | Keterangan |
|---|---|---|
| `type` | G | expense / income / transfer |
| `occurred_at` | A | timestamptz; diekspor sebagai serial Excel waktu lokal |
| `account_id` | B | akun asal |
| `to_account_id` | C (transfer) | wajib & ≠ `account_id` untuk transfer; null selain transfer |
| `category_id` | C/D | wajib untuk expense/income; null untuk transfer |
| `amount` | F | bigint > 0 |
| `currency`, `amount_original`, `amount_account_ccy` | J, I, K | null = sama dengan `amount` |
| `note`, `description` | E, H | |
| `debt_id` | — | menautkan pembayaran/pencairan hutang |
| `linked_txn_id` + `linked_role` | — | `interest`: baris Bunga → transaksi utama (paylater atau pembayaran cicilan); `disbursement`: transfer pencairan pinjaman → pemasukan Pinjaman (BR-17). Cascade delete |
| `source`, `import_batch_id`, `import_hash`, `client_uuid` | — | asal & idempotensi |
| `is_excluded` | — | pengecualian manual dari laporan |
| `created_by`, `updated_by`, `created_at`, `updated_at`, `deleted_at` | — | atribusi & soft delete |

Constraint `chk_txn_shape` memastikan bentuk baris sesuai tipe; trigger `check_txn_category` memastikan jenis kategori = tipe.

### 4.8 `debts` & `debt_installments`
- `credit_line` & `personal` wajib `account_id` (akun paylater/kontak). `installment` sebaiknya tertaut akun bertipe Hutang (`loan`); boleh tanpa akun untuk hutang lama hasil import.
- **Pinjaman baru** (PRD FR-TX-23/BR-17) dibuat lewat RPC `create_loan(...)` yang dalam satu transaksi DB membuat income Pinjaman, transfer pencairan, baris `debts`, dan `debt_installments` (pokok dibagi proporsional, sisa pembulatan di cicilan terakhir, `interest_due` = nominal − pokok).
- Pembayaran cicilan = `expense` pokok (kategori `payment_category_id`, catatan `payment_note`) + `expense` Bunga tertaut; keduanya ber-`debt_id` dan sama-sama mengurangi sisa.
- `payment_style='expense'` wajib `payment_category_id` (mis. Hutang › KPR) — dipakai tombol **Bayar** untuk membuat `expense` dengan catatan `payment_note` (mis. "KPR BCA") sehingga export sama dengan data lama.
- `opening_outstanding` = sisa hutang saat mulai dicatat; `start_date` = sejak kapan pembayaran tertaut dihitung (import: set ke tanggal transaksi tertaut pertama).
- `debt_installments` = jadwal (installment) atau tagihan manual (credit_line). **Status tidak disimpan** — dihitung FIFO (BR-11).

### 4.9 `budget_defaults` & `budget_overrides`
- Default berlaku tiap siklus; override untuk satu `period` (tanggal 1 bulan label siklus, mis. `2026-01-01` = Januari 2026 = 25 Des 2025–24 Jan 2026). `amount = 0` di override = tanpa budget bulan itu.
- Hanya kategori pengeluaran (trigger). Bisa pada kategori level 1 atau 2.
- Rollover: `rollover_enabled`, `rollover_overspend`, `rollover_since` (BR-12).

### 4.10 Lainnya
- `import_batches`: ringkasan import (`summary` JSON: hitungan per tipe, akun/kategori baru, bunga tertaut, baris dilewati) & rollback.
- `recurring_rules`: template transaksi berulang + `next_run_on`; dieksekusi job harian (P1).
- `push_subscriptions`, `notification_log` (dedup per `user, kind, ref_key`).

---

## 5. View & fungsi

| Objek | Jenis | Kegunaan |
|---|---|---|
| `is_member(hh)`, `is_owner(hh)` | fungsi `security definer` | Dipakai semua policy RLS |
| `cycle_period(ts, start_day, tz)` | fungsi | BR-03: label bulan siklus (tanggal 1) |
| `cycle_range(period, start_day)` | fungsi | BR-03: rentang tanggal lokal suatu label |
| `create_household(name, display_name, start_day, tz)` | RPC `security definer` | Buat rumah tangga + owner + Kelompok sistem (HUTANG, Pemakaian Paylater, LAINNYA) + kategori sistem (Bunga, Adjustment×2, Pinjaman) |
| `accept_invite(code, display_name)` | RPC `security definer` | Gabung rumah tangga |
| `create_loan(household, loan_account, to_account, amount, occurred_at, schedule_json, payment_category, note?, client_uuid?)` | RPC `security invoker` | BR-17: pinjaman baru + pencairan + jadwal; mengembalikan `debt_id` |
| `rollback_import(batch)` | RPC `security invoker` | Hapus transaksi satu batch import |
| `v_account_balances` | view (`security_invoker`) | BR-10 saldo per akun |
| `v_debt_status` | view | BR-11 sisa hutang, total & YTD dibayar (cicilan: expense tertaut + transfer **ke** akun hutang; pencairan tidak dihitung) |
| `v_export_data` | view | Baris export §9 PRD (urutkan `occurred_at desc, created_at desc`); kolom `AccountAmount` ditulis dengan header `Account` |
| `v_note_suggestions` | view | Bahan saran catatan 180 hari (tanpa baris bunga) |

---

## 6. Kontrak report engine (TypeScript)

Engine bekerja di atas **LedgerRow** yang sudah di-*join* (setara kolom sheet Proses). Server memuat transaksi tahun terpilih + master data, lalu memanggil fungsi murni.

```ts
// src/lib/reporting/types.ts
export type Status = 'counted' | 'internal' | 'not_expense' | 'adjustment' | 'deferred' | 'excluded';

export interface LedgerRow {
  id: string;
  type: 'expense' | 'income' | 'transfer';
  occurredAt: string;            // ISO
  localDate: string;             // 'YYYY-MM-DD' di zona rumah tangga
  period: string;                // 'YYYY-MM' label bulan siklus (BR-03)
  amount: number;                // rupiah
  account: { id: string; name: string; type: AccountType; isLiability: boolean; isContact: boolean; reportLabel?: string };
  toAccount?: { id: string; name: string; type: AccountType; isLiability: boolean; isContact: boolean; reportLabel?: string };
  category?: { id: string; name: string; parent?: { id: string; name: string; reportGroupId?: string; reportLabel?: string };
               reportGroupId?: string; reportLabel?: string; systemKey?: 'interest' | 'adjustment' | 'loan_received' };
  debt?: { id: string; reportLabel?: string; reportGroupId?: string };
  note?: string;
  createdBy?: string;
  isExcluded: boolean;
  linkedRole?: 'interest' | 'disbursement';
}

export interface Classified extends LedgerRow {
  status: Status;
  kategori?: string;             // label laporan
  kelompokId?: string;           // report_groups.id
}
```

```ts
// src/lib/reporting/classify.ts — BR-04 & BR-06
export function classify(r: LedgerRow, s: Settings): Status {
  if (r.isExcluded) return 'excluded';
  if (r.type === 'income') return 'not_expense';
  if (r.type === 'expense') {
    if (r.category?.systemKey === 'adjustment') return 'adjustment';
    if (s.mode === 'cash' && r.account.isLiability) return 'deferred';
    return 'counted';
  }
  // transfer
  const to = r.toAccount!;
  if (!to.isLiability && !to.isContact) return 'internal';       // ke aset sendiri (termasuk pinjaman masuk dari kontak)
  if (to.isLiability) return s.mode === 'accrual' ? 'internal' : 'counted';
  return 'counted';                                              // ke kontak
}

// src/lib/reporting/resolve.ts — BR-05 (hanya untuk status 'counted')
export function resolve(r: LedgerRow, s: Settings, rules: RuleIndex): { kategori: string; kelompokId: string } {
  if (r.type === 'transfer') {
    const to = r.toAccount!;
    if (to.isLiability) return { kategori: to.reportLabel ?? s.liabilityTransferLabel, kelompokId: s.debtGroupId };
    return { kategori: r.debt?.reportLabel ?? s.contactTransferLabel, kelompokId: r.debt?.reportGroupId ?? s.debtGroupId };
  }
  const c = r.category!;
  const byNote = r.note ? rules.get(c.id, norm(r.note)) : undefined;   // norm = trim().toLowerCase()
  if (byNote) return byNote;
  const generic = rules.get(c.id, null);
  if (generic) return generic;
  if (r.debt?.reportLabel) return { kategori: r.debt.reportLabel, kelompokId: r.debt.reportGroupId ?? s.debtGroupId };
  const kelompokId = c.reportGroupId ?? c.parent?.reportGroupId;
  if (!kelompokId) return { kategori: s.unmappedLabel, kelompokId: s.unmappedGroupId };
  return { kategori: c.reportLabel ?? c.name, kelompokId };
}
```

Agregasi standar (`aggregate.ts`): `sumBy(rows, keyFn)`, `matrix(rows, rowKey, period)`, `topNWithOther(entries, 8, label)`, `avgOverActiveMonths(totalsByMonth)` (BR-07), `pctChange(cur, prev)` (BR-08). Semua laporan R1–R15 = komposisi fungsi-fungsi ini.

---

## 7. Query kunci

**Muat data laporan satu tahun** (server, lalu `classify`/`resolve` di TS):
```sql
-- Rentang lokal tahun Y (S = cycle_start_day): awal label Januari s/d akhir label Desember
select t.*, a.name as account_name, a.type as account_type, a.is_liability, a.is_contact, a.report_label as account_report_label,
       ta.name as to_name, ta.type as to_type, ta.is_liability as to_is_liability, ta.is_contact as to_is_contact, ta.report_label as to_report_label,
       c.name as cat_name, c.parent_id, c.report_group_id, c.report_label as cat_report_label, c.system_key,
       pc.name as parent_name, pc.report_group_id as parent_group_id, pc.report_label as parent_report_label,
       d.report_label as debt_report_label, d.report_group_id as debt_group_id,
       public.cycle_period(t.occurred_at, h.cycle_start_day, h.timezone) as period
from transactions t
join households h on h.id = t.household_id
join accounts a on a.id = t.account_id
left join accounts ta on ta.id = t.to_account_id
left join categories c on c.id = t.category_id
left join categories pc on pc.id = c.parent_id
left join debts d on d.id = t.debt_id
where t.household_id = $1 and t.deleted_at is null
  and public.cycle_period(t.occurred_at, h.cycle_start_day, h.timezone) between make_date($2, 1, 1) and make_date($2, 12, 1);
```
> Untuk performa, filter pertama memakai rentang `occurred_at` dari `cycle_range` (index `idx_txn_hh_time`), baru kemudian `cycle_period`.

**Realisasi budget satu kategori (subtree) siklus berjalan** — dihitung di TS dari baris `counted` yang `category.id` = c atau `category.parent.id` = c.

**Saran catatan** (`lib/suggest.ts`): ambil `v_note_suggestions` untuk `type`, filter `note_key like lower($q) || '%'` lalu fuzzy (`similarity(note, $q) > 0.3` via pg_trgm), skor = `uses × 0.5^(hari_sejak_terakhir / 30)`; maks 5.

**Export**:
```sql
select "Date","Account","Category","Subcategory","Note","IDR","Income/Expense","Description","Amount","Currency","AccountAmount"
from v_export_data where household_id = $1 and occurred_at >= $2 and occurred_at < $3
order by occurred_at desc, created_at desc;
```

---

## 8. Pemetaan import Money Manager → tabel

| Kolom file | Tujuan |
|---|---|
| `Date` | `transactions.occurred_at` (serial Excel / teks `dd/mm/yyyy HH:mm:ss`, waktu lokal rumah tangga) |
| `Account` (pertama) | `accounts.name` → `account_id` (akun dibuat di wizard bila belum ada) |
| `Category` | Expense/Income: `categories` level 1; Transfer-Out: akun tujuan → `to_account_id` |
| `Subcategory` | `categories` level 2 di bawah Category |
| `Note` | `note` |
| `IDR` | `amount` (dibulatkan ke rupiah) |
| `Income/Expense` | `type` (`Expense`→expense, `Income`→income, `Transfer-Out`→transfer) |
| `Description` | `description` |
| `Amount`, `Currency`, `Account` (terakhir) | `amount_original`, `currency`, `amount_account_ccy` (null bila sama dengan IDR) |
| — | `source='import'`, `import_batch_id`, `import_hash` (BR-16), `created_by` = pengimpor |

Langkah turunan: kategori `Bunga` → kategori sistem `interest`; penautan bunga (≤ 5 menit, akun & catatan sama) → `linked_txn_id`; Kelompok & `report_rules` dari sheet Kategori atau `docs/seed/taxonomy-seed.json` (kunci `mmExpenseAndTransferMapping` berisi 91 kombinasi beserta Kelompok hasil algoritma Excel); pengaturan dari sheet Pengaturan (siklus 25, label "Fintech Jody", "Utang Personal"; akun di daftar "Transfer-Out → Fintech" diberi tipe `paylater`).

---

## 9. Keamanan & RLS

| Tabel | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| households | anggota | hanya `create_household()` | owner | owner |
| household_members | anggota | hanya `create_household()`/`accept_invite()` | diri sendiri / owner | diri sendiri (keluar) / owner |
| household_invites | anggota | anggota (created_by = saya) | — | anggota |
| semua tabel bisnis | anggota | anggota | anggota | anggota |
| push_subscriptions | milik sendiri | milik sendiri | milik sendiri | milik sendiri |
| notification_log | milik sendiri | service role | — | — |

- Klien hanya memakai **anon key + JWT pengguna**; service role key hanya di server untuk job notifikasi & transaksi berulang.
- Test RLS wajib di M1 (pola seperti smoke test: pengguna luar 0 baris & insert ditolak).

---

## 10. Sinkron & offline

- **Realtime**: tabel transaksi, akun, kategori, Kelompok, budget, hutang ada di publikasi `supabase_realtime`; klien subscribe filter `household_id=eq.{id}` lalu invalidasi cache TanStack Query.
- **Outbox offline** (Dexie): `{ client_uuid, payload, created_at, attempts }`. Saat online, kirim berurutan via Server Action `createTransaction(payload)` yang melakukan `insert … on conflict (household_id, client_uuid) do nothing` → aman diulang.
- **Konflik edit**: *last-write-wins* per baris; UI memperingatkan bila `updated_at` di server lebih baru dari yang sedang diedit.

---

## 11. Pemeliharaan

- Job harian (pg_cron): hapus permanen transaksi `deleted_at < now() − 30 hari`; jalankan `recurring_rules` jatuh tempo; kirim notifikasi (dedup `notification_log`).
- Migrasi berikutnya: file baru di `supabase/migrations/` (jangan edit `0001_init.sql` setelah dipakai); perbarui `db/schema.sql` agar tetap mencerminkan skema terbaru.
- Generate tipe setelah migrasi: `supabase gen types typescript --local > src/lib/db/types.gen.ts`.
