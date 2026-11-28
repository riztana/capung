// Operasi tulis ke Supabase. Semua keamanan dijaga RLS di database.
import { supabase, check, fetchAll } from './supabase';
import type { Account, Category, Household, ReportGroup, ReportRule, Txn, Debt } from '../lib/types';
import type { ImportPlan } from '../lib/io/mmImport';
import { guessCategoryIcon, ACCOUNT_ICON } from '../lib/icons';
import seed from '../../docs/seed/taxonomy-seed.json';

export type NewTxn = Omit<Txn, 'id'> & { id?: string; client_uuid?: string };

/* ---------- Auth & rumah tangga ---------- */
export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email atau password salah' : error.message);
}
export async function signUp(email: string, password: string) {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw new Error(error.message);
  return { needsConfirm: !data.session };
}
export const signOut = () => supabase.auth.signOut();

export async function createHousehold(name: string, displayName: string, cycleDay: number): Promise<string> {
  return check(await supabase.rpc('create_household', { p_name: name, p_display_name: displayName, p_cycle_start_day: cycleDay, p_timezone: 'Asia/Jakarta' })) as string;
}
export async function acceptInvite(code: string, displayName: string): Promise<string> {
  return check(await supabase.rpc('accept_invite', { p_code: code.trim().toUpperCase(), p_display_name: displayName })) as string;
}
export async function createInvite(householdId: string, userId: string): Promise<string> {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => alphabet[b % alphabet.length]).join('');
  check(await supabase.from('household_invites').insert({ household_id: householdId, code, created_by: userId }));
  return code;
}
export async function updateHousehold(id: string, patch: Partial<Household>) {
  check(await supabase.from('households').update(patch).eq('id', id));
}
export async function updateMember(householdId: string, userId: string, patch: Record<string, unknown>) {
  check(await supabase.from('household_members').update(patch).eq('household_id', householdId).eq('user_id', userId));
}

/* ---------- Transaksi ---------- */
export async function insertTxns(householdId: string, rows: NewTxn[], userId: string) {
  const payload = rows.map((r) => ({ ...r, household_id: householdId, created_by: userId, updated_by: userId }));
  check(await supabase.from('transactions').insert(payload));
}
export async function updateTxn(id: string, patch: Partial<Txn>, userId: string) {
  check(await supabase.from('transactions').update({ ...patch, updated_by: userId }).eq('id', id));
}
export async function softDelete(ids: string[]) {
  check(await supabase.from('transactions').update({ deleted_at: new Date().toISOString() }).in('id', ids));
}
export async function restore(ids: string[]) {
  check(await supabase.from('transactions').update({ deleted_at: null }).in('id', ids));
}
export async function hardDelete(ids: string[]) {
  check(await supabase.from('transactions').delete().in('id', ids));
}

/* ---------- Master ---------- */
export async function saveAccount(householdId: string, a: Partial<Account> & { name: string; type: Account['type'] }) {
  const row = { ...a, household_id: householdId, icon: a.icon ?? ACCOUNT_ICON[a.type] };
  if (a.id) check(await supabase.from('accounts').update(row).eq('id', a.id));
  else check(await supabase.from('accounts').insert(row));
}
export async function createAccount(householdId: string, a: Partial<Account> & { name: string; type: Account['type'] }): Promise<string> {
  const id = crypto.randomUUID();
  check(await supabase.from('accounts').insert({ ...a, id, household_id: householdId, icon: a.icon ?? ACCOUNT_ICON[a.type] }));
  return id;
}
export async function saveCategory(householdId: string, c: Partial<Category> & { name: string; kind: Category['kind'] }) {
  const row = { ...c, household_id: householdId, icon: c.icon ?? guessCategoryIcon(c.name) };
  if (c.id) check(await supabase.from('categories').update(row).eq('id', c.id));
  else check(await supabase.from('categories').insert(row));
}
export async function archiveCategory(id: string, archived: boolean) {
  check(await supabase.from('categories').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id));
}
export async function saveGroup(householdId: string, g: Partial<ReportGroup> & { name: string }) {
  if (g.id) check(await supabase.from('report_groups').update({ name: g.name, sort_order: g.sort_order }).eq('id', g.id));
  else check(await supabase.from('report_groups').insert({ household_id: householdId, name: g.name, sort_order: g.sort_order ?? 500 }));
}
export async function saveBudgetDefault(householdId: string, categoryId: string, amount: number | null) {
  if (amount === null) check(await supabase.from('budget_defaults').delete().eq('household_id', householdId).eq('category_id', categoryId));
  else check(await supabase.from('budget_defaults').upsert({ household_id: householdId, category_id: categoryId, amount }, { onConflict: 'household_id,category_id' }));
}
export async function saveBudgetOverride(householdId: string, period: string, categoryId: string, amount: number | null) {
  const p = `${period}-01`;
  if (amount === null) check(await supabase.from('budget_overrides').delete().eq('household_id', householdId).eq('period', p).eq('category_id', categoryId));
  else check(await supabase.from('budget_overrides').upsert({ household_id: householdId, period: p, category_id: categoryId, amount }, { onConflict: 'household_id,period,category_id' }));
}

/* ---------- Hutang ---------- */
export async function createLoan(args: { householdId: string; loanAccountId: string; toAccountId: string; amount: number; occurredAt: string; schedule: { due_date: string; amount: number }[]; paymentCategoryId: string; note: string | null; clientUuid?: string }) {
  return check(await supabase.rpc('create_loan', {
    p_household: args.householdId, p_loan_account: args.loanAccountId, p_to_account: args.toAccountId, p_amount: args.amount,
    p_occurred_at: args.occurredAt, p_schedule: args.schedule, p_payment_category: args.paymentCategoryId, p_note: args.note, p_client_uuid: args.clientUuid ?? null,
  })) as string;
}
export async function saveDebt(householdId: string, d: Partial<Debt> & { name: string; kind: Debt['kind'] }, installments?: { due_date: string; amount_due: number; principal_due?: number; interest_due?: number }[]) {
  const id = d.id ?? crypto.randomUUID();
  const row = { ...d, id, household_id: householdId };
  if (d.id) check(await supabase.from('debts').update(row).eq('id', d.id));
  else check(await supabase.from('debts').insert(row));
  if (installments) {
    check(await supabase.from('debt_installments').delete().eq('debt_id', id));
    if (installments.length) check(await supabase.from('debt_installments').insert(installments.map((x, i) => ({ ...x, seq: i + 1, debt_id: id, household_id: householdId }))));
  }
  return id;
}

/** Pastikan kategori pengeluaran Hutang › <sub> ada (untuk pembayaran cicilan). */
export async function ensureDebtCategory(householdId: string, categories: Category[], subName: string, groupId: string | null): Promise<string> {
  let parent = categories.find((c) => c.kind === 'expense' && !c.parent_id && c.name.toLowerCase() === 'hutang');
  if (!parent) {
    const id = crypto.randomUUID();
    check(await supabase.from('categories').insert({ id, household_id: householdId, kind: 'expense', name: 'Hutang', icon: '🧾', report_group_id: groupId }));
    parent = { id } as Category;
  }
  const sub = categories.find((c) => c.parent_id === parent!.id && c.name.toLowerCase() === subName.toLowerCase());
  if (sub) return sub.id;
  const id = crypto.randomUUID();
  check(await supabase.from('categories').insert({ id, household_id: householdId, kind: 'expense', parent_id: parent.id, name: subName, icon: '🧾', report_group_id: groupId }));
  return id;
}

/* ---------- Seed taksonomi & import ---------- */
type Seed = typeof seed;
export function seedPlan(s: Seed = seed): Pick<ImportPlan, 'groups' | 'categories' | 'rules'> {
  const uuid = () => crypto.randomUUID();
  const groups: ReportGroup[] = s.kelompok.map((k) => ({ id: uuid(), name: k.name, sort_order: k.sortOrder }));
  const gByName = new Map(groups.map((g) => [g.name.toLowerCase(), g.id]));
  const order = new Map<string, number>(); let i = 0;
  for (const k of s.kelompok) for (const kat of k.kategori) if (!order.has(kat.toLowerCase())) order.set(kat.toLowerCase(), i++);
  const categories: Category[] = []; const rules: ReportRule[] = [];
  const find = (kind: Category['kind'], parent: string | null, name: string) => categories.find((c) => c.kind === kind && c.parent_id === parent && c.name.toLowerCase() === name.toLowerCase());
  const ensure = (kind: Category['kind'], parentName: string, subName: string | null): Category => {
    let p = find(kind, null, parentName);
    if (!p) { p = { id: uuid(), kind, parent_id: null, name: parentName, icon: guessCategoryIcon(parentName), report_group_id: null, report_label: null, system_key: null, sort_order: 1000 + categories.length, archived_at: null }; categories.push(p); }
    if (!subName) return p;
    let c = find(kind, p.id, subName);
    if (!c) { c = { id: uuid(), kind, parent_id: p.id, name: subName, icon: guessCategoryIcon(subName) === '🏷️' ? p.icon : guessCategoryIcon(subName), report_group_id: null, report_label: null, system_key: null, sort_order: 1000 + categories.length, archived_at: null }; categories.push(c); }
    return c;
  };
  for (const m of s.mmExpenseAndTransferMapping) {
    if (m.type !== 'Expense' || !m.mmCategory) continue;
    const c = ensure('expense', m.mmCategory, m.mmSubcategory);
    if (m.via === 'unmapped') continue;
    const gid = gByName.get(m.kelompok.toLowerCase())!;
    if (m.via === 'note' && m.matchedNote) { rules.push({ category_id: c.id, note_equals: m.matchedNote, report_label: m.kategori, report_group_id: gid }); continue; }
    c.report_group_id = gid;
    if (m.kategori !== c.name) c.report_label = m.kategori;
    c.sort_order = order.get(m.kategori.toLowerCase()) ?? c.sort_order;
  }
  for (const p of categories.filter((c) => !c.parent_id && !c.report_group_id)) {
    const kids = categories.filter((c) => c.parent_id === p.id && c.report_group_id);
    if (kids.length) p.report_group_id = kids[0].report_group_id;
  }
  for (const m of s.mmIncomeCategories) ensure('income', m.mmCategory, m.mmSubcategory);
  return { groups, categories, rules };
}

const chunk = <T,>(arr: T[], n: number) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

export interface ApplyResult { inserted: number; skipped: number; batchId: string | null }

/** Terapkan rencana import/seed ke rumah tangga (memakai ulang data yang sudah ada berdasar nama). */
export async function applyPlan(householdId: string, userId: string, plan: Partial<ImportPlan> & Pick<ImportPlan, 'groups' | 'categories' | 'rules'>, meta?: { fileName: string; source: string }, onProgress?: (msg: string) => void): Promise<ApplyResult> {
  const lc = (s: string) => s.trim().toLowerCase();
  onProgress?.('Menyiapkan data master…');
  const [exGroups, exCats, exAccs] = await Promise.all([
    fetchAll<ReportGroup>((a, b) => supabase.from('report_groups').select('*').eq('household_id', householdId).range(a, b)),
    fetchAll<Category>((a, b) => supabase.from('categories').select('*').eq('household_id', householdId).range(a, b)),
    fetchAll<Account>((a, b) => supabase.from('accounts').select('*').eq('household_id', householdId).range(a, b)),
  ]);
  const idMap = new Map<string, string>();
  // Kelompok
  const newGroups: ReportGroup[] = [];
  for (const g of plan.groups) {
    const ex = exGroups.find((x) => lc(x.name) === lc(g.name));
    if (ex) { idMap.set(g.id, ex.id); check(await supabase.from('report_groups').update({ sort_order: g.sort_order }).eq('id', ex.id)); }
    else { idMap.set(g.id, g.id); newGroups.push(g); }
  }
  if (newGroups.length) check(await supabase.from('report_groups').insert(newGroups.map((g) => ({ id: g.id, household_id: householdId, name: g.name, sort_order: g.sort_order }))));
  const gid = (id: string | null) => (id ? idMap.get(id) ?? id : null);
  // Akun
  const newAccs: Account[] = [];
  for (const a of plan.accounts ?? []) {
    const ex = exAccs.find((x) => lc(x.name) === lc(a.name));
    if (ex) idMap.set(a.id, ex.id); else { idMap.set(a.id, a.id); newAccs.push(a); }
  }
  if (newAccs.length) check(await supabase.from('accounts').insert(newAccs.map((a, i) => ({ id: a.id, household_id: householdId, name: a.name, type: a.type, icon: a.icon ?? ACCOUNT_ICON[a.type], initial_balance: a.initial_balance ?? 0, default_interest_pct: a.type === 'paylater' ? 9.5 : 0, archived_at: a.archived_at, sort_order: i }))));
  // Kategori: induk dulu, lalu anak
  for (const level of [0, 1]) {
    const inserts: Record<string, unknown>[] = [];
    for (const c of plan.categories.filter((x) => (level === 0 ? !x.parent_id : !!x.parent_id))) {
      const parentId = c.parent_id ? idMap.get(c.parent_id)! : null;
      const ex = c.system_key && !c.parent_id
        ? exCats.find((x) => x.kind === c.kind && x.system_key === c.system_key)
        : exCats.find((x) => x.kind === c.kind && (x.parent_id ?? null) === parentId && lc(x.name) === lc(c.name));
      if (ex) {
        idMap.set(c.id, ex.id);
        const patch: Record<string, unknown> = {};
        if (c.report_group_id && !ex.report_group_id) patch.report_group_id = gid(c.report_group_id);
        if (c.report_label && !ex.report_label) patch.report_label = c.report_label;
        if (Object.keys(patch).length) check(await supabase.from('categories').update(patch).eq('id', ex.id));
      } else {
        idMap.set(c.id, c.id);
        inserts.push({ id: c.id, household_id: householdId, kind: c.kind, parent_id: parentId, name: c.name, icon: c.icon ?? guessCategoryIcon(c.name), report_group_id: gid(c.report_group_id), report_label: c.report_label, sort_order: c.sort_order });
      }
    }
    for (const part of chunk(inserts, 500)) check(await supabase.from('categories').insert(part));
  }
  // Aturan pemetaan
  if (plan.rules.length) {
    const exRules = check(await supabase.from('report_rules').select('category_id,note_equals').eq('household_id', householdId)) as { category_id: string; note_equals: string | null }[];
    const rows = plan.rules.map((r) => ({ household_id: householdId, category_id: idMap.get(r.category_id) ?? r.category_id, note_equals: r.note_equals, report_label: r.report_label, report_group_id: gid(r.report_group_id) }))
      .filter((r) => !exRules.some((x) => x.category_id === r.category_id && lc(x.note_equals ?? '') === lc(r.note_equals ?? '')));
    if (rows.length) check(await supabase.from('report_rules').insert(rows));
  }
  // Pengaturan
  if (plan.settings) {
    const patch: Record<string, unknown> = {};
    if (plan.settings.cycleStartDay) patch.cycle_start_day = plan.settings.cycleStartDay;
    if (plan.settings.liabilityLabel) patch.liability_transfer_label = plan.settings.liabilityLabel;
    if (plan.settings.contactLabel) patch.contact_transfer_label = plan.settings.contactLabel;
    if (Object.keys(patch).length) await updateHousehold(householdId, patch as Partial<Household>);
  }
  // Transaksi
  const txns = plan.txns ?? [];
  if (!txns.length) return { inserted: 0, skipped: 0, batchId: null };
  onProgress?.('Memeriksa duplikat…');
  const existing = new Set((await fetchAll<{ import_hash: string }>((a, b) => supabase.from('transactions').select('import_hash').eq('household_id', householdId).not('import_hash', 'is', null).range(a, b))).map((x) => x.import_hash));
  const fresh = txns.filter((t) => !existing.has(t.import_hash));
  const freshIds = new Set(fresh.map((t) => t.id));
  const batchId = crypto.randomUUID();
  check(await supabase.from('import_batches').insert({ id: batchId, household_id: householdId, source: meta?.source ?? 'money_manager_xlsx', file_name: meta?.fileName ?? 'import', row_count: txns.length, inserted_count: fresh.length, skipped_duplicates: txns.length - fresh.length, status: 'completed', summary: plan.stats ?? {}, created_by: userId }));
  const toRow = (t: (typeof txns)[number]) => ({
    id: t.id, household_id: householdId, type: t.type, occurred_at: t.occurred_at, account_id: idMap.get(t.account_id)!, to_account_id: t.to_account_id ? idMap.get(t.to_account_id)! : null,
    category_id: t.category_id ? idMap.get(t.category_id)! : null, amount: t.amount, note: t.note, description: t.description ?? null,
    linked_txn_id: t.linked_txn_id && freshIds.has(t.linked_txn_id) ? t.linked_txn_id : null, linked_role: t.linked_txn_id && freshIds.has(t.linked_txn_id) ? t.linked_role : null,
    source: 'import', import_batch_id: batchId, import_hash: t.import_hash, created_by: userId, updated_by: userId,
  });
  const parents = fresh.filter((t) => !t.linked_txn_id || !freshIds.has(t.linked_txn_id));
  const children = fresh.filter((t) => t.linked_txn_id && freshIds.has(t.linked_txn_id));
  let done = 0;
  for (const part of chunk([...parents, ...children], 500)) {
    check(await supabase.from('transactions').insert(part.map(toRow)));
    done += part.length; onProgress?.(`Menyimpan transaksi ${done}/${fresh.length}…`);
  }
  return { inserted: fresh.length, skipped: txns.length - fresh.length, batchId };
}

export async function rollbackImport(batchId: string) {
  return check(await supabase.rpc('rollback_import', { p_batch: batchId })) as number;
}
