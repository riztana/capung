// BR-12: budget efektif, realisasi, sisa per hari.
import type { BudgetDefault, BudgetOverride, Category, Master } from './types';
import type { Row } from './reporting/engine';
import { spentByCategory } from './reporting/reports';
import { cycleRange, daysBetween, shiftPeriod } from './period';

export function effectiveBudget(period: string, categoryId: string, defaults: BudgetDefault[], overrides: BudgetOverride[]): number | null {
  const o = overrides.find((x) => x.period === period && x.category_id === categoryId);
  if (o) return o.amount;
  const d = defaults.find((x) => x.category_id === categoryId);
  return d ? d.amount : null;
}

export interface BudgetLine { cat: Category; budget: number | null; spent: number; children: BudgetLine[] }

export function budgetTree(master: Master, rows: Row[], period: string, defaults: BudgetDefault[], overrides: BudgetOverride[]) {
  const spent = spentByCategory(rows, period);
  const debtGroup = master.household.debt_report_group_id;
  const cats = master.categories.filter((c) => c.kind === 'expense' && !c.archived_at);
  const parents = cats.filter((c) => !c.parent_id).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const lines: BudgetLine[] = parents.map((p) => ({
    cat: p, budget: effectiveBudget(period, p.id, defaults, overrides), spent: spent.get(p.id) ?? 0,
    children: cats.filter((c) => c.parent_id === p.id).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
      .map((c) => ({ cat: c, budget: effectiveBudget(period, c.id, defaults, overrides), spent: spent.get(c.id) ?? 0, children: [] })),
  }));
  // Budget induk efektif = budget induk, atau Σ budget anak bila induk kosong.
  for (const l of lines) if (l.budget === null) { const s = l.children.reduce((a, c) => a + (c.budget ?? 0), 0); if (s > 0) l.budget = s; }
  const budgeted = lines.filter((l) => (l.budget ?? 0) > 0);
  const unbudgeted = lines.filter((l) => !l.budget && l.spent > 0);
  const isDebt = (l: BudgetLine) => !!debtGroup && l.cat.report_group_id === debtGroup;
  const totalBudget = budgeted.reduce((s, l) => s + (l.budget ?? 0), 0);
  const totalSpent = budgeted.reduce((s, l) => s + l.spent, 0);
  // FR-BUD-03: aman per hari tanpa Kelompok HUTANG
  const flexBudget = budgeted.filter((l) => !isDebt(l)).reduce((s, l) => s + (l.budget ?? 0), 0);
  const flexSpent = budgeted.filter((l) => !isDebt(l)).reduce((s, l) => s + l.spent, 0) + unbudgeted.filter((l) => !isDebt(l)).reduce((s, l) => s + l.spent, 0);
  return { lines, budgeted, unbudgeted, totalBudget, totalSpent, flexBudget, flexSpent };
}

export function cycleProgress(period: string, startDay: number, today: string) {
  const r = cycleRange(period, startDay);
  const days = daysBetween(r.start, r.end, true);
  const day = Math.min(days, Math.max(1, daysBetween(r.start, today, true)));
  return { ...r, days, day, left: Math.max(1, days - day + 1) };
}

export type BudgetStatus = 'ok' | 'warn' | 'over';
export const budgetStatus = (spent: number, budget: number | null): BudgetStatus => {
  if (!budget) return 'ok';
  const p = spent / budget;
  return p > 1 ? 'over' : p >= 0.8 ? 'warn' : 'ok';
};

/** Saran: siklus lalu, rata-rata 3 & 6 siklus. */
export function suggestions(rows: Row[], period: string, categoryId: string) {
  const vals = [1, 2, 3, 4, 5, 6].map((k) => spentByCategory(rows, shiftPeriod(period, -k)).get(categoryId) ?? 0);
  const avg = (n: number) => Math.round(vals.slice(0, n).reduce((a, b) => a + b, 0) / n / 1000) * 1000;
  return { last: vals[0], avg3: avg(3), avg6: avg(6) };
}
