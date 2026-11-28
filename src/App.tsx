import { useEffect, useState, type ReactNode } from 'react';
import { HashRouter, Routes, Route, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './data/store';
import { configured, configProblem } from './data/supabase';
import { ToastProvider, Spinner } from './components/ui';
import { QuickAddProvider, useQuickAdd } from './components/QuickAdd';
import { Login, Onboarding } from './screens/Auth';
import { Home } from './screens/Home';
import { Transactions } from './screens/Transactions';
import { Budget, BudgetEdit } from './screens/Budget';
import { Debts, DebtDetail } from './screens/Debts';
import { Accounts } from './screens/Accounts';
import { Reports, ReportView } from './screens/Reports';
import { Categories } from './screens/Categories';
import { DataIO } from './screens/DataIO';
import { Settings } from './screens/Settings';

export default function App() {
  useEffect(() => { document.documentElement.dataset.theme = localStorage.getItem('capung-theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }, []);
  if (!configured) return <div className="app"><div className="auth"><img className="logo" src="./icons/icon.svg" alt="" width={72} height={72} /><h1 className="brand">Capung</h1><p className="center muted">Aplikasi belum dikonfigurasi: {configProblem}. Perbaiki variabel di GitHub lalu build ulang (lihat <b>docs/SETUP.md</b>).</p></div></div>;
  return (
    <AppProvider>
      <ToastProvider>
        <HashRouter>
          <Gate />
        </HashRouter>
      </ToastProvider>
    </AppProvider>
  );
}

function Gate() {
  const app = useApp();
  if (!app.authReady) return <div className="app"><Spinner /></div>;
  if (!app.session) return <div className="app"><Login /></div>;
  if (!app.householdId) return <div className="app"><Onboarding /></div>;
  if (!app.master) return <div className="app">{app.error ? <div className="auth"><p className="err">{app.error}</p><button className="btn sec block" onClick={app.refresh}>Coba lagi</button></div> : <Spinner />}</div>;
  return <QuickAddProvider><Shell /></QuickAddProvider>;
}

const NAV = [
  { to: '/', label: 'Beranda', icon: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /> },
  { to: '/transaksi', label: 'Transaksi', icon: <path d="M4 6h16M4 12h16M4 18h10" /> },
  null,
  { to: '/budget', label: 'Budget', icon: <><circle cx="12" cy="12" r="9" /><path d="M12 3v9l6.4 6.4" /></> },
  { to: '/laporan', label: 'Laporan', icon: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /> },
];

function Shell() {
  const qa = useQuickAdd();
  const app = useApp();
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();
  useEffect(() => { setDrawer(false); document.querySelector('.screen')?.scrollTo(0, 0); }, [loc.pathname]);
  return (
    <div className="app">
      {(!app.online || app.pendingIds.size > 0) && <div className="sync" role="status">{!app.online ? 'Offline' : ''}{app.pendingIds.size ? ` · ${app.pendingIds.size} menunggu sinkron` : ''}</div>}
      <main className="screen">
        <Routes>
          <Route path="/" element={<Home openMenu={() => setDrawer(true)} />} />
          <Route path="/transaksi" element={<Transactions />} />
          <Route path="/budget" element={<Budget />} />
          <Route path="/budget/atur" element={<BudgetEdit />} />
          <Route path="/laporan" element={<Reports />} />
          <Route path="/laporan/:kode" element={<ReportView />} />
          <Route path="/hutang" element={<Debts />} />
          <Route path="/hutang/:id" element={<DebtDetail />} />
          <Route path="/akun" element={<Accounts />} />
          <Route path="/kategori" element={<Categories />} />
          <Route path="/data" element={<DataIO />} />
          <Route path="/pengaturan" element={<Settings />} />
          <Route path="*" element={<Home openMenu={() => setDrawer(true)} />} />
        </Routes>
      </main>
      <nav className="bottomnav" aria-label="Navigasi utama">
        {NAV.map((n, i) => n ? (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className="navbtn" aria-current={undefined}>
            {({ isActive }) => <span style={{ display: 'contents', color: isActive ? 'var(--primary)' : undefined }} aria-current={isActive ? 'page' : undefined}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} style={{ color: isActive ? 'var(--primary)' : undefined }}>{n.icon}</svg>
              <span style={{ color: isActive ? 'var(--primary)' : undefined }}>{n.label}</span></span>}
          </NavLink>
        ) : <div key={i}><button className="fab" onClick={() => qa()} aria-label="Catat transaksi baru">＋</button></div>)}
      </nav>
      {drawer && <Drawer onClose={() => setDrawer(false)} />}
    </div>
  );
}

function Drawer({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const { master, members } = useApp();
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? 'light');
  const go = (to: string) => { nav(to); onClose(); };
  const items: [string, string, string][] = [['🏦', 'Akun', '/akun'], ['🧾', 'Hutang & Piutang', '/hutang'], ['🏷️', 'Kategori & Kelompok', '/kategori'], ['⇅', 'Import / Export', '/data'], ['⚙️', 'Pengaturan', '/pengaturan']];
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <nav className="drawer" aria-label="Menu">
        <div style={{ fontWeight: 800, fontSize: 18, margin: '0 8px 2px' }}>{master?.household.name}</div>
        <div className="muted" style={{ margin: '0 8px 12px' }}>{members.map((m) => m.display_name).join(', ')}</div>
        {items.map(([i, l, to]) => <button key={to} className="mi" onClick={() => go(to)}><span>{i}</span>{l}</button>)}
        <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '12px 0' }} />
        <button className="mi" onClick={() => { const t = theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('capung-theme', t); setTheme(t); }}><span>🌓</span>Tema {theme === 'dark' ? 'terang' : 'gelap'}</button>
      </nav>
    </>
  );
}

export function Page({ children }: { children: ReactNode }) { return <>{children}</>; }
