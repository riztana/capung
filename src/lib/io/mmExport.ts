// Export kontrak sheet "Data" (PRD §9.1–9.2).
import type { Master, Txn } from '../types';
import { toLocalParts, localToExcelSerial } from '../period';
import { writeXlsx, csvEscape, type Cell } from './xlsx';

export const DATA_HEADER = ['Date', 'Account', 'Category', 'Subcategory', 'Note', 'IDR', 'Income/Expense', 'Description', 'Amount', 'Currency', 'Account'];

export function exportRows(txns: Txn[], master: Master): Cell[][] {
  const acc = new Map(master.accounts.map((a) => [a.id, a]));
  const cat = new Map(master.categories.map((c) => [c.id, c]));
  const tz = master.household.timezone;
  const list = txns.filter((t) => !t.deleted_at).sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  return list.map((t) => {
    const ms = new Date(t.occurred_at).getMilliseconds();
    const serial = localToExcelSerial(toLocalParts(t.occurred_at, tz), ms);
    let category = '', sub: string | null = null;
    if (t.type === 'transfer') category = acc.get(t.to_account_id!)?.name ?? '';
    else {
      const c = cat.get(t.category_id!);
      const p = c?.parent_id ? cat.get(c.parent_id) : undefined;
      category = p ? p.name : c?.name ?? '';
      sub = p ? c!.name : null;
    }
    const type = t.type === 'expense' ? 'Expense' : t.type === 'income' ? 'Income' : 'Transfer-Out';
    return [serial, acc.get(t.account_id)?.name ?? '', category, sub, t.note || null, t.amount, type, t.description || null, t.amount, 'IDR', t.amount];
  });
}

export function exportXlsx(txns: Txn[], master: Master): Uint8Array {
  return writeXlsx([{ name: 'Data', header: DATA_HEADER, rows: exportRows(txns, master), dateCols: [0], widths: [20, 18, 18, 18, 24, 12, 14, 14, 12, 9, 12] }]);
}

export function exportCsv(txns: Txn[], master: Master): string {
  const rows = exportRows(txns, master);
  return '﻿' + [DATA_HEADER, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n');
}
