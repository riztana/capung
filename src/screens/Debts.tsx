import type React from 'react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp, debtPaid, installmentStatus } from '../data/store';
import { saveAccount, saveDebt, createAccount, ensureDebtCategory } from '../data/api';
import { dayLabel } from '../lib/period';
import { compact, rp } from '../lib/money';
import { Header, Money, Sheet, useToast } from '../components/ui';
import { TxRow } from '../components/TxRow';
import { useQuickAdd } from '../components/QuickAdd';
import { interestTotal } from '../lib/reporting/reports';
import type { Debt } from '../lib/types';

export function Debts() {
  const app = useApp();
  const nav = useNavigate();
  const qa = useQuickAdd();
  const { master, installments, today, rows } = app;
  const [tab, setTab] = useState<'active' | 'done'>('active');
  const [adding, setAdding] = useState(false);
  const bal = app.balances;
  const year = today.slice(0, 4);
  const interestYear = interestTotal(rows, (r) => r.period.startsWith(year));
  const liabAccs = master!.accounts.filter((a) => (a.type === 'paylater' || a.type === 'credit_card') && !a.archived_at);
  const contacts = master!.accounts.filter((a) => a.type === 'contact' && !a.archived_at);
  const loans = master!.debts.filter((d) => d.kind === 'installment' && (tab === 'active' ? d.status === 'active' && d.opening_outstanding - debtPaid(d, app.paidByDebt) > 0 : d.status !== 'active' || d.opening_outstanding - debtPaid(d, app.paidByDebt) <= 0));
  const totalDebt = liabAccs.reduce((s, a) => s + Math.max(0, -(bal.get(a.id) ?? 0)), 0) + master!.debts.filter((d) => d.kind === 'installment' && d.status === 'active').reduce((s, d) => s + Math.max(0, d.opening_outstanding - debtPaid(d, app.paidByDebt)), 0) + contacts.reduce((s, a) => s + Math.max(0, -(bal.get(a.id) ?? 0)), 0);
  const recv = contacts.reduce((s, a) => s + Math.max(0, bal.get(a.id) ?? 0), 0);

  return (
    <>
      <Header title="Hutang & Piutang" back={() => nav('/')} right={<button className="iconbtn" onClick={() => setAdding(true)} aria-label="Tambah hutang">＋</button>} />
      <section className="card"><div className="overline">Total hutang</div><div className="big"><Money v={totalDebt} /></div>
        <div className="muted">Piutang <Money v={recv} /> · bunga {year} (semua akun) <Money v={interestYear} /></div></section>
      <div className="seg"><button aria-selected={tab === 'active'} onClick={() => setTab('active')}>Aktif</button><button aria-selected={tab === 'done'} onClick={() => setTab('done')}>Lunas</button></div>
      {tab === 'active' && liabAccs.length > 0 && <><div className="overline" style={{ margin: '14px 0 6px' }}>Paylater &amp; kartu</div>
        {liabAccs.map((a) => { const out = Math.max(0, -(bal.get(a.id) ?? 0)); const lim = a.credit_limit ?? 0;
          return <button key={a.id} className="card" style={{ width: '100%', textAlign: 'left', display: 'block' }} onClick={() => nav(`/hutang/acc-${a.id}`)}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><div className="ico" style={{ background: 'var(--surface-2)' }}>{a.icon}</div><div className="grow"><div className="t1">{a.name}</div><div className="t2">{lim ? `Limit terpakai ${Math.round((out / lim) * 100)}% dari ${compact(lim)}` : 'Paylater'}{a.due_day ? ` · jatuh tempo tgl ${a.due_day}` : ''}</div></div></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', margin: '10px 0 6px' }}><span className="muted">Sisa tagihan</span><b><Money v={out} /></b></div>
            {lim > 0 && <div className="bar"><i style={{ width: `${Math.min(100, (out / lim) * 100)}%` }} /></div>}</button>; })}</>}
      <div className="overline" style={{ margin: '14px 0 6px' }}>Cicilan / pinjaman</div>
      {loans.length === 0 && <p className="muted">{tab === 'active' ? 'Belum ada cicilan aktif. Pinjaman baru: Pemasukan → pilih akun bertipe Hutang.' : 'Belum ada yang lunas.'}</p>}
      {loans.map((d) => { const paid = debtPaid(d, app.paidByDebt), out = Math.max(0, d.opening_outstanding - paid); const sch = installmentStatus(d, app.paidByDebt, installments, today); const next = sch.find((i) => i.status !== 'paid');
        return <button key={d.id} className="card" style={{ width: '100%', textAlign: 'left', display: 'block' }} onClick={() => nav(`/hutang/${d.id}`)}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><div className="ico" style={{ background: 'var(--surface-2)' }}>🧾</div><div className="grow"><div className="t1">{d.name}</div><div className="t2">{next ? `Cicilan ke-${next.seq}/${sch.length} · ${dayLabel(next.due_date)}` : sch.length ? 'Semua cicilan lunas' : 'Tanpa jadwal'}</div></div>
            {next?.status === 'late' ? <span className="badge over">Terlambat</span> : next?.status === 'due' ? <span className="badge warn">◔ Segera</span> : <span className="badge gray">{out ? 'Lancar' : 'Lunas'}</span>}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', margin: '10px 0 6px' }}><span className="muted">Sisa</span><b><Money v={out} /></b></div>
          <div className="bar"><i style={{ width: `${d.opening_outstanding ? (paid / d.opening_outstanding) * 100 : 0}%` }} /></div></button>; })}
      {tab === 'active' && contacts.length > 0 && <><div className="overline" style={{ margin: '14px 0 6px' }}>Pribadi</div>
        <div className="card" style={{ padding: '4px 14px' }}>{contacts.map((a) => { const b = bal.get(a.id) ?? 0;
          return <button key={a.id} className="row" style={{ width: '100%', textAlign: 'left' }} onClick={() => nav(`/hutang/acc-${a.id}`)}><div className="ico" style={{ background: 'var(--surface-2)' }}>{a.icon}</div><div className="grow"><div className="t1">{a.name}</div><div className="t2">{b < 0 ? 'Saya berhutang' : b > 0 ? 'Dia berhutang' : 'Lunas'}</div></div><span className="amt"><Money v={Math.abs(b)} /></span></button>; })}</div></>}
      {adding && <NewDebt onClose={() => setAdding(false)} onLoan={(accId) => { setAdding(false); qa({ type: 'income', accountId: accId }); }} />}
    </>
  );
}

function NewDebt({ onClose, onLoan }: { onClose: () => void; onLoan: (accountId: string) => void }) {
  const app = useApp();
  const toast = useToast();
  const [kind, setKind] = useState<'loan' | 'paylater' | 'contact' | 'existing'>('loan');
  const [name, setName] = useState('');
  const [limit, setLimit] = useState('');
  const [pct, setPct] = useState('9.5');
  const [remaining, setRemaining] = useState('');
  const [inst, setInst] = useState('');
  const [n, setN] = useState('12');
  const [due, setDue] = useState(app.today);
  const [busy, setBusy] = useState(false);
  const num = (s: string) => Number(s.replace(/[^\d]/g, '')) || 0;
  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const hh = app.householdId!;
      if (kind === 'paylater') await saveAccount(hh, { name: name.trim(), type: 'paylater', credit_limit: num(limit) || null, default_interest_pct: Number(pct.replace(',', '.')) || 0 });
      else if (kind === 'contact') await saveAccount(hh, { name: name.trim(), type: 'contact' });
      else if (kind === 'loan') { const id = await createAccount(hh, { name: name.trim(), type: 'loan' }); await app.refresh(); onLoan(id); return; }
      else {
        // Hutang lama berjalan (mis. KPR): akun Hutang + sisa awal + jadwal
        const accId = await createAccount(hh, { name: name.trim(), type: 'loan' });
        const count = Math.max(1, num(n)), amount = num(inst);
        const schedule = amount ? Array.from({ length: count }, (_, i) => { const [y, m, d] = due.split('-').map(Number); const t = y * 12 + m - 1 + i; return { due_date: `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-${String(Math.min(d, 28)).padStart(2, '0')}`, amount_due: amount }; }) : [];
        await saveDebt(hh, { name: name.trim(), kind: 'installment', account_id: accId, opening_outstanding: num(remaining) || amount * count, installment_amount: amount || null, start_date: app.today, payment_style: 'expense', payment_category_id: await ensureDebtCategory(hh, app.master!.categories, /kpr/i.test(name) ? 'KPR' : `Fintech ${app.me?.display_name ?? ''}`.trim(), app.master!.household.debt_report_group_id), payment_note: name.trim() } as Partial<Debt> & { name: string; kind: 'installment' }, schedule);
      }
      await app.refresh(); toast('Tersimpan'); onClose();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Tambah hutang" onClose={onClose} foot={<button className="btn pri block" style={{ margin: '12px 0' }} disabled={busy || !name.trim()} onClick={save}>{kind === 'loan' ? 'Lanjut ke Pemasukan' : 'Simpan'}</button>}>
      <div className="stack">
        {([['loan', '💚 Pinjaman baru', 'Uang pinjaman masuk lalu diteruskan ke rekening utama; jadwal cicilan dibuat otomatis'], ['existing', '🏠 Cicilan yang sudah berjalan', 'Mis. KPR: isi sisa hutang & jadwal'], ['paylater', '🛍️ Paylater / kartu kredit', 'Belanja dengan akun ini + bunga otomatis'], ['contact', '🤝 Hutang/piutang pribadi', 'Dengan orang (mis. Ongky)']] as const).map(([k, t, d]) =>
          <button key={k} className="radio" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}><span className="dot" /><span><b>{t}</b><br /><span className="muted">{d}</span></span></button>)}
      </div>
      <label className="label">Nama {kind === 'contact' ? 'orang' : 'akun / hutang'}</label>
      <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'loan' ? 'mis. Gopay pinjam' : kind === 'existing' ? 'mis. KPR BCA' : kind === 'paylater' ? 'mis. Shopee paylater' : 'mis. Ongky'} />
      {kind === 'paylater' && <div className="formrow"><div><label className="label">Limit (Rp)</label><input className="input" inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value)} /></div><div><label className="label">Bunga default %</label><input className="input" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} /></div></div>}
      {kind === 'existing' && <>
        <div className="formrow"><div><label className="label">Cicilan / bulan</label><input className="input" inputMode="numeric" value={inst} onChange={(e) => setInst(e.target.value)} /></div><div><label className="label">Sisa berapa kali</label><input className="input" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} /></div></div>
        <div className="formrow"><div><label className="label">Jatuh tempo berikutnya</label><input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div><div><label className="label">Sisa hutang (opsional)</label><input className="input" inputMode="numeric" value={remaining} onChange={(e) => setRemaining(e.target.value)} placeholder={rp(num(inst) * num(n))} /></div></div>
      </>}
    </Sheet>
  );
}

export function DebtDetail() {
  const { id = '' } = useParams();
  const app = useApp();
  const nav = useNavigate();
  const qa = useQuickAdd();
  const { master, txns, installments, today, me } = app;
  const bal = app.balances;
  const mainAcc = me?.default_account_id ?? undefined;

  if (id.startsWith('acc-')) {
    const a = master!.accounts.find((x) => x.id === id.slice(4));
    if (!a) return <Header title="Tidak ditemukan" back={() => nav('/hutang')} />;
    const b = bal.get(a.id) ?? 0;
    const hist = txns.filter((t) => !t.linked_txn_id && (t.account_id === a.id || t.to_account_id === a.id)).slice(0, 100);
    const isPay = a.type !== 'contact';
    return (
      <>
        <Header title={`${a.icon ?? ''} ${a.name}`} back={() => nav('/hutang')} />
        <section className="card"><div className="overline">{isPay ? 'Sisa tagihan' : b < 0 ? 'Saya berhutang' : 'Dia berhutang'}</div><div className="big"><Money v={Math.abs(Math.min(0, b)) || (isPay ? 0 : Math.abs(b))} /></div>
          {a.credit_limit ? <div className="muted">Limit <Money v={a.credit_limit} /> · bunga default {a.default_interest_pct.toLocaleString('id-ID')}%</div> : null}</section>
        <div className="list-actions">
          <button className="btn pri" style={{ flex: 1 }} onClick={() => qa({ type: 'transfer', accountId: mainAcc, toAccountId: a.id, amt: String(Math.max(0, -b)) })}>{isPay ? 'Bayar tagihan' : 'Bayar / pinjamkan'}</button>
          {!isPay && <button className="btn sec" style={{ flex: 1 }} onClick={() => qa({ type: 'transfer', accountId: a.id, toAccountId: mainAcc })}>Terima uang</button>}
          {isPay && <button className="btn sec" style={{ flex: 1 }} onClick={() => qa({ type: 'expense', accountId: a.id })}>Belanja</button>}
        </div>
        <div className="overline" style={{ margin: '16px 0 6px' }}>Riwayat</div>
        <div className="card" style={{ padding: '4px 14px' }}>{hist.length ? hist.map((t) => <TxRow key={t.id} t={t} />) : <p className="muted">Belum ada transaksi.</p>}</div>
      </>
    );
  }

  const d = master!.debts.find((x) => x.id === id);
  if (!d) return <Header title="Tidak ditemukan" back={() => nav('/hutang')} />;
  const paid = debtPaid(d, app.paidByDebt), out = Math.max(0, d.opening_outstanding - paid);
  const sch = installmentStatus(d, app.paidByDebt, installments, today);
  const next = sch.find((i) => i.status !== 'paid');
  const payCat = d.payment_category_id ?? undefined;
  const pay = () => {
    const amount = next ? next.amount_due - next.covered : d.installment_amount ?? 0;
    const interest = next?.interest_due && next.covered === 0 ? next.interest_due : 0;
    qa({ type: 'expense', categoryId: payCat, note: d.payment_note ?? d.name, amt: String(Math.max(0, amount - interest)), int: String(interest), intTouched: true, debtId: d.id, accountId: mainAcc });
  };
  const hist = txns.filter((t) => t.debt_id === d.id && !t.linked_txn_id);
  const badge = (s: string) => ({ paid: <span className="badge">✓ Lunas</span>, partial: <span className="badge warn">Sebagian</span>, late: <span className="badge over">Terlambat</span>, due: <span className="badge warn">◔ Jatuh tempo</span>, upcoming: <span className="badge gray">Akan datang</span> } as Record<string, React.ReactElement>)[s];
  return (
    <>
      <Header title={`🧾 ${d.name}`} back={() => nav('/hutang')} />
      <section className="card"><div className="overline">Sisa hutang</div><div className="big"><Money v={out} /></div>
        <div className="muted">Terbayar <Money v={paid} /> dari <Money v={d.opening_outstanding} />{d.principal_amount ? <> · pokok <Money v={d.principal_amount} /> · bunga <Money v={d.opening_outstanding - d.principal_amount} /></> : null}</div>
        <div className="bar" style={{ marginTop: 8 }}><i style={{ width: `${d.opening_outstanding ? (paid / d.opening_outstanding) * 100 : 0}%` }} /></div></section>
      {out > 0 && <button className="btn pri block" onClick={pay}>Bayar {next ? rp(next.amount_due - next.covered) : ''}</button>}
      <div className="overline" style={{ margin: '16px 0 6px' }}>Jadwal ({sch.length})</div>
      <div className="card" style={{ padding: '4px 14px' }}>{sch.length ? sch.map((i) => <div key={i.id} className="row"><div className="grow"><div className="t1">Cicilan ke-{i.seq}</div><div className="t2">{dayLabel(i.due_date)}{i.interest_due ? ` · pokok ${compact(i.principal_due ?? 0)} + bunga ${compact(i.interest_due)}` : ''}</div></div>{badge(i.status)}<span className="amt"><Money v={i.amount_due} compact /></span></div>) : <p className="muted">Tanpa jadwal.</p>}</div>
      <div className="overline" style={{ margin: '16px 0 6px' }}>Riwayat</div>
      <div className="card" style={{ padding: '4px 14px' }}>{hist.length ? hist.map((t) => <TxRow key={t.id} t={t} />) : <p className="muted">Belum ada pembayaran.</p>}</div>
    </>
  );
}
