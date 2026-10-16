// The Finance phone id. The app makes a random id once and keeps it for Finance only. The server keeps only a
// fingerprint of it. It is sent in the header X-Device-Id. It is never shown and never logged.

export const FINANCE_DEVICE_HEADER = 'X-Device-Id';
const KEY = 'ksf_finance_device_id';

let memoryId: string | null = null;

const makeId = (): string => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch { /* use the fallback below */ }
  let out = '';
  try {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes.forEach((b) => { out += b.toString(16).padStart(2, '0'); });
    return out;
  } catch { /* use the last fallback */ }
  for (let i = 0; i < 32; i++) out += Math.floor(Math.random() * 16).toString(16);
  return out;
};

export function getFinanceDeviceId(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && saved.length >= 16) return saved;
    const fresh = memoryId || makeId();
    memoryId = fresh;
    localStorage.setItem(KEY, fresh);
    return fresh;
  } catch {
    if (!memoryId) memoryId = makeId();
    return memoryId;
  }
}

// One place for every request: { 'X-Device-Id': id }.
export const financeDeviceHeaders = (): Record<string, string> => ({ [FINANCE_DEVICE_HEADER]: getFinanceDeviceId() });
