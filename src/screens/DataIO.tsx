import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../data/store';
import { supabase, fetchAll } from '../data/supabase';
import { applyPlan, rollbackImport } from '../data/api';
import { parseFile, buildImportPlan, type ParsedFile, type ImportPlan } from '../lib/io/mmImport';
import { exportXlsx, exportCsv } from '../lib/io/mmExport';
import { ACCOUNT_TYPE_LABEL, type AccountType, type Txn } from '../lib/types';
import { cycleRange } from '../lib/period';
import { Header, useToast } from '../components/ui';
import { fmt } from '../lib/money';

function download(name: string, data: Uint8Array | string, type: string) {
  const blob = new Blob([data as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function DataIO() {
  const app = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const { master, householdId, userId } = app;
  const [range, setRange] = useState<'all' | 'year' | 'cycle'>('all');
  const [fmtSel, setFmtSel] = useState<'xlsx' | 'csv'>('xlsx');
  const [busy, setBusy] = useState('');
  const [parsed, setParsed] = useState<{ name: string; file: ParsedFile } | null>(null);
  const [types, setTypes] = useState<Record<string, AccountType>>({});
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [lastBatch, setLastBatch] = useState<string | null>(null);

  const doExport = async () => {
    setBusy('Menyiapkan export…');
    try {
      let q = (a: number, b: number) => supabase.from('transactions').select('*').eq('household_id', householdId!).is('deleted_at', null).order('occurred_at', { ascending: false }).range(a, b);
      if (range !== 'all') {
        const start = range === 'year' ? cycleRange(`${app.currentPeriod.slice(0, 4)}-01`, master!.household.cycle_start_day).start : cycleRange(app.currentPeriod, master!.household.cycle_start_day).start;
        const iso = new Date(`${start}T00:00:00+07:00`).toISOString();
        q = (a, b) => supabase.from('transactions').select('*').eq('household_id', householdId!).is('deleted_at', null).gte('occurred_at', iso).order('occurred_at', { ascending: false }).range(a, b);
      }
      const txns = await fetchAll<Txn>(q);
      const stamp = app.today.replace(/-/g, '');
      if (fmtSel === 'xlsx') download(`Capung_Data_${stamp}.xlsx`, exportXlsx(txns, master!), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      else download(`Capung_Data_${stamp}.csv`, exportCsv(txns, master!), 'text/csv;charset=utf-8');
      toast(`${fmt(txns.length)} transaksi diekspor`);
    } catch (e) { toast((e as Error).message); } finally { setBusy(''); }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy('Membaca file…'); setPlan(null);
    try {
      const file = parseFile(f.name, new Uint8Array(await f.arrayBuffer()));
      setParsed({ name: f.name, file });
      const p = buildImportPlan(file, { timezone: master!.household.timezone });
      setTypes(Object.fromEntries(p.accounts.map((a) => [a.name, master!.accounts.find((x) => x.name.toLowerCase() === a.name.toLowerCase())?.type ?? a.type])));
      setPlan(p);
    } catch (e) { toast(`Gagal membaca file: ${(e as Error).message}`); } finally { setBusy(''); }
  };

  const doImport = async () => {
    if (!parsed) return;
    setBusy('Mengimpor…');
    try {
      const p = buildImportPlan(parsed.file, { timezone: master!.household.timezone, accountTypes: types });
      const r = await applyPlan(householdId!, userId!, p, { fileName: parsed.name, source: parsed.file.source }, setBusy);
      setLastBatch(r.batchId); setParsed(null); setPlan(null);
      await app.refresh();
      toast(`${fmt(r.inserted)} transaksi diimpor${r.skipped ? `, ${fmt(r.skipped)} duplikat dilewati` : ''}`);
    } catch (e) { toast((e as Error).message); } finally { setBusy(''); }
  };

  return (
    <>
      <Header title="Import / Export" back={() => nav('/')} />
      <section className="card"><div className="overline">Export data</div>
        <p className="muted">Format sama dengan sheet <b>Data</b> di Tracker Excel (11 kolom). Buka Tracker → sheet Data → Ctrl+A, Delete → tempel di A1.</p>
        <div className="chips">{([['all', 'Semua'], ['year', 'Tahun ini'], ['cycle', 'Siklus ini']] as const).map(([k, l]) => <button key={k} className="chip" aria-pressed={range === k} onClick={() => setRange(k)}>{l}</button>)}</div>
        <div className="chips" style={{ marginTop: 8 }}><button className="chip" aria-pressed={fmtSel === 'xlsx'} onClick={() => setFmtSel('xlsx')}>.xlsx</button><button className="chip" aria-pressed={fmtSel === 'csv'} onClick={() => setFmtSel('csv')}>.csv</button></div>
        <button className="btn pri block" style={{ marginTop: 12 }} disabled={!!busy} onClick={doExport}>⤓ Unduh export</button>
      </section>

      <section className="card"><div className="overline">Import dari Money Manager / Tracker Excel</div>
        <p className="muted">Pilih file export Money Manager (.xlsx/.csv) atau <b>Tracker_Pengeluaran.xlsx</b> — Kelompok, pemetaan kategori, dan pengaturan siklus ikut terbaca. Import ulang file yang sama tidak membuat duplikat.</p>
        <label className="btn sec block" style={{ display: 'grid', placeItems: 'center' }}>Pilih file…<input type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => onFile(e.target.files?.[0])} /></label>
        {busy && <p className="badge" style={{ display: 'block', padding: 10, marginTop: 10 }}>{busy}</p>}
        {parsed && plan && <div style={{ marginTop: 12 }}>
          {parsed.file.errors.length > 0 && <div className="banner">{parsed.file.errors.slice(0, 3).join(' · ')}</div>}
          <p><b>{fmt(plan.txns.length)}</b> transaksi · {Object.entries(plan.stats.byType).map(([k, v]) => `${k} ${fmt(v)}`).join(' · ')}</p>
          <p className="muted">{plan.categories.length} kategori · {plan.groups.length} Kelompok · bunga tertaut {plan.stats.interestLinked}/{plan.stats.interestRows}{plan.settings.cycleStartDay ? ` · siklus tgl ${plan.settings.cycleStartDay}` : ''}</p>
          {plan.stats.unmappedPairs.length > 0 && <p className="muted">Belum dipetakan: {plan.stats.unmappedPairs.join(', ')}</p>}
          <div className="overline" style={{ margin: '10px 0 4px' }}>Tipe akun (cek dulu)</div>
          {plan.accounts.map((a) => <div key={a.id} className="lrow"><span className="t1">{a.name}</span>
            <select className="select" style={{ width: 160 }} value={types[a.name]} onChange={(e) => setTypes({ ...types, [a.name]: e.target.value as AccountType })}>
              {(Object.keys(ACCOUNT_TYPE_LABEL) as AccountType[]).map((t) => <option key={t} value={t}>{ACCOUNT_TYPE_LABEL[t]}</option>)}</select></div>)}
          <p className="muted">Kontak = orang (transfer ke sini dihitung "Utang Personal"). Paylater = belanja + bunga + tagihan.</p>
          <button className="btn pri block" disabled={!!busy} onClick={doImport}>Import sekarang</button>
        </div>}
        {lastBatch && <button className="btn danger block" style={{ marginTop: 10 }} onClick={async () => { const n = await rollbackImport(lastBatch); setLastBatch(null); await app.refresh(); toast(`${fmt(n)} transaksi import dibatalkan`); }}>Batalkan import terakhir</button>}
      </section>
    </>
  );
}
