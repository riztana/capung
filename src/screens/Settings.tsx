import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../data/store';
import { createInvite, signOut, updateHousehold, updateMember } from '../data/api';
import { Header, useToast } from '../components/ui';

export function Settings() {
  const app = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const h = app.master!.household;
  const [name, setName] = useState(h.name);
  const [cycle, setCycle] = useState(h.cycle_start_day);
  const [liab, setLiab] = useState(h.liability_transfer_label);
  const [contact, setContact] = useState(h.contact_transfer_label);
  const [display, setDisplay] = useState(app.me?.display_name ?? '');
  const [code, setCode] = useState('');
  const save = async () => {
    try {
      await updateHousehold(h.id, { name, cycle_start_day: cycle, liability_transfer_label: liab, contact_transfer_label: contact });
      if (display.trim() && display !== app.me?.display_name) await updateMember(h.id, app.userId!, { display_name: display.trim() });
      await app.refresh(); toast('Pengaturan tersimpan');
    } catch (e) { toast((e as Error).message); }
  };
  return (
    <>
      <Header title="Pengaturan" back={() => nav('/')} right={<button className="link" onClick={save}>Simpan</button>} />
      <section className="card"><div className="overline">Rumah tangga</div>
        <label className="label">Nama</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="label">Nama panggilan saya</label><input className="input" value={display} onChange={(e) => setDisplay(e.target.value)} />
        <label className="label">Siklus bulanan mulai tanggal (1–28)</label><input className="input" type="number" min={1} max={28} value={cycle} onChange={(e) => setCycle(Math.min(28, Math.max(1, Number(e.target.value) || 1)))} />
        <p className="muted">Januari = {cycle > 1 ? `${cycle} Des – ${cycle - 1} Jan` : '1 – 31 Jan'}</p></section>
      <section className="card"><div className="overline">Mode hitung</div><div className="field"><span className="grow">Paylater</span><b>Seperti Excel</b></div>
        <p className="muted">Belanja paylater masuk kategori belanjanya; bunga masuk kategori <b>Bunga</b> sehingga total bunga semua akun terlihat.</p>
        <label className="label">Label laporan: transfer ke paylater</label><input className="input" value={liab} onChange={(e) => setLiab(e.target.value)} />
        <label className="label">Label laporan: transfer ke kontak</label><input className="input" value={contact} onChange={(e) => setContact(e.target.value)} /></section>
      <section className="card"><div className="overline">Anggota</div>
        {app.members.map((m) => <div key={m.user_id} className="row"><span className="grow t1">{m.display_name}</span><span className="tag">{m.role === 'owner' ? 'pemilik' : 'anggota'}</span></div>)}
        <button className="btn sec block" style={{ marginTop: 8 }} onClick={async () => { try { setCode(await createInvite(h.id, app.userId!)); } catch (e) { toast((e as Error).message); } }}>Buat kode undangan</button>
        {code && <p className="center" style={{ fontSize: 26, fontWeight: 800, letterSpacing: 4, margin: '12px 0 0' }}>{code}</p>}
        {code && <p className="muted center">Berlaku 7 hari, sekali pakai. Pasanganmu: Daftar → "Gabung dengan kode undangan".</p>}</section>
      <section className="card"><div className="overline">Akun</div><p className="muted">{app.session?.user.email}</p>
        <button className="btn danger block" onClick={() => { localStorage.removeItem('capung-hh'); signOut(); }}>Keluar</button></section>
      <p className="muted center">Capung v0.1.0</p>
    </>
  );
}
