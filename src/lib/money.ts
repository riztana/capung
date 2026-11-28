// BR-01: uang = integer rupiah; tampilan id-ID.
const nf = new Intl.NumberFormat('id-ID');

export const fmt = (v: number) => nf.format(Math.round(v));
export const rp = (v: number) => (v < 0 ? '−Rp ' : 'Rp ') + nf.format(Math.abs(Math.round(v)));

/** Nominal ringkas untuk grafik/chip: 1,2 jt · 450 rb · 1,5 M */
export function compact(v: number): string {
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  const f = (x: number) => x.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  if (a >= 1e9) return `${sign}${f(a / 1e9)} M`;
  if (a >= 1e6) return `${sign}${f(a / 1e6)} jt`;
  if (a >= 1e3) return `${sign}${Math.round(a / 1e3)} rb`;
  return sign + nf.format(a);
}

export const pct = (v: number, digits = 1) =>
  `${(v * 100).toLocaleString('id-ID', { maximumFractionDigits: digits })}%`;

/* ---------- Keypad kalkulator (FR-TX-02) ---------- */
export const OPS = ['+', '−', '×', '÷'] as const;
const isOp = (c: string) => c === '+' || c === '-' || c === '×' || c === '÷';

/** Ekspresi internal memakai '-' untuk kurang. Hasil dibulatkan ke rupiah, min 0. */
export function evalExpr(expr: string): number {
  const e = expr.replace(/[+\-×÷]$/, '');
  if (!e) return 0;
  // Parser sederhana dengan prioritas × ÷ di atas + −; hanya angka & operator dari keypad.
  const tokens = e.match(/\d+|[+\-×÷]/g) ?? [];
  const nums: number[] = [];
  const ops: string[] = [];
  const prec = (o: string) => (o === '×' || o === '÷' ? 2 : 1);
  const apply = () => {
    const b = nums.pop() ?? 0, a = nums.pop() ?? 0, o = ops.pop();
    nums.push(o === '+' ? a + b : o === '-' ? a - b : o === '×' ? a * b : b === 0 ? 0 : a / b);
  };
  for (const t of tokens) {
    if (isOp(t)) {
      while (ops.length && prec(ops[ops.length - 1]) >= prec(t)) apply();
      ops.push(t);
    } else nums.push(Number(t));
  }
  while (ops.length) apply();
  const v = nums[0] ?? 0;
  return Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
}

/** Terapkan tombol keypad ke ekspresi. */
export function pressKey(expr: string, key: string): string {
  if (key === '⌫') return expr.slice(0, -1);
  if (key === 'C') return '';
  if ((OPS as readonly string[]).includes(key)) {
    if (!expr) return expr;
    const op = key === '−' ? '-' : key;
    return /[+\-×÷]$/.test(expr) ? expr.slice(0, -1) + op : expr + op;
  }
  const cur = expr.split(/[+\-×÷]/).pop() ?? '';
  if ((cur + key).replace(/^0+/, '').length > 12) return expr;
  if (key === '000' && !cur) return expr;
  return (cur === '0' ? expr.slice(0, -1) : expr) + key;
}

export const hasOperator = (expr: string) => /\d[+\-×÷]\d/.test(expr);

export const prettyExpr = (expr: string) =>
  expr.replace(/\d+/g, (m) => nf.format(Number(m))).replace(/-/g, ' − ').replace(/([+×÷])/g, ' $1 ');

/** BR-13: saran bunga dibulatkan ke atas kelipatan 500. */
export const interestSuggest = (amount: number, pctRate: number) =>
  pctRate > 0 ? Math.ceil((amount * pctRate) / 100 / 500) * 500 : 0;
