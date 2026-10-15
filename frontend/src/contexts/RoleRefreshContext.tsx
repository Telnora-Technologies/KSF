import React, { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../state/store';
import { rolesRefreshed, sessionExpired } from '../state/features/authSlice';
import { apiClient } from '../api';
import { describeRoleChange, parseRoles, roleChangeNotice, RoleChange } from '../utils/roleRefresh';
import { setRoleChangedHandler } from '../utils/actingRole';

// Keeps the person's roles up to date wherever they are signed in, INCLUDING the
// "you are not on an active operation" screen. Roles come and go with operations, and
// the server re-reads them on every request; the app only knew them from sign-in. This
// checks once a minute and whenever the app comes back to the front, and lets a screen
// ask for a check right now (the "Check again" button).

export type RoleRefreshResult = RoleChange | 'error';

interface RoleRefreshValue {
  refreshNow: () => Promise<RoleRefreshResult>;
}

const RoleRefreshContext = createContext<RoleRefreshValue>({ refreshNow: async () => 'error' });

export const useRoleRefresh = () => useContext(RoleRefreshContext);

export function RoleRefreshProvider({ children }: { children: React.ReactNode }) {
  const dispatch = useDispatch();
  const { isAuthenticated, user } = useSelector((state: RootState) => state.auth);
  const currentRolesRef = useRef<string[]>([]);
  currentRolesRef.current = user?.roles || [];
  const signedInRef = useRef(isAuthenticated);
  signedInRef.current = isAuthenticated;

  const refreshNow = useCallback(async (): Promise<RoleRefreshResult> => {
    if (!signedInRef.current) return 'error';
    try {
      const res = await apiClient.get('/user');
      const next = parseRoles(res.data);
      if (!next) return 'error'; // a partial answer is not "no roles"
      const change = describeRoleChange(currentRolesRef.current, next);
      if (change === 'same') return 'same';
      // Remember the new roles at once so a timer and a return-to-front in the same
      // second do not both announce the change.
      currentRolesRef.current = next;
      dispatch(rolesRefreshed(next));
      const notice = roleChangeNotice(change);
      if (notice) Alert.alert(notice.title, notice.message);
      return change;
    } catch (error: any) {
      // The server refused the pass: the session is over. Say so instead of leaving
      // the person on a screen that can no longer load anything.
      if (error?.response?.status === 401) dispatch(sessionExpired());
      return 'error'; // offline or a passing problem: try again next time
    }
  }, [dispatch]);

  // The server says the role the phone is acting as is no longer the person's: read the roles again.
  useEffect(() => {
    if (!isAuthenticated) return;
    setRoleChangedHandler(() => refreshNow());
    return () => setRoleChangedHandler(null);
  }, [isAuthenticated, refreshNow]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshNow();
    });
    // Only while the app is open: a background app does not need to ask every minute.
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') refreshNow();
    }, 60000);
    return () => {
      subscription.remove();
      clearInterval(interval);
    };
  }, [isAuthenticated, refreshNow]);

  return <RoleRefreshContext.Provider value={{ refreshNow }}>{children}</RoleRefreshContext.Provider>;
}
