import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { supabase, fetchAll, configured } from './supabase';
import { insertTxns, type NewTxn } from './api';
import type { Account, BudgetDefault, BudgetOverride, Category, Debt, Household, Installment, Master, Member, ReportGroup, ReportRule, Txn } from '../lib/types';
import { buildRows, makeCtx, type Ctx, type Row } from '../lib/reporting/engine';
import { cyclePeriod, cycleRange, shiftPeriod, todayLocal, toLocalParts, ymd } from '../lib/period';

interface Outbox { householdId: string; userId: string; rows: (NewTxn & { id: string })[] }
const OUTBOX_KEY = 'capung-outbox';

export interface AppState {
  session: Session | null;
  authReady: boolean;
  userId: string | null;
  memberships: Member[];
  householdId: string | null;
  setHouseholdId: (id: string | null) => void;
  loading: boolean;
  error: string | null;
  master: Master | null;
  me: Member | null;
  members: Member[];
  installments: Installment[];
  budgetDefaults: BudgetDefault[];
  budgetOverrides: BudgetOverride[];
  txns: Txn[];          // termasuk yang menunggu sinkron
  pendingIds: Set<string>;
  ctx: Ctx | null;
  rows: Row[];
  loadedFrom: string;   // ISO batas bawah transaksi yang dimuat
  currentPeriod: string;
  today: string;
  refresh: () => Promise<void>;
  reloadMembership: () => Promise<void>;
  ensureYear: (year: number) => Promise<void>;
  addTxns: (rows: NewTxn[]) => Promise<string[]>;
  balances: Map<string, number>;
  paidByDebt: Map<string, number>;
  online: boolean;
}

const Ctx = createContext<AppState | null>(null);
export const useApp = () => { const c = useContext(Ctx); if (!c) throw new Error('useApp di luar provider'); return c; };

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!configured);
  const [memberships, setMemberships] = useState<Member[]>([]);
  const [householdId, setHouseholdIdState] = useState<string | null>(() => localStorage.getItem('capung-hh'));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [master, setMaster] = useState<Master | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [budgetDefaults, setBudgetDefaults] = useState<BudgetDefault[]>([]);
  const [budgetOverrides, setBudgetOverrides] = useState<BudgetOverride[]>([]);
  const [serverTxns, setServerTxns] = useState<Txn[]>([]);
  const [outbox, setOutbox] = useState<Outbox['rows']>([]);
  const [loadedFrom, setLoadedFrom] = useState('');
  const [serverBal, setServerBal] = useState<Map<string, number>>(new Map());
  const [paidByDebt, setPaidByDebt] = useState<Map<string, number>>(new Map());
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const loadingRef = useRef(false);
  const userId = session?.user.id ?? null;

  const setHouseholdId = (id: string | null) => { setHouseholdIdState(id); if (id) localStorage.setItem('capung-hh', id); else localStorage.removeItem('capung-hh'); };

  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    idbGet<Outbox['rows']>(OUTBOX_KEY).then((r) => r && setOutbox(r));
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const reloadMembership = useCallback(async () => {
    if (!userId) { setMemberships([]); return; }
    const { data, error: e } = await supabase.from('household_members').select('*').eq('user_id', userId);
    if (e) { setError(e.message); return; }
    setMemberships(data as Member[]);
    if (data && data.length && !data.some((m) => m.household_id === householdId)) setHouseholdId(data[0].household_id);
    if (data && !data.length) setHouseholdId(null);
  }, [userId, householdId]);

  useEffect(() => { reloadMembership(); }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadTxns = useCallback(async (hh: string, fromIso: string) => {
    return fetchAll<Txn>((a, b) => supabase.from('transactions')
      .select('id,type,occurred_at,account_id,to_account_id,category_id,amount,note,description,debt_id,linked_txn_id,linked_role,is_excluded,created_by,created_at,deleted_at')
      .eq('household_id', hh).is('deleted_at', null).gte('occurred_at', fromIso).order('occurred_at', { ascending: false }).range(a, b));
  }, []);

  const refresh = useCallback(async () => {
    if (!householdId || !userId || loadingRef.current) return;
    loadingRef.current = true; setLoading(true); setError(null);
    try {
      const hq = await supabase.from('households').select('*').eq('id', householdId).single();
      if (hq.error) throw new Error(hq.error.message);
      const household = hq.data as Household;
      const q = <T,>(table: string, order = 'sort_order') => fetchAll<T>((a, b) => supabase.from(table).select('*').eq('household_id', householdId).order(order).range(a, b));
      const [accounts, categories, groups, rules, debts, inst, bd, bo, mem] = await Promise.all([
        q<Account>('accounts'), q<Category>('categories'), q<ReportGroup>('report_groups'), q<ReportRule>('report_rules', 'created_at'),
        q<Debt>('debts', 'created_at'), q<Installment>('debt_installments', 'due_date'), q<BudgetDefault>('budget_defaults', 'created_at'),
        q<BudgetOverride>('budget_overrides', 'period'), fetchAll<Member>((a, b) => supabase.from('household_members').select('*').eq('household_id', householdId).range(a, b)),
      ]);
      // Muat transaksi sejak 13 siklus terakhir (cukup untuk beranda, budget, saran); tahun lain dimuat saat dibuka di laporan.
      const cur = cyclePeriod(Date.now(), household.cycle_start_day, household.timezone);
      const fromDate = cycleRange(shiftPeriod(cur, -13), household.cycle_start_day).start;
      const fromIso = new Date(`${fromDate}T00:00:00+07:00`).toISOString();
      const from = loadedFrom && loadedFrom < fromIso ? loadedFrom : fromIso;
      const [txns, vb, vd] = await Promise.all([loadTxns(householdId, from),
        fetchAll<{ account_id: string; balance: number }>((a, b) => supabase.from('v_account_balances').select('account_id,balance').eq('household_id', householdId).range(a, b)),
        fetchAll<{ debt_id: string; paid_total: number }>((a, b) => supabase.from('v_debt_status').select('debt_id,paid_total').eq('household_id', householdId).range(a, b))]);
      setServerBal(new Map(vb.map((x) => [x.account_id, Number(x.balance)])));
      setPaidByDebt(new Map(vd.map((x) => [x.debt_id, Number(x.paid_total)])));
      setMaster({ household, accounts, categories, groups, rules, debts });
      setInstallments(inst); setBudgetDefaults(bd); setBudgetOverrides(bo.map((o) => ({ ...o, period: o.period.slice(0, 7) })));
      setMembers(mem); setServerTxns(txns); setLoadedFrom(from);
    } catch (e) { setError((e as Error).message); }
    finally { loadingRef.current = false; setLoading(false); }
  }, [householdId, userId, loadTxns, loadedFrom]);

  useEffect(() => { if (householdId && userId) refresh(); else { setMaster(null); setServerTxns([]); } }, [householdId, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Realtime: perubahan dari anggota lain → muat ulang (debounce).
  useEffect(() => {
    if (!householdId || !userId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => { clearTimeout(timer); timer = setTimeout(() => refresh(), 800); };
    const ch = supabase.channel(`hh-${householdId}`);
    for (const table of ['transactions', 'accounts', 'categories', 'report_groups', 'budget_defaults', 'budget_overrides', 'debts', 'debt_installments']) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${householdId}` }, bump);
    }
    ch.subscribe();
    return () => { clearTimeout(timer); supabase.removeChannel(ch); };
  }, [householdId, userId, refresh]);

  const ensureYear = useCallback(async (year: number) => {
    if (!master || !householdId) return;
    const start = cycleRange(`${year}-01`, master.household.cycle_start_day).start;
    const startIso = new Date(`${start}T00:00:00+07:00`).toISOString();
    if (loadedFrom && startIso >= loadedFrom) return;
    const older = await fetchAll<Txn>((a, b) => supabase.from('transactions').select('*').eq('household_id', householdId).is('deleted_at', null).gte('occurred_at', startIso).lt('occurred_at', loadedFrom).order('occurred_at', { ascending: false }).range(a, b));
    setServerTxns((t) => [...t, ...older]); setLoadedFrom(startIso);
  }, [master, householdId, loadedFrom]);

  /* ---- Outbox offline (FR-TX-15) ---- */
  const persistOutbox = async (rows: Outbox['rows']) => { setOutbox(rows); await idbSet(OUTBOX_KEY, rows); };
  const flush = useCallback(async () => {
    const rows = (await idbGet<Outbox['rows']>(OUTBOX_KEY)) ?? [];
    if (!rows.length || !householdId || !userId || !navigator.onLine) return;
    try {
      const { data } = await supabase.from('transactions').select('client_uuid').eq('household_id', householdId).in('client_uuid', rows.map((r) => r.client_uuid!));
      const done = new Set((data ?? []).map((d) => d.client_uuid));
      const todo = rows.filter((r) => !done.has(r.client_uuid));
      const parents = todo.filter((r) => !r.linked_txn_id), kids = todo.filter((r) => r.linked_txn_id);
      if (parents.length) await insertTxns(householdId, parents, userId);
      if (kids.length) await insertTxns(householdId, kids, userId);
      await persistOutbox([]);
      await refresh();
    } catch { /* coba lagi nanti */ }
  }, [householdId, userId, refresh]);
  useEffect(() => { if (online) flush(); }, [online, flush]);

  const addTxns = useCallback(async (rows: NewTxn[]) => {
    if (!householdId || !userId) throw new Error('Belum masuk');
    const withIds = rows.map((r) => ({ ...r, id: r.id ?? crypto.randomUUID(), client_uuid: r.client_uuid ?? crypto.randomUUID() }));
    const queue = async () => { await persistOutbox([...((await idbGet<Outbox['rows']>(OUTBOX_KEY)) ?? []), ...withIds]); };
    if (!navigator.onLine) { await queue(); return withIds.map((r) => r.id); }
    try {
      await insertTxns(householdId, withIds, userId);
      setServerTxns((t) => [...withIds.map((r) => ({ ...r, created_by: userId, created_at: new Date().toISOString() }) as Txn), ...t]);
    } catch (e) {
      if (/fetch|network|Failed/i.test((e as Error).message)) await queue(); else throw e;
    }
    return withIds.map((r) => r.id);
  }, [householdId, userId]);

  const pendingIds = useMemo(() => new Set(outbox.map((r) => r.id)), [outbox]);
  const txns = useMemo(() => {
    const server = new Set(serverTxns.map((t) => t.id));
    return [...outbox.filter((r) => !server.has(r.id)).map((r) => r as Txn), ...serverTxns];
  }, [serverTxns, outbox]);
  const ctx = useMemo(() => (master ? makeCtx(master) : null), [master]);
  const rows = useMemo(() => (ctx ? buildRows(txns, ctx) : []), [ctx, txns]);
  const balances = useMemo(() => {
    const bal = new Map(serverBal);
    for (const r of outbox) applyDelta(bal, r as Txn);
    if (master) for (const a of master.accounts.filter((x) => x.type === 'loan')) bal.set(a.id, -master.debts.filter((d) => d.account_id === a.id && d.kind === 'installment' && d.status === 'active').reduce((s2, d) => s2 + Math.max(0, d.opening_outstanding - (paidByDebt.get(d.id) ?? 0)), 0));
    return bal;
  }, [serverBal, outbox, master, paidByDebt]);
  const me = useMemo(() => members.find((m) => m.user_id === userId) ?? null, [members, userId]);
  const tz = master?.household.timezone ?? 'Asia/Jakarta';
  const currentPeriod = master ? cyclePeriod(Date.now(), master.household.cycle_start_day, tz) : '';
  const today = todayLocal(tz);

  const value: AppState = {
    session, authReady, userId, memberships, householdId, setHouseholdId, loading, error, master, me, members, installments, budgetDefaults, budgetOverrides,
    txns, pendingIds, ctx, rows, loadedFrom, currentPeriod, today, refresh, reloadMembership, ensureYear, addTxns, online, balances, paidByDebt,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/* ---------- Helper turunan ---------- */
function applyDelta(bal: Map<string, number>, t: Txn) {
  if (t.type === 'income') bal.set(t.account_id, (bal.get(t.account_id) ?? 0) + t.amount);
  else if (t.type === 'expense') bal.set(t.account_id, (bal.get(t.account_id) ?? 0) - t.amount);
  else { bal.set(t.account_id, (bal.get(t.account_id) ?? 0) - t.amount); bal.set(t.to_account_id!, (bal.get(t.to_account_id!) ?? 0) + t.amount); }
}

/** BR-11: total dibayar (dari view v_debt_status, seluruh riwayat). */
export const debtPaid = (d: Debt, paid: Map<string, number>) => paid.get(d.id) ?? 0;
export const debtOutstanding = (d: Debt, paid: Map<string, number>) => (d.kind === 'installment' ? Math.max(0, d.opening_outstanding - debtPaid(d, paid)) : 0);

/** Status jadwal cicilan FIFO. */
export function installmentStatus(d: Debt, paidMap: Map<string, number>, inst: Installment[], today: string) {
  let paid = debtPaid(d, paidMap);
  const list = inst.filter((i) => i.debt_id === d.id).sort((a, b) => a.seq - b.seq);
  return list.map((i) => {
    const covered = Math.min(paid, i.amount_due); paid -= covered;
    const days = (Date.parse(i.due_date) - Date.parse(today)) / 86_400_000;
    const status = covered >= i.amount_due ? 'paid' : covered > 0 ? 'partial' : days < 0 ? 'late' : days <= 3 ? 'due' : 'upcoming';
    return { ...i, covered, status: status as 'paid' | 'partial' | 'late' | 'due' | 'upcoming' };
  });
}

export const localNow = (tz: string) => { const p = toLocalParts(Date.now(), tz); return { date: ymd(p), time: `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}` }; };
