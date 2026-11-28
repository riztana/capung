import { useState } from 'react';
import { signIn, signUp, signOut, createHousehold, acceptInvite, applyPlan, seedPlan, saveAccount, updateMember } from '../data/api';
import { useApp } from '../data/store';
import { supabase } from '../data/supabase';
import { guessAccountType } from '../lib/io/mmImport';

export function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setInfo(''); setBusy(true);
    try {
      if (mode === 'in') await signIn(email.trim(), pw);
      else { const r = await signUp(email.trim(), pw); if (r.needsConfirm) setInfo('Cek email untuk konfirmasi akun, lalu masuk di sini.'); }
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="screen full"><div className="auth">
      <img className="logo" src="./icons/icon.svg" alt="" width={72} height={72} />
      <h1 className="brand">Capung</h1>
      <p className="center muted">Catatan pengeluaran rumah tangga</p>
      <div className="seg" role="tablist" style={{ marginTop: 20 }}>
        <button role="tab" aria-selected={mode === 'in'} onClick={() => setMode('in')}>Masuk</button>
        <button role="tab" aria-selected={mode === 'up'} onClick={() => setMode('up')}>Daftar</button>
      </div>
      <form onSubmit={submit}>
        <label className="label" htmlFor="em">Email</label>
        <input id="em" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label" htmlFor="pw">Password</label>
        <input id="pw" className="input" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} />
        <div className="err" role="alert">{err}</div>
        {info && <p className="badge" style={{ display: 'block', padding: 10 }}>{info}</p>}
        <button className="btn pri block" disabled={busy} style={{ marginTop: 8 }}>{busy ? 'Memproses…' : mode === 'in' ? 'Masuk' : 'Buat akun'}</button>
      </form>
    </div></div>
  );
}

export function Onboarding() {
  const app = useApp();
  const [step, setStep] = useState<'choose' | 'new' | 'join'>('choose');
  const [hhName, setHhName] = useState('Keluarga');
  const [name, setName] = useState('');
  const [cycle, setCycle] = useState(25);
  const [code, setCode] = useState('');
  const [seed, setSeed] = useState(true);
  const [accs, setAccs] = useState('Dompet');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  const create = async () => {
    if (!name.trim()) return setErr('Isi nama panggilan kamu');
    setErr(''); setBusy('Membuat rumah tangga…');
    try {
      const hh = await createHousehold(hhName.trim() || 'Keluarga', name.trim(), cycle);
      if (seed) { setBusy('Menyiapkan kategori…'); await applyPlan(hh, app.userId!, seedPlan()); }
      setBusy('Membuat akun…');
      await saveAccount(hh, { name: name.trim(), type: 'personal', sort_order: 0 });
      const ctx = { own: new Set<string>(), fintech: new Set<string>(), onlyTarget: false, hasTracker: false };
      for (const [i, a] of accs.split(',').map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== name.trim().toLowerCase()).entries()) {
        const type = guessAccountType(a, ctx);
        await saveAccount(hh, { name: a, type, sort_order: i + 1, default_interest_pct: type === 'paylater' ? 9.5 : 0 });
      }
      const { data } = await supabase.from('accounts').select('id').eq('household_id', hh).eq('name', name.trim()).maybeSingle();
      if (data) await updateMember(hh, app.userId!, { default_account_id: data.id });
      app.setHouseholdId(hh); await app.reloadMembership();
    } catch (x) { setErr((x as Error).message); } finally { setBusy(''); }
  };
  const join = async () => {
    if (!name.trim() || !code.trim()) return setErr('Isi nama dan kode undangan');
    setErr(''); setBusy('Bergabung…');
    try { const hh = await acceptInvite(code, name.trim()); app.setHouseholdId(hh); await app.reloadMembership(); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(''); }
  };

  return (
    <div className="screen full"><div className="auth">
      <img className="logo" src="./icons/icon.svg" alt="" width={72} height={72} />
      <h1 className="brand">Selamat datang</h1>
      {step === 'choose' && <div className="stack" style={{ marginTop: 20 }}>
        <button className="card" style={{ width: '100%', textAlign: 'left' }} onClick={() => setStep('new')}><b>🏠 Buat rumah tangga baru</b><div className="muted">Untuk pengelola keuangan. Data lama dari Money Manager / Tracker Excel bisa di-import setelahnya.</div></button>
        <button className="card" style={{ width: '100%', textAlign: 'left' }} onClick={() => setStep('join')}><b>🤝 Gabung dengan kode undangan</b><div className="muted">Pasanganmu sudah membuat rumah tangga dan memberi kode.</div></button>
        <button className="btn ghost block" onClick={() => signOut()}>Keluar</button>
      </div>}
      {step !== 'choose' && <>
        <label className="label">Nama panggilan kamu</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. Jody" />
      </>}
      {step === 'new' && <>
        <label className="label">Nama rumah tangga</label>
        <input className="input" value={hhName} onChange={(e) => setHhName(e.target.value)} />
        <label className="label">Siklus bulanan mulai tanggal (biasanya tanggal gajian)</label>
        <input className="input" type="number" min={1} max={28} value={cycle} onChange={(e) => setCycle(Math.min(28, Math.max(1, Number(e.target.value) || 1)))} />
        <p className="muted">Contoh: tanggal {cycle} → "Januari" = {cycle > 1 ? `${cycle} Des – ${cycle - 1} Jan` : '1 – 31 Jan'}</p>
        <label className="label">Akun lain (pisahkan koma)</label>
        <input className="input" value={accs} onChange={(e) => setAccs(e.target.value)} placeholder="Dompet, BCA, Shopee paylater" />
        <p className="muted">Akun bernama nama kamu otomatis dibuat sebagai rekening utama.</p>
        <label className="row" style={{ cursor: 'pointer' }}><input type="checkbox" checked={seed} onChange={(e) => setSeed(e.target.checked)} /> <span>Pakai kategori & Kelompok dari Tracker Excel (bisa diubah nanti)</span></label>
        <div className="err" role="alert">{err}</div>
        <button className="btn pri block" disabled={!!busy} onClick={create}>{busy || 'Buat'}</button>
        <button className="btn ghost block" onClick={() => setStep('choose')}>Kembali</button>
      </>}
      {step === 'join' && <>
        <label className="label">Kode undangan</label>
        <input className="input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="8 huruf" style={{ textTransform: 'uppercase', letterSpacing: 2 }} />
        <div className="err" role="alert">{err}</div>
        <button className="btn pri block" disabled={!!busy} onClick={join}>{busy || 'Gabung'}</button>
        <button className="btn ghost block" onClick={() => setStep('choose')}>Kembali</button>
      </>}
    </div></div>
  );
}
