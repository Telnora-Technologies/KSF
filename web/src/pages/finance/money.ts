// The ONE place the Finance screens turn typed text into money and money back into text.
// Money is whole kobo (an integer), never a floating point number: 15,000.50 naira is 1500050 kobo.
// The typed text is read with plain string handling, so 0.1 + 0.2 style mistakes cannot happen.
// (The phone has the same file, frontend/src/features/finance/money.ts. Keep the two identical.)

/** The largest amount the server accepts: 10,000,000,000 naira. */
export const MAX_KOBO = 10_000_000_000 * 100;

export const AMOUNT_HELP = 'Write the amount in naira, like 15000 or 15,000.50 (no more than 2 decimals).';

export type MoneyParse = { ok: true; kobo: number } | { ok: false; message: string };

/**
 * Reads what a person typed ("15000", "15,000.50", "₦15,000.50") into kobo.
 * Refuses: empty, letters ("15k"), negative, zero (unless allowZero), more than 2 decimals, too large.
 */
export function parseNairaToKobo(input: string, opts: { allowZero?: boolean } = {}): MoneyParse {
  let t = String(input ?? '').trim();
  if (t.startsWith('₦')) t = t.slice(1).trim();
  if (t === '') return { ok: false, message: 'Enter an amount.' };
  if (t.startsWith('-')) return { ok: false, message: 'The amount cannot be negative.' };
  // Commas and spaces between digit groups are only for reading; take them out.
  t = t.replace(/[,\s]/g, '');
  // Only digits with at most one dot and 1 or 2 decimals. Letters, exponents and a second dot all fail here.
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return { ok: false, message: AMOUNT_HELP };
  const whole = m[1].replace(/^0+(?=\d)/, '');
  if (whole.length > 11) return { ok: false, message: 'That amount is too large.' };
  const frac = (m[2] ?? '').padEnd(2, '0');
  const kobo = Number(whole) * 100 + Number(frac);
  if (kobo > MAX_KOBO) return { ok: false, message: 'That amount is too large.' };
  if (kobo === 0 && !opts.allowZero) return { ok: false, message: 'The amount must be more than zero.' };
  return { ok: true, kobo };
}

/** Puts commas in a string of digits: "1500000" -> "1,500,000". */
function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 1500050 -> "₦15,000.50"; 1500000 -> "₦15,000". Decimals only when there are some. Negative: "-₦1,000". */
export function formatKobo(kobo: number): string {
  if (typeof kobo !== 'number' || !Number.isSafeInteger(kobo)) return '₦0';
  const neg = kobo < 0;
  const abs = Math.abs(kobo);
  const naira = Math.floor(abs / 100);
  const k = abs % 100;
  const body = group(String(naira)) + (k ? `.${String(k).padStart(2, '0')}` : '');
  return `${neg ? '-' : ''}₦${body}`;
}

/** 1500050 -> "15000.50"; 1500000 -> "15000". The plain form that is sent to the server. */
export function koboToPlain(kobo: number): string {
  const neg = kobo < 0;
  const abs = Math.abs(kobo);
  const naira = Math.floor(abs / 100);
  const k = abs % 100;
  return `${neg ? '-' : ''}${naira}${k ? `.${String(k).padStart(2, '0')}` : ''}`;
}

/** Percent bar width for a budget: 0 to 100, whole number. */
export function clampPercent(p: number | undefined): number {
  if (typeof p !== 'number' || !Number.isFinite(p)) return 0;
  return Math.max(0, Math.min(100, Math.round(p)));
}
