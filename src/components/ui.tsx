import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { rp, compact, fmt } from '../lib/money';
import { budgetStatus } from '../lib/budget';
import { colorFor, hasEmoji } from '../lib/icons';
import type { Category } from '../lib/types';

/* ---------- Uang ---------- */
export function Money({ v, sign, compact: c, cls }: { v: number; sign?: '+' | '−' | ''; compact?: boolean; cls?: string }) {
  const text = c ? compact(Math.abs(v)) : rp(Math.abs(v));
  const s = sign ?? (v < 0 ? '−' : '');
  return <span className={`money num ${cls ?? ''}`} aria-label={`${s === '−' ? 'minus ' : s === '+' ? 'plus ' : ''}${fmt(Math.abs(v))} rupiah`}>{s}{text}</span>;
}

/* ---------- Progress & status ---------- */
export function Bar({ spent, budget }: { spent: number; budget: number | null }) {
  const st = budgetStatus(spent, budget);
  const w = budget ? Math.min(100, (spent / budget) * 100) : 0;
  return <div className={`bar ${st === 'ok' ? '' : st}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(w)}><i style={{ width: `${w}%` }} /></div>;
}
export function StatusBadge({ spent, budget }: { spent: number; budget: number | null }) {
  const st = budgetStatus(spent, budget);
  return <span className={`badge ${st === 'ok' ? '' : st}`}>{st === 'over' ? '⚠︎ Lewat' : st === 'warn' ? '◔ Waspada' : '✓ Aman'}</span>;
}

export const catLabel = (c: Category | undefined) => (c ? (hasEmoji(c.name) ? c.name : `${c.icon ?? '🏷️'} ${c.name}`) : '—');
export const catColor = (c: Category | undefined) => c?.color ?? colorFor((c?.name.length ?? 0) * 7 + (c?.name.charCodeAt(0) ?? 0));

/* ---------- Toast ---------- */
interface ToastMsg { msg: string; undo?: () => void; id: number }
const ToastCtx = createContext<(msg: string, undo?: () => void) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<ToastMsg | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((msg: string, undo?: () => void) => {
    clearTimeout(timer.current); setT({ msg, undo, id: Date.now() });
    timer.current = setTimeout(() => setT(null), 5000);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && <div className="toast" role="status"><span>✓ {t.msg}</span>{t.undo && <button onClick={() => { t.undo!(); setT(null); }}>Batalkan</button>}</div>}
    </ToastCtx.Provider>
  );
}

/* ---------- Sheet ---------- */
export function Sheet({ title, onClose, children, foot, z = 21 }: { title?: string; onClose: () => void; children: ReactNode; foot?: ReactNode; z?: number }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <>
      <div className="scrim" style={{ zIndex: z - 1 }} onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} style={{ zIndex: z }}>
        <div className="handle" />
        <div className="body">
          {title && <div className="hdr"><h1 style={{ fontSize: 17 }}>{title}</h1><button className="iconbtn" onClick={onClose} aria-label="Tutup">✕</button></div>}
          {children}
        </div>
        {foot && <div className="foot">{foot}</div>}
      </div>
    </>
  );
}

export function Empty({ icon, text, children }: { icon: string; text: string; children?: ReactNode }) {
  return <div className="empty"><div className="e">{icon}</div><p>{text}</p>{children}</div>;
}
export const Spinner = () => <div className="spin" aria-label="Memuat" />;

export function Header({ title, back, right }: { title: ReactNode; back?: () => void; right?: ReactNode }) {
  return <div className="hdr">{back && <button className="iconbtn" onClick={back} aria-label="Kembali">‹</button>}<h1 style={{ flex: 1 }}>{title}</h1>{right}</div>;
}

/* ---------- Grafik SVG ---------- */
export function BarChart({ labels, values, label }: { labels: string[]; values: number[]; label: string }) {
  const W = 340, H = 170, pad = 30, max = Math.max(...values, 1), bw = (W - pad) / labels.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}>
      {[0, 0.5, 1].map((f) => { const y = H - 20 - f * (H - 40); return <g key={f}><line x1={pad} x2={W} y1={y} y2={y} stroke="var(--border)" /><text x={0} y={y + 4} fontSize={9} fill="var(--text-2)">{compact(f * max)}</text></g>; })}
      {values.map((v, i) => {
        const h = (v / max) * (H - 40), x = pad + i * bw + bw * 0.18, y = H - 20 - h, hi = v === max && v > 0;
        return <g key={i}>
          <rect x={x} y={y} width={bw * 0.64} height={h} rx={4} fill={hi ? 'var(--primary)' : 'color-mix(in srgb, var(--primary) 45%, transparent)'}><title>{`${labels[i]}: ${rp(v)}`}</title></rect>
          <text x={x + bw * 0.32} y={H - 6} fontSize={9} textAnchor="middle" fill="var(--text-2)">{labels[i]}</text>
          {hi && <text x={x + bw * 0.32} y={y - 4} fontSize={9} fontWeight={700} textAnchor="middle" fill="var(--text)">{compact(v)}</text>}
        </g>;
      })}
    </svg>
  );
}

export function LineChart({ labels, series, label, h = 170 }: { labels: string[]; series: { name: string; color: string; values: number[] }[]; label: string; h?: number }) {
  const W = 340, H = h, pad = 32, max = Math.max(1, ...series.flatMap((s) => s.values)), step = (W - pad - 8) / Math.max(1, labels.length - 1);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}>
        {[0, 0.5, 1].map((f) => { const y = H - 20 - f * (H - 36); return <g key={f}><line x1={pad} x2={W} y1={y} y2={y} stroke="var(--border)" /><text x={0} y={y + 4} fontSize={9} fill="var(--text-2)">{compact(f * max)}</text></g>; })}
        {labels.map((l, i) => <text key={i} x={pad + i * step} y={H - 5} fontSize={9} textAnchor="middle" fill="var(--text-2)">{l}</text>)}
        {series.map((s) => {
          const pts = s.values.map((v, i) => [pad + i * step, H - 20 - (v / max) * (H - 36)]);
          return <g key={s.name}><polyline fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" points={pts.map((p) => p.join(',')).join(' ')} />
            {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={2.8} fill={s.color}><title>{`${labels[i]} · ${s.name}: ${rp(s.values[i])}`}</title></circle>)}</g>;
        })}
      </svg>
      <div className="legend">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>
    </>
  );
}

export function Donut({ data, label }: { data: [string, number][]; label: string }) {
  const total = data.reduce((s, d) => s + d[1], 0) || 1, R = 52, C = 2 * Math.PI * R;
  let off = 0;
  const color = (i: number, l: string) => (/lainnya/i.test(l) ? '#94A3B8' : colorFor(i));
  return (
    <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
      <svg viewBox="0 0 140 140" width={140} height={140} role="img" aria-label={label} style={{ flexShrink: 0 }}>
        <g transform="rotate(-90 70 70)">
          {data.map(([l, v], i) => { const len = (v / total) * C; const el = <circle key={l} cx={70} cy={70} r={R} fill="none" stroke={color(i, l)} strokeWidth={22} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off}><title>{`${l}: ${rp(v)}`}</title></circle>; off += len; return el; })}
        </g>
        <text x={70} y={66} textAnchor="middle" fontSize={10} fill="var(--text-2)">Total</text>
        <text x={70} y={82} textAnchor="middle" fontSize={14} fontWeight={800} fill="var(--text)">{compact(total)}</text>
      </svg>
      <div style={{ flex: 1, fontSize: 12, lineHeight: '17px', minWidth: 0 }}>
        {data.map(([l, v], i) => <div key={l} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '1px 0' }}><i style={{ width: 9, height: 9, borderRadius: 3, flexShrink: 0, background: color(i, l) }} /><span className="grow" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l}</span><b className="num">{((v / total) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%</b></div>)}
      </div>
    </div>
  );
}
