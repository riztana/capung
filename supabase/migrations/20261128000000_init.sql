-- =====================================================================
-- Catatat — skema database (PostgreSQL 15+ / Supabase)
-- Sumber kebenaran DDL. Salin ke supabase/migrations/0001_init.sql.
-- Lihat docs/DATABASE.md untuk penjelasan setiap tabel & aturan.
-- Konvensi: uang = bigint rupiah (> 0, arah dari tipe), waktu = timestamptz,
-- semua tabel bisnis punya household_id + RLS berbasis keanggotaan.
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------
-- 1. ENUM
-- ---------------------------------------------------------------------
create type member_role     as enum ('owner', 'member');
create type account_type    as enum ('cash','bank','ewallet','personal','savings','investment',
                                     'paylater','credit_card','loan','contact');  -- 'loan' tampil sebagai "Hutang" di UI
create type category_kind   as enum ('expense', 'income');
create type txn_type        as enum ('expense', 'income', 'transfer');
create type txn_source      as enum ('app', 'import', 'recurring', 'adjustment', 'interest');
create type liability_mode  as enum ('excel_compat', 'accrual', 'cash');
create type debt_kind       as enum ('credit_line', 'installment', 'personal');
create type debt_direction  as enum ('payable', 'receivable');
create type debt_status     as enum ('active', 'paid_off', 'archived');
create type payment_style   as enum ('transfer', 'expense');
create type recur_freq      as enum ('daily', 'weekly', 'monthly', 'yearly');
create type import_status   as enum ('previewed', 'completed', 'rolled_back', 'failed');

-- ---------------------------------------------------------------------
-- 2. UTIL
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 3. RUMAH TANGGA & ANGGOTA
-- ---------------------------------------------------------------------
create table public.households (
  id                        uuid primary key default gen_random_uuid(),
  name                      text not null check (char_length(name) between 1 and 80),
  base_currency             char(3) not null default 'IDR',
  timezone                  text not null default 'Asia/Jakarta',
  cycle_start_day           smallint not null default 25 check (cycle_start_day between 1 and 28),
  liability_counting_mode   liability_mode not null default 'excel_compat',
  liability_transfer_label  text not null default 'Fintech',          -- BR-05 langkah 1 (import: "Fintech Jody")
  contact_transfer_label    text not null default 'Utang Personal',   -- BR-05 langkah 2
  unmapped_label            text not null default 'Belum dipetakan',  -- BR-05 langkah 7
  debt_report_group_id      uuid,                                     -- FK ditambah setelah report_groups
  unmapped_report_group_id  uuid,
  daily_reminder_time       time not null default '21:00',
  created_by                uuid references auth.users(id) on delete set null,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
create trigger trg_households_updated before update on public.households
  for each row execute function public.set_updated_at();

create table public.household_members (
  household_id        uuid not null references public.households(id) on delete cascade,
  user_id             uuid not null references auth.users(id) on delete cascade,
  role                member_role not null default 'member',
  display_name        text not null check (char_length(display_name) between 1 and 40),
  default_account_id  uuid,                                   -- FK komposit ditambah setelah accounts
  notify_daily        boolean not null default true,
  notify_budget       boolean not null default true,
  notify_debt         boolean not null default true,
  reminder_time       time,                                   -- null = ikut households.daily_reminder_time
  joined_at           timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index idx_members_user on public.household_members(user_id);

create table public.household_invites (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  code          text not null unique check (char_length(code) between 6 and 16),
  created_by    uuid not null references auth.users(id) on delete cascade,
  expires_at    timestamptz not null default now() + interval '7 days',
  used_by       uuid references auth.users(id) on delete set null,
  used_at       timestamptz,
  created_at    timestamptz not null default now()
);

-- Helper keanggotaan (dipakai RLS). SECURITY DEFINER agar tidak rekursif terhadap RLS household_members.
create or replace function public.is_member(p_household uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_members m
                 where m.household_id = p_household and m.user_id = auth.uid());
$$;

create or replace function public.is_owner(p_household uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_members m
                 where m.household_id = p_household and m.user_id = auth.uid() and m.role = 'owner');
$$;

-- ---------------------------------------------------------------------
-- 4. KELOMPOK LAPORAN, AKUN, KATEGORI
-- ---------------------------------------------------------------------
create table public.report_groups (               -- "Kelompok" (RUMAH, BAPAK, HUTANG, ...)
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 60),
  color         text,                              -- token warna, mis. 'cat-3'
  sort_order    integer not null default 0,
  is_system     boolean not null default false,    -- HUTANG, Pemakaian Paylater, LAINNYA
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (household_id, id)
);
create unique index uq_report_groups_name on public.report_groups(household_id, lower(name));
create trigger trg_report_groups_updated before update on public.report_groups
  for each row execute function public.set_updated_at();

alter table public.households
  add constraint fk_households_debt_group     foreign key (debt_report_group_id)     references public.report_groups(id) on delete set null,
  add constraint fk_households_unmapped_group foreign key (unmapped_report_group_id) references public.report_groups(id) on delete set null;

create table public.accounts (
  id                    uuid primary key default gen_random_uuid(),
  household_id          uuid not null references public.households(id) on delete cascade,
  name                  text not null check (char_length(name) between 1 and 60),  -- dipakai apa adanya di export
  type                  account_type not null,
  is_liability          boolean generated always as (type in ('paylater','credit_card','loan')) stored,
  is_contact            boolean generated always as (type = 'contact') stored,
  icon                  text,                       -- emoji
  color                 text,
  owner_user_id         uuid references auth.users(id) on delete set null,
  initial_balance       bigint not null default 0,  -- boleh negatif (hutang awal)
  include_in_totals     boolean not null default true,
  credit_limit          bigint check (credit_limit is null or credit_limit >= 0),
  default_interest_pct  numeric(6,3) not null default 0 check (default_interest_pct between 0 and 100), -- BR-13
  statement_day         smallint check (statement_day between 1 and 31),
  due_day               smallint check (due_day between 1 and 31),
  report_label          text,                       -- override label BR-05 langkah 1
  sort_order            integer not null default 0,
  archived_at           timestamptz,
  created_by            uuid references auth.users(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (household_id, id)
);
create unique index uq_accounts_name on public.accounts(household_id, lower(name));
create trigger trg_accounts_updated before update on public.accounts
  for each row execute function public.set_updated_at();

alter table public.household_members
  add constraint fk_members_default_account foreign key (household_id, default_account_id)
  references public.accounts(household_id, id);

create table public.categories (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  kind             category_kind not null,
  parent_id        uuid,                            -- null = level 1 (Category MM); terisi = level 2 (Subcategory MM)
  name             text not null check (char_length(name) between 1 and 60),  -- emoji dipertahankan
  icon             text,
  color            text,
  report_group_id  uuid,                            -- Kelompok; null = warisi induk
  report_label     text,                            -- label "Kategori" di laporan; null = name
  system_key       text check (system_key in ('interest','adjustment','loan_received')),
  sort_order       integer not null default 0,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, parent_id)       references public.categories(household_id, id),
  foreign key (household_id, report_group_id) references public.report_groups(household_id, id)
);
create unique index uq_categories_name on public.categories
  (household_id, kind, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create unique index uq_categories_system on public.categories(household_id, kind, system_key)
  where system_key is not null;
create index idx_categories_parent on public.categories(parent_id) where parent_id is not null;
create trigger trg_categories_updated before update on public.categories
  for each row execute function public.set_updated_at();

-- Maksimal 2 level, induk harus sejenis.
create or replace function public.check_category_tree() returns trigger
language plpgsql as $$
declare p record;
begin
  if new.parent_id is null then return new; end if;
  select kind, parent_id into p from public.categories where id = new.parent_id;
  if p.parent_id is not null then raise exception 'Kategori maksimal 2 level'; end if;
  if p.kind <> new.kind then raise exception 'Jenis subkategori harus sama dengan induknya'; end if;
  if new.system_key is not null then raise exception 'Kategori sistem harus level 1'; end if;
  return new;
end $$;
create trigger trg_categories_tree before insert or update of parent_id, kind on public.categories
  for each row execute function public.check_category_tree();

-- Pemetaan manual (setara "PEMETAAN MANUAL" sheet Kategori). BR-05 langkah 3–4.
create table public.report_rules (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  category_id      uuid not null,                   -- cocok persis dengan transactions.category_id
  note_equals      text,                            -- null = semua catatan; dibandingkan trim+lower
  report_label     text not null,
  report_group_id  uuid not null,
  created_at       timestamptz not null default now(),
  foreign key (household_id, category_id)     references public.categories(household_id, id) on delete cascade,
  foreign key (household_id, report_group_id) references public.report_groups(household_id, id) on delete cascade
);
create unique index uq_report_rules on public.report_rules
  (household_id, category_id, lower(trim(coalesce(note_equals, ''))));

-- ---------------------------------------------------------------------
-- 5. HUTANG
-- ---------------------------------------------------------------------
create table public.debts (
  id                    uuid primary key default gen_random_uuid(),
  household_id          uuid not null references public.households(id) on delete cascade,
  name                  text not null check (char_length(name) between 1 and 60),
  kind                  debt_kind not null,
  direction             debt_direction not null default 'payable',
  account_id            uuid,                       -- credit_line: akun paylater; personal: akun kontak
  lender_name           text,                       -- mis. 'Bank BCA'
  principal_amount      bigint check (principal_amount is null or principal_amount > 0),
  opening_outstanding   bigint not null default 0 check (opening_outstanding >= 0), -- sisa saat mulai dicatat (installment)
  interest_rate_pct     numeric(6,3) check (interest_rate_pct is null or interest_rate_pct >= 0),
  tenor_months          smallint check (tenor_months is null or tenor_months > 0),
  installment_amount    bigint check (installment_amount is null or installment_amount > 0),
  start_date            date not null default current_date,
  due_day               smallint check (due_day between 1 and 31),
  payment_style         payment_style not null default 'transfer',
  payment_category_id   uuid,                       -- wajib bila payment_style = 'expense' (mis. Hutang › KPR)
  payment_note          text,                       -- catatan default pembayaran (mis. 'KPR BCA')
  report_label          text,                       -- label laporan (BR-05 langkah 2 & 5)
  report_group_id       uuid,                       -- null = households.debt_report_group_id
  reminder_days_before  smallint[] not null default '{3,1,0}',
  status                debt_status not null default 'active',
  paid_off_at           timestamptz,
  notes                 text,
  created_by            uuid references auth.users(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, account_id)          references public.accounts(household_id, id),
  foreign key (household_id, payment_category_id) references public.categories(household_id, id),
  foreign key (household_id, report_group_id)     references public.report_groups(household_id, id),
  constraint chk_debt_account check (kind = 'installment' or account_id is not null),
  constraint chk_debt_payment check (payment_style <> 'expense' or payment_category_id is not null)
);
create trigger trg_debts_updated before update on public.debts
  for each row execute function public.set_updated_at();

-- Jadwal cicilan (installment) atau tagihan manual (credit_line). Status dihitung FIFO (BR-11), tidak disimpan.
create table public.debt_installments (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  debt_id        uuid not null,
  seq            integer not null check (seq > 0),
  due_date       date not null,
  amount_due     bigint not null check (amount_due > 0),
  principal_due  bigint check (principal_due is null or principal_due >= 0),
  interest_due   bigint check (interest_due is null or interest_due >= 0),
  note           text,
  created_at     timestamptz not null default now(),
  unique (debt_id, seq),
  foreign key (household_id, debt_id) references public.debts(household_id, id) on delete cascade
);
create index idx_installments_due on public.debt_installments(household_id, due_date);

-- ---------------------------------------------------------------------
-- 6. IMPORT, TRANSAKSI BERULANG, TRANSAKSI
-- ---------------------------------------------------------------------
create table public.import_batches (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households(id) on delete cascade,
  source              text not null check (source in ('money_manager_xlsx','tracker_xlsx','csv')),
  file_name           text not null,
  row_count           integer not null default 0,
  inserted_count      integer not null default 0,
  skipped_duplicates  integer not null default 0,
  status              import_status not null default 'previewed',
  summary             jsonb not null default '{}'::jsonb,   -- hitungan per tipe, akun/kategori baru, bunga tertaut, dll.
  created_by          uuid references auth.users(id) on delete set null,
  created_at          timestamptz not null default now(),
  rolled_back_at      timestamptz,
  unique (household_id, id)
);

create table public.recurring_rules (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  type           txn_type not null,
  account_id     uuid not null,
  to_account_id  uuid,
  category_id    uuid,
  amount         bigint not null check (amount > 0),
  note           text,
  debt_id        uuid,
  freq           recur_freq not null,
  interval_n     smallint not null default 1 check (interval_n between 1 and 365),
  day_of_month   smallint check (day_of_month between 1 and 31),   -- monthly/yearly; >akhir bulan → hari terakhir
  weekday        smallint check (weekday between 0 and 6),         -- weekly, 0 = Minggu
  start_date     date not null,
  end_date       date,
  next_run_on    date not null,
  auto_post      boolean not null default false,                   -- false = hanya ingatkan
  is_active      boolean not null default true,
  last_run_at    timestamptz,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, account_id)    references public.accounts(household_id, id),
  foreign key (household_id, to_account_id) references public.accounts(household_id, id),
  foreign key (household_id, category_id)   references public.categories(household_id, id),
  foreign key (household_id, debt_id)       references public.debts(household_id, id) on delete set null (debt_id)
);
create trigger trg_recurring_updated before update on public.recurring_rules
  for each row execute function public.set_updated_at();

create table public.transactions (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households(id) on delete cascade,
  type                txn_type not null,
  occurred_at         timestamptz not null,
  account_id          uuid not null,                -- akun sumber (export kolom B)
  to_account_id       uuid,                         -- transfer: akun/kontak tujuan (export kolom C)
  category_id         uuid,                         -- expense/income: kategori level 1 atau 2
  amount              bigint not null check (amount > 0),          -- rupiah (export F)
  currency            char(3) not null default 'IDR',              -- export J
  amount_original     numeric(18,2),                -- export I bila mata uang asing; null = amount
  amount_account_ccy  numeric(18,2),                -- export K bila beda; null = amount
  note                text check (note is null or char_length(note) <= 500),     -- export E
  description         text check (description is null or char_length(description) <= 2000), -- export H
  debt_id             uuid,                         -- pembayaran/pencairan hutang
  linked_txn_id       uuid,                         -- baris bunga → transaksi utama (BR-13)
  linked_role         text check (linked_role in ('interest', 'disbursement')),  -- bunga / transfer pencairan pinjaman
  recurring_rule_id   uuid,
  source              txn_source not null default 'app',
  import_batch_id     uuid,
  import_hash         text,                         -- BR-16
  client_uuid         uuid,                         -- idempotensi outbox offline
  is_excluded         boolean not null default false,   -- dikecualikan manual dari laporan
  created_by          uuid references auth.users(id) on delete set null,
  updated_by          uuid references auth.users(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz,                  -- soft delete (Sampah 30 hari)
  unique (household_id, id),
  foreign key (household_id, account_id)        references public.accounts(household_id, id),
  foreign key (household_id, to_account_id)     references public.accounts(household_id, id),
  foreign key (household_id, category_id)       references public.categories(household_id, id),
  foreign key (household_id, debt_id)           references public.debts(household_id, id) on delete set null (debt_id),
  foreign key (household_id, linked_txn_id)     references public.transactions(household_id, id) on delete cascade,
  foreign key (household_id, recurring_rule_id) references public.recurring_rules(household_id, id) on delete set null (recurring_rule_id),
  foreign key (household_id, import_batch_id)   references public.import_batches(household_id, id),
  constraint chk_txn_shape check (
    (type = 'transfer' and to_account_id is not null and category_id is null and to_account_id <> account_id)
    or (type in ('expense','income') and to_account_id is null and category_id is not null)
  ),
  constraint chk_txn_link check ((linked_txn_id is null) = (linked_role is null))
);
create index idx_txn_hh_time      on public.transactions(household_id, occurred_at desc) where deleted_at is null;
create index idx_txn_account      on public.transactions(household_id, account_id, occurred_at desc) where deleted_at is null;
create index idx_txn_to_account   on public.transactions(household_id, to_account_id) where to_account_id is not null and deleted_at is null;
create index idx_txn_category     on public.transactions(household_id, category_id, occurred_at desc) where deleted_at is null;
create index idx_txn_debt         on public.transactions(debt_id) where debt_id is not null;
create index idx_txn_linked       on public.transactions(linked_txn_id) where linked_txn_id is not null;
create index idx_txn_batch        on public.transactions(import_batch_id) where import_batch_id is not null;
create index idx_txn_deleted      on public.transactions(household_id, deleted_at) where deleted_at is not null;
create index idx_txn_note_trgm    on public.transactions using gin (note extensions.gin_trgm_ops);
create unique index uq_txn_client on public.transactions(household_id, client_uuid) where client_uuid is not null;
create unique index uq_txn_import on public.transactions(household_id, import_hash) where import_hash is not null;
create trigger trg_transactions_updated before update on public.transactions
  for each row execute function public.set_updated_at();

-- Jenis kategori harus sesuai tipe transaksi.
create or replace function public.check_txn_category() returns trigger
language plpgsql as $$
declare k category_kind;
begin
  if new.category_id is null then return new; end if;
  select kind into k from public.categories where id = new.category_id;
  if k::text <> new.type::text then
    raise exception 'Kategori % tidak cocok untuk transaksi %', k, new.type;
  end if;
  return new;
end $$;
create trigger trg_txn_category before insert or update of category_id, type on public.transactions
  for each row execute function public.check_txn_category();

-- ---------------------------------------------------------------------
-- 7. BUDGET
-- ---------------------------------------------------------------------
create table public.budget_defaults (          -- berlaku tiap siklus kecuali di-override
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households(id) on delete cascade,
  category_id        uuid not null,
  amount             bigint not null check (amount >= 0),
  rollover_enabled   boolean not null default false,
  rollover_overspend boolean not null default false,   -- true = kelebihan mengurangi budget berikutnya
  rollover_since     date,                              -- periode pertama rollover berlaku
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (household_id, category_id),
  foreign key (household_id, category_id) references public.categories(household_id, id) on delete cascade
);
create trigger trg_budget_defaults_updated before update on public.budget_defaults
  for each row execute function public.set_updated_at();

create table public.budget_overrides (         -- nominal khusus untuk satu bulan siklus
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  period        date not null check (extract(day from period) = 1),  -- label bulan siklus, mis. 2026-01-01
  category_id   uuid not null,
  amount        bigint not null check (amount >= 0),                -- 0 = tanpa budget bulan ini
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (household_id, period, category_id),
  foreign key (household_id, category_id) references public.categories(household_id, id) on delete cascade
);
create trigger trg_budget_overrides_updated before update on public.budget_overrides
  for each row execute function public.set_updated_at();

create or replace function public.check_budget_category() returns trigger
language plpgsql as $$
begin
  if (select kind from public.categories where id = new.category_id) <> 'expense' then
    raise exception 'Budget hanya untuk kategori pengeluaran';
  end if;
  return new;
end $$;
create trigger trg_budget_defaults_cat  before insert or update of category_id on public.budget_defaults
  for each row execute function public.check_budget_category();
create trigger trg_budget_overrides_cat before insert or update of category_id on public.budget_overrides
  for each row execute function public.check_budget_category();

-- ---------------------------------------------------------------------
-- 8. NOTIFIKASI
-- ---------------------------------------------------------------------
create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);

create table public.notification_log (       -- dedup: satu notifikasi per (user, kind, ref_key)
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  kind          text not null check (kind in ('daily','budget80','budget100','debt_due','cycle_summary')),
  ref_key       text not null,                -- mis. '2026-01:<category_id>' atau '<installment_id>:H-3'
  sent_at       timestamptz not null default now(),
  unique (user_id, kind, ref_key)
);

-- ---------------------------------------------------------------------
-- 9. FUNGSI DOMAIN
-- ---------------------------------------------------------------------
-- BR-03: label bulan siklus (tanggal 1 dari bulan label) untuk sebuah waktu.
create or replace function public.cycle_period(p_ts timestamptz, p_start_day int, p_tz text)
returns date language sql stable as $$
  select (date_trunc('month', (p_ts at time zone p_tz))
          + case when p_start_day > 1 and extract(day from (p_ts at time zone p_tz)) >= p_start_day
                 then interval '1 month' else interval '0' end)::date;
$$;

-- BR-03: rentang tanggal lokal [start_date, end_date] untuk label bulan siklus.
create or replace function public.cycle_range(p_period date, p_start_day int)
returns table (start_date date, end_date date) language sql immutable as $$
  select case when p_start_day = 1 then p_period
              else (p_period - interval '1 month')::date + (p_start_day - 1) end,
         case when p_start_day = 1 then (p_period + interval '1 month' - interval '1 day')::date
              else p_period + (p_start_day - 2) end;
$$;

-- Membuat rumah tangga + anggota owner + kelompok & kategori sistem. Dipanggil via RPC.
create or replace function public.create_household(
  p_name text, p_display_name text, p_cycle_start_day smallint default 25, p_timezone text default 'Asia/Jakarta')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_id uuid; v_hutang uuid; v_paylater uuid; v_lain uuid;
begin
  if v_uid is null then raise exception 'Harus login'; end if;
  insert into households(name, cycle_start_day, timezone, created_by)
    values (p_name, p_cycle_start_day, p_timezone, v_uid) returning id into v_id;
  insert into household_members(household_id, user_id, role, display_name)
    values (v_id, v_uid, 'owner', p_display_name);
  insert into report_groups(household_id, name, sort_order, is_system) values (v_id, 'HUTANG', 1, true)               returning id into v_hutang;
  insert into report_groups(household_id, name, sort_order, is_system) values (v_id, 'Pemakaian Paylater', 900, true) returning id into v_paylater;
  insert into report_groups(household_id, name, sort_order, is_system) values (v_id, 'LAINNYA', 999, true)            returning id into v_lain;
  update households set debt_report_group_id = v_hutang, unmapped_report_group_id = v_lain where id = v_id;
  insert into categories(household_id, kind, name, icon, system_key, report_group_id, sort_order) values
    (v_id, 'expense', 'Bunga',      '💸', 'interest',      v_paylater, 900),
    (v_id, 'expense', 'Adjustment', '⚖️', 'adjustment',    null,       999),
    (v_id, 'income',  'Adjustment', '⚖️', 'adjustment',    null,       999),
    (v_id, 'income',  'Pinjaman',   '🤝', 'loan_received', null,       998);
  return v_id;
end $$;

create or replace function public.accept_invite(p_code text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); inv record;
begin
  if v_uid is null then raise exception 'Harus login'; end if;
  select * into inv from household_invites where code = p_code for update;
  if not found or inv.used_at is not null or inv.expires_at < now() then
    raise exception 'Kode undangan tidak valid atau kedaluwarsa';
  end if;
  insert into household_members(household_id, user_id, role, display_name)
    values (inv.household_id, v_uid, 'member', p_display_name)
    on conflict (household_id, user_id) do nothing;
  update household_invites set used_by = v_uid, used_at = now() where id = inv.id;
  return inv.household_id;
end $$;

-- BR-17 / FR-TX-23: pinjaman baru. Satu transaksi DB membuat: income Pinjaman di akun Hutang,
-- transfer akun Hutang → rekening tujuan, data hutang, dan jadwal cicilan (pokok dibagi proporsional,
-- selisih pembulatan di cicilan terakhir; bunga = nominal − pokok).
-- p_schedule: [{"due_date":"2027-01-10","amount":500000}, ...] urut tanggal.
create or replace function public.create_loan(
  p_household uuid, p_loan_account uuid, p_to_account uuid, p_amount bigint, p_occurred_at timestamptz,
  p_schedule jsonb, p_payment_category uuid, p_note text default null, p_client_uuid uuid default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_name text; v_tz text; v_cat uuid; v_debt uuid; v_income uuid;
  v_n int; v_total bigint; v_i int := 0; v_amt bigint; v_pr bigint; v_pr_sum bigint := 0; r record;
begin
  if not is_member(p_household) then raise exception 'Bukan anggota rumah tangga'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Nominal pinjaman harus > 0'; end if;
  select name into v_name from accounts where id = p_loan_account and household_id = p_household and type = 'loan';
  if v_name is null then raise exception 'Akun harus bertipe Hutang'; end if;
  if not exists (select 1 from accounts where id = p_to_account and household_id = p_household
                 and type in ('cash','bank','ewallet','personal','savings','investment')) then
    raise exception 'Rekening tujuan harus akun aset milik sendiri';
  end if;
  v_n := coalesce(jsonb_array_length(p_schedule), 0);
  if v_n = 0 then raise exception 'Jadwal pembayaran kosong'; end if;
  select sum((e->>'amount')::bigint) into v_total from jsonb_array_elements(p_schedule) e;
  if v_total < p_amount then raise exception 'Total jadwal (%) lebih kecil dari pokok (%)', v_total, p_amount; end if;
  select timezone into v_tz from households where id = p_household;
  select id into v_cat from categories where household_id = p_household and kind = 'income' and system_key = 'loan_received';

  insert into debts(household_id, name, kind, direction, account_id, principal_amount, opening_outstanding,
                    start_date, payment_style, payment_category_id, payment_note, created_by)
  values (p_household, v_name, 'installment', 'payable', p_loan_account, p_amount, v_total,
          (p_occurred_at at time zone v_tz)::date, 'expense', p_payment_category, v_name, v_uid)
  returning id into v_debt;

  insert into transactions(household_id, type, occurred_at, account_id, category_id, amount, note, debt_id,
                           source, client_uuid, created_by, updated_by)
  values (p_household, 'income', p_occurred_at, p_loan_account, v_cat, p_amount, p_note, v_debt,
          'app', p_client_uuid, v_uid, v_uid)
  returning id into v_income;

  insert into transactions(household_id, type, occurred_at, account_id, to_account_id, amount, note, debt_id,
                           linked_txn_id, linked_role, source, created_by, updated_by)
  values (p_household, 'transfer', p_occurred_at + interval '1 second', p_loan_account, p_to_account, p_amount,
          p_note, v_debt, v_income, 'disbursement', 'app', v_uid, v_uid);

  for r in select value, ordinality from jsonb_array_elements(p_schedule) with ordinality order by ordinality loop
    v_i := v_i + 1;
    v_amt := (r.value->>'amount')::bigint;
    v_pr := case when v_i = v_n then p_amount - v_pr_sum else round(p_amount::numeric * v_amt / v_total)::bigint end;
    v_pr_sum := v_pr_sum + v_pr;
    insert into debt_installments(household_id, debt_id, seq, due_date, amount_due, principal_due, interest_due)
    values (p_household, v_debt, v_i, (r.value->>'due_date')::date, v_amt, v_pr, greatest(0, v_amt - v_pr));
  end loop;
  return v_debt;
end $$;

-- Membatalkan import: hapus semua transaksi batch (akun/kategori baru tetap ada, bisa diarsipkan manual).
create or replace function public.rollback_import(p_batch uuid)
returns integer language plpgsql security invoker set search_path = public as $$
declare v_count integer; v_hh uuid;
begin
  select household_id into v_hh from import_batches where id = p_batch;
  if v_hh is null or not is_member(v_hh) then raise exception 'Batch tidak ditemukan'; end if;
  delete from transactions where import_batch_id = p_batch and linked_txn_id is not null;
  delete from transactions where import_batch_id = p_batch;
  get diagnostics v_count = row_count;
  update import_batches set status = 'rolled_back', rolled_back_at = now() where id = p_batch;
  return v_count;
end $$;

-- ---------------------------------------------------------------------
-- 10. VIEW (security_invoker → RLS tabel dasar tetap berlaku)
-- ---------------------------------------------------------------------
-- BR-10: saldo akun.
create or replace view public.v_account_balances with (security_invoker = true) as
select a.id as account_id, a.household_id, a.name, a.type, a.is_liability, a.is_contact,
       a.include_in_totals, a.archived_at,
       a.initial_balance + coalesce(sum(
         case
           when t.type = 'income'   and t.account_id    = a.id then  t.amount
           when t.type = 'expense'  and t.account_id    = a.id then -t.amount
           when t.type = 'transfer' and t.account_id    = a.id then -t.amount
           when t.type = 'transfer' and t.to_account_id = a.id then  t.amount
         end), 0) as balance
from public.accounts a
left join public.transactions t
  on t.household_id = a.household_id and t.deleted_at is null
 and (t.account_id = a.id or t.to_account_id = a.id)
group by a.id;

-- BR-11: sisa hutang (positif = saya berhutang; negatif = piutang untuk 'personal').
create or replace view public.v_debt_status with (security_invoker = true) as
select d.id as debt_id, d.household_id, d.name, d.kind, d.direction, d.status,
       d.installment_amount, d.due_day, d.account_id,
       case d.kind
         when 'installment' then greatest(0, d.opening_outstanding - coalesce(p.paid, 0))
         when 'credit_line' then greatest(0, -coalesce(b.balance, 0))
         else -coalesce(b.balance, 0)
       end as outstanding,
       coalesce(p.paid, 0)     as paid_total,
       coalesce(p.paid_ytd, 0) as paid_ytd,
       p.last_paid_at
from public.debts d
left join public.v_account_balances b on b.account_id = d.account_id
left join lateral (
  select sum(t.amount) as paid,
         sum(t.amount) filter (where date_trunc('year', t.occurred_at) = date_trunc('year', now())) as paid_ytd,
         max(t.occurred_at) as last_paid_at
  from public.transactions t
  where t.debt_id = d.id and t.deleted_at is null and t.occurred_at::date >= d.start_date
    and (
      -- cicilan: pembayaran = expense tertaut (pokok + baris Bunga) atau transfer KE akun hutang.
      -- Pencairan (income Pinjaman & transfer KELUAR dari akun hutang) bukan pembayaran.
      (d.kind = 'installment' and (t.type = 'expense'
                                   or (t.type = 'transfer' and t.to_account_id is not distinct from d.account_id)))
      -- paylater/kontak: hanya uang yang MASUK ke akun hutang (bayar tagihan / bayar hutang)
      or (d.kind <> 'installment' and t.type = 'transfer' and t.to_account_id = d.account_id)
    )
) p on true;

-- §9 PRD: baris export "Data" (urutkan di query: occurred_at desc, created_at desc).
create or replace view public.v_export_data with (security_invoker = true) as
select t.household_id, t.id as transaction_id, t.occurred_at, t.created_at,
       (extract(epoch from (t.occurred_at at time zone h.timezone)) / 86400.0 + 25569)::float8 as "Date",
       a.name                                                         as "Account",
       case when t.type = 'transfer' then ta.name else coalesce(pc.name, c.name) end as "Category",
       case when t.type <> 'transfer' and c.parent_id is not null then c.name end    as "Subcategory",
       nullif(t.note, '')                                             as "Note",
       t.amount                                                       as "IDR",
       case t.type when 'expense' then 'Expense' when 'income' then 'Income' else 'Transfer-Out' end as "Income/Expense",
       nullif(t.description, '')                                      as "Description",
       coalesce(t.amount_original, t.amount)                          as "Amount",
       t.currency                                                     as "Currency",
       coalesce(t.amount_account_ccy, t.amount)                       as "AccountAmount"   -- header export: "Account"
from public.transactions t
join public.households h  on h.id = t.household_id
join public.accounts a    on a.id = t.account_id
left join public.accounts ta   on ta.id = t.to_account_id
left join public.categories c  on c.id = t.category_id
left join public.categories pc on pc.id = c.parent_id
where t.deleted_at is null;

-- FR-TX-03: bahan saran catatan (180 hari). Ranking akhir di lib/suggest.ts.
create or replace view public.v_note_suggestions with (security_invoker = true) as
select t.household_id, t.type, lower(trim(t.note)) as note_key,
       (array_agg(t.note        order by t.occurred_at desc))[1] as note,
       (array_agg(t.category_id order by t.occurred_at desc))[1] as category_id,
       (array_agg(t.account_id  order by t.occurred_at desc))[1] as account_id,
       (array_agg(t.to_account_id order by t.occurred_at desc))[1] as to_account_id,
       (array_agg(t.amount      order by t.occurred_at desc))[1] as last_amount,
       count(*)           as uses,
       max(t.occurred_at) as last_used_at
from public.transactions t
where t.deleted_at is null and t.linked_role is null
  and t.note is not null and trim(t.note) <> ''
  and t.occurred_at > now() - interval '180 days'
group by t.household_id, t.type, lower(trim(t.note));

-- ---------------------------------------------------------------------
-- 11. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.households          enable row level security;
alter table public.household_members   enable row level security;
alter table public.household_invites   enable row level security;
alter table public.report_groups       enable row level security;
alter table public.accounts            enable row level security;
alter table public.categories          enable row level security;
alter table public.report_rules        enable row level security;
alter table public.debts               enable row level security;
alter table public.debt_installments   enable row level security;
alter table public.import_batches      enable row level security;
alter table public.recurring_rules     enable row level security;
alter table public.transactions        enable row level security;
alter table public.budget_defaults     enable row level security;
alter table public.budget_overrides    enable row level security;
alter table public.push_subscriptions  enable row level security;
alter table public.notification_log    enable row level security;

-- households: baca = anggota; ubah/hapus = owner; insert hanya lewat create_household().
create policy hh_select on public.households for select using (public.is_member(id));
create policy hh_update on public.households for update using (public.is_owner(id)) with check (public.is_owner(id));
create policy hh_delete on public.households for delete using (public.is_owner(id));

-- household_members: baca = sesama anggota; ubah baris sendiri atau owner; keluarkan = owner atau diri sendiri.
create policy mem_select on public.household_members for select using (public.is_member(household_id));
create policy mem_update on public.household_members for update
  using (user_id = auth.uid() or public.is_owner(household_id))
  with check (user_id = auth.uid() or public.is_owner(household_id));
create policy mem_delete on public.household_members for delete
  using (user_id = auth.uid() or public.is_owner(household_id));

create policy inv_select on public.household_invites for select using (public.is_member(household_id));
create policy inv_insert on public.household_invites for insert with check (public.is_member(household_id) and created_by = auth.uid());
create policy inv_delete on public.household_invites for delete using (public.is_member(household_id));

-- Tabel bisnis: semua anggota boleh CRUD data rumah tangganya.
do $$
declare t text;
begin
  foreach t in array array['report_groups','accounts','categories','report_rules','debts','debt_installments',
                           'import_batches','recurring_rules','transactions','budget_defaults','budget_overrides']
  loop
    execute format('create policy %1$s_all on public.%1$s for all using (public.is_member(household_id)) with check (public.is_member(household_id));', t);
  end loop;
end $$;

create policy push_own on public.push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_own on public.notification_log for select using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 12. REALTIME (sinkron antar anggota)
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table
  public.transactions, public.accounts, public.categories, public.report_groups,
  public.budget_defaults, public.budget_overrides, public.debts, public.debt_installments;
