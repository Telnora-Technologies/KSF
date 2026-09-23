import { useMemo } from 'react';
import { useGetUsersQuery } from '../features/apiSlice';
import type { User } from '../../types';

// A person whose account may use the app. Same rule as the server (a blank status
// counts as active); suspended and deactivated accounts are not.
export function isActiveAccount(user: Pick<User, 'status'>): boolean {
  return !user.status || user.status === 'active';
}

// The people list for PICKERS, where someone is chosen to be given something (a
// roster place, a shift, an ID, a broadcast). Suspended and deactivated people are
// left out; the Users screen, audit log and exports keep using useGetUsersQuery so
// Admin can still find and reactivate them. The server refuses them as well.
export function useGetActiveUsersQuery(arg?: void, options?: { skip?: boolean }) {
  const result = useGetUsersQuery(arg, options);
  const data = useMemo(
    () => (result.data ? result.data.filter(isActiveAccount) : result.data),
    [result.data]
  );
  return { ...result, data };
}
