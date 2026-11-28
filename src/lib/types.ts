// Tipe baris database (sesuai db/schema.sql). Uang = integer rupiah.
export type AccountType =
  | 'cash' | 'bank' | 'ewallet' | 'personal' | 'savings' | 'investment'
  | 'paylater' | 'credit_card' | 'loan' | 'contact';
export type TxnType = 'expense' | 'income' | 'transfer';
export type CategoryKind = 'expense' | 'income';
export type LiabilityMode = 'excel_compat' | 'accrual' | 'cash';

export const ASSET_TYPES: AccountType[] = ['cash', 'bank', 'ewallet', 'personal', 'savings', 'investment'];
export const LIABILITY_TYPES: AccountType[] = ['paylater', 'credit_card', 'loan'];
export const isAsset = (t: AccountType) => ASSET_TYPES.includes(t);
export const isLiability = (t: AccountType) => LIABILITY_TYPES.includes(t);

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  cash: 'Tunai', bank: 'Bank', ewallet: 'E-wallet', personal: 'Dompet anggota', savings: 'Tabungan',
  investment: 'Investasi', paylater: 'Paylater', credit_card: 'Kartu kredit', loan: 'Hutang', contact: 'Kontak',
};

export interface Household {
  id: string;
  name: string;
  base_currency: string;
  timezone: string;
  cycle_start_day: number;
  liability_counting_mode: LiabilityMode;
  liability_transfer_label: string;
  contact_transfer_label: string;
  unmapped_label: string;
  debt_report_group_id: string | null;
  unmapped_report_group_id: string | null;
}

export interface Member {
  household_id: string;
  user_id: string;
  role: 'owner' | 'member';
  display_name: string;
  default_account_id: string | null;
}

export interface Account {
  id: string;
  household_id?: string;
  name: string;
  type: AccountType;
  icon: string | null;
  color?: string | null;
  initial_balance: number;
  credit_limit?: number | null;
  default_interest_pct: number;
  due_day?: number | null;
  report_label: string | null;
  sort_order: number;
  archived_at: string | null;
}

export interface ReportGroup {
  id: string;
  name: string;
  sort_order: number;
  is_system?: boolean;
}

export interface Category {
  id: string;
  kind: CategoryKind;
  parent_id: string | null;
  name: string;
  icon: string | null;
  color?: string | null;
  report_group_id: string | null;
  report_label: string | null;
  system_key: 'interest' | 'adjustment' | 'loan_received' | null;
  sort_order: number;
  archived_at: string | null;
}

export interface ReportRule {
  id?: string;
  category_id: string;
  note_equals: string | null;
  report_label: string;
  report_group_id: string;
}

export interface Txn {
  id: string;
  type: TxnType;
  occurred_at: string; // ISO UTC
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  amount: number;
  note: string | null;
  description?: string | null;
  debt_id: string | null;
  linked_txn_id: string | null;
  linked_role: 'interest' | 'disbursement' | null;
  is_excluded?: boolean;
  created_by?: string | null;
  created_at?: string;
  deleted_at?: string | null;
}

export interface Debt {
  id: string;
  name: string;
  kind: 'credit_line' | 'installment' | 'personal';
  direction: 'payable' | 'receivable';
  account_id: string | null;
  principal_amount: number | null;
  opening_outstanding: number;
  installment_amount: number | null;
  start_date: string;
  due_day: number | null;
  payment_style: 'transfer' | 'expense';
  payment_category_id: string | null;
  payment_note: string | null;
  report_label: string | null;
  report_group_id: string | null;
  status: 'active' | 'paid_off' | 'archived';
}

export interface Installment {
  id: string;
  debt_id: string;
  seq: number;
  due_date: string;
  amount_due: number;
  principal_due: number | null;
  interest_due: number | null;
}

export interface BudgetDefault { id?: string; category_id: string; amount: number }
export interface BudgetOverride { id?: string; period: string; category_id: string; amount: number }

/** Data master yang dibutuhkan report engine & UI. */
export interface Master {
  household: Household;
  accounts: Account[];
  categories: Category[];
  groups: ReportGroup[];
  rules: ReportRule[];
  debts: Debt[];
}
