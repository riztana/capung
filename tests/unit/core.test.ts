import { describe, it, expect } from 'vitest';
import { evalExpr, pressKey, interestSuggest, rp, compact } from '../../src/lib/money';
import { cyclePeriod, cycleRange, localToUtcIso, toLocalParts, shiftPeriod, addMonthsIso } from '../../src/lib/period';

describe('money', () => {
  it('kalkulator keypad', () => {
    let e = '';
    for (const k of ['1', '2', '000', '+', '3', '5', '0', '0']) e = pressKey(e, k);
    expect(e).toBe('12000+3500');
    expect(evalExpr(e)).toBe(15500);
    expect(evalExpr('60500-55000')).toBe(5500);
    expect(evalExpr('55000×95÷1000')).toBe(5225);
    expect(evalExpr('10+2×3')).toBe(16);
    expect(evalExpr('5-10')).toBe(0);
    expect(evalExpr('12000+')).toBe(12000);
    expect(pressKey('12+', '×')).toBe('12×');
    expect(pressKey('', '000')).toBe('');
  });
  it('bunga & format', () => {
    expect(interestSuggest(300000, 9.5)).toBe(28500);
    expect(interestSuggest(41000, 9.5)).toBe(4000);
    expect(rp(1250000)).toBe('Rp 1.250.000');
    expect(compact(1_250_000)).toBe('1,3 jt');
  });
});

describe('period (BR-03)', () => {
  const tz = 'Asia/Jakarta';
  it('batas tanggal 24/25', () => {
    expect(cyclePeriod('2026-01-24T16:59:59Z', 25, tz)).toBe('2026-01'); // 24 Jan 23:59 WIB
    expect(cyclePeriod('2026-01-24T17:00:00Z', 25, tz)).toBe('2026-02'); // 25 Jan 00:00 WIB
    expect(cyclePeriod('2025-12-25T00:00:00Z', 25, tz)).toBe('2026-01');
    expect(cyclePeriod('2026-01-31T03:00:00Z', 1, tz)).toBe('2026-01');
  });
  it('rentang', () => {
    expect(cycleRange('2026-01', 25)).toEqual({ start: '2025-12-25', end: '2026-01-24' });
    expect(cycleRange('2026-02', 1)).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(shiftPeriod('2026-01', -1)).toBe('2025-12');
    expect(addMonthsIso('2026-01-31', 1)).toBe('2026-02-28');
  });
  it('lokal ⇄ UTC', () => {
    const iso = localToUtcIso({ y: 2026, m: 11, d: 28, h: 8, mi: 14, s: 0 }, tz);
    expect(iso).toBe('2026-11-28T01:14:00.000Z');
    expect(toLocalParts(iso, tz)).toEqual({ y: 2026, m: 11, d: 28, h: 8, mi: 14, s: 0 });
  });
});
