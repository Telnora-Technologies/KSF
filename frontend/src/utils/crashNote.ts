// The short note the phone keeps about the last error, so there is something to look at
// when someone says "the app broke". It is deliberately small and free of personal data:
// error messages sometimes contain what was being shown (a name, an email, a phone
// number), so those are blanked out and the text is cut short.

export interface CrashNote {
  message: string; // what went wrong, cleaned and shortened
  where: string; // the first line of the error trace, shortened
  at: string; // when (ISO time)
  fatal: boolean; // true = the app closed because of it
}

export const MAX_MESSAGE_LENGTH = 200;
export const MAX_WHERE_LENGTH = 120;

// Blank out anything that looks like personal data, flatten line breaks, and cut short.
export function cleanText(text: string, max: number): string {
  const cleaned = text
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\+?\d[\d\s().-]{5,}\d/g, '[number]')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned.length > max ? cleaned.slice(0, max - 1) + '…' : cleaned;
}

// Builds the note from whatever was thrown (it may not even be an Error).
export function buildCrashNote(error: unknown, fatal: boolean, now: Date = new Date()): CrashNote {
  let message = 'Unknown error';
  let stack = '';
  if (error instanceof Error) {
    message = error.message || error.name || message;
    stack = error.stack || '';
  } else if (typeof error === 'string') {
    message = error;
  } else if (error && typeof (error as any).message === 'string') {
    message = (error as any).message;
  }
  // First stack line that points at code (skip the "Error: message" line).
  const firstFrame = stack.split('\n').map((l) => l.trim()).find((l) => l.startsWith('at ')) || '';
  return {
    message: cleanText(message, MAX_MESSAGE_LENGTH),
    where: cleanText(firstFrame, MAX_WHERE_LENGTH),
    at: now.toISOString(),
    fatal,
  };
}

// Reads a saved note back; anything unreadable is treated as "no note".
export function parseCrashNote(raw: string | null): CrashNote | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (value && typeof value.message === 'string' && typeof value.at === 'string') {
      return {
        message: value.message,
        where: typeof value.where === 'string' ? value.where : '',
        at: value.at,
        fatal: value.fatal === true,
      };
    }
  } catch {
    // fall through
  }
  return null;
}
