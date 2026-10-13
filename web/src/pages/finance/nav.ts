import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

// Finance pages swap with ?page=<id> like the other roles' sections. Amounts and names never go into the address:
// only a page id and the "new=1" flag that opens a form.
export function useFinNav() {
  const loc = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(loc.search);
  const go = useCallback((page: string, extra?: Record<string, string>) => {
    const q = new URLSearchParams();
    q.set('page', page);
    Object.entries(extra ?? {}).forEach(([k, v]) => q.set(k, v));
    navigate(`/finance?${q.toString()}`);
  }, [navigate]);
  return { go, param: (k: string) => params.get(k) ?? '' };
}
