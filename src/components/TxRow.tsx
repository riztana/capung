import { useApp } from '../data/store';
import type { Txn } from '../lib/types';
import { rp, fmt } from '../lib/money';
import { toLocalParts, pad } from '../lib/period';
import { useQuickAdd } from './QuickAdd';

export function TxRow({ t }: { t: Txn }) {
  const { master, txns, members, pendingIds } = useApp();
  const qa = useQuickAdd();
  const acc = new Map(master!.accounts.map((a) => [a.id, a]));
  const cat = new Map(master!.categories.map((c) => [c.id, c]));
  const p = toLocalParts(t.occurred_at, master!.household.timezone);
  const time = `${pad(p.h)}:${pad(p.mi)}`;
  const by = members.find((m) => m.user_id === t.created_by)?.display_name;
  let icon = '⇄', title: string, sub: string, cls = 'trf', sign = '';
  if (t.type === 'transfer') {
    title = t.note || `${acc.get(t.account_id)?.name} → ${acc.get(t.to_account_id!)?.name}`;
    sub = `${acc.get(t.account_id)?.name} → ${acc.get(t.to_account_id!)?.name}`;
  } else {
    const c = cat.get(t.category_id!);
    icon = c?.icon ?? '🏷️'; title = t.note || c?.name || '—'; sub = `${c?.name ?? '—'} · ${acc.get(t.account_id)?.name ?? ''}`;
    cls = t.type === 'income' ? 'inc' : ''; sign = t.type === 'income' ? '+' : '−';
  }
  const kids = txns.filter((k) => k.linked_txn_id === t.id && !k.deleted_at);
  const pending = pendingIds.has(t.id);
  return (
    <>
      <button className="row" style={{ width: '100%', textAlign: 'left' }} onClick={() => !pending && qa({ edit: t })} aria-label={`${title}, ${t.type === 'income' ? 'pemasukan' : t.type === 'transfer' ? 'transfer' : 'pengeluaran'} ${fmt(t.amount)} rupiah`}>
        <div className="ico" style={{ background: 'var(--surface-2)' }}>{icon}</div>
        <div className="grow"><div className="t1">{title}{pending && <span title="Belum tersinkron"> ☁︎</span>}</div><div className="t2">{sub}{by && !sub.includes(by) ? ` · ${by}` : ''} · {time}</div></div>
        <div className={`amt num ${cls}`}><span className="money">{sign}{rp(t.amount)}</span></div>
      </button>
      {kids.map((k) => (
        <div key={k.id} className="row sub"><span aria-hidden="true">↳</span>
          <span className="grow">{k.linked_role === 'disbursement' ? `Diteruskan ke ${acc.get(k.to_account_id!)?.name}` : `Bunga · ${acc.get(k.account_id)?.name}`}</span>
          <span className={`amt num ${k.type === 'transfer' ? 'trf' : ''}`}><span className="money">{k.type === 'transfer' ? '' : '−'}{rp(k.amount)}</span></span>
        </div>
      ))}
    </>
  );
}
