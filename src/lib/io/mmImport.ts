// Import format sheet "Data" (Money Manager / Tracker Excel) → rencana import (PRD §9.4).
import type { Account, AccountType, Category, ReportGroup, ReportRule, Txn } from '../types';
import { excelSerialToLocal, localToUtcIso, type LocalParts, ymd, pad } from '../period';
import { readSheets, sheetNames, parseCsv, type SheetRows, type Cell } from './xlsx';

export interface RawRow {
  line: number;
  local: LocalParts;
  account: string;
  category: string;
  subcategory: string;
  note: string;
  idr: number;
  type: string;
  description: string;
  amount: number | null;
  currency: string;
  accountAmount: number | null;
}

export interface Taxonomy {
  kelompokOrder: string[];
  list: { kelompok: string; kategori: string }[];
  manual: { cat: string; sub: string | null | '*'; label: string }[]; // sub: null = (kosong), '*' = semua
}

export interface TrackerSettings {
  cycleStartDay?: number;
  ownAccounts: string[];
  fintechAccounts: string[];
  liabilityLabel?: string;
  contactLabel?: string;
}

export interface ParsedFile { rows: RawRow[]; errors: string[]; taxonomy?: Taxonomy; settings?: TrackerSettings; source: 'money_manager_xlsx' | 'tracker_xlsx' | 'csv' }

const str = (v: Cell | undefined) => (v === null || v === undefined ? '' : String(v)).trim();
const num = (v: Cell | undefined) => (typeof v === 'number' ? v : v === null || v === undefined || v === '' ? null : Number(String(v).replace(/[^\d.-]/g, '')));

function parseDate(v: Cell | undefined): LocalParts | null {
  if (typeof v === 'number') return excelSerialToLocal(v);
  const s = str(v);
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (m) return { d: +m[1], m: +m[2], y: +m[3], h: +(m[4] ?? 0), mi: +(m[5] ?? 0), s: +(m[6] ?? 0) };
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (iso) return { y: +iso[1], m: +iso[2], d: +iso[3], h: +(iso[4] ?? 0), mi: +(iso[5] ?? 0), s: +(iso[6] ?? 0) };
  return null;
}

function rowsFromTable(table: Cell[][]): { rows: RawRow[]; errors: string[] } {
  const errors: string[] = [];
  const header = (table[0] ?? []).map((h) => str(h).toLowerCase());
  const idx = (name: string) => header.indexOf(name);
  const lastIdx = (name: string) => header.lastIndexOf(name);
  const c = { date: idx('date'), account: idx('account'), category: idx('category'), sub: idx('subcategory'), note: idx('note'), idr: idx('idr'), type: idx('income/expense'), desc: idx('description'), amount: idx('amount'), currency: idx('currency'), accAmount: lastIdx('account') };
  if (c.date < 0 || c.account < 0 || c.category < 0 || c.type < 0 || (c.idr < 0 && c.amount < 0)) {
    return { rows: [], errors: ['Header tidak dikenali. Wajib ada kolom: Date, Account, Category, IDR/Amount, Income/Expense.'] };
  }
  const rows: RawRow[] = [];
  table.slice(1).forEach((r, i) => {
    const line = i + 2;
    if (!r || r.every((x) => x === null || x === '')) return;
    const local = parseDate(r[c.date]);
    const idr = num(r[c.idr >= 0 ? c.idr : c.amount]);
    if (!local) { errors.push(`Baris ${line}: tanggal tidak valid`); return; }
    if (idr === null || !Number.isFinite(idr)) { errors.push(`Baris ${line}: nominal tidak valid`); return; }
    rows.push({
      line, local, account: str(r[c.account]), category: str(r[c.category]), subcategory: c.sub >= 0 ? str(r[c.sub]) : '',
      note: c.note >= 0 ? str(r[c.note]) : '', idr: Math.round(Math.abs(idr)), type: str(r[c.type]),
      description: c.desc >= 0 ? str(r[c.desc]) : '', amount: c.amount >= 0 ? num(r[c.amount]) : null,
      currency: c.currency >= 0 ? str(r[c.currency]) || 'IDR' : 'IDR', accountAmount: c.accAmount !== c.account ? num(r[c.accAmount]) : null,
    });
  });
  return { rows, errors };
}

const sheetToTable = (sheet: SheetRows): Cell[][] => {
  const maxRow = Math.max(0, ...sheet.keys());
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const table: Cell[][] = [];
  for (let r = 1; r <= maxRow; r++) { const row = sheet.get(r); table.push(letters.slice(0, 15).map((l) => row?.get(l) ?? null)); }
  return table;
};

function parseTaxonomy(sheet: SheetRows): Taxonomy {
  const list: Taxonomy['list'] = []; const kelompokOrder: string[] = []; const manual: Taxonomy['manual'] = [];
  for (const [r, cells] of [...sheet.entries()].sort((a, b) => a[0] - b[0])) {
    if (r < 4) continue;
    const a = str(cells.get('A')), b = str(cells.get('B')), d = str(cells.get('D'));
    if (a && b) list.push({ kelompok: a, kategori: b });
    if (d) kelompokOrder.push(d);
    const f = str(cells.get('F')), g = str(cells.get('G')), h = str(cells.get('H'));
    if (f && h) manual.push({ cat: f, sub: g === '' ? '*' : g.toLowerCase() === '(kosong)' ? null : g, label: h });
  }
  for (const k of list) if (!kelompokOrder.includes(k.kelompok)) kelompokOrder.push(k.kelompok);
  return { kelompokOrder, list, manual };
}

function parseSettings(sheet: SheetRows): TrackerSettings {
  const cell = (r: number, c: string) => sheet.get(r)?.get(c);
  const own: string[] = [], fin: string[] = [];
  for (let r = 10; r <= 29; r++) { const b = str(cell(r, 'B')), d = str(cell(r, 'D')); if (b) own.push(b); if (d) fin.push(d); }
  const cyc = num(cell(4, 'C'));
  return { cycleStartDay: cyc && cyc >= 1 && cyc <= 28 ? cyc : undefined, ownAccounts: own, fintechAccounts: fin, liabilityLabel: str(cell(6, 'C')) || undefined, contactLabel: str(cell(7, 'C')) || undefined };
}

/** Baca file (xlsx Money Manager / Tracker, atau csv). */
export function parseFile(name: string, data: Uint8Array): ParsedFile {
  if (/\.csv$/i.test(name)) {
    const text = new TextDecoder().decode(data);
    const { rows, errors } = rowsFromTable(parseCsv(text) as Cell[][]);
    return { rows, errors, source: 'csv' };
  }
  // Format utama: export Money Manager (sheet "Money Manager"). Tetap kenal sheet "Data" (Tracker Excel) dan sheet pertama.
  const names = sheetNames(data);
  const lower = names.map((n) => n.toLowerCase());
  const dataName = names[lower.indexOf('money manager')] ?? names[lower.indexOf('data')] ?? names[0];
  if (!dataName) return { rows: [], errors: ['File tidak berisi sheet.'], source: 'money_manager_xlsx' };
  const sheets = readSheets(data, [dataName, 'Kategori', 'Pengaturan']);
  const dataSheet = sheets[dataName];
  if (!dataSheet) return { rows: [], errors: [`Sheet "${dataName}" kosong atau tidak terbaca.`], source: 'money_manager_xlsx' };
  const { rows, errors } = rowsFromTable(sheetToTable(dataSheet));
  const isTracker = !!sheets['Kategori'];
  return { rows, errors, taxonomy: sheets['Kategori'] ? parseTaxonomy(sheets['Kategori']) : undefined, settings: sheets['Pengaturan'] ? parseSettings(sheets['Pengaturan']) : undefined, source: isTracker ? 'tracker_xlsx' : 'money_manager_xlsx' };
}

/* ---------------- Rencana import ---------------- */
export interface ImportPlan {
  groups: ReportGroup[];
  accounts: Account[];
  categories: Category[];
  rules: ReportRule[];
  txns: (Txn & { import_hash: string })[];
  settings: { cycleStartDay?: number; liabilityLabel?: string; contactLabel?: string };
  stats: { rows: number; byType: Record<string, number>; interestRows: number; interestLinked: number; skipped: string[]; unmappedPairs: string[] };
}

const lc = (s: string) => s.trim().toLowerCase();

export function guessAccountType(name: string, ctx: { own: Set<string>; fintech: Set<string>; onlyTarget: boolean; hasTracker: boolean }): AccountType {
  const n = lc(name);
  if (ctx.fintech.has(n) || /paylater|flexi|kredivo|akulaku|spaylater|indodana|atome/.test(n)) return 'paylater';
  if (/kartu kredit|credit card|\bcc\b/.test(n)) return 'credit_card';
  if (/pinjam|\bkpr\b|\bkta\b|\bloan\b|cicilan/.test(n)) return 'loan';
  if (/dompet|cash|tunai/.test(n)) return 'cash';
  if (/tabungan|saving/.test(n)) return 'savings';
  if (/saham|reksadana|invest|bibit|ajaib/.test(n)) return 'investment';
  if (/gopay|ovo|dana|shopeepay|linkaja/.test(n)) return 'ewallet';
  if (/\bbca\b|\bbni\b|\bbri\b|mandiri|jago|jenius|seabank|\bblu\b|cimb|permata|btn|bsi/.test(n)) return 'bank';
  if (ctx.own.has(n)) return 'personal';
  if (ctx.onlyTarget || ctx.hasTracker) return 'contact';
  return 'cash';
}

function cyrb53(str: string, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

export interface PlanOptions {
  timezone: string;
  taxonomy?: Taxonomy;            // dari sheet Kategori atau seed
  settings?: TrackerSettings;
  accountTypes?: Record<string, AccountType>; // override dari wizard
  uuid?: () => string;
}

export function buildImportPlan(parsed: ParsedFile, opt: PlanOptions): ImportPlan {
  const uuid = opt.uuid ?? (() => crypto.randomUUID());
  const tax = opt.taxonomy ?? parsed.taxonomy;
  const settings = opt.settings ?? parsed.settings;
  const stats: ImportPlan['stats'] = { rows: parsed.rows.length, byType: {}, interestRows: 0, interestLinked: 0, skipped: [], unmappedPairs: [] };

  // --- Kelompok ---
  const groupNames = [...(tax?.kelompokOrder ?? [])];
  for (const sys of ['HUTANG', 'Pemakaian Paylater', 'LAINNYA']) if (!groupNames.some((g) => lc(g) === lc(sys))) groupNames.push(sys);
  const groups: ReportGroup[] = groupNames.map((name, i) => ({ id: uuid(), name, sort_order: i + 1, is_system: ['hutang', 'pemakaian paylater', 'lainnya'].includes(lc(name)) }));
  const groupByName = new Map(groups.map((g) => [lc(g.name), g]));
  const listIndex = new Map<string, number>();
  tax?.list.forEach((k, i) => { if (!listIndex.has(lc(k.kategori))) listIndex.set(lc(k.kategori), i); });
  const findKat = (name: string) => (name ? tax?.list.find((k) => lc(k.kategori) === lc(name)) : undefined);
  const groupOfLabel = (label: string) => groupByName.get(lc(findKat(label)?.kelompok ?? 'LAINNYA'))!;

  // --- Akun ---
  const own = new Set((settings?.ownAccounts ?? []).map(lc));
  const fintech = new Set((settings?.fintechAccounts ?? []).map(lc));
  const asSource = new Map<string, number>(), asTarget = new Map<string, number>();
  for (const r of parsed.rows) {
    asSource.set(r.account, (asSource.get(r.account) ?? 0) + 1);
    if (/^transfer/i.test(r.type) && r.category) asTarget.set(r.category, (asTarget.get(r.category) ?? 0) + 1);
  }
  const accountNames = [...new Set([...asSource.keys(), ...asTarget.keys()])].filter(Boolean);
  const accounts: Account[] = accountNames.map((name, i) => {
    const onlyTarget = !asSource.has(name);
    const isTargetNotOwn = asTarget.has(name) && !own.has(lc(name)) && !fintech.has(lc(name));
    let type = opt.accountTypes?.[name] ?? guessAccountType(name, { own, fintech, onlyTarget, hasTracker: !!settings });
    if (!opt.accountTypes?.[name] && settings && isTargetNotOwn && type !== 'paylater' && type !== 'loan') type = 'contact';
    if (!opt.accountTypes?.[name] && settings && own.has(lc(name)) && type === 'contact') type = 'personal';
    return { id: uuid(), name, type, icon: null, initial_balance: 0, default_interest_pct: 0, report_label: null, sort_order: i, archived_at: /will be deleted/i.test(name) ? new Date().toISOString() : null };
  });
  const accByName = new Map(accounts.map((a) => [a.name, a]));

  // --- Kategori ---
  const categories: Category[] = [];
  const catKey = (kind: string, parent: string, sub: string) => `${kind}|${lc(parent)}|${lc(sub)}`;
  const catMap = new Map<string, Category>();
  const SYSTEM: Record<string, Category['system_key']> = { 'expense|bunga': 'interest', 'income|adjustment': 'adjustment', 'expense|adjustment': 'adjustment', 'income|pinjaman': 'loan_received' };
  const ensureCat = (kind: 'expense' | 'income', parent: string, sub: string): Category => {
    const key = catKey(kind, parent, sub);
    let c = catMap.get(key);
    if (c) return c;
    let parentId: string | null = null;
    if (sub) parentId = ensureCat(kind, parent, '').id;
    c = { id: uuid(), kind, parent_id: parentId, name: sub || parent, icon: null, report_group_id: null, report_label: null, system_key: sub ? null : SYSTEM[`${kind}|${lc(parent)}`] ?? null, sort_order: 1000 + categories.length, archived_at: null };
    categories.push(c); catMap.set(key, c);
    return c;
  };

  const rules: ReportRule[] = [];
  const resolved = new Set<string>();
  const manualFor = (cat: string, sub: string) => tax?.manual.find((m) => lc(m.cat) === lc(cat) && (m.sub === '*' || (m.sub === null ? !sub : lc(m.sub) === lc(sub))));
  const assign = (c: Category, label: string) => {
    const g = groupOfLabel(label);
    c.report_group_id = g.id;
    const canon = findKat(label)?.kategori ?? label;
    if (canon !== c.name) c.report_label = canon;
    const li = listIndex.get(lc(canon));
    if (li !== undefined) c.sort_order = li;
  };

  // --- Transaksi ---
  const txns: ImportPlan['txns'] = [];
  const seen = new Map<string, number>();
  for (const r of parsed.rows) {
    const t = r.type.toLowerCase();
    stats.byType[r.type] = (stats.byType[r.type] ?? 0) + 1;
    const acc = accByName.get(r.account);
    if (!acc) { stats.skipped.push(`Baris ${r.line}: akun kosong`); continue; }
    let type: Txn['type']; let category: Category | null = null; let to: Account | null = null;
    if (t === 'expense' || t === 'income' || t === 'expense balance' || t === 'income balance') {
      const kind = t.startsWith('expense') ? 'expense' : 'income';
      type = kind;
      category = t.endsWith('balance') ? ensureCat(kind, 'Adjustment', '') : ensureCat(kind, r.category || 'Lainnya', r.subcategory);
      if (kind === 'expense' && !t.endsWith('balance')) {
        const key = catKey(kind, r.category, r.subcategory);
        if (!resolved.has(key)) {
          resolved.add(key);
          const man = manualFor(r.category, r.subcategory);
          if (man) assign(category, man.label);
          else if (r.subcategory && findKat(r.subcategory)) assign(category, r.subcategory);
          else if (findKat(r.category)) assign(category, r.category);
        }
        if (!category.report_group_id && r.note && findKat(r.note) && !rules.some((x) => x.category_id === category!.id && lc(x.note_equals ?? '') === lc(r.note))) {
          const k = findKat(r.note)!;
          rules.push({ category_id: category.id, note_equals: r.note, report_label: k.kategori, report_group_id: groupOfLabel(k.kategori).id });
        }
      }
    } else if (t === 'transfer-out' || t === 'transfer-in') {
      type = 'transfer';
      to = accByName.get(r.category) ?? null;
      if (!to) { stats.skipped.push(`Baris ${r.line}: tujuan transfer kosong`); continue; }
      if (t === 'transfer-in') {
        const pair = parsed.rows.find((o) => o !== r && /^transfer-out$/i.test(o.type) && o.account === r.category && o.category === r.account && o.idr === r.idr && Math.abs(Date.UTC(o.local.y, o.local.m - 1, o.local.d, o.local.h, o.local.mi, o.local.s) - Date.UTC(r.local.y, r.local.m - 1, r.local.d, r.local.h, r.local.mi, r.local.s)) <= 60_000);
        if (pair) continue;
        [to] = [acc];
      }
    } else { stats.skipped.push(`Baris ${r.line}: tipe "${r.type}" tidak dikenal`); continue; }

    const occurred_at = localToUtcIso(r.local, opt.timezone);
    const fromAcc = type === 'transfer' && t === 'transfer-in' ? accByName.get(r.category)! : acc;
    const baseKey = `${ymd(r.local)}T${pad(r.local.h)}:${pad(r.local.mi)}:${pad(r.local.s)}|${fromAcc.name}|${type}|${r.idr}|${r.category}|${r.subcategory}|${r.note}`;
    const n = (seen.get(baseKey) ?? 0) + 1; seen.set(baseKey, n);
    txns.push({
      id: uuid(), type, occurred_at, account_id: fromAcc.id, to_account_id: to && type === 'transfer' ? (t === 'transfer-in' ? acc.id : to.id) : null,
      category_id: category?.id ?? null, amount: r.idr, note: r.note || null, description: r.description || null,
      debt_id: null, linked_txn_id: null, linked_role: null, import_hash: `${cyrb53(baseKey)}#${n}`,
    });
  }

  // Kelompok kategori induk = Kelompok terbanyak anak-anaknya (untuk tampilan & kategori baru), bila belum ada.
  for (const p of categories.filter((c) => !c.parent_id && !c.report_group_id && c.kind === 'expense')) {
    const counts = new Map<string, number>();
    for (const ch of categories.filter((c) => c.parent_id === p.id && c.report_group_id)) counts.set(ch.report_group_id!, (counts.get(ch.report_group_id!) ?? 0) + 1);
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    const hasDirect = txns.some((x) => x.category_id === p.id);
    if (best && !hasDirect) p.report_group_id = best[0];
  }
  for (const c of categories) if (c.kind === 'expense' && !c.report_group_id && !(c.parent_id && categories.find((p) => p.id === c.parent_id)?.report_group_id) && !rules.some((r) => r.category_id === c.id)) {
    const p = c.parent_id ? categories.find((x) => x.id === c.parent_id) : null;
    stats.unmappedPairs.push(p ? `${p.name} › ${c.name}` : c.name);
  }

  // --- Penautan bunga (≤ 5 menit, akun & catatan sama, terdekat) ---
  const interestCat = categories.find((c) => c.system_key === 'interest' && c.kind === 'expense');
  if (interestCat) {
    const byAcc = new Map<string, typeof txns>();
    for (const x of txns) if (x.type === 'expense') { const l = byAcc.get(x.account_id) ?? []; l.push(x); byAcc.set(x.account_id, l); }
    const used = new Set<string>();
    for (const b of txns.filter((x) => x.category_id === interestCat.id)) {
      stats.interestRows++;
      const tb = Date.parse(b.occurred_at);
      let best: (typeof txns)[number] | null = null, bestD = Infinity;
      for (const x of byAcc.get(b.account_id) ?? []) {
        if (x.category_id === interestCat.id || used.has(x.id) || (x.note ?? '') !== (b.note ?? '') || !b.note) continue;
        const d = Math.abs(Date.parse(x.occurred_at) - tb);
        if (d <= 5 * 60_000 && d < bestD) { best = x; bestD = d; }
      }
      if (best) { used.add(best.id); b.linked_txn_id = best.id; b.linked_role = 'interest'; stats.interestLinked++; }
    }
  }

  return { groups, accounts, categories, rules, txns, settings: { cycleStartDay: settings?.cycleStartDay, liabilityLabel: settings?.liabilityLabel, contactLabel: settings?.contactLabel }, stats };
}
