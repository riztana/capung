// Format export Money Manager (sheet "Money Manager") — import & export harus sama persis dengan file asli.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { parseFile, buildImportPlan } from '../../src/lib/io/mmImport';
import { exportRows, exportXlsx, exportFileName, javaDouble, SHEET_NAME } from '../../src/lib/io/mmExport';
import { readSheets, sheetNames } from '../../src/lib/io/xlsx';
import { seedTaxonomy, seedSettings } from '../../src/lib/io/defaults';
import type { Master } from '../../src/lib/types';

const SAMPLE = 'fixtures/private/mm-export-sample.xlsx';
const has = existsSync(SAMPLE);
const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
const norm = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(Math.round(v)) : /^-?\d+(\.\d+)?(E\d+)?$/i.test(String(v)) ? String(Math.round(Number(v))) : String(v));

describe.skipIf(!has)('format export Money Manager', () => {
  const buf = new Uint8Array(has ? readFileSync(SAMPLE) : []);

  it('import membaca sheet "Money Manager"', () => {
    expect(sheetNames(buf)).toEqual(['Money Manager']);
    const parsed = parseFile('25-12-25_24-12-26.xlsx', buf);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows.length).toBe(3594);
    const byType = parsed.rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.type]: (m[r.type] ?? 0) + 1 }), {});
    expect(byType).toEqual({ Expense: 3384, 'Transfer-Out': 171, Income: 39 });
  });

  it('pemetaan bawaan: kategori masuk Kelompok, kontak & paylater dikenali', () => {
    const parsed = parseFile('x.xlsx', buf);
    let n = 0;
    const plan = buildImportPlan(parsed, { timezone: 'Asia/Jakarta', taxonomy: seedTaxonomy(), settings: seedSettings([]), uuid: () => `id-${++n}` });
    const t = Object.fromEntries(plan.accounts.map((a) => [a.name, a.type]));
    expect(t['Shopee paylater']).toBe('paylater');
    expect(t['Syifa']).toBe('contact');
    expect(t['Dompet']).toBe('cash');
    expect(t['Jody']).toBe('personal');
    expect(plan.stats.interestLinked).toBeGreaterThan(0);
    expect(plan.stats.unmappedPairs.length).toBeLessThanOrEqual(2);
  });

  it('export = file asli (isi sel, tipe sel, nama sheet, gaya)', () => {
    const parsed = parseFile('x.xlsx', buf);
    let n = 0;
    const plan = buildImportPlan(parsed, { timezone: 'Asia/Jakarta', taxonomy: seedTaxonomy(), settings: seedSettings([]), uuid: () => `id-${++n}` });
    const master: Master = { household: { id: 'h', name: 'T', base_currency: 'IDR', timezone: 'Asia/Jakarta', cycle_start_day: 25, liability_counting_mode: 'excel_compat', liability_transfer_label: 'Fintech', contact_transfer_label: 'Utang Personal', unmapped_label: 'Belum dipetakan', debt_report_group_id: null, unmapped_report_group_id: null }, accounts: plan.accounts, categories: plan.categories, groups: plan.groups, rules: plan.rules, debts: [] };
    const out = exportXlsx(plan.txns, master);
    expect(sheetNames(out)).toEqual([SHEET_NAME]);
    const src = readSheets(buf, ['Money Manager'])['Money Manager'];
    const mine = readSheets(out, ['Money Manager'])['Money Manager'];
    const rowsOf = (s: typeof src) => [...s.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => COLS.map((l) => c.get(l)));
    const a = rowsOf(src), b = rowsOf(mine);
    expect(b[0]).toEqual(a[0]); // header
    const key = (r: unknown[]) => r.slice(1).map(norm).join('|');
    const count = (rs: unknown[][]) => { const m = new Map<string, number>(); for (const r of rs) m.set(key(r), (m.get(key(r)) ?? 0) + 1); return m; };
    expect(count(b.slice(1))).toEqual(count(a.slice(1)));
    // kolom I (Amount, teks) identik persis, termasuk gaya 1.2E7
    const rawI = (rs: unknown[][]) => rs.map((r) => String(r[8])).sort();
    expect(rawI(b.slice(1))).toEqual(rawI(a.slice(1)));
    // tanggal ≤ 1 detik, urut menurun
    const da = a.slice(1).map((r) => Number(r[0])).sort((x, y) => y - x), db = b.slice(1).map((r) => Number(r[0]));
    db.forEach((d, i) => expect(Math.abs(d - da[i]) * 86400).toBeLessThan(1.01));
    // tipe sel seperti Money Manager: Amount teks "x.0", IDR & K angka, tanggal bergaya format tanggal
    const xml = strFromU8(unzipSync(out, { filter: (f) => f.name === 'xl/worksheets/sheet1.xml' })['xl/worksheets/sheet1.xml']);
    expect(/<c r="I2" t="inlineStr"><is><t xml:space="preserve">\d+\.0<\/t>/.test(xml)).toBe(true);
    expect(/<c r="F2"><v>\d+<\/v>/.test(xml)).toBe(true);
    expect(/<c r="A2" s="1"><v>[\d.]+<\/v>/.test(xml)).toBe(true);
    expect(/<c r="H2" t="inlineStr"><is><t><\/t><\/is><\/c>/.test(xml)).toBe(true);
    expect(exportRows(plan.txns, master).length).toBe(3594);
  });

  it('teks Amount gaya Java', () => {
    expect([javaDouble(37000), javaDouble(12000000), javaDouble(10000000), javaDouble(12345678), javaDouble(9999999)]).toEqual(['37000.0', '1.2E7', '1.0E7', '1.2345678E7', '9999999.0']);
  });

  it('nama file gaya Money Manager', () => {
    expect(exportFileName('2025-12-25', '2026-12-24')).toBe('25-12-25_24-12-26.xlsx');
  });
});
