import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../data/store';
import { monthly, trend, movement, composition, recap, paylater, health, interestTotal, groupName } from '../lib/reporting/reports';
import { yearPeriods } from '../lib/reporting/engine';
import { MON, MONTHS, toLocalParts, pad, shortDate } from '../lib/period';
import { compact, fmt, pct } from '../lib/money';
import { BarChart, Donut, Header, LineChart, Money } from '../components/ui';
import { TxRow } from '../components/TxRow';

const LIST: [string, string, string, boolean][] = [
  ['r1', '📗', 'Laporan Bulanan', true], ['r2', '📗', 'Tren Bulanan', true], ['r3', '📗', 'Komposisi', true], ['r4', '📗', 'Rekap Kategori', true],
  ['r5', '📗', 'Detail Kategori', true], ['r6', '📗', 'Paylater & Kartu', true], ['r7', '📗', 'Kesehatan Data', true],
  ['r9', '💧', 'Arus Kas', false], ['r11', '🧾', 'Bunga & Hutang', false], ['r12', '👥', 'Per Anggota & Akun', false], ['r14', '🔁', 'Top Catatan', false],
];

export function Reports() {
  const nav = useNavigate();
  const card = ([k, e, t]: (typeof LIST)[number]) => <button key={k} className="rcard" onClick={() => nav(`/laporan/${k}`)}><span className="e" aria-hidden="true">{e}</span><b>{t}</b><small>{k.toUpperCase()}</small></button>;
  return (
    <>
      <div className="hdr"><h1>Laporan</h1></div>
      <div className="overline" style={{ margin: '6px 0 8px' }}>Seperti di Excel</div>
      <div className="grid2">{LIST.filter((r) => r[3]).map(card)}</div>
      <div className="overline" style={{ margin: '18px 0 8px' }}>Laporan tambahan</div>
      <div className="grid2">{LIST.filter((r) => !r[3]).map(card)}</div>
    </>
  );
}

function YearMonth({ year, setYear, month, setMonth, allowYear = true }: { year: number; setYear: (y: number) => void; month?: number | null; setMonth?: (m: number | null) => void; allowYear?: boolean }) {
  const thisYear = new Date().getFullYear();
  return <div className="chips" style={{ marginBottom: 12 }}>
    <select className="chip" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Tahun">{Array.from({ length: 6 }, (_, i) => thisYear + 1 - i).map((y) => <option key={y} value={y}>{y}</option>)}</select>
    {setMonth && <select className="chip" value={month ?? ''} onChange={(e) => setMonth(e.target.value === '' ? null : Number(e.target.value))} aria-label="Bulan">
      {allowYear && <option value="">Setahun penuh</option>}{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>}
  </div>;
}

export function ReportView() {
  const { kode = 'r1' } = useParams();
  const app = useApp();
  const nav = useNavigate();
  const { rows, ctx, master, currentPeriod } = app;
  const [year, setYear] = useState(Number(currentPeriod.slice(0, 4)));
  const [month, setMonth] = useState<number | null>(Number(currentPeriod.slice(5, 7)));
  const [drill, setDrill] = useState<{ title: string; ids: string[] } | null>(null);
  useEffect(() => { app.ensureYear(year - (kode === 'r2' ? 1 : 0)); }, [year, kode]); // eslint-disable-line react-hooks/exhaustive-deps
  const period = month ? `${year}-${pad(month)}` : null;
  const title = LIST.find((r) => r[0] === kode)?.[2] ?? 'Laporan';
  const back = () => (drill ? setDrill(null) : nav('/laporan'));
  const c = ctx!;
  const show = (t: string, ids: string[]) => setDrill({ title: t, ids });

  const content = useMemo(() => {
    if (kode === 'r1') {
      const p = period ?? currentPeriod;
      const m = monthly(rows, c, p);
      return <>
        <section className="card"><div className="overline">Pengeluaran {MONTHS[Number(p.slice(5)) - 1]} {p.slice(0, 4)}</div><div className="muted">{shortDate(m.range.start)} s/d {shortDate(m.range.end)}</div>
          <div className="grid2" style={{ marginTop: 8 }}><div><span className="muted">Total</span><div className="big" style={{ fontSize: 22 }}><Money v={m.total} /></div></div><div><span className="muted">Transaksi</span><div className="big" style={{ fontSize: 22 }}>{m.count}</div></div></div></section>
        <section className="card"><div className="overline" style={{ marginBottom: 8 }}>Per Kelompok</div>
          <Donut data={topN(m.perKelompok.map((k) => [k.name, k.amount]))} label="Komposisi per Kelompok" />
          <table className="tbl" style={{ marginTop: 10 }}><thead><tr><th>Kelompok</th><th>Jumlah (Rp)</th><th>%</th></tr></thead>
            <tbody>{m.perKelompok.map((k) => <tr key={k.id}><td>{k.name}</td><td className="num click" onClick={() => show(k.name, m.list.filter((r) => r.kelompokId === k.id).map((r) => r.t.id))}>{fmt(k.amount)}</td><td className="num">{pct(k.pct)}</td></tr>)}</tbody>
            <tfoot><tr><td>Total</td><td className="num">{fmt(m.total)}</td><td>100%</td></tr></tfoot></table></section>
        <section className="card"><div className="overline" style={{ marginBottom: 6 }}>Transaksi ({m.count})</div>
          <div className="scrollx"><table className="tbl"><thead><tr><th>No</th><th>Tanggal</th><th>Akun</th><th>Category</th><th>Subcategory</th><th>Catatan</th><th>Jumlah</th><th>Tipe</th><th>Kategori</th><th>Kelompok</th></tr></thead>
            <tbody>{m.list.slice(0, 500).map((r, i) => { const p2 = toLocalParts(r.t.occurred_at, master!.household.timezone);
              return <tr key={r.t.id}><td>{i + 1}</td><td>{`${pad(p2.d)}/${pad(p2.m)} ${pad(p2.h)}:${pad(p2.mi)}`}</td><td>{r.account.name}</td><td>{r.t.type === 'transfer' ? r.toAccount?.name : r.parent?.name ?? r.category?.name}</td><td>{r.parent ? r.category?.name : ''}</td><td>{r.t.note}</td><td className="num">{fmt(r.t.amount)}</td><td>{r.t.type === 'transfer' ? 'Transfer-Out' : 'Expense'}</td><td>{r.kategori}</td><td>{groupName(c, r.kelompokId)}</td></tr>; })}</tbody></table></div>
          {m.list.length > 500 && <p className="muted">Menampilkan 500 baris pertama.</p>}</section>
      </>;
    }
    if (kode === 'r2') {
      const t = trend(rows, c, year);
      const groups = [...master!.groups].sort((a, b) => a.sort_order - b.sort_order);
      return <>
        <div className="card grid3"><div><span className="muted">Total</span><b><Money v={t.total} compact /></b></div><div><span className="muted">Rata²/bln</span><b><Money v={t.average} compact /></b></div><div><span className="muted">Tertinggi</span><b>{t.highest.total ? MONTHS[Number(t.highest.period.slice(5)) - 1] : '–'}</b></div></div>
        <section className="card"><div className="overline" style={{ marginBottom: 6 }}>Total pengeluaran per bulan</div><BarChart labels={MON} values={t.months.map((m) => m.total)} label={`Total pengeluaran per bulan ${year}`} /></section>
        <section className="card"><div className="scrollx"><table className="tbl"><thead><tr><th>Bulan</th><th>Mulai</th><th>Sampai</th><th>Total (Rp)</th><th>Trx</th><th>vs bln lalu</th></tr></thead>
          <tbody>{t.months.map((m, i) => <tr key={m.period}><td>{MONTHS[i]}</td><td>{shortDate(m.range.start)}</td><td>{shortDate(m.range.end)}</td><td className="num">{fmt(m.total)}</td><td className="num">{m.count}</td>
            <td className="num" style={{ color: m.vsPrev === null ? undefined : m.vsPrev > 0 ? 'var(--danger)' : 'var(--income)' }}>{m.vsPrev === null ? '–' : (m.vsPrev > 0 ? '+' : '') + pct(m.vsPrev)}</td></tr>)}</tbody>
          <tfoot><tr><td>Total</td><td /><td /><td className="num">{fmt(t.total)}</td><td className="num">{t.totalTx}</td><td /></tr><tr><td>Rata-rata</td><td colSpan={2} className="muted">÷ {t.activeMonths} bln</td><td className="num">{fmt(t.average)}</td><td /><td /></tr></tfoot></table></div></section>
        <Movement year={year} groups={groups} />
      </>;
    }
    if (kode === 'r3') {
      const comp = composition(rows, c, period ? [period] : yearPeriods(year));
      return <>
        <section className="card"><div className="overline">Total</div><div className="big" style={{ fontSize: 24 }}><Money v={comp.total} /></div></section>
        <section className="card"><div className="overline" style={{ marginBottom: 8 }}>Per kategori (8 terbesar + lainnya)</div><Donut data={comp.pieKategori} label="Per kategori" /></section>
        <section className="card"><div className="overline" style={{ marginBottom: 8 }}>Per kelompok</div><Donut data={comp.pieKelompok} label="Per kelompok" /></section>
        <section className="card"><div className="overline" style={{ marginBottom: 6 }}>Peringkat kategori</div><table className="tbl"><thead><tr><th># Kategori</th><th>Jumlah</th><th>%</th></tr></thead>
          <tbody>{comp.ranking.map((r, i) => <tr key={r.kategori + r.kelompokId}><td>{i + 1}. {r.kategori}<div className="t2">{r.kelompok}</div></td><td className="num">{fmt(r.amount)}</td><td className="num">{pct(r.pct)}</td></tr>)}</tbody></table></section>
      </>;
    }
    if (kode === 'r4' || kode === 'r5') {
      const r = recap(rows, c, year);
      const max = Math.max(1, ...r.groups.flatMap((g) => g.monthly));
      const heat = (v: number) => (v ? `color-mix(in srgb, var(--primary) ${Math.round(4 + (v / max) * 40)}%, var(--surface))` : undefined);
      const groups = r.groups.filter((g) => g.total > 0 || kode === 'r4');
      return <>
        <section className="card" style={{ padding: '12px 0 12px 12px' }}><div className="scrollx" style={{ margin: 0, padding: 0 }}><table className="tbl">
          <thead><tr><th>{kode === 'r4' ? 'Kelompok' : 'Kelompok / Kategori'}</th>{MON.map((m) => <th key={m}>{m}</th>)}<th>Total</th><th>Rata²</th>{kode === 'r5' && <th>%</th>}</tr></thead>
          <tbody>{groups.map((g) => kode === 'r4'
            ? <tr key={g.id}><td>{g.name}</td>{g.monthly.map((v, i) => <td key={i} className="num" style={{ background: heat(v) }}>{v ? compact(v) : '–'}</td>)}<td className="num"><b>{compact(g.total)}</b></td><td className="num">{compact(g.average)}</td></tr>
            : [...g.kategori.map((k) => <tr key={g.id + k.kategori}><td style={{ paddingLeft: 14 }}>{k.kategori}</td>{k.monthly.map((v, i) => <td key={i} className="num">{v ? compact(v) : '–'}</td>)}<td className="num">{compact(k.total)}</td><td className="num">{compact(k.average)}</td><td className="num">{pct(k.pct)}</td></tr>),
              <tr key={g.id + 'sub'} style={{ fontWeight: 800 }}><td>Subtotal {g.name}</td>{g.monthly.map((v, i) => <td key={i} className="num">{v ? compact(v) : '–'}</td>)}<td className="num">{compact(g.total)}</td><td className="num">{compact(g.average)}</td><td className="num">{pct(g.pct)}</td></tr>])}</tbody>
          <tfoot><tr><td>TOTAL</td>{r.monthlyTotal.map((v, i) => <td key={i} className="num">{compact(v)}</td>)}<td className="num">{compact(r.total)}</td><td className="num">{compact(r.average)}</td>{kode === 'r5' && <td>100%</td>}</tr></tfoot></table></div></section>
        <p className="muted">Rata-rata = total ÷ jumlah bulan yang ada pengeluarannya ({r.activeMonths}).</p>
      </>;
    }
    if (kode === 'r6') return <Paylater year={year} period={period} />;
    if (kode === 'r7') {
      const h = health(rows, c);
      return <>
        <section className="card">{([['🧾', 'Transaksi dimuat', h.total], ['✅', 'Dihitung sebagai pengeluaran', h.counted], ['⇄', 'Transfer antar akun (diabaikan)', h.internal], ['💰', 'Bukan pengeluaran (pemasukan)', h.notExpense], ['⚖️', 'Penyesuaian saldo', h.adjustment], ['👯', 'Dugaan duplikat', h.duplicates]] as const).map(([i, l, v]) => <div key={l} className="row"><span className="ico" style={{ background: 'var(--surface-2)' }}>{i}</span><span className="grow">{l}</span><b className="num">{fmt(v)}</b></div>)}
          <div className="row"><span className="ico" style={{ background: 'var(--surface-2)' }}>⚠︎</span><span className="grow">Belum dipetakan</span><b className="num" style={{ color: h.unmapped.count ? 'var(--danger)' : undefined }}>{h.unmapped.count} · <Money v={h.unmapped.amount} /></b></div></section>
        {h.unmapped.count > 0 && <section className="card"><div className="overline">Belum dipetakan — atur Kelompok kategorinya di menu Kategori</div>
          {h.unmapped.rows.slice(0, 50).map((r) => <TxRow key={r.t.id} t={r.t} />)}
          <button className="btn sec block" onClick={() => nav('/kategori')}>Buka Kategori &amp; Kelompok</button></section>}
        <p className="muted">Data dimuat sejak {app.loadedFrom.slice(0, 10)}. Buka laporan tahun lain untuk memuat data lebih lama.</p>
      </>;
    }
    if (kode === 'r9') {
      const ps = yearPeriods(year);
      // Basis kas: pengeluaran dari akun aset + transfer ke kewajiban/kontak; tanpa belanja di akun kewajiban.
      const inc = ps.map((p) => rows.filter((r) => r.period === p && r.status === 'not_expense' && r.category?.system_key !== 'loan_received').reduce((s, r) => s + r.t.amount, 0));
      const exp = ps.map((p) => rows.filter((r) => r.period === p && r.status === 'counted' && !(r.t.type === 'expense' && ['paylater', 'credit_card'].includes(r.account.type))).reduce((s, r) => s + r.t.amount, 0));
      return <>
        <section className="card"><LineChart labels={MON} series={[{ name: 'Pemasukan', color: '#15803D', values: inc }, { name: 'Pengeluaran (basis kas)', color: '#C62828', values: exp }]} label="Arus kas" /></section>
        <section className="card"><div className="scrollx"><table className="tbl"><thead><tr><th>Bulan</th><th>Pemasukan</th><th>Pengeluaran</th><th>Selisih</th><th>Tabungan</th></tr></thead>
          <tbody>{ps.map((p, i) => <tr key={p}><td>{MON[i]}</td><td className="num">{fmt(inc[i])}</td><td className="num">{fmt(exp[i])}</td><td className="num">{fmt(inc[i] - exp[i])}</td><td className="num">{inc[i] ? pct((inc[i] - exp[i]) / inc[i]) : '–'}</td></tr>)}</tbody></table></div></section>
        <p className="muted">Basis kas: belanja paylater dihitung saat tagihannya dibayar. Pemasukan tanpa pencairan pinjaman.</p>
      </>;
    }
    if (kode === 'r11') {
      const ps = yearPeriods(year);
      const vals = ps.map((p) => interestTotal(rows, (r) => r.period === p));
      const byAcc = new Map<string, number>();
      for (const r of rows) if (r.t.type === 'expense' && r.category?.system_key === 'interest' && r.period.startsWith(`${year}-`)) byAcc.set(r.account.name, (byAcc.get(r.account.name) ?? 0) + r.t.amount);
      return <>
        <section className="card"><div className="overline">Total bunga {year} (semua akun)</div><div className="big"><Money v={vals.reduce((a, b) => a + b, 0)} /></div></section>
        <section className="card"><BarChart labels={MON} values={vals} label="Bunga per bulan" /></section>
        <section className="card">{[...byAcc.entries()].sort((a, b) => b[1] - a[1]).map(([n, v]) => <div key={n} className="row"><span className="grow">{n}</span><Money v={v} /></div>)}</section>
      </>;
    }
    if (kode === 'r12') {
      const set = new Set(period ? [period] : yearPeriods(year));
      const list = rows.filter((r) => r.status === 'counted' && set.has(r.period));
      const byAcc = new Map<string, number>(), byMember = new Map<string, number>();
      for (const r of list) { byAcc.set(r.account.name, (byAcc.get(r.account.name) ?? 0) + r.t.amount); const m = app.members.find((x) => x.user_id === r.t.created_by)?.display_name ?? 'Import / lainnya'; byMember.set(m, (byMember.get(m) ?? 0) + r.t.amount); }
      return <>
        <section className="card"><div className="overline" style={{ marginBottom: 8 }}>Per akun</div><Donut data={topN([...byAcc.entries()])} label="Per akun" /></section>
        <section className="card"><div className="overline" style={{ marginBottom: 8 }}>Per anggota pencatat</div><Donut data={[...byMember.entries()].sort((a, b) => b[1] - a[1])} label="Per anggota" /></section>
      </>;
    }
    if (kode === 'r14') {
      const set = new Set(period ? [period] : yearPeriods(year));
      const m = new Map<string, { note: string; n: number; total: number }>();
      for (const r of rows) if (r.status === 'counted' && set.has(r.period) && r.t.note && !r.t.linked_txn_id) { const k = r.t.note.trim().toLowerCase(); const e = m.get(k) ?? { note: r.t.note.trim(), n: 0, total: 0 }; e.n++; e.total += r.t.amount; m.set(k, e); }
      const top = [...m.values()].sort((a, b) => b.n - a.n).slice(0, 30);
      return <section className="card"><table className="tbl"><thead><tr><th>Catatan</th><th>×</th><th>Total</th><th>Rata²</th></tr></thead>
        <tbody>{top.map((e) => <tr key={e.note}><td>{e.note}</td><td className="num">{e.n}</td><td className="num">{fmt(e.total)}</td><td className="num">{fmt(e.total / e.n)}</td></tr>)}</tbody></table></section>;
    }
    return <p className="muted">Laporan belum tersedia.</p>;
  }, [kode, rows, c, year, period, master, currentPeriod]); // eslint-disable-line react-hooks/exhaustive-deps

  const needsMonth = ['r1', 'r3', 'r6', 'r12', 'r14'].includes(kode);
  return (
    <>
      <Header title={drill ? drill.title : title} back={back} />
      {drill ? <div className="card" style={{ padding: '4px 14px' }}>{app.txns.filter((t) => drill.ids.includes(t.id)).map((t) => <TxRow key={t.id} t={t} />)}</div> : <>
        {kode !== 'r7' && <YearMonth year={year} setYear={setYear} month={needsMonth ? month : undefined} setMonth={needsMonth ? setMonth : undefined} allowYear={kode !== 'r1'} />}
        {content}
      </>}
    </>
  );
}

const topN = (e: [string, number][]): [string, number][] => {
  const s = e.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const rest = s.slice(8).reduce((a, [, v]) => a + v, 0);
  return rest ? [...s.slice(0, 8), ['Lainnya', rest]] : s.slice(0, 8);
};

function Movement({ year, groups }: { year: number; groups: { id: string; name: string }[] }) {
  const { rows } = useApp();
  const [g, setG] = useState(groups.find((x) => x.name === 'HIBURAN')?.id ?? groups[0]?.id);
  const labels = [...new Set(rows.filter((r) => r.status === 'counted' && r.kelompokId === g).map((r) => r.kategori))].sort();
  const [k, setK] = useState('');
  const kat = labels.includes(k) ? k : labels[0] ?? '';
  const mv = movement(rows, year, g, kat);
  return <section className="card"><div className="overline">Pergerakan per kelompok / kategori</div>
    <div className="chips" style={{ margin: '8px 0' }}>
      <select className="chip" value={g} onChange={(e) => setG(e.target.value)}>{groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <select className="chip" value={kat} onChange={(e) => setK(e.target.value)}>{labels.map((l) => <option key={l}>{l}</option>)}</select>
    </div>
    <LineChart labels={MON} series={[{ name: groups.find((x) => x.id === g)?.name ?? '', color: '#BE185D', values: mv.map((m) => m.kelompok) }, { name: kat, color: '#0F766E', values: mv.map((m) => m.kategori) }]} label="Pergerakan" />
    <table className="tbl" style={{ marginTop: 8 }}><thead><tr><th>Bulan</th><th>Kelompok</th><th>Kategori</th><th>Porsi</th></tr></thead>
      <tbody>{mv.map((m, i) => <tr key={m.period}><td>{MON[i]}</td><td className="num">{fmt(m.kelompok)}</td><td className="num">{fmt(m.kategori)}</td><td className="num">{m.share === null ? '–' : pct(m.share)}</td></tr>)}</tbody></table></section>;
}

function Paylater({ year, period }: { year: number; period: string | null }) {
  const { rows, ctx, master } = useApp();
  const accs = master!.accounts.filter((a) => a.type === 'paylater' || a.type === 'credit_card');
  const [sel, setSel] = useState<string>(accs[0]?.id ?? 'all');
  const ids = sel === 'all' ? accs.map((a) => a.id) : [sel];
  const p = paylater(rows, ctx!, ids, year, period ?? undefined);
  const allInterest = interestTotal(rows, (r) => (period ? r.period === period : r.period.startsWith(`${year}-`)));
  if (!accs.length) return <p className="muted">Belum ada akun paylater / kartu kredit.</p>;
  return <>
    <div className="chips" style={{ marginBottom: 12 }}><select className="chip" value={sel} onChange={(e) => setSel(e.target.value)}>{accs.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}<option value="all">Semua akun paylater</option></select></div>
    <section className="card"><div className="overline">Total bunga semua akun · {period ? MONTHS[Number(period.slice(5)) - 1] : year}</div><div className="big" style={{ fontSize: 22 }}><Money v={allInterest} /></div><div className="muted">Jumlah semua transaksi kategori Bunga (paylater + pinjaman)</div></section>
    <div className="card" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      {([['Pemakaian (tanpa bunga)', p.summary.usage], ['Bunga', p.summary.interest], ['Total pemakaian + bunga', p.summary.total], ['Pembayaran tagihan', p.summary.payments]] as const).map(([l, v]) => <div key={l}><span className="muted">{l}</span><b style={{ display: 'block' }}><Money v={v} /></b></div>)}
      <div><span className="muted">Bunga thd pemakaian</span><b style={{ display: 'block' }}>{pct(p.summary.interestRatio)}</b></div><div><span className="muted">Transaksi</span><b style={{ display: 'block' }}>{p.summary.count}</b></div>
    </div>
    <section className="card"><div className="overline" style={{ marginBottom: 6 }}>Pemakaian vs pembayaran tagihan</div><LineChart labels={MON} series={[{ name: 'Pemakaian', color: '#EA580C', values: p.months.map((m) => m.usage) }, { name: 'Pembayaran', color: '#0F766E', values: p.months.map((m) => m.payments) }]} label="Pemakaian vs pembayaran" /></section>
    <section className="card"><div className="overline" style={{ marginBottom: 6 }}>Bunga per bulan</div><LineChart labels={MON} series={[{ name: 'Bunga', color: '#65A30D', values: p.months.map((m) => m.interest) }]} label="Bunga per bulan" h={130} /></section>
    <section className="card"><div className="scrollx"><table className="tbl"><thead><tr><th>Bulan</th><th>Pemakaian</th><th>Bunga</th><th>Total</th><th>Bayar</th><th>Trx</th></tr></thead>
      <tbody>{p.months.map((m, i) => <tr key={m.period}><td>{MON[i]}</td><td className="num">{fmt(m.usage)}</td><td className="num">{fmt(m.interest)}</td><td className="num">{fmt(m.total)}</td><td className="num">{fmt(m.payments)}</td><td className="num">{m.count}</td></tr>)}</tbody></table></div></section>
    <section className="card"><div className="overline" style={{ marginBottom: 8 }}>Komposisi pemakaian + bunga</div><Donut data={p.composition} label="Komposisi pemakaian" />
      <table className="tbl" style={{ marginTop: 10 }}><thead><tr><th>Kategori</th><th>Jumlah</th><th>%</th></tr></thead><tbody>{p.categories.map((k) => <tr key={k.kategori + k.kelompokId}><td>{k.kategori}<div className="t2">{k.kelompok}</div></td><td className="num">{fmt(k.amount)}</td><td className="num">{pct(k.pct)}</td></tr>)}</tbody></table></section>
  </>;
}
