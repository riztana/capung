// Laporan paritas Excel R1–R7 (PRD §7.7) + bahan budget.
import type { Ctx, Row } from './engine';
import { activeMonths, counted, pctChange, sum, topNWithOther, yearPeriods } from './engine';
import { cycleRange, shiftPeriod } from '../period';

export interface LabelOrder { kelompokIdx: (id: string) => number; kategoriIdx: (label: string) => number }

export function labelOrder(ctx: Ctx): LabelOrder {
  const g = new Map([...ctx.master.groups].sort((a, b) => a.sort_order - b.sort_order).map((x, i) => [x.id, i]));
  const k = new Map<string, number>();
  for (const c of [...ctx.master.categories].sort((a, b) => a.sort_order - b.sort_order)) {
    const label = (c.report_label ?? c.name).toLowerCase();
    if (!k.has(label)) k.set(label, c.sort_order);
  }
  for (const r of ctx.master.rules) if (!k.has(r.report_label.toLowerCase())) k.set(r.report_label.toLowerCase(), 5000);
  return { kelompokIdx: (id) => g.get(id) ?? 9999, kategoriIdx: (l) => k.get(l.toLowerCase()) ?? 9999 };
}

export const groupName = (ctx: Ctx, id: string) => ctx.groupById.get(id)?.name ?? '—';

/* R1 — Laporan Bulanan */
export function monthly(rows: Row[], ctx: Ctx, period: string) {
  const list = counted(rows).filter((r) => r.period === period).sort((a, b) => b.t.occurred_at.localeCompare(a.t.occurred_at));
  const total = sum(list);
  const order = labelOrder(ctx);
  const perKelompok = [...ctx.master.groups].sort((a, b) => order.kelompokIdx(a.id) - order.kelompokIdx(b.id)).map((g) => {
    const amount = sum(list.filter((r) => r.kelompokId === g.id));
    return { id: g.id, name: g.name, amount, pct: total ? amount / total : 0 };
  });
  return { period, range: cycleRange(period, ctx.master.household.cycle_start_day), total, count: list.length, list, perKelompok };
}

/* R2 — Tren Bulanan */
export function trend(rows: Row[], ctx: Ctx, year: number) {
  const c = counted(rows);
  const totalOf = (p: string) => sum(c.filter((r) => r.period === p));
  const months = yearPeriods(year).map((p) => {
    const list = c.filter((r) => r.period === p);
    const total = sum(list);
    const prev = totalOf(shiftPeriod(p, -1));
    return { period: p, range: cycleRange(p, ctx.master.household.cycle_start_day), total, count: list.length, vsPrev: total ? pctChange(total, prev) : null };
  });
  const total = months.reduce((s, m) => s + m.total, 0);
  const act = activeMonths(rows, year);
  const highest = months.reduce((a, b) => (b.total > a.total ? b : a), months[0]);
  return { months, total, totalTx: months.reduce((s, m) => s + m.count, 0), average: act ? total / act : 0, activeMonths: act, highest };
}

export function movement(rows: Row[], year: number, kelompokId: string, kategori: string) {
  const c = counted(rows);
  return yearPeriods(year).map((p) => {
    const g = sum(c.filter((r) => r.period === p && r.kelompokId === kelompokId));
    const k = sum(c.filter((r) => r.period === p && r.kelompokId === kelompokId && r.kategori.toLowerCase() === kategori.toLowerCase()));
    return { period: p, kelompok: g, kategori: k, share: g ? k / g : null };
  });
}

/* R3 — Komposisi */
export function composition(rows: Row[], ctx: Ctx, periods: string[]) {
  const set = new Set(periods);
  const list = counted(rows).filter((r) => set.has(r.period));
  const total = sum(list);
  const order = labelOrder(ctx);
  const byKat = new Map<string, { kategori: string; kelompokId: string; amount: number }>();
  for (const r of list) {
    const key = `${r.kelompokId}|${r.kategori.toLowerCase()}`;
    const e = byKat.get(key) ?? { kategori: r.kategori, kelompokId: r.kelompokId, amount: 0 };
    e.amount += r.t.amount; byKat.set(key, e);
  }
  const ranking = [...byKat.values()].filter((e) => e.amount > 0)
    .sort((a, b) => b.amount - a.amount || order.kelompokIdx(a.kelompokId) - order.kelompokIdx(b.kelompokId) || order.kategoriIdx(a.kategori) - order.kategoriIdx(b.kategori))
    .map((e) => ({ ...e, kelompok: groupName(ctx, e.kelompokId), pct: total ? e.amount / total : 0 }));
  const byGroup = new Map<string, number>();
  for (const r of list) byGroup.set(r.kelompokId, (byGroup.get(r.kelompokId) ?? 0) + r.t.amount);
  const groupsSorted = [...byGroup.entries()].sort((a, b) => b[1] - a[1] || order.kelompokIdx(a[0]) - order.kelompokIdx(b[0]));
  return {
    total, ranking,
    pieKategori: topNWithOther(ranking.map((e) => [e.kategori, e.amount]), 8, 'Kategori lainnya'),
    pieKelompok: topNWithOther(groupsSorted.map(([id, v]) => [groupName(ctx, id), v]), 8, 'Kelompok lainnya'),
  };
}

/* R4/R5 — Rekap & Detail Kategori */
export function recap(rows: Row[], ctx: Ctx, year: number) {
  const periods = yearPeriods(year);
  const c = counted(rows).filter((r) => r.period.startsWith(`${year}-`));
  const act = activeMonths(rows, year);
  const order = labelOrder(ctx);
  const grandTotal = sum(c);
  const groups = [...ctx.master.groups].sort((a, b) => order.kelompokIdx(a.id) - order.kelompokIdx(b.id)).map((g) => {
    const gRows = c.filter((r) => r.kelompokId === g.id);
    const monthly = periods.map((p) => sum(gRows.filter((r) => r.period === p)));
    const total = monthly.reduce((s, v) => s + v, 0);
    const katMap = new Map<string, Row[]>();
    for (const r of gRows) { const k = r.kategori; const l = katMap.get(k.toLowerCase()) ?? []; l.push(r); katMap.set(k.toLowerCase(), l); }
    const kategori = [...katMap.values()].map((rs) => {
      const m = periods.map((p) => sum(rs.filter((r) => r.period === p)));
      const t = m.reduce((s, v) => s + v, 0);
      return { kategori: rs[0].kategori, monthly: m, total: t, average: act ? t / act : 0, pct: grandTotal ? t / grandTotal : 0 };
    }).sort((a, b) => order.kategoriIdx(a.kategori) - order.kategoriIdx(b.kategori) || a.kategori.localeCompare(b.kategori));
    return { id: g.id, name: g.name, monthly, total, average: act ? total / act : 0, pct: grandTotal ? total / grandTotal : 0, kategori };
  });
  const monthlyTotal = periods.map((p) => sum(c.filter((r) => r.period === p)));
  return { periods, groups, monthlyTotal, total: grandTotal, average: act ? grandTotal / act : 0, activeMonths: act };
}

/* R6 — Paylater & Kartu Kredit */
export function paylater(rows: Row[], ctx: Ctx, accountIds: string[], year: number, period?: string) {
  const accs = new Set(accountIds);
  const isInterest = (r: Row) => r.category?.system_key === 'interest';
  const inPeriod = (r: Row) => (period ? r.period === period : r.period.startsWith(`${year}-`));
  const exp = rows.filter((r) => r.t.type === 'expense' && accs.has(r.t.account_id));
  const pay = rows.filter((r) => r.t.type === 'transfer' && r.t.to_account_id && accs.has(r.t.to_account_id));
  const calc = (f: (r: Row) => boolean) => {
    const e = exp.filter(f);
    const usage = sum(e.filter((r) => !isInterest(r))), interest = sum(e.filter(isInterest));
    return { usage, interest, total: usage + interest, payments: sum(pay.filter(f)), count: e.length, interestRatio: usage ? interest / usage : 0 };
  };
  const summary = calc(inPeriod);
  const months = yearPeriods(year).map((p) => ({ period: p, ...calc((r) => r.period === p) }));
  const order = labelOrder(ctx);
  const cats = new Map<string, { kategori: string; kelompokId: string; amount: number }>();
  for (const r of exp.filter((r) => inPeriod(r) && !isInterest(r) && r.status === 'counted')) {
    const key = `${r.kelompokId}|${r.kategori.toLowerCase()}`;
    const e = cats.get(key) ?? { kategori: r.kategori, kelompokId: r.kelompokId, amount: 0 };
    e.amount += r.t.amount; cats.set(key, e);
  }
  const categories = [...cats.values()].sort((a, b) => b.amount - a.amount || order.kategoriIdx(a.kategori) - order.kategoriIdx(b.kategori))
    .map((e) => ({ ...e, kelompok: groupName(ctx, e.kelompokId), pct: summary.usage ? e.amount / summary.usage : 0 }));
  const composition = topNWithOther(categories.map((e) => [e.kategori, e.amount]), 8, 'Lainnya');
  if (summary.interest > 0) composition.push(['Bunga', summary.interest]);
  return { summary, months, categories, composition };
}

/** Total bunga semua akun (kategori sistem Bunga). */
export function interestTotal(rows: Row[], filter: (r: Row) => boolean) {
  return sum(rows.filter((r) => r.t.type === 'expense' && r.category?.system_key === 'interest' && filter(r)));
}

/* R7 — Kesehatan Data */
export function health(rows: Row[], ctx: Ctx) {
  const unm = counted(rows).filter((r) => r.kelompokId === (ctx.master.household.unmapped_report_group_id ?? '') && r.kategori === ctx.master.household.unmapped_label);
  const dupKeys = new Map<string, number>();
  let dup = 0;
  for (const r of rows.filter((x) => x.t.type === 'expense')) {
    const k = `${r.t.account_id}|${r.t.amount}|${(r.t.note ?? '').toLowerCase()}|${Math.floor(Date.parse(r.t.occurred_at) / 120_000)}`;
    const n = (dupKeys.get(k) ?? 0) + 1; dupKeys.set(k, n); if (n === 2) dup++;
  }
  return {
    total: rows.length,
    counted: rows.filter((r) => r.status === 'counted').length,
    internal: rows.filter((r) => r.status === 'internal').length,
    notExpense: rows.filter((r) => r.status === 'not_expense').length,
    adjustment: rows.filter((r) => r.status === 'adjustment').length,
    unmapped: { count: unm.length, amount: sum(unm), rows: unm },
    duplicates: dup,
  };
}

/** Pengeluaran dihitung per kategori (subtree) dalam satu periode — untuk budget. */
export function spentByCategory(rows: Row[], period: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of counted(rows)) {
    if (r.period !== period || r.t.type !== 'expense' || !r.category) continue;
    m.set(r.category.id, (m.get(r.category.id) ?? 0) + r.t.amount);
    if (r.category.parent_id) m.set(r.category.parent_id, (m.get(r.category.parent_id) ?? 0) + r.t.amount);
  }
  return m;
}
