// Plain checks for money.ts. Run with:  npx tsx src/features/finance/money.selftest.ts   (throws on the first wrong answer)
import { parseNairaToKobo, formatKobo, koboToPlain, MAX_KOBO } from './money';

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`); };
const kobo = (s: string, o?: { allowZero?: boolean }) => { const r = parseNairaToKobo(s, o); return r.ok ? r.kobo : `ERR:${r.message}`; };

eq(kobo('15000'), 1500000, '15000');
eq(kobo('15,000.50'), 1500050, '15,000.50');
eq(kobo('₦15,000.50'), 1500050, 'naira sign');
eq(kobo(' 15 000 '), 1500000, 'spaces');
eq(kobo('0.1'), 10, '0.1');
eq(kobo('0.10'), 10, '0.10');
eq(kobo('0.07'), 7, '0.07');
eq(kobo('19.99'), 1999, '19.99 (no float drift)');
eq(kobo('1.15'), 115, '1.15');
eq(kobo('007'), 700, 'leading zeros');
eq(String(kobo('15k')).startsWith('ERR:Write the amount in naira'), true, '15k refused');
eq(String(kobo('1e3')).startsWith('ERR:Write the amount in naira'), true, 'exponent refused');
eq(String(kobo('1.2.3')).startsWith('ERR:Write the amount in naira'), true, 'two dots refused');
eq(String(kobo('15.505')).startsWith('ERR:Write the amount in naira'), true, '3 decimals refused');
eq(kobo('0'), 'ERR:The amount must be more than zero.', 'zero refused');
eq(kobo('0.00'), 'ERR:The amount must be more than zero.', 'zero.00 refused');
eq(kobo('0', { allowZero: true }), 0, 'zero allowed when asked');
eq(kobo('-5'), 'ERR:The amount cannot be negative.', 'negative');
eq(kobo(''), 'ERR:Enter an amount.', 'empty');
eq(kobo('   '), 'ERR:Enter an amount.', 'blank');
eq(kobo('10000000000'), MAX_KOBO, 'the largest allowed');
eq(kobo('10000000000.01'), 'ERR:That amount is too large.', 'just over the largest');
eq(kobo('99999999999999999999'), 'ERR:That amount is too large.', 'huge');
eq(kobo('.5'), 'ERR:Write the amount in naira, like 15000 or 15,000.50 (no more than 2 decimals).', 'no digit before the dot');

eq(formatKobo(1500050), '₦15,000.50', 'format with kobo');
eq(formatKobo(1500000), '₦15,000', 'format whole');
eq(formatKobo(0), '₦0', 'format zero');
eq(formatKobo(5), '₦0.05', 'format 5 kobo');
eq(formatKobo(-100000), '-₦1,000', 'format negative');
eq(formatKobo(MAX_KOBO), '₦10,000,000,000', 'format the largest');
eq(formatKobo(123456789012), '₦1,234,567,890.12', 'format big');
eq(formatKobo(NaN), '₦0', 'format NaN');

eq(koboToPlain(1500050), '15000.50', 'plain with kobo');
eq(koboToPlain(1500000), '15000', 'plain whole');
eq(koboToPlain(5), '0.05', 'plain 5 kobo');

// Round trip for many values
for (const k of [1, 9, 10, 99, 100, 101, 12345, 999999, 1500050, MAX_KOBO]) {
  const r = parseNairaToKobo(koboToPlain(k));
  eq(r.ok && r.kobo, k, `round trip ${k}`);
  const r2 = parseNairaToKobo(formatKobo(k));
  eq(r2.ok && r2.kobo, k, `round trip formatted ${k}`);
}
// Warning limits: the server sends a limit as naira text (value_text), the screen edits it as naira, and it goes back as naira text.
eq(kobo('100000'), 10000000, 'limit N100,000 is 10,000,000 kobo');
eq(koboToPlain(10000000), '100000', 'limit sent back as naira text');
eq(formatKobo(10000000), '₦100,000', 'limit shown as naira');
eq(kobo('0', { allowZero: true }), 0, 'a limit of zero is allowed');
eq(kobo('12,500.50', { allowZero: true }), 1250050, 'limit with kobo');
eq(koboToPlain(1250050), '12500.50', 'limit with kobo sent back');
console.log('money selftest: all good');
