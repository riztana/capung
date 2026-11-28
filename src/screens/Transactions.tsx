import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../data/store';
import { cycleRange, dayLabel, addDaysIso } from '../lib/period';
import { compact } from '../lib/money';
import { Money } from '../components/ui';
import { TxRow } from '../components/TxRow';
import { PeriodSwitcher } from './Home';

type Filter = 'all' | 'expense' | 'income' | 'transfer' | 'paylater';

export function Transactions() {
  const app = useApp();
  const { master, rows, today } = app;
  const [period, setPeriod] = useState(app.currentPeriod);
  const [view, setView] = useState<'list' | 'cal'>('list');
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [limit, setLimit] = useState(150);
  useEffect(() => { app.ensureYear(Number(period.slice(0, 4))); }, [period]); // eslint-disable-line react-hooks/exhaustive-deps

  const inPeriod = useMemo(() => rows.filter((r) => r.period === period), [rows, period]);
  const ql = q.trim().toLowerCase();
  const list = useMemo(() => inPeriod.filter((r) => !r.t.linked_txn_id).filter((r) => {
    if (filter === 'paylater' && !(r.account.type === 'paylater' || r.account.type === 'credit_card')) return false;
    if (filter !== 'all' && filter !== 'paylater' && r.t.type !== filter) return false;
    if (day && r.localDate !== day) return false;
    if (!ql) return true;
    return [r.t.note, r.category?.name, r.parent?.name, r.account.name, r.toAccount?.name, String(r.t.amount)].some((x) => x?.toLowerCase().includes(ql));
  }).sort((a, b) => b.t.occurred_at.localeCompare(a.t.occurred_at)), [inPeriod, filter, ql, day]);

  const income = inPeriod.filter((r) => r.status === 'not_expense').reduce((s, r) => s + r.t.amount, 0);
  const expense = inPeriod.filter((r) => r.status === 'counted').reduce((s, r) => s + r.t.amount, 0);
  const dayTotals = useMemo(() => { const m = new Map<string, number>(); for (const r of inPeriod) if (r.status === 'counted') m.set(r.localDate, (m.get(r.localDate) ?? 0) + r.t.amount); return m; }, [inPeriod]);
  const days = [...new Set(list.slice(0, limit).map((r) => r.localDate))];

  let calendar = null;
  if (view === 'cal') {
    const { start, end } = cycleRange(period, master!.household.cycle_start_day);
    const cells = [];
    const lead = (new Date(`${start}T00:00:00Z`).getUTCDay() + 6) % 7;
    for (let i = 0; i < lead; i++) cells.push(<div key={`l${i}`} />);
    const max = Math.max(1, ...dayTotals.values());
    for (let d = start; d <= end; d = addDaysIso(d, 1)) {
      const v = dayTotals.get(d) ?? 0;
      cells.push(<button key={d} className={`d ${d === today ? 'today' : ''} ${d > today ? 'future' : ''}`} onClick={() => { setDay(day === d ? null : d); setView('list'); }}
        style={{ background: v ? `color-mix(in srgb, var(--primary) ${Math.round(8 + (v / max) * 40)}%, var(--surface))` : undefined }} aria-label={`${dayLabel(d)} ${v ? compact(v) : 'tidak ada pengeluaran'}`}>
        <b>{Number(d.slice(8))}</b><span className="num money">{v ? compact(v) : ''}</span></button>);
    }
    calendar = <div className="card"><div className="cal">{['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((h) => <div key={h} className="h">{h}</div>)}{cells}</div><p className="muted" style={{ margin: '10px 0 0' }}>Warna = besar pengeluaran harian. Ketuk tanggal untuk melihat transaksinya.</p></div>;
  }

  return (
    <>
      <div className="hdr"><h1>Transaksi</h1><button className="iconbtn" onClick={() => setShowSearch(!showSearch)} aria-label="Cari">🔍</button></div>
      <PeriodSwitcher period={period} setPeriod={(p) => { setPeriod(p); setDay(null); }} />
      {showSearch && <label className="field" style={{ marginTop: 0, marginBottom: 10 }}><span>🔍</span><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari catatan, kategori, akun, nominal" /></label>}
      <div className="card grid3"><div><span className="muted">Pemasukan</span><b style={{ color: 'var(--income)' }}><Money v={income} compact /></b></div><div><span className="muted">Pengeluaran</span><b><Money v={expense} compact /></b></div><div><span className="muted">Selisih</span><b><Money v={income - expense} compact /></b></div></div>
      <div className="seg" role="tablist"><button role="tab" aria-selected={view === 'list'} onClick={() => setView('list')}>Daftar</button><button role="tab" aria-selected={view === 'cal'} onClick={() => setView('cal')}>Kalender</button></div>
      {view === 'list' && <div className="chips" style={{ marginBottom: 4 }}>
        {([['all', 'Semua'], ['expense', 'Pengeluaran'], ['income', 'Pemasukan'], ['transfer', 'Transfer'], ['paylater', 'Paylater']] as const).map(([k, l]) => <button key={k} className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
        {day && <button className="chip" aria-pressed onClick={() => setDay(null)}>{dayLabel(day)} ✕</button>}
      </div>}
      {calendar}
      {view === 'list' && (list.length === 0 ? <div className="empty"><div className="e">🗒️</div><p>Belum ada transaksi di sini. Ketuk ＋ untuk mencatat.</p></div> :
        <>
          {days.map((d) => <div key={d}>
            <div className="dayhdr"><span>{dayLabel(d)}</span><span className="num money">−{compact(dayTotals.get(d) ?? 0)}</span></div>
            <div className="card" style={{ padding: '4px 14px' }} role="list">{list.slice(0, limit).filter((r) => r.localDate === d).map((r) => <TxRow key={r.t.id} t={r.t} />)}</div>
          </div>)}
          {list.length > limit && <button className="btn sec block" onClick={() => setLimit(limit + 200)}>Tampilkan lebih banyak ({list.length - limit} lagi)</button>}
        </>)}
    </>
  );
}
