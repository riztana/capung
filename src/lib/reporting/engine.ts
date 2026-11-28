// Report engine (pure, tanpa I/O): BR-04 status, BR-05 Kategori/Kelompok, BR-07..BR-09 agregasi.
import type { Account, Category, Master, ReportGroup, ReportRule, Txn } from '../types';
import { isAsset, isLiability } from '../types';
import { cyclePeriodOfLocal, toLocalParts, ymd, pad } from '../period';

export type Status = 'counted' | 'internal' | 'not_expense' | 'adjustment' | 'deferred' | 'excluded';

export interface Row {
  t: Txn;
  account: Account;
  toAccount?: Account;
  category?: Category;
  parent?: Category;
  localDate: string;   // YYYY-MM-DD
  localTime: string;   // HH:mm:ss
  period: string;      // YYYY-MM bulan siklus
  status: Status;
  kategori: string;
  kelompokId: string;
}

export interface Ctx {
  master: Master;
  accById: Map<string, Account>;
  catById: Map<string, Category>;
  groupById: Map<string, ReportGroup>;
  rulesByCat: Map<string, ReportRule[]>;
  debtById: Map<string, Master['debts'][number]>;
}

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

export function makeCtx(master: Master): Ctx {
  const rulesByCat = new Map<string, ReportRule[]>();
  for (const r of master.rules) {
    const list = rulesByCat.get(r.category_id) ?? [];
    list.push(r);
    rulesByCat.set(r.category_id, list);
  }
  return {
    master,
    accById: new Map(master.accounts.map((a) => [a.id, a])),
    catById: new Map(master.categories.map((c) => [c.id, c])),
    groupById: new Map(master.groups.map((g) => [g.id, g])),
    rulesByCat,
    debtById: new Map(master.debts.map((d) => [d.id, d])),
  };
}

/** BR-04 + BR-06 */
export function classify(t: Txn, ctx: Ctx): Status {
  const mode = ctx.master.household.liability_counting_mode;
  if (t.is_excluded) return 'excluded';
  if (t.type === 'income') return 'not_expense';
  const acc = ctx.accById.get(t.account_id)!;
  if (t.type === 'expense') {
    const c = t.category_id ? ctx.catById.get(t.category_id) : undefined;
    if (c?.system_key === 'adjustment') return 'adjustment';
    if (mode === 'cash' && isLiability(acc.type)) return 'deferred';
    return 'counted';
  }
  const to = ctx.accById.get(t.to_account_id!)!;
  if (isAsset(to.type)) return 'internal';
  if (isLiability(to.type)) return mode === 'accrual' ? 'internal' : 'counted';
  return 'counted'; // ke kontak
}

/** BR-05 */
export function resolve(t: Txn, ctx: Ctx): { kategori: string; kelompokId: string } {
  const h = ctx.master.household;
  const debtGroup = h.debt_report_group_id ?? '';
  const unmapped = { kategori: h.unmapped_label, kelompokId: h.unmapped_report_group_id ?? '' };
  if (t.type === 'transfer') {
    const to = ctx.accById.get(t.to_account_id!)!;
    if (isLiability(to.type)) return { kategori: to.report_label ?? h.liability_transfer_label, kelompokId: debtGroup };
    const d = t.debt_id ? ctx.debtById.get(t.debt_id) : undefined;
    return { kategori: d?.report_label ?? h.contact_transfer_label, kelompokId: d?.report_group_id ?? debtGroup };
  }
  const c = t.category_id ? ctx.catById.get(t.category_id) : undefined;
  if (!c) return unmapped;
  const rules = ctx.rulesByCat.get(c.id);
  if (rules) {
    const n = norm(t.note);
    const byNote = rules.find((r) => r.note_equals !== null && norm(r.note_equals) === n);
    if (byNote) return { kategori: byNote.report_label, kelompokId: byNote.report_group_id };
    const generic = rules.find((r) => r.note_equals === null);
    if (generic) return { kategori: generic.report_label, kelompokId: generic.report_group_id };
  }
  const d = t.debt_id ? ctx.debtById.get(t.debt_id) : undefined;
  if (d?.report_label) return { kategori: d.report_label, kelompokId: d.report_group_id ?? debtGroup };
  const parent = c.parent_id ? ctx.catById.get(c.parent_id) : undefined;
  const kelompokId = c.report_group_id ?? parent?.report_group_id ?? null;
  if (!kelompokId) return unmapped;
  return { kategori: c.report_label ?? c.name, kelompokId };
}

export function buildRows(txns: Txn[], ctx: Ctx): Row[] {
  const h = ctx.master.household;
  const out: Row[] = [];
  for (const t of txns) {
    if (t.deleted_at) continue;
    const p = toLocalParts(t.occurred_at, h.timezone);
    const status = classify(t, ctx);
    const cat = t.category_id ? ctx.catById.get(t.category_id) : undefined;
    const r: Row = {
      t,
      account: ctx.accById.get(t.account_id)!,
      toAccount: t.to_account_id ? ctx.accById.get(t.to_account_id) : undefined,
      category: cat,
      parent: cat?.parent_id ? ctx.catById.get(cat.parent_id) : undefined,
      localDate: ymd(p),
      localTime: `${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`,
      period: cyclePeriodOfLocal(p.y, p.m, p.d, h.cycle_start_day),
      status,
      kategori: '',
      kelompokId: '',
    };
    if (status === 'counted') Object.assign(r, resolve(t, ctx));
    out.push(r);
  }
  return out;
}

/* ---------------- Agregasi ---------------- */
export const counted = (rows: Row[]) => rows.filter((r) => r.status === 'counted');
export const sum = (rows: Row[]) => rows.reduce((s, r) => s + r.t.amount, 0);

export function sumBy<K>(rows: Row[], key: (r: Row) => K): Map<K, number> {
  const m = new Map<K, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + r.t.amount);
  return m;
}

export const yearPeriods = (year: number) => Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);

/** BR-07: rata-rata = total ÷ jumlah bulan (dalam tahun) yang punya pengeluaran dihitung. */
export function activeMonths(rows: Row[], year: number): number {
  const ps = new Set(counted(rows).filter((r) => r.period.startsWith(`${year}-`)).map((r) => r.period));
  return ps.size;
}

/** BR-09: N terbesar + "lainnya". */
export function topNWithOther(entries: [string, number][], n: number, otherLabel: string): [string, number][] {
  const sorted = entries.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const head = sorted.slice(0, n);
  const rest = sorted.slice(n).reduce((s, [, v]) => s + v, 0);
  return rest > 0 ? [...head, [otherLabel, rest]] : head;
}

export const pctChange = (cur: number, prev: number) => (prev ? (cur - prev) / prev : null);

/** Urutan label kategori dalam Kelompok: berdasar urutan kategori master (report_label/name), lalu alfabet. */
export function groupsInOrder(ctx: Ctx): ReportGroup[] {
  return [...ctx.master.groups].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
}
