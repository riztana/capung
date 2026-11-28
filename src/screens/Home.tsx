import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, installmentStatus } from '../data/store';
import { budgetTree, cycleProgress } from '../lib/budget';
import { health } from '../lib/reporting/reports';
import { periodLabel, rangeLabel, shiftPeriod, dayLabel } from '../lib/period';
import { Bar, Money, StatusBadge } from '../components/ui';
import { TxRow } from '../components/TxRow';
import { isAsset } from '../lib/types';
import { useQuickAdd } from '../components/QuickAdd';

export function PeriodSwitcher({ period, setPeriod }: { period: string; setPeriod: (p: string) => void }) {
  const { master } = useApp();
  return <div className="period"><button className="iconbtn" onClick={() => setPeriod(shiftPeriod(period, -1))} aria-label="Siklus sebelumnya">‹</button>
    <div><b>{periodLabel(period)}</b><small>{rangeLabel(period, master!.household.cycle_start_day)}</small></div>
    <button className="iconbtn" onClick={() => setPeriod(shiftPeriod(period, 1))} aria-label="Siklus berikutnya">›</button></div>;
}

export function Home({ openMenu }: { openMenu: () => void }) {
  const app = useApp();
  const nav = useNavigate();
  const qa = useQuickAdd();
  const { master, me, rows, txns, ctx, installments, budgetDefaults, budgetOverrides, today } = app;
  const [period, setPeriod] = useState(app.currentPeriod);
  const [priv, setPriv] = useState(() => localStorage.getItem('capung-priv') === '1');
  const prog = cycleProgress(period, master!.household.cycle_start_day, today);
  const tree = useMemo(() => budgetTree(master!, rows, period, budgetDefaults, budgetOverrides), [master, rows, period, budgetDefaults, budgetOverrides]);
  const spentTotal = rows.filter((r) => r.status === 'counted' && r.period === period).reduce((s, r) => s + r.t.amount, 0);
  const isCurrent = period === app.currentPeriod;
  const safe = Math.max(0, tree.flexBudget - tree.flexSpent) / prog.left;
  const attention = tree.budgeted.filter((l) => l.spent / (l.budget || 1) >= 0.8).sort((a, b) => b.spent / b.budget! - a.spent / a.budget!).slice(0, 3);
  const bal = app.balances;
  const assets = master!.accounts.filter((a) => isAsset(a.type) && !a.archived_at).reduce((s, a) => s + (bal.get(a.id) ?? 0), 0);
  const liab = master!.accounts.filter((a) => !isAsset(a.type)).reduce((s, a) => s + Math.min(0, bal.get(a.id) ?? 0), 0);
  const recv = master!.accounts.filter((a) => a.type === 'contact').reduce((s, a) => s + Math.max(0, bal.get(a.id) ?? 0), 0);
  const hl = ctx ? health(rows, ctx) : null;
  const upcoming = master!.debts.filter((d) => d.status === 'active' && d.kind === 'installment')
    .flatMap((d) => installmentStatus(d, app.paidByDebt, installments, today).filter((i) => i.status !== 'paid').slice(0, 1).map((i) => ({ d, i })))
    .sort((a, b) => a.i.due_date.localeCompare(b.i.due_date)).slice(0, 3);
  const recent = txns.filter((t) => !t.linked_txn_id && !t.deleted_at).slice(0, 5);

  return (
    <div className={priv ? 'priv' : ''}>
      <div className="hdr"><button className="iconbtn" onClick={openMenu} aria-label="Buka menu">☰</button>
        <div style={{ flex: 1, fontWeight: 700 }}>Halo, {me?.display_name ?? ''} 👋</div>
        <button className="iconbtn" onClick={() => { setPriv(!priv); localStorage.setItem('capung-priv', priv ? '0' : '1'); }} aria-pressed={priv} aria-label={priv ? 'Tampilkan nominal' : 'Sembunyikan nominal'}>{priv ? '🙈' : '👁'}</button></div>
      <PeriodSwitcher period={period} setPeriod={setPeriod} />
      {!!hl?.unmapped.count && <div className="banner" role="status">⚠︎ <span className="grow">{hl.unmapped.count} transaksi belum masuk Kelompok</span><button className="link" style={{ color: 'inherit' }} onClick={() => nav('/laporan/r7')}>Perbaiki</button></div>}
      {master!.accounts.length === 0 && <div className="banner">Belum ada akun. <button className="link" onClick={() => nav('/akun')}>Tambah akun</button></div>}

      <section className="card" aria-label="Pengeluaran siklus ini">
        <div className="overline">Pengeluaran siklus {isCurrent ? 'ini' : periodLabel(period)}</div>
        <div className="big"><Money v={spentTotal} /></div>
        {tree.totalBudget > 0 ? <>
          <div className="muted">dari total budget <Money v={tree.totalBudget} /> · {Math.round((tree.totalSpent / tree.totalBudget) * 100)}%</div>
          <div style={{ margin: '10px 0 12px' }}><Bar spent={tree.totalSpent} budget={tree.totalBudget} /></div>
          {isCurrent && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end' }}>
            <div><div className="muted">Aman dibelanjakan</div><div style={{ fontSize: 18, fontWeight: 800 }}><Money v={safe} /><span className="muted"> /hari</span></div></div>
            <div className="muted" style={{ textAlign: 'right' }}>hari ke-{prog.day} dari {prog.days}<br />{prog.left} hari lagi</div></div>}
        </> : <button className="link" style={{ padding: 0 }} onClick={() => nav('/budget/atur')}>Atur budget per kategori ›</button>}
      </section>

      {upcoming.length > 0 && <section className="card"><div className="cardhead"><span className="overline">Cicilan terdekat</span><button className="link" onClick={() => nav('/hutang')}>Semua ›</button></div>
        {upcoming.map(({ d, i }) => <button key={i.id} className="row" style={{ width: '100%', textAlign: 'left' }} onClick={() => nav(`/hutang/${d.id}`)}>
          <div className="ico" style={{ background: 'var(--surface-2)' }}>🧾</div>
          <div className="grow"><div className="t1">{d.name}</div><div className="t2">{i.status === 'late' ? <span className="badge over">Terlambat</span> : i.status === 'due' ? <span className="badge warn">◔ Segera</span> : null} {dayLabel(i.due_date)}</div></div>
          <div className="amt"><Money v={i.amount_due - i.covered} /></div></button>)}
      </section>}

      {attention.length > 0 && <section className="card"><div className="cardhead"><span className="overline">Budget perlu perhatian</span><button className="link" onClick={() => nav('/budget')}>Semua ›</button></div>
        {attention.map((l) => <div key={l.cat.id} style={{ padding: '6px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><span className="t1">{l.cat.icon} {l.cat.name}</span><StatusBadge spent={l.spent} budget={l.budget} /></div>
          <Bar spent={l.spent} budget={l.budget} />
          <div className="t2" style={{ marginTop: 4 }}>{l.spent > l.budget! ? <>Lewat <Money v={l.spent - l.budget!} /></> : <>Sisa <Money v={l.budget! - l.spent} /></>} dari <Money v={l.budget!} /></div></div>)}
      </section>}

      <section className="card"><div className="cardhead"><span className="overline">Saldo</span><button className="link" onClick={() => nav('/akun')}>Akun ›</button></div>
        <div className="grid3"><div><span className="muted">Aset</span><b><Money v={assets} compact /></b></div><div><span className="muted">Hutang</span><b><Money v={-liab} compact /></b></div><div><span className="muted">Bersih</span><b><Money v={assets + liab + recv} compact /></b></div></div>
      </section>

      <section className="card"><div className="cardhead"><span className="overline">Transaksi terbaru</span><button className="link" onClick={() => nav('/transaksi')}>Semua ›</button></div>
        {recent.length ? <div role="list">{recent.map((t) => <TxRow key={t.id} t={t} />)}</div> : <div className="empty"><div className="e">📝</div><p>Belum ada transaksi.</p><button className="btn pri" onClick={() => qa()}>Catat transaksi pertama</button> <button className="btn sec" onClick={() => nav('/data')}>Import data lama</button></div>}
      </section>
    </div>
  );
}
