import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useApp } from '../data/store';
import { createLoan, ensureDebtCategory, hardDelete, softDelete, updateTxn, insertTxns } from '../data/api';
import { supabase } from '../data/supabase';
import { evalExpr, pressKey, prettyExpr, hasOperator, rp, compact, interestSuggest, fmt } from '../lib/money';
import { addDaysIso, addMonthsIso, cyclePeriod, localToUtcIso, shortDate, toLocalParts, ymd, pad } from '../lib/period';
import { spentByCategory } from '../lib/reporting/reports';
import { effectiveBudget } from '../lib/budget';
import { isAsset, type Account, type Category, type Txn, type TxnType } from '../lib/types';
import { Bar, Sheet, catLabel, useToast } from './ui';

export interface QAPreset {
  type?: TxnType; accountId?: string; toAccountId?: string; categoryId?: string; note?: string;
  amt?: string; int?: string; intTouched?: boolean; debtId?: string; edit?: Txn; date?: string;
}
const QACtx = createContext<(p?: QAPreset) => void>(() => {});
export const useQuickAdd = () => useContext(QACtx);

export function QuickAddProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ preset: QAPreset; n: number } | null>(null);
  const open = (p?: QAPreset) => setState((s) => ({ preset: p ?? {}, n: (s?.n ?? 0) + 1 }));
  return <QACtx.Provider value={open}>{children}{state && <QuickAdd key={state.n} preset={state.preset} onClose={() => setState(null)} reopen={open} />}</QACtx.Provider>;
}

type Field = 'amt' | 'int' | 'inst';
const FIELD_NAME: Record<Field, string> = { amt: 'Nominal', int: 'Bunga', inst: 'Cicilan' };
const KEYS = ['1', '2', '3', '÷', '4', '5', '6', '×', '7', '8', '9', '−', '000', '0', '⌫', '+'];

function QuickAdd({ preset, onClose, reopen }: { preset: QAPreset; onClose: () => void; reopen: (p: QAPreset) => void }) {
  const app = useApp();
  const toast = useToast();
  const { master, me, userId, txns, rows, budgetDefaults, budgetOverrides } = app;
  const tz = master!.household.timezone;
  const accounts = master!.accounts.filter((a) => !a.archived_at);
  const accById = new Map(master!.accounts.map((a) => [a.id, a]));
  const catById = new Map(master!.categories.map((c) => [c.id, c]));
  const mainAcc = me?.default_account_id ?? accounts.find((a) => a.type === 'personal')?.id ?? accounts.find((a) => isAsset(a.type))?.id ?? accounts[0]?.id;
  const edit = preset.edit;
  const linkedInterest = edit ? txns.find((t) => t.linked_txn_id === edit.id && t.linked_role === 'interest') : undefined;
  const nowLocal = toLocalParts(edit?.occurred_at ?? Date.now(), tz);

  const [type, setType] = useState<TxnType>(edit?.type ?? preset.type ?? 'expense');
  const [ex, setEx] = useState<Record<Field, string>>({ amt: edit ? String(edit.amount) : preset.amt ?? '', int: linkedInterest ? String(linkedInterest.amount) : preset.int ?? '', inst: '' });
  const [focus, setFocus] = useState<Field>('amt');
  const [intTouched, setIntTouched] = useState(!!linkedInterest || !!preset.intTouched || !!edit);
  const [note, setNote] = useState(edit?.note ?? preset.note ?? '');
  const [catId, setCatId] = useState<string | null>(edit?.category_id ?? preset.categoryId ?? null);
  const [accId, setAccId] = useState<string>(edit?.account_id ?? preset.accountId ?? mainAcc ?? '');
  const [toId, setToId] = useState<string | null>(edit?.to_account_id ?? preset.toAccountId ?? null);
  const [date, setDate] = useState(preset.date ?? ymd(nowLocal));
  const [time, setTime] = useState(`${pad(nowLocal.h)}:${pad(nowLocal.mi)}`);
  const [showDate, setShowDate] = useState(false);
  const [n, setN] = useState(12);
  const [freq, setFreq] = useState<'Bulanan' | 'Mingguan' | 'Sekali'>('Bulanan');
  const [start, setStart] = useState(addMonthsIso(ymd(nowLocal), 1));
  const [picker, setPicker] = useState<null | 'cats' | 'acc' | 'to'>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const debtId = edit?.debt_id ?? preset.debtId ?? null;

  const acc = accById.get(accId);
  const v = evalExpr(ex.amt);
  const kind = type === 'income' ? 'income' : 'expense';
  const loan = type === 'income' && acc?.type === 'loan' && !edit;
  const showBunga = type === 'expense' && (!!debtId || acc?.type === 'paylater' || acc?.type === 'credit_card');
  const bungaAuto = acc?.default_interest_pct ? interestSuggest(v, acc.default_interest_pct) : 0;
  const bunga = intTouched ? evalExpr(ex.int) : bungaAuto;
  const multi = showBunga || loan;

  /* ---- Saran catatan (180 hari) & kategori teratas ---- */
  const { sugg, top } = useMemo(() => {
    const since = Date.now() - 180 * 86_400_000, since30 = Date.now() - 30 * 86_400_000;
    const map = new Map<string, { note: string; cat: string | null; acc: string; to: string | null; amt: number; uses: number; last: number; type: TxnType }>();
    const freq = new Map<string, number>();
    for (const t of txns) {
      if (t.linked_role || t.deleted_at) continue;
      const ts = Date.parse(t.occurred_at);
      if (t.type === type && t.category_id && ts >= since30 && (!userId || t.created_by === userId || !t.created_by)) freq.set(t.category_id, (freq.get(t.category_id) ?? 0) + 1);
      if (!t.note || ts < since || t.type !== type) continue;
      const k = t.note.trim().toLowerCase();
      const e = map.get(k);
      if (!e) map.set(k, { note: t.note.trim(), cat: t.category_id, acc: t.account_id, to: t.to_account_id, amt: t.amount, uses: 1, last: ts, type: t.type });
      else { e.uses++; if (ts > e.last) Object.assign(e, { note: t.note.trim(), cat: t.category_id, acc: t.account_id, to: t.to_account_id, amt: t.amount, last: ts }); }
    }
    const list = [...map.values()].map((e) => ({ ...e, score: e.uses * Math.pow(0.5, (Date.now() - e.last) / (30 * 86_400_000)) }));
    let topCats = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id).filter((id) => { const c = catById.get(id); return c && !c.system_key && !c.archived_at; });
    if (topCats.length < 3) for (const c of master!.categories) if (c.kind === kind && !c.system_key && !c.archived_at && c.parent_id && !topCats.includes(c.id)) topCats.push(c.id);
    topCats = topCats.slice(0, 3);
    return { sugg: list, top: topCats };
  }, [txns, type, userId]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = note.trim().toLowerCase();
  const shown = q.length >= 2 && !loan && !edit ? sugg.filter((s) => s.note.toLowerCase().includes(q)).sort((a, b) => Number(b.note.toLowerCase().startsWith(q)) - Number(a.note.toLowerCase().startsWith(q)) || b.score - a.score).slice(0, 5) : [];
  const chips = catId && !top.includes(catId) ? [catId, top[0], top[1]].filter(Boolean) as string[] : top;

  /* ---- Hint budget ---- */
  let hint: ReactNode = null;
  if (type === 'expense' && catId && !debtId) {
    const c = catById.get(catId)!; const period = cyclePeriod(localToUtcIso({ ...splitDate(date), h: 12, mi: 0, s: 0 }, tz), master!.household.cycle_start_day, tz);
    const spent = spentByCategory(rows, period);
    const own = effectiveBudget(period, c.id, budgetDefaults, budgetOverrides);
    const target = own ? c : c.parent_id ? catById.get(c.parent_id)! : c;
    const b = own ?? effectiveBudget(period, target.id, budgetDefaults, budgetOverrides);
    const sp = (spent.get(target.id) ?? 0) - (edit ? edit.amount : 0);
    hint = b ? <div className="hint"><Bar spent={sp + v} budget={b} /><span>{sp + v > b ? <b style={{ color: 'var(--danger)' }}>Lewat {rp(sp + v - b)}</b> : <>Sisa budget {target.name} <b className="num">{rp(b - sp - v)}</b></>} dari {compact(b)}</span></div>
      : <div className="hint">ⓘ {target.name} belum punya budget</div>;
  }

  /* ---- Jadwal pinjaman ---- */
  const inst = evalExpr(ex.inst);
  const schedule = Array.from({ length: freq === 'Sekali' ? 1 : n }, (_, i) => ({ due_date: freq === 'Mingguan' ? addDaysIso(start, 7 * i) : addMonthsIso(start, i), amount: inst }));
  const total = schedule.reduce((s, x) => s + x.amount, 0);

  const press = (k: string) => {
    setErr('');
    if (focus === 'int' && !intTouched) { setIntTouched(true); setEx((e) => ({ ...e, int: pressKey('', k) })); return; }
    setEx((e) => ({ ...e, [focus]: pressKey(e[focus], k) }));
  };
  const pickSugg = (s: (typeof sugg)[number], withAmt: boolean) => {
    setNote(s.note); setCatId(s.cat); if (accById.has(s.acc)) setAccId(s.acc); if (s.to) setToId(s.to); setIntTouched(false); setFocus('amt');
    if (withAmt) setEx((e) => ({ ...e, amt: String(s.amt) }));
  };

  const occurredAt = () => localToUtcIso({ ...splitDate(date), h: Number(time.slice(0, 2)), mi: Number(time.slice(3, 5)), s: new Date().getSeconds() }, tz);

  async function save(again: boolean) {
    if (busy) return;
    if (!v) return setErr('Isi nominal dulu ya');
    if (type === 'transfer' && (!toId || toId === accId)) return setErr('Pilih akun tujuan yang berbeda');
    if (!loan && type !== 'transfer' && !catId) return setErr('Pilih kategori');
    if (loan) { if (!inst) { setFocus('inst'); return setErr('Isi nominal cicilan'); } if (total < v) return setErr('Total jadwal lebih kecil dari pinjaman'); }
    if (!acc) return setErr('Pilih akun');
    setBusy(true);
    try {
      const hh = app.householdId!;
      if (loan) {
        if (!navigator.onLine) throw new Error('Pinjaman baru butuh koneksi internet');
        const payCat = await ensureDebtCategory(hh, master!.categories, `Fintech ${me?.display_name ?? ''}`.trim(), master!.household.debt_report_group_id);
        const debt = await createLoan({ householdId: hh, loanAccountId: acc.id, toAccountId: toId && isAsset(accById.get(toId)!.type) ? toId : mainAcc!, amount: v, occurredAt: occurredAt(), schedule, paymentCategoryId: payCat, note: note.trim() || null });
        await app.refresh();
        toast(`Pinjaman tersimpan · ${schedule.length} jadwal dibuat`, async () => {
          await supabase.from('transactions').delete().eq('debt_id', debt).not('linked_txn_id', 'is', null);
          await supabase.from('transactions').delete().eq('debt_id', debt);
          await supabase.from('debts').delete().eq('id', debt); await app.refresh();
        });
      } else if (edit) {
        await updateTxn(edit.id, { type, amount: v, note: note.trim() || null, category_id: type === 'transfer' ? null : catId, account_id: accId, to_account_id: type === 'transfer' ? toId : null, occurred_at: occurredAt() }, userId!);
        if (linkedInterest && (!showBunga || bunga <= 0)) await softDelete([linkedInterest.id]);
        else if (linkedInterest) await updateTxn(linkedInterest.id, { amount: bunga, note: note.trim() || null, account_id: accId }, userId!);
        else if (showBunga && bunga > 0) await insertTxns(hh, [mkInterest(edit.id)], userId!);
        await app.refresh(); toast('Perubahan tersimpan');
      } else {
        const id = crypto.randomUUID();
        const main = { id, type, occurred_at: occurredAt(), account_id: accId, to_account_id: type === 'transfer' ? toId : null, category_id: type === 'transfer' ? null : catId, amount: v, note: note.trim() || null, debt_id: debtId, linked_txn_id: null, linked_role: null } as const;
        const list = [{ ...main }, ...(showBunga && bunga > 0 ? [mkInterest(id)] : [])];
        const ids = await app.addTxns(list);
        toast(list.length > 1 ? 'Tersimpan (+ Bunga)' : 'Tersimpan', async () => { await hardDelete([...ids].reverse()); await app.refresh(); });
      }
      if (again && !edit) reopen({ type, accountId: loan ? mainAcc : accId }); else onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  function mkInterest(parentId: string) {
    const interestCat = master!.categories.find((c) => c.kind === 'expense' && c.system_key === 'interest')!;
    return { id: crypto.randomUUID(), type: 'expense' as const, occurred_at: new Date(Date.parse(occurredAt()) + 1000).toISOString(), account_id: accId, to_account_id: null, category_id: interestCat.id, amount: bunga, note: note.trim() || null, debt_id: debtId, linked_txn_id: parentId, linked_role: 'interest' as const };
  }
  async function remove() {
    if (!edit) return;
    const ids = [edit.id, ...(linkedInterest ? [linkedInterest.id] : [])];
    await softDelete(ids); await app.refresh(); onClose();
    toast('Dipindahkan ke Sampah', async () => { const { restore } = await import('../data/api'); await restore(ids); await app.refresh(); });
  }

  const numField = (f: Field, value: number) => (
    <button className={`numf ${focus === f ? 'on' : ''}`} onClick={() => setFocus(f)} aria-label={`${FIELD_NAME[f]} ${fmt(value)} rupiah${focus === f ? ', sedang diisi keypad' : ''}`}>
      <span className="num">{rp(value)}</span>{focus === f && hasOperator(ex[f]) && <small className="num">{prettyExpr(ex[f])}</small>}
    </button>
  );
  const dateChip = <button className="chip" onClick={() => setShowDate(!showDate)}>📅 {date === ymd(toLocalParts(Date.now(), tz)) ? 'Hari ini' : shortDate(date)}, {time} ▾</button>;
  const accChip = <button className="chip" onClick={() => setPicker('acc')}>{acc?.icon} {acc?.name ?? 'Pilih akun'} ▾</button>;
  const to = toId ? accById.get(toId) : undefined;
  const toLabel = to ? (to.type === 'paylater' || to.type === 'credit_card' ? `Bayar tagihan ${to.name}` : to.type === 'contact' ? `Bayar hutang / pinjamkan ke ${to.name}` : acc?.type === 'contact' ? `Terima pinjaman / pengembalian dari ${acc.name}` : 'Transfer antar akun') : '';

  const foot = (
    <>
      {multi && <div className="kplabel">Keypad mengisi: <b>{FIELD_NAME[focus]}</b></div>}
      <div className="keypad" role="group" aria-label={`Keypad ${FIELD_NAME[focus]}`}>
        {KEYS.map((k) => <button key={k} className={'÷×−+'.includes(k) ? 'op' : ''} onClick={() => press(k)} aria-label={({ '⌫': 'hapus', '÷': 'bagi', '×': 'kali', '−': 'kurang', '+': 'tambah', '000': 'nol nol nol' } as Record<string, string>)[k] ?? k}>{k}</button>)}
      </div>
      <div className="err" role="alert">{err}</div>
      <div className="actions">
        {edit ? <button className="btn danger" onClick={remove}>Hapus</button> : <button className="btn sec" disabled={busy} onClick={() => save(true)}>Simpan &amp; lagi</button>}
        <button className="btn pri" disabled={busy} onClick={() => save(false)}>{busy ? 'Menyimpan…' : 'Simpan'}</button>
      </div>
    </>
  );

  return (
    <Sheet onClose={onClose} foot={foot} title={edit ? 'Ubah transaksi' : undefined}>
      {!edit && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <div className="seg" role="tablist" style={{ flex: 1, margin: 0 }}>
          {([['expense', 'Pengeluaran'], ['income', 'Pemasukan'], ['transfer', 'Transfer']] as const).map(([k, l]) =>
            <button key={k} role="tab" aria-selected={type === k} onClick={() => { setType(k); setCatId(null); setFocus('amt'); setErr(''); if ((k !== 'income' && acc?.type === 'loan') || (k === 'income' && (acc?.type === 'paylater' || acc?.type === 'contact'))) setAccId(mainAcc!); }}>{l}</button>)}
        </div>
        <button className="iconbtn" onClick={onClose} aria-label="Tutup">✕</button>
      </div>}
      <button className={`amount num ${type === 'income' ? 'inc' : ''} ${multi && focus === 'amt' ? 'on' : ''}`} onClick={() => setFocus('amt')} aria-live="polite" aria-label={`Nominal ${fmt(v)} rupiah`}>{rp(v)}</button>
      <div className="expr num">{focus === 'amt' && hasOperator(ex.amt) ? prettyExpr(ex.amt) : ''}</div>
      <label className="field"><span aria-hidden="true">✏️</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={loan ? 'Catatan… (mis. pinjam modal)' : 'Catatan… (mis. jajan alfa)'} autoComplete="off" aria-label="Catatan" /></label>
      {shown.length > 0 && <div className="sugg" role="listbox" aria-label="Saran">
        {shown.map((s) => { const c = s.cat ? catById.get(s.cat) : undefined; const i = s.note.toLowerCase().indexOf(q);
          return <div className="s" role="option" aria-selected={false} key={s.note}>
            <button style={{ display: 'flex', gap: 10, alignItems: 'center', flex: 1, textAlign: 'left', minHeight: 40 }} onClick={() => pickSugg(s, false)}>
              <span className="ico" style={{ width: 32, height: 32, fontSize: 15, background: 'var(--surface-2)' }}>{c?.icon ?? '⇄'}</span>
              <span className="grow"><div className="t1" style={{ fontSize: 14 }}>{s.note.slice(0, i)}<mark>{s.note.slice(i, i + q.length)}</mark>{s.note.slice(i + q.length)}</div>
                <div className="t2">{c ? catPath(c, catById) : `→ ${accById.get(s.to ?? '')?.name ?? ''}`} · {accById.get(s.acc)?.name}</div></span>
            </button>
            <button className="pill num" onClick={() => pickSugg(s, true)} aria-label={`Pakai ${s.note} ${fmt(s.amt)} rupiah`}>{rp(s.amt)}</button>
          </div>; })}
      </div>}

      {type === 'transfer' ? <>
        <div className="metarow" style={{ alignItems: 'center' }}>
          <button className="chip" onClick={() => setPicker('acc')}>Dari: {acc?.icon} {acc?.name} ▾</button><span aria-hidden="true">→</span>
          <button className="chip" aria-pressed={!!toId} onClick={() => setPicker('to')}>Ke: {to ? `${to.icon ?? ''} ${to.name}` : 'pilih'} ▾</button>
        </div>
        <div className="metarow">{dateChip}</div>
        {toLabel && <div className="hint">ⓘ {toLabel}</div>}
      </> : loan ? <>
        <div className="metarow">{accChip}{dateChip}</div>
        <div className="muted" style={{ marginTop: 10 }}>Kategori: <b>Pinjaman</b> (otomatis)</div>
        <div className="metarow" style={{ alignItems: 'center' }}><span className="muted">Diteruskan ke</span>
          <button className="chip" onClick={() => setPicker('to')}>{accById.get(toId && isAsset(accById.get(toId)!.type) ? toId : mainAcc!)?.name} ▾</button>
          {(!toId || toId === mainAcc) && <span className="badge gray">rekening utama</span>}</div>
        <div className="loanbox"><div className="overline">Jadwal pembayaran</div>
          <div className="lrow"><span>Cicilan per bayar</span>{numField('inst', inst)}</div>
          {freq !== 'Sekali' && <div className="lrow"><span>Berapa kali</span><span className="stepper"><button className="iconbtn" onClick={() => setN(Math.max(1, n - 1))} aria-label="Kurangi">−</button><b className="num">{n}×</b><button className="iconbtn" onClick={() => setN(Math.min(360, n + 1))} aria-label="Tambah">+</button></span></div>}
          <div className="chips qachips" style={{ marginTop: 8 }}>
            {(['Bulanan', 'Mingguan', 'Sekali'] as const).map((f) => <button key={f} className="chip" aria-pressed={freq === f} onClick={() => setFreq(f)}>{f}</button>)}
            <label className="chip">📅 Mulai <input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} style={{ border: 0, background: 'none', font: 'inherit', color: 'inherit', width: 130 }} /></label>
          </div>
          {inst ? <div className="hint" style={{ display: 'block' }}>Total bayar <b className="num">{rp(total)}</b> · bunga <b className="num">{rp(Math.max(0, total - v))}</b>{v ? ` (${(((total - v) / v) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%)` : ''}<br />{schedule.slice(0, 3).map((x) => shortDate(x.due_date)).join(' · ')}{schedule.length > 3 ? ' · …' : ''}</div>
            : <div className="hint">ⓘ Ketuk kotak Cicilan lalu isi dengan keypad</div>}
        </div>
      </> : <>
        <div className="chips qachips" style={{ marginTop: 10 }} aria-label="Kategori">
          {chips.map((c) => <button key={c} className="chip" aria-pressed={catId === c} onClick={() => { setCatId(c); setErr(''); }}>{catLabel(catById.get(c))}</button>)}
          <button className="chip" onClick={() => setPicker('cats')}>☰ Semua</button>
        </div>
        {catId && <div className="muted" style={{ marginTop: 6 }}>Kategori: <b>{catPath(catById.get(catId)!, catById)}</b></div>}
        <div className="metarow">{accChip}{dateChip}</div>
      </>}
      {showDate && <div className="metarow">
        <input className="input" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} style={{ flex: 1 }} aria-label="Tanggal" />
        <input className="input" type="time" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} style={{ width: 120 }} aria-label="Jam" />
        <button className="chip" onClick={() => setDate(addDaysIso(ymd(toLocalParts(Date.now(), tz)), -1))}>Kemarin</button>
      </div>}

      {showBunga && <div className="interest">
        <div className="top"><b className="grow">Bunga</b>{numField('int', bunga)}<button className="iconbtn" style={{ width: 36, height: 36 }} onClick={() => { setEx((e) => ({ ...e, int: '0' })); setIntTouched(true); }} aria-label="Tanpa bunga">✕</button></div>
        <div className="muted" style={{ marginTop: 6 }}>
          {!!acc?.default_interest_pct && !debtId && <><button className="pill" style={{ margin: 0 }} onClick={() => { setEx((e) => ({ ...e, int: String(bungaAuto) })); setIntTouched(true); }}>{acc.default_interest_pct.toLocaleString('id-ID')}% → {rp(bungaAuto)}</button> · </>}
          Total {debtId ? 'bayar' : 'tagihan'} <b className="num">{rp(v + bunga)}</b>
        </div>
      </div>}
      {hint}

      {picker === 'cats' && <CategoryPicker kind={kind} onPick={(id) => { setCatId(id); setPicker(null); }} onClose={() => setPicker(null)} />}
      {(picker === 'acc' || picker === 'to') && <AccountPicker
        title={picker === 'to' ? (loan ? 'Diteruskan ke' : 'Ke akun / kontak') : 'Pilih akun'}
        accounts={accounts.filter((a) => picker === 'to' ? (loan ? isAsset(a.type) : a.id !== accId && a.type !== 'loan') : type === 'expense' ? a.type !== 'contact' && a.type !== 'loan' : type === 'income' ? a.type !== 'contact' && a.type !== 'paylater' && a.type !== 'credit_card' : a.type !== 'loan')}
        mainId={mainAcc} onPick={(id) => { if (picker === 'to') setToId(id); else { setAccId(id); setIntTouched(false); setFocus('amt'); } setPicker(null); }} onClose={() => setPicker(null)} />}
    </Sheet>
  );
}

const splitDate = (d: string) => ({ y: Number(d.slice(0, 4)), m: Number(d.slice(5, 7)), d: Number(d.slice(8, 10)) });
export const catPath = (c: Category, byId: Map<string, Category>) => (c.parent_id ? `${byId.get(c.parent_id)?.name} › ${c.name}` : c.name);

export function CategoryPicker({ kind, onPick, onClose, allowParent = true }: { kind: 'expense' | 'income'; onPick: (id: string) => void; onClose: () => void; allowParent?: boolean }) {
  const { master } = useApp();
  const [q, setQ] = useState('');
  const cats = master!.categories.filter((c) => c.kind === kind && !c.archived_at && c.system_key !== 'interest' && c.system_key !== 'loan_received');
  const parents = cats.filter((c) => !c.parent_id).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const ql = q.trim().toLowerCase();
  return (
    <Sheet title="Pilih kategori" onClose={onClose} z={25}>
      <label className="field" style={{ marginTop: 0 }}><span>🔍</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kategori" autoFocus /></label>
      {parents.map((p) => {
        const subs = cats.filter((c) => c.parent_id === p.id).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)).filter((s) => !ql || s.name.toLowerCase().includes(ql) || p.name.toLowerCase().includes(ql));
        if (ql && !subs.length && !p.name.toLowerCase().includes(ql)) return null;
        return <div key={p.id} style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="ico" style={{ width: 32, height: 32, fontSize: 16, background: 'var(--surface-2)' }}>{p.icon}</span><b className="grow">{p.name}</b>{allowParent && <button className="link" onClick={() => onPick(p.id)}>Tanpa sub</button>}</div>
          <div className="chips" style={{ flexWrap: 'wrap', margin: '6px 0 0 40px' }}>{subs.map((s) => <button key={s.id} className="chip" onClick={() => onPick(s.id)}>{s.name}</button>)}</div>
        </div>;
      })}
    </Sheet>
  );
}

export function AccountPicker({ title, accounts, mainId, onPick, onClose }: { title: string; accounts: Account[]; mainId?: string; onPick: (id: string) => void; onClose: () => void }) {
  const sub: Partial<Record<Account['type'], string>> = { paylater: 'Paylater · kewajiban', credit_card: 'Kartu kredit', contact: 'Kontak · hutang/piutang', loan: 'Hutang · pilih untuk pinjaman baru' };
  return (
    <Sheet title={title} onClose={onClose} z={25}>
      {accounts.length === 0 && <p className="muted">Belum ada akun yang cocok. Tambahkan di menu Akun.</p>}
      {accounts.map((a) => <button key={a.id} className="row" style={{ width: '100%', textAlign: 'left' }} onClick={() => onPick(a.id)}>
        <div className="ico" style={{ background: 'var(--surface-2)' }}>{a.icon}</div>
        <div className="grow"><div className="t1">{a.name}{a.id === mainId && <> <span className="badge gray">utama</span></>}</div><div className="t2">{sub[a.type] ?? 'Saldo'}</div></div>
      </button>)}
    </Sheet>
  );
}
