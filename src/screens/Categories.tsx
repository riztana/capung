import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../data/store';
import { saveCategory, saveGroup, archiveCategory } from '../data/api';
import type { Category } from '../lib/types';
import { Header, Sheet, useToast } from '../components/ui';

export function Categories() {
  const app = useApp();
  const nav = useNavigate();
  const { master } = app;
  const [tab, setTab] = useState<'expense' | 'income' | 'groups'>('expense');
  const [edit, setEdit] = useState<Partial<Category> | null>(null);
  const [group, setGroup] = useState<{ id?: string; name: string; sort_order?: number } | null>(null);
  const groups = [...master!.groups].sort((a, b) => a.sort_order - b.sort_order);
  const gName = (id: string | null) => groups.find((g) => g.id === id)?.name;
  const cats = master!.categories.filter((c) => c.kind === tab && !c.archived_at);
  const parents = cats.filter((c) => !c.parent_id).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  return (
    <>
      <Header title="Kategori & Kelompok" back={() => nav('/')} right={<button className="iconbtn" aria-label="Tambah" onClick={() => tab === 'groups' ? setGroup({ name: '' }) : setEdit({ kind: tab, parent_id: null, name: '' })}>＋</button>} />
      <div className="seg"><button aria-selected={tab === 'expense'} onClick={() => setTab('expense')}>Pengeluaran</button><button aria-selected={tab === 'income'} onClick={() => setTab('income')}>Pemasukan</button><button aria-selected={tab === 'groups'} onClick={() => setTab('groups')}>Kelompok</button></div>
      {tab === 'groups' ? <div className="card" style={{ padding: '4px 14px' }}>{groups.map((g) => <button key={g.id} className="row" style={{ width: '100%', textAlign: 'left' }} onClick={() => setGroup(g)}><span className="grow t1">{g.name}</span>{g.is_system && <span className="tag">sistem</span>}<span className="muted">{master!.categories.filter((c) => c.report_group_id === g.id).length} kategori</span></button>)}</div>
        : parents.map((p) => {
          const subs = cats.filter((c) => c.parent_id === p.id).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
          return <div key={p.id} className="card" style={{ padding: '10px 14px' }}>
            <button style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left' }} onClick={() => setEdit(p)}>
              <span style={{ fontSize: 20 }}>{p.icon}</span><span className="grow t1">{p.name}{p.system_key && ' 🔒'}</span>
              {tab === 'expense' && <span className={`badge ${p.report_group_id ? 'gray' : 'over'}`}>{gName(p.report_group_id) ?? 'Tanpa Kelompok'}</span>}</button>
            <div className="chips" style={{ flexWrap: 'wrap', margin: '6px 0 0 30px' }}>
              {subs.map((s) => <button key={s.id} className="chip" style={{ minHeight: 30, fontSize: 12 }} onClick={() => setEdit(s)}>{s.name}{tab === 'expense' && s.report_group_id && s.report_group_id !== p.report_group_id ? ` · ${gName(s.report_group_id)}` : ''}{tab === 'expense' && !s.report_group_id && !p.report_group_id ? ' ⚠︎' : ''}</button>)}
              <button className="chip" style={{ minHeight: 30, fontSize: 12 }} onClick={() => setEdit({ kind: tab, parent_id: p.id, name: '' })}>＋ Sub</button>
            </div>
          </div>;
        })}
      {edit && <CategoryForm cat={edit} onClose={() => setEdit(null)} />}
      {group && <GroupForm g={group} onClose={() => setGroup(null)} />}
    </>
  );
}

function CategoryForm({ cat, onClose }: { cat: Partial<Category>; onClose: () => void }) {
  const app = useApp();
  const toast = useToast();
  const [c, setC] = useState(cat);
  const groups = [...app.master!.groups].sort((a, b) => a.sort_order - b.sort_order);
  const parents = app.master!.categories.filter((x) => x.kind === c.kind && !x.parent_id && !x.archived_at && x.id !== c.id);
  const save = async () => {
    if (!c.name?.trim()) return;
    try {
      await saveCategory(app.householdId!, { id: c.id, kind: c.kind!, parent_id: c.parent_id ?? null, name: c.name.trim(), icon: c.icon || undefined, report_group_id: c.report_group_id ?? null, report_label: c.report_label?.trim() || null });
      await app.refresh(); toast('Kategori tersimpan'); onClose();
    } catch (e) { toast((e as Error).message); }
  };
  return (
    <Sheet title={c.id ? 'Ubah kategori' : 'Kategori baru'} onClose={onClose} foot={<button className="btn pri block" style={{ margin: '12px 0' }} onClick={save}>Simpan</button>}>
      <label className="label">Nama (dipakai apa adanya di export)</label><input className="input" value={c.name ?? ''} onChange={(e) => setC({ ...c, name: e.target.value })} disabled={!!c.system_key} />
      <div className="formrow">
        <div><label className="label">Ikon</label><input className="input" value={c.icon ?? ''} onChange={(e) => setC({ ...c, icon: e.target.value })} placeholder="otomatis" /></div>
        {!c.system_key && <div><label className="label">Induk</label><select className="select" value={c.parent_id ?? ''} onChange={(e) => setC({ ...c, parent_id: e.target.value || null })}><option value="">— (kategori utama)</option>{parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
      </div>
      {c.kind === 'expense' && <>
        <label className="label">Kelompok laporan</label>
        <select className="select" value={c.report_group_id ?? ''} onChange={(e) => setC({ ...c, report_group_id: e.target.value || null })}><option value="">{c.parent_id ? 'Ikut induk' : '— belum dipetakan —'}</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        <label className="label">Label di laporan (opsional)</label><input className="input" value={c.report_label ?? ''} onChange={(e) => setC({ ...c, report_label: e.target.value })} placeholder={c.name} />
      </>}
      {c.id && !c.system_key && <button className="btn danger block" style={{ marginTop: 16 }} onClick={async () => { await archiveCategory(c.id!, true); await app.refresh(); toast('Kategori diarsipkan (transaksi lama tetap ada)'); onClose(); }}>Arsipkan</button>}
    </Sheet>
  );
}

function GroupForm({ g, onClose }: { g: { id?: string; name: string; sort_order?: number }; onClose: () => void }) {
  const app = useApp();
  const [v, setV] = useState(g);
  return (
    <Sheet title={g.id ? 'Ubah Kelompok' : 'Kelompok baru'} onClose={onClose} foot={<button className="btn pri block" style={{ margin: '12px 0' }} onClick={async () => { if (!v.name.trim()) return; await saveGroup(app.householdId!, { ...v, name: v.name.trim() }); await app.refresh(); onClose(); }}>Simpan</button>}>
      <label className="label">Nama</label><input className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
      <label className="label">Urutan</label><input className="input" type="number" value={v.sort_order ?? 500} onChange={(e) => setV({ ...v, sort_order: Number(e.target.value) })} />
    </Sheet>
  );
}
