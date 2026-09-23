import { createListenerMiddleware } from '@reduxjs/toolkit';

// Empties the whole API data cache every time anyone logs out, whichever screen or
// path caused it (Settings, role picker, PIN screen, forced-password screen, a
// session that ended, a request the server refused). One rule here covers all of
// them, and any logout added later, instead of remembering to clear the cache in
// each place.
//
// `isLogout` (true for every action that ends a session: signing out, or the server
// ending it) and `resetAction` are passed in rather than imported, so this stays small
// and can be tested on its own.
export function createLogoutResetMiddleware(
  isLogout: (action: unknown) => boolean,
  resetAction: () => { type: string }
) {
  const listener = createListenerMiddleware();
  listener.startListening({
    predicate: (action) => isLogout(action),
    effect: async (_action, listenerApi) => {
      listenerApi.dispatch(resetAction());
    },
  });
  return listener.middleware;
}
