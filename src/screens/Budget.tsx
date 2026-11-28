import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, installmentStatus } from '../data/store';
import { budgetTree, cycleProgress, suggestions, effectiveBudget, type BudgetLine } from '../lib/budget';
import { saveBudgetDefault, saveBudgetOverride } from '../data/api';
import { compact, fmt } from '../lib/money';
import { periodLabel, cycleRange } from '../lib/period';
import { Bar, Header, Money, StatusBadge, useToast } from '../components/ui';
import { PeriodSwitcher } from './Home';

export function Budget() {
  const app = useApp();
  const nav = useNavigate();
  const { master, rows, budgetDefaults, budgetOverrides, installments, today } = app;
  const [period, setPeriod] = useState(app.currentPeriod);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const tree = useMemo(() => budgetTree(master!, rows, period, budgetDefaults, budgetOverrides), [master, rows, period, budgetDefaults, budgetOverrides]);
  const prog = cycleProgress(period, master!.household.cycle_start_day, today);
  const safe = Math.max(0, tree.flexBudget - tree.flexSpent) / prog.left;
  const r = cycleRange(period, master!.household.cycle_start_day);
  const obligations = master!.debts.filter((d) => d.status === 'active' && d.kind === 'installment')
    .flatMap((d) => installmentStatus(d, app.paidByDebt, installments, today).filter((i) => i.due_date >= r.start && i.due_date <= r.end).map((i) => ({ d, i })));

  const line = (l: BudgetLine) => (
    <div key={l.cat.id} className="card" style={{ padding: '12px 14px' }}>
      <button style={{ width: '100%', textAlign: 'left' }} onClick={() => setOpen({ ...open, [l.cat.id]: !open[l.cat.id] })} aria-expanded={!!open[l.cat.id]}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <div className="ico" style={{ width: 34, height: 34, fontSize: 16, background: 'var(--surface-2)' }}>{l.cat.icon}</div>
          <span className="t1 grow">{l.cat.name}</span><StatusBadge spent={l.spent} budget={l.budget} />
        </div>
        <Bar spent={l.spent} budget={l.budget} />
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }} className="t2">
          <span className="num"><Money v={l.spent} /> / <Money v={l.budget!} /></span>
          <span>{l.spent > l.budget! ? <b style={{ color: 'var(--danger)' }}>Lewat <Money v={l.spent - l.budget!} /></b> : <>Sisa <Money v={l.budget! - l.spent} /></>}</span>
        </div>
      </button>
      {open[l.cat.id] && <div style={{ marginTop: 8, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
        {l.children.filter((c) => c.budget || c.spent).map((c) => <div key={c.cat.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0 4px 44px' }}>
          <span>↳ {c.cat.name}</span><span className="num money">{fmt(c.spent)}{c.budget ? ` / ${compact(c.budget)}` : ''}</span></div>)}
        {!l.children.some((c) => c.budget || c.spent) && <p className="muted" style={{ margin: '4px 0 0 44px' }}>Belum ada pengeluaran.</p>}
      </div>}
    </div>
  );

  return (
    <>
      <Header title="Budget" right={<button className="iconbtn" onClick={() => nav('/budget/atur')} aria-label="Atur budget">✏️</button>} />
      <PeriodSwitcher period={period} setPeriod={setPeriod} />
      <section className="card"><div className="overline">Ringkasan</div>
        <div className="big" style={{ fontSize: 24 }}><Money v={tree.totalSpent} /> <span className="muted" style={{ fontSize: 14 }}>/ <Money v={tree.totalBudget} /></span></div>
        <div style={{ margin: '8px 0' }}><Bar spent={tree.totalSpent} budget={tree.totalBudget} /></div>
        <div className="muted">Sisa <Money v={tree.totalBudget - tree.totalSpent} />{period === app.currentPeriod && <> · aman <Money v={safe} />/hari · {prog.left} hari lagi</>}</div>
      </section>
      <div className="overline" style={{ margin: '4px 0 8px' }}>Per kategori &amp; subkategori</div>
      {tree.budgeted.length ? tree.budgeted.map(line) : <div className="empty"><div className="e">🎯</div><p>Belum ada budget untuk {periodLabel(period)}.</p><button className="btn pri" onClick={() => nav('/budget/atur')}>Atur budget</button></div>}
      {tree.unbudgeted.length > 0 && <>
        <div className="overline" style={{ margin: '16px 0 6px' }}>Tanpa budget</div>
        <div className="card" style={{ padding: '4px 14px' }}>{tree.unbudgeted.map((l) => <div key={l.cat.id} className="row"><div className="ico" style={{ background: 'var(--surface-2)' }}>{l.cat.icon}</div><span className="grow t1">{l.cat.name}</span><span className="amt"><Money v={l.spent} /></span></div>)}</div>
      </>}
      {obligations.length > 0 && <>
        <div className="overline" style={{ margin: '16px 0 6px' }}>Kewajiban tetap (dari Hutang)</div>
        <div className="card" style={{ padding: '4px 14px' }}>{obligations.map(({ d, i }) => <button key={i.id} className="row" style={{ width: '100%', textAlign: 'left' }} onClick={() => nav(`/hutang/${d.id}`)}><div className="ico" style={{ background: 'var(--surface-2)' }}>🧾</div><div className="grow"><div className="t1">{d.name}</div><div className="t2">Jatuh tempo {i.due_date.slice(8)}/{i.due_date.slice(5, 7)}</div></div><span className={`badge ${i.status === 'paid' ? '' : i.status === 'late' ? 'over' : 'gray'}`}>{i.status === 'paid' ? '✓ Lunas' : i.status === 'late' ? 'Terlambat' : 'Belum'}</span><span className="amt"><Money v={i.amount_due} compact /></span></button>)}</div>
      </>}
    </>
  );
}

export function BudgetEdit() {
  const app = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const { master, rows, budgetDefaults, budgetOverrides, householdId } = app;
  const period = app.currentPeriod;
  const [scope, setScope] = useState<'default' | 'month'>('default');
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(master!.categories.filter((c) => c.kind === 'expense').map((c) => { const b = effectiveBudget(period, c.id, budgetDefaults, budgetOverrides); return [c.id, b ? fmt(b) : '']; })));
  const [busy, setBusy] = useState(false);
  const parents = master!.categories.filter((c) => c.kind === 'expense' && !c.parent_id && !c.archived_at && c.system_key !== 'adjustment').sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const parse = (s: string) => (s.trim() === '' ? null : Number(s.replace(/\D/g, '')) || 0);
  const total = parents.reduce((s, p) => s + (parse(vals[p.id] ?? '') ?? master!.categories.filter((c) => c.parent_id === p.id).reduce((a, c) => a + (parse(vals[c.id] ?? '') ?? 0), 0)), 0);
  const setAll = (k: 'last' | 'avg3') => { const n = { ...vals }; for (const p of parents) { const s = suggestions(rows, period, p.id)[k]; n[p.id] = s ? fmt(s) : ''; } setVals(n); };
  const save = async () => {
    setBusy(true);
    try {
      for (const c of master!.categories.filter((x) => x.kind === 'expense')) {
        const v = parse(vals[c.id] ?? '');
        const cur = scope === 'default' ? budgetDefaults.find((b) => b.category_id === c.id)?.amount ?? null : budgetOverrides.find((b) => b.period === period && b.category_id === c.id)?.amount ?? null;
        if (v === cur) continue;
        if (scope === 'default') await saveBudgetDefault(householdId!, c.id, v);
        else await saveBudgetOverride(householdId!, period, c.id, v);
      }
      await app.refresh(); toast('Budget tersimpan'); nav('/budget');
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const input = (id: string, label: string) => (
    <label className="field" style={{ margin: 0, minHeight: 40, width: 150 }}><span className="muted">Rp</span>
      <input inputMode="numeric" aria-label={`Budget ${label}`} value={vals[id] ?? ''} placeholder="0" style={{ textAlign: 'right', minHeight: 38 }}
        onChange={(e) => { const d = e.target.value.replace(/\D/g, ''); setVals({ ...vals, [id]: d ? fmt(Number(d)) : '' }); }} /></label>
  );
  return (
    <>
      <Header title="Atur budget" back={() => nav('/budget')} right={<button className="link" disabled={busy} onClick={save}>{busy ? 'Menyimpan…' : 'Simpan'}</button>} />
      <div className="seg"><button aria-selected={scope === 'default'} onClick={() => setScope('default')}>Setiap bulan</button><button aria-selected={scope === 'month'} onClick={() => setScope('month')}>{periodLabel(period)} saja</button></div>
      <div className="chips" style={{ marginBottom: 12 }}><button className="chip" onClick={() => setAll('last')}>⧉ Salin dari bulan lalu</button><button className="chip" onClick={() => setAll('avg3')}>≈ Isi dari rata-rata 3 bulan</button></div>
      {parents.map((p) => {
        const s = suggestions(rows, period, p.id);
        const subs = master!.categories.filter((c) => c.parent_id === p.id && !c.archived_at);
        return <div key={p.id} className="card" style={{ padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ fontSize: 20 }}>{p.icon}</span><span className="grow t1">{p.name}</span>{input(p.id, p.name)}</div>
          <div className="chips" style={{ marginTop: 8 }}>
            {[['Bulan lalu', s.last], ['Rata² 3 bln', s.avg3], ['Rata² 6 bln', s.avg6]].map(([l, v]) => <button key={l as string} className="chip" style={{ minHeight: 28, fontSize: 12 }} onClick={() => setVals({ ...vals, [p.id]: (v as number) ? fmt(v as number) : '' })}>{l} {compact(v as number)}</button>)}
          </div>
          {subs.length > 0 && <details style={{ marginTop: 8 }}><summary className="muted" style={{ cursor: 'pointer' }}>Budget per subkategori (opsional)</summary>
            {subs.map((c) => <div key={c.id} className="lrow"><span style={{ paddingLeft: 30 }}>↳ {c.name}</span>{input(c.id, c.name)}</div>)}</details>}
        </div>;
      })}
      <div className="card" style={{ position: 'sticky', bottom: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span className="muted">Total budget</span><b><Money v={total} /></b><button className="btn pri" style={{ padding: '0 18px' }} disabled={busy} onClick={save}>Simpan</button></div>
    </>
  );
}
