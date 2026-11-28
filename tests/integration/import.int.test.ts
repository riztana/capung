// Uji integrasi ke Supabase LOKAL: import fixture via applyPlan, lalu laporan dari data DB = golden Excel.
// Jalankan: RUN_INT=1 VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=... npx vitest run tests/integration
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { supabase, fetchAll } from '../../src/data/supabase';
import { applyPlan, signIn } from '../../src/data/api';
import { parseFile, buildImportPlan } from '../../src/lib/io/mmImport';
import { exportRows } from '../../src/lib/io/mmExport';
import { buildRows, makeCtx } from '../../src/lib/reporting/engine';
import { trend, health, recap } from '../../src/lib/reporting/reports';
import type { Account, Category, Household, ReportGroup, ReportRule, Txn, Debt } from '../../src/lib/types';
import golden from '../../docs/seed/golden-values.json';

const FIXTURE = 'fixtures/private/Tracker_Pengeluaran.xlsx';
const run = !!process.env.RUN_INT && existsSync(FIXTURE);

describe.skipIf(!run)('integrasi Supabase lokal', () => {
  let hh = ''; let uid = '';
  beforeAll(async () => {
    await signIn(process.env.TEST_EMAIL ?? 'jody@capung.test', process.env.TEST_PASSWORD ?? 'capung-uji-2026');
    uid = (await supabase.auth.getUser()).data.user!.id;
    const { data } = await supabase.from('household_members').select('household_id').eq('user_id', uid);
    hh = data![0].household_id;
  });

  it('import 7.024 baris, lalu import ulang tidak menduplikasi', async () => {
    const parsed = parseFile('Tracker_Pengeluaran.xlsx', new Uint8Array(readFileSync(FIXTURE)));
    const plan = buildImportPlan(parsed, { timezone: 'Asia/Jakarta' });
    const r1 = await applyPlan(hh, uid, plan, { fileName: 'Tracker_Pengeluaran.xlsx', source: parsed.source });
    expect(r1.inserted + r1.skipped).toBe(golden.dataset.rows);
    const plan2 = buildImportPlan(parsed, { timezone: 'Asia/Jakarta' });
    const r2 = await applyPlan(hh, uid, plan2, { fileName: 'again.xlsx', source: parsed.source });
    expect(r2.inserted).toBe(0);
  });

  it('laporan dari data database = golden Excel', async () => {
    const q = <T,>(t: string) => fetchAll<T>((a, b) => supabase.from(t).select('*').eq('household_id', hh).range(a, b));
    const [household] = (await supabase.from('households').select('*').eq('id', hh)).data as Household[];
    const [accounts, categories, groups, rules, debts] = await Promise.all([q<Account>('accounts'), q<Category>('categories'), q<ReportGroup>('report_groups'), q<ReportRule>('report_rules'), q<Debt>('debts')]);
    const txns = await fetchAll<Txn>((a, b) => supabase.from('transactions').select('*').eq('household_id', hh).eq('source', 'import').is('deleted_at', null).order('occurred_at', { ascending: false }).range(a, b));
    expect(txns.length).toBe(golden.dataset.rows);
    expect(household.cycle_start_day).toBe(25);
    const master = { household, accounts, categories, groups, rules, debts };
    const ctx = makeCtx(master);
    const rows = buildRows(txns, ctx);
    const t = trend(rows, ctx, 2026);
    golden.trenBulanan2026.rows.forEach((g, i) => expect([t.months[i].total, t.months[i].count], g.label).toEqual([g.totalIdr, g.txCount]));
    const h = health(rows, ctx);
    expect([h.counted, h.internal, h.unmapped.count, h.unmapped.amount]).toEqual([golden.dataset.countedAsExpense, golden.dataset.internalTransfersIgnored, golden.dataset.unmapped.rows, golden.dataset.unmapped.amountIdr]);
    const rec = recap(rows, ctx, 2026);
    for (const g of golden.rekapPerKelompok2026) expect(rec.groups.find((x) => x.name === g.kelompok)!.total, g.kelompok).toBe(g.total);
    expect(exportRows(txns, master).length).toBe(golden.dataset.rows);
  });
});
