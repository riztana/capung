// Golden test: angka laporan harus sama dengan hasil rumus Tracker Excel (PRD §14.1).
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parseFile, buildImportPlan, type ImportPlan } from '../../src/lib/io/mmImport';
import { exportRows } from '../../src/lib/io/mmExport';
import { readSheets } from '../../src/lib/io/xlsx';
import { buildRows, makeCtx, type Ctx, type Row } from '../../src/lib/reporting/engine';
import { monthly, trend, composition, recap, paylater, health, movement } from '../../src/lib/reporting/reports';
import type { Master } from '../../src/lib/types';
import golden from '../../docs/seed/golden-values.json';

const FIXTURE = 'fixtures/private/Tracker_Pengeluaran.xlsx';
const has = existsSync(FIXTURE);

let plan: ImportPlan; let ctx: Ctx; let rows: Row[]; let master: Master;

function masterFromPlan(p: ImportPlan): Master {
  const g = (n: string) => p.groups.find((x) => x.name.toLowerCase() === n.toLowerCase())!.id;
  return {
    household: { id: 'h', name: 'Test', base_currency: 'IDR', timezone: 'Asia/Jakarta', cycle_start_day: p.settings.cycleStartDay ?? 25, liability_counting_mode: 'excel_compat', liability_transfer_label: p.settings.liabilityLabel ?? 'Fintech', contact_transfer_label: p.settings.contactLabel ?? 'Utang Personal', unmapped_label: 'Belum dipetakan', debt_report_group_id: g('HUTANG'), unmapped_report_group_id: g('LAINNYA') },
    accounts: p.accounts, categories: p.categories, groups: p.groups, rules: p.rules, debts: [],
  };
}

describe.skipIf(!has)('golden — Tracker_Pengeluaran.xlsx', () => {
  beforeAll(() => {
    const parsed = parseFile('Tracker_Pengeluaran.xlsx', new Uint8Array(readFileSync(FIXTURE)));
    expect(parsed.errors).toEqual([]);
    let n = 0;
    plan = buildImportPlan(parsed, { timezone: 'Asia/Jakarta', uuid: () => `id-${++n}` });
    master = masterFromPlan(plan);
    ctx = makeCtx(master);
    rows = buildRows(plan.txns, ctx);
  });

  it('import: 7.024 baris, pengaturan Tracker terbaca, bunga tertaut', () => {
    expect(plan.txns.length).toBe(golden.dataset.rows);
    expect(plan.settings.cycleStartDay).toBe(25);
    expect(plan.settings.liabilityLabel).toBe('Fintech Jody');
    expect(plan.stats.interestRows).toBe(559);
    expect(plan.stats.interestLinked).toBeGreaterThan(450);
    const types = Object.fromEntries(plan.accounts.map((a) => [a.name, a.type]));
    expect(types['Shopee paylater']).toBe('paylater');
    expect(types['Ongky']).toBe('contact');
    expect(types['Dompet']).toBe('cash');
  });

  it('R7 kesehatan data = STATUS DATA Excel', () => {
    const h = health(rows, ctx);
    expect(h.total).toBe(golden.dataset.rows);
    expect(h.counted).toBe(golden.dataset.countedAsExpense);
    expect(h.internal).toBe(golden.dataset.internalTransfersIgnored);
    expect(h.unmapped.count).toBe(golden.dataset.unmapped.rows);
    expect(h.unmapped.amount).toBe(golden.dataset.unmapped.amountIdr);
  });

  it('R2 tren bulanan 2026', () => {
    const t = trend(rows, ctx, 2026);
    golden.trenBulanan2026.rows.forEach((g, i) => {
      expect(t.months[i].total, g.label).toBe(g.totalIdr);
      expect(t.months[i].count, g.label).toBe(g.txCount);
      expect(t.months[i].range.start).toBe(g.start);
      expect(t.months[i].range.end).toBe(g.end);
      if (i > 0 && g.vsPrevPct !== null) expect(t.months[i].vsPrev!).toBeCloseTo(g.vsPrevPct, 5);
    });
    expect(t.total).toBe(golden.trenBulanan2026.total);
    expect(t.totalTx).toBe(golden.trenBulanan2026.totalTx);
    expect(t.average).toBeCloseTo(golden.trenBulanan2026.averagePerMonth, 1);
    expect(t.highest.period).toBe('2026-10');
  });

  it('R2 pergerakan HIBURAN / Jajan makanan', () => {
    const hib = master.groups.find((g) => g.name === 'HIBURAN')!.id;
    const mv = movement(rows, 2026, hib, 'Jajan makanan');
    golden.trenPergerakanHiburan_JajanMakanan2026.forEach((g, i) => {
      expect(mv[i].kelompok).toBe(g.kelompokTotal);
      expect(mv[i].kategori).toBe(g.kategoriTotal);
    });
  });

  it('R4 rekap per Kelompok 2026', () => {
    const r = recap(rows, ctx, 2026);
    for (const g of golden.rekapPerKelompok2026) {
      const mine = r.groups.find((x) => x.name === g.kelompok)!;
      expect(mine, g.kelompok).toBeTruthy();
      expect(mine.monthly, g.kelompok).toEqual(g.monthly);
      expect(mine.total).toBe(g.total);
      expect(mine.average).toBeCloseTo(g.average, 1);
    }
    expect(r.activeMonths).toBe(11);
  });

  it('R5 detail: KPR BCA Januari 10 jt', () => {
    const r = recap(rows, ctx, 2026);
    const hut = r.groups.find((x) => x.name === 'HUTANG')!;
    expect(hut.kategori.find((k) => k.kategori === 'KPR BCA')!.monthly[0]).toBe(10_000_000);
    expect(hut.pct).toBeCloseTo(0.4351330679, 6);
  });

  it('R3 komposisi November 2026', () => {
    const c = composition(rows, ctx, ['2026-11']);
    const g = golden.pieKategoriNovember2026;
    expect(c.total).toBe(g.total);
    g.ranking.forEach((x, i) => {
      expect(c.ranking[i].kategori.toLowerCase(), `#${i + 1}`).toBe(x.kategori.toLowerCase());
      expect(c.ranking[i].kelompok).toBe(x.kelompok);
      expect(c.ranking[i].amount).toBe(x.amountIdr);
    });
    expect(c.pieKategori.map(([l, v]) => [l.toLowerCase(), v])).toEqual(g.pieTop8KategoriPlusLainnya.map((x) => [x.label.toLowerCase(), x.amountIdr]));
    expect(c.pieKelompok).toEqual(g.pieTop8KelompokPlusLainnya.map((x) => [x.label, x.amountIdr]));
  });

  it('R1 laporan bulanan Januari 2026', () => {
    const m = monthly(rows, ctx, '2026-01');
    const g = golden.laporanBulananJanuari2026;
    expect(m.total).toBe(g.total);
    expect(m.count).toBe(g.txCount);
    expect(m.range).toEqual(g.period);
    const first = m.list[0];
    expect([first.account.name, first.t.note, first.t.amount, first.kategori]).toEqual([g.firstRow.account, g.firstRow.note, g.firstRow.amountIdr, g.firstRow.kategori]);
    for (const k of g.perKelompok) expect(m.perKelompok.find((x) => x.name === k.kelompok)!.amount, k.kelompok).toBe(k.amountIdr);
  });

  it('R6 paylater Shopee 2026 (reference implementation)', () => {
    const acc = master.accounts.find((a) => a.name === 'Shopee paylater')!.id;
    const p = paylater(rows, ctx, [acc], 2026);
    for (const [period, v] of Object.entries(golden.paylaterShopee2026_referenceImplementation.months)) {
      const m = p.months.find((x) => x.period === period)!;
      expect([m.usage, m.interest, m.payments, m.count], period).toEqual([v.usage, v.interest, v.billPayments, v.txCount]);
    }
  });

  it('Total per siklus 2025 (reference implementation)', () => {
    const t = trend(rows, ctx, 2025);
    for (const [period, [total, count]] of Object.entries(golden.expenseTotalsPerCycle2025_referenceImplementation)) {
      const m = t.months.find((x) => x.period === period)!;
      expect([m.total, m.count], period).toEqual([total, count]);
    }
  });

  it('Round-trip export: kolom B–K identik, tanggal ≤ 1 detik', () => {
    const out = exportRows(plan.txns, master);
    const src = readSheets(new Uint8Array(readFileSync(FIXTURE)), ['Data'])['Data'];
    expect(out.length).toBe(golden.dataset.rows);
    // Bandingkan sebagai multiset (urutan baris dengan timestamp sama boleh bertukar).
    // Catatan: di file Money Manager kolom I (Amount) tersimpan sebagai teks "100000.0"; export kita menulis angka.
    const norm = (v: string | number | boolean | null | undefined) =>
      v === null || v === undefined ? '' : typeof v === 'number' ? String(Math.round(v)) : /^-?\d+(\.\d+)?(E\d+)?$/i.test(String(v)) ? String(Math.round(Number(v))) : String(v);
    const key = (r: (string | number | boolean | null)[]) => r.slice(1).map(norm).join('|');
    const srcRows: (string | number | null)[][] = [];
    for (let i = 2; i <= golden.dataset.rows + 1; i++) {
      const c = src.get(i)!;
      srcRows.push(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'].map((l) => (c.get(l) as string | number | undefined) ?? null));
    }
    const count = (rs: (string | number | boolean | null)[][]) => { const m = new Map<string, number>(); for (const r of rs) m.set(key(r), (m.get(key(r)) ?? 0) + 1); return m; };
    expect(count(out)).toEqual(count(srcRows));
    // Tanggal: urut menurun & selisih ≤ 1 detik terhadap sumber dengan kunci sama
    const srcDates = srcRows.map((r) => Number(r[0])).sort((a, b) => b - a);
    const outDates = out.map((r) => Number(r[0]));
    outDates.forEach((d, i) => expect(Math.abs(d - srcDates[i]) * 86400).toBeLessThan(1.01));
  });
});
