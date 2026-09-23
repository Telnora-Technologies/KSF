// The server renews a sign-in pass that is getting old and sends the fresh one back in
// this response header. The app swaps it in so a session never ends in the middle of
// someone's work (the server caps a whole session at 12 hours from the real sign-in).
export const SESSION_HEADER = 'x-session-token';

// Reads the fresh pass out of a response's headers, or null when there is none.
// Header names may arrive in any letter case, as a plain object or as axios headers.
export function extractRenewedToken(headers: unknown): string | null {
  if (!headers || typeof headers !== 'object') return null;
  const h = headers as any;
  let value: unknown = typeof h.get === 'function' ? h.get(SESSION_HEADER) : undefined;
  if (value == null) {
    for (const key of Object.keys(h)) {
      if (key.toLowerCase() === SESSION_HEADER) {
        value = h[key];
        break;
      }
    }
  }
  if (Array.isArray(value)) value = value[0];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}
