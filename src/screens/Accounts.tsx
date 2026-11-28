import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../data/store';
import { saveAccount, updateMember } from '../data/api';
import { ACCOUNT_TYPE_LABEL, isAsset, type Account, type AccountType } from '../lib/types';
import { Header, Money, Sheet, useToast } from '../components/ui';
import { useQuickAdd } from '../components/QuickAdd';

const GROUPS: [string, AccountType[]][] = [['Kas & Bank', ['personal', 'cash', 'bank', 'ewallet']], ['Tabungan & Investasi', ['savings', 'investment']], ['Paylater & Kartu Kredit', ['paylater', 'credit_card']], ['Hutang', ['loan']], ['Kontak', ['contact']]];

export function Accounts() {
  const app = useApp();
  const nav = useNavigate();
  const qa = useQuickAdd();
  const { master, me } = app;
  const [edit, setEdit] = useState<Partial<Account> | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const bal = app.balances;
  const list = master!.accounts.filter((a) => showArchived || !a.archived_at);
  const assets = list.filter((a) => isAsset(a.type)).reduce((s, a) => s + (bal.get(a.id) ?? 0), 0);
  const liab = list.filter((a) => !isAsset(a.type)).reduce((s, a) => s + Math.min(0, bal.get(a.id) ?? 0), 0);
  return (
    <>
      <Header title="Akun" back={() => nav('/')} right={<button className="iconbtn" onClick={() => setEdit({ type: 'cash', name: '' })} aria-label="Tambah akun">＋</button>} />
      <div className="card grid3"><div><span className="muted">Aset</span><b><Money v={assets} compact /></b></div><div><span className="muted">Kewajiban</span><b><Money v={-liab} compact /></b></div><div><span className="muted">Bersih</span><b><Money v={assets + liab} compact /></b></div></div>
      {GROUPS.map(([g, types]) => {
        const accs = list.filter((a) => types.includes(a.type));
        if (!accs.length && g !== 'Hutang') return null;
        return <div key={g}>
          <div className="overline" style={{ margin: '12px 0 6px', display: 'flex', justifyContent: 'space-between' }}>{g}{g === 'Hutang' && <button className="link" style={{ minHeight: 20 }} onClick={() => setEdit({ type: 'loan', name: '' })}>＋ Pinjaman baru</button>}</div>
          <div className="card" style={{ padding: '4px 14px' }}>
            {accs.length === 0 && <p className="muted">Belum ada. Pinjaman baru dicatat lewat Pemasukan dengan akun bertipe Hutang.</p>}
            {accs.map((a) => { const b = bal.get(a.id) ?? 0;
              return <button key={a.id} className="row" style={{ width: '100%', textAlign: 'left', opacity: a.archived_at ? 0.5 : 1 }} onClick={() => setEdit(a)}>
                <div className="ico" style={{ background: 'var(--surface-2)' }}>{a.icon}</div>
                <div className="grow"><div className="t1">{a.name}{a.id === me?.default_account_id && <> <span className="badge gray">rekening utama</span></>}</div>
                  <div className="t2">{ACCOUNT_TYPE_LABEL[a.type]}{a.type === 'paylater' ? ` · bunga ${a.default_interest_pct.toLocaleString('id-ID')}%` : ''}{a.archived_at ? ' · diarsipkan' : ''}</div></div>
                <div className="amt" style={{ color: b < 0 ? 'var(--danger)' : undefined }}><Money v={b} /></div></button>; })}
          </div></div>;
      })}
      <button className="btn ghost block" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Sembunyikan' : 'Tampilkan'} akun diarsipkan</button>
      {edit && <AccountForm acc={edit} balance={edit.id ? bal.get(edit.id) ?? 0 : 0} onClose={() => setEdit(null)} onNewLoan={(id) => { setEdit(null); qa({ type: 'income', accountId: id }); }} />}
    </>
  );
}

function AccountForm({ acc, balance, onClose, onNewLoan }: { acc: Partial<Account>; balance: number; onClose: () => void; onNewLoan: (id: string) => void }) {
  const app = useApp();
  const toast = useToast();
  const [a, setA] = useState<Partial<Account>>({ default_interest_pct: 0, initial_balance: 0, ...acc });
  const [real, setReal] = useState('');
  const [busy, setBusy] = useState(false);
  const isNew = !acc.id;
  const save = async () => {
    if (!a.name?.trim()) return;
    setBusy(true);
    try {
      const hh = app.householdId!;
      const name = a.name.trim();
      if (isNew) {
        const { createAccount } = await import('../data/api');
        const id = await createAccount(hh, { name, type: a.type!, default_interest_pct: a.default_interest_pct ?? 0, credit_limit: a.credit_limit ?? null, due_day: a.due_day ?? null, initial_balance: a.initial_balance ?? 0 });
        await app.refresh();
        if (a.type === 'loan') { onNewLoan(id); return; }
      } else {
        await saveAccount(hh, { id: a.id, name, type: a.type!, icon: a.icon, default_interest_pct: a.default_interest_pct ?? 0, credit_limit: a.credit_limit ?? null, due_day: a.due_day ?? null, archived_at: a.archived_at ?? null });
        // Sesuaikan saldo (BR-14)
        if (real.trim() !== '' && a.type !== 'loan') {
          const target = Number(real.replace(/[^\d-]/g, ''));
          const diff = target - balance;
          if (diff !== 0) {
            const adj = app.master!.categories.find((c) => c.system_key === 'adjustment' && c.kind === (diff > 0 ? 'income' : 'expense'));
            if (adj) await app.addTxns([{ type: diff > 0 ? 'income' : 'expense', occurred_at: new Date().toISOString(), account_id: a.id!, to_account_id: null, category_id: adj.id, amount: Math.abs(diff), note: 'Adjustment', debt_id: null, linked_txn_id: null, linked_role: null }]);
          }
        }
        await app.refresh();
      }
      toast('Akun tersimpan'); onClose();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const liab = a.type === 'paylater' || a.type === 'credit_card';
  return (
    <Sheet title={isNew ? 'Akun baru' : 'Ubah akun'} onClose={onClose} foot={<button className="btn pri block" style={{ margin: '12px 0' }} disabled={busy || !a.name?.trim()} onClick={save}>{busy ? 'Menyimpan…' : isNew && a.type === 'loan' ? 'Simpan & catat pinjaman' : 'Simpan'}</button>}>
      <label className="label">Nama (dipakai apa adanya di export)</label>
      <input className="input" value={a.name ?? ''} onChange={(e) => setA({ ...a, name: e.target.value })} />
      <div className="formrow">
        <div><label className="label">Tipe</label><select className="select" value={a.type} onChange={(e) => setA({ ...a, type: e.target.value as AccountType })}>
          {(Object.keys(ACCOUNT_TYPE_LABEL) as AccountType[]).map((t) => <option key={t} value={t}>{ACCOUNT_TYPE_LABEL[t]}</option>)}</select></div>
        <div><label className="label">Ikon (emoji)</label><input className="input" value={a.icon ?? ''} onChange={(e) => setA({ ...a, icon: e.target.value })} placeholder="otomatis" /></div>
      </div>
      {liab && <div className="formrow">
        <div><label className="label">Bunga default %</label><input className="input" inputMode="decimal" value={String(a.default_interest_pct ?? 0)} onChange={(e) => setA({ ...a, default_interest_pct: Number(e.target.value.replace(',', '.')) || 0 })} /></div>
        <div><label className="label">Limit (Rp)</label><input className="input" inputMode="numeric" value={a.credit_limit ?? ''} onChange={(e) => setA({ ...a, credit_limit: Number(e.target.value.replace(/\D/g, '')) || null })} /></div>
        <div><label className="label">Jatuh tempo (tgl)</label><input className="input" inputMode="numeric" value={a.due_day ?? ''} onChange={(e) => setA({ ...a, due_day: Math.min(31, Number(e.target.value) || 0) || null })} /></div>
      </div>}
      {isNew && a.type !== 'loan' && a.type !== 'contact' && <><label className="label">Saldo awal (Rp)</label><input className="input" inputMode="numeric" value={a.initial_balance ?? 0} onChange={(e) => setA({ ...a, initial_balance: Number(e.target.value.replace(/[^\d-]/g, '')) || 0 })} /></>}
      {!isNew && a.type !== 'loan' && <><label className="label">Sesuaikan saldo — saldo sebenarnya sekarang (opsional)</label><input className="input" inputMode="numeric" value={real} onChange={(e) => setReal(e.target.value)} placeholder={`Saat ini ${balance.toLocaleString('id-ID')}`} /><p className="muted">Selisihnya dicatat sebagai transaksi "Adjustment" (tidak dihitung di laporan pengeluaran).</p></>}
      {a.type === 'loan' && isNew && <p className="muted">Setelah disimpan, form Pemasukan terbuka untuk mencatat uang pinjaman + jadwal pembayaran.</p>}
      {!isNew && <div className="list-actions">
        {isAsset(a.type!) && <button className="btn sec" style={{ flex: 1 }} onClick={async () => { await updateMember(app.householdId!, app.userId!, { default_account_id: a.id }); await app.refresh(); toast('Rekening utama diperbarui'); }}>Jadikan rekening utama</button>}
        <button className="btn sec" style={{ flex: 1 }} onClick={() => setA({ ...a, archived_at: a.archived_at ? null : new Date().toISOString() })}>{a.archived_at ? 'Aktifkan lagi' : 'Arsipkan'}</button>
      </div>}
    </Sheet>
  );
}
