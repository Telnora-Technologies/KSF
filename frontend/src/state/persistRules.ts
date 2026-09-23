// What the phone keeps on disk, and what it throws away.
//
// Only the sign-in state ("auth") is saved. The API data cache (users, audit logs,
// chats, incidents, broadcasts, notifications...) is NOT saved: it was written to
// the phone in readable form, survived logout, could show one person's lists to the
// next person to sign in, could freeze screens on "loading" after a crash, and grew
// very large. Lists are fetched fresh when a screen opens instead.

// The only slices written to the phone's storage.
export const PERSISTED_KEYS = ['auth'];

// Old versions of the app saved the API cache under this key. On the first start
// after the update, drop it from what is read back, so the old copy is never shown
// again (it is overwritten on the next save). The key is REMOVED, not set to
// undefined: redux-persist would otherwise copy the "undefined" over the live cache.
export function dropSavedApiCache<T>(savedState: T): T {
  if (!savedState || typeof savedState !== 'object') return savedState;
  const { api: _oldApiCache, ...rest } = savedState as unknown as Record<string, unknown>;
  return rest as unknown as T;
}
