// Export format Money Manager (PRD §9.1–9.2): sheet "Money Manager", 11 kolom, sama persis dengan
// file export aplikasi Money Manager sehingga bisa ditempel ke Tracker Excel atau di-import ulang.
import type { Master, Txn } from '../types';
import { toLocalParts, localToExcelSerial, pad } from '../period';
import { writeXlsx, type Cell } from './xlsx';

export const DATA_HEADER = ['Date', 'Account', 'Category', 'Subcategory', 'Note', 'IDR', 'Income/Expense', 'Description', 'Amount', 'Currency', 'Account'];
export const SHEET_NAME = 'Money Manager';
const WIDTHS = [20, 15, 15, 15, 30, 15, 12, 30, 10, 10, 10];

export function exportRows(txns: Txn[], master: Master): Cell[][] {
  const acc = new Map(master.accounts.map((a) => [a.id, a]));
  const cat = new Map(master.categories.map((c) => [c.id, c]));
  const tz = master.household.timezone;
  const list = txns.filter((t) => !t.deleted_at).sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  return list.map((t) => {
    const ms = new Date(t.occurred_at).getMilliseconds();
    const serial = localToExcelSerial(toLocalParts(t.occurred_at, tz), ms);
    let category = '', sub = '';
    if (t.type === 'transfer') category = acc.get(t.to_account_id!)?.name ?? '';
    else {
      const c = cat.get(t.category_id!);
      const p = c?.parent_id ? cat.get(c.parent_id) : undefined;
      category = p ? p.name : c?.name ?? '';
      sub = p ? c!.name : '';
    }
    const type = t.type === 'expense' ? 'Expense' : t.type === 'income' ? 'Income' : 'Transfer-Out';
    // Seperti Money Manager: IDR & Account (K) berupa angka, Amount (I) berupa teks "37000.0", sel teks kosong = "".
    return [serial, acc.get(t.account_id)?.name ?? '', category, sub, t.note ?? '', t.amount, type, t.description ?? '', javaDouble(t.amount), 'IDR', t.amount];
  });
}

/** Teks angka gaya Java Double.toString seperti di file Money Manager: 37000 → "37000.0", 12000000 → "1.2E7". */
export function javaDouble(n: number): string {
  const a = Math.abs(n);
  if (a === 0) return '0.0';
  if (a >= 1e-3 && a < 1e7) return Number.isInteger(n) ? `${n}.0` : String(n);
  const exp = Math.floor(Math.log10(a));
  let mant = (n / 10 ** exp).toPrecision(15).replace(/0+$/, '');
  if (mant.endsWith('.')) mant += '0';
  if (!mant.includes('.')) mant += '.0';
  return `${mant}E${exp}`;
}

export function exportXlsx(txns: Txn[], master: Master): Uint8Array {
  return writeXlsx([{ name: SHEET_NAME, header: DATA_HEADER, rows: exportRows(txns, master), dateCols: [0], widths: WIDTHS, keepEmptyStrings: true }]);
}

/** Nama file gaya Money Manager: dd-MM-yy_dd-MM-yy.xlsx (tanggal lokal awal & akhir). */
export function exportFileName(fromYmd: string, toYmd: string): string {
  const f = (d: string) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(2, 4)}`;
  return `${f(fromYmd)}_${f(toYmd)}.xlsx`;
}

/** Rentang tanggal lokal (YYYY-MM-DD) dari transaksi. */
export function dateSpan(txns: Txn[], tz: string): { from: string; to: string } | null {
  if (!txns.length) return null;
  const ts = txns.map((t) => t.occurred_at).sort();
  const d = (iso: string) => { const p = toLocalParts(iso, tz); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };
  return { from: d(ts[0]), to: d(ts[ts.length - 1]) };
}
