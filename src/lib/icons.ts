import type { AccountType } from './types';

const CAT_ICONS: [RegExp, string][] = [
  [/hiburan|jajan|nonton|weekend/i, '🍿'], [/transport|kendaraan umum|bensin|parkir/i, '🚆'], [/kendaraan|motor|mobil/i, '🚗'],
  [/kebutuhan rumah|groceries|dapur|beras|aqua|gas/i, '🛒'], [/rumah|ipl|laundry|art\b/i, '🏠'], [/bapak/i, '👴'], [/mertua/i, '👵'],
  [/bills|listrik|internet|pulsa|streaming/i, '💡'], [/anak|sekolah|spp/i, '🎒'], [/shopping|fashion|gadget|makeup/i, '🛍️'],
  [/sosial|kado|sedekah|arisan|kondangan/i, '🎁'], [/perawatan|berobat|kesehatan|obat|medicine/i, '💊'], [/hutang|kpr|fintech|utang/i, '🧾'],
  [/lebaran|zakat|kurban/i, '🕌'], [/investasi|saham|reksadana/i, '📈'], [/bunga/i, '💸'], [/travel|akomodasi/i, '✈️'],
  [/salary|gaji|lembur/i, '💰'], [/bonus/i, '🏅'], [/allowance/i, '🤑'], [/hadiah/i, '🎉'], [/pinjaman/i, '🤝'], [/adjustment/i, '⚖️'],
];
export const guessCategoryIcon = (name: string) => CAT_ICONS.find(([re]) => re.test(name))?.[1] ?? '🏷️';

export const ACCOUNT_ICON: Record<AccountType, string> = {
  cash: '💵', bank: '🏦', ewallet: '📱', personal: '👛', savings: '🐷', investment: '📈', paylater: '🛍️', credit_card: '💳', loan: '🧾', contact: '🤝',
};

export const PALETTE = ['#0F766E', '#D97706', '#BE185D', '#4338CA', '#65A30D', '#EA580C', '#0284C7', '#A21CAF', '#059669', '#7C3AED', '#CA8A04', '#475569'];
export const colorFor = (i: number) => PALETTE[((i % PALETTE.length) + PALETTE.length) % PALETTE.length];
export const hasEmoji = (s: string) => /^\p{Extended_Pictographic}/u.test(s);
