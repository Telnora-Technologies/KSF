import React, { useEffect, useState } from 'react';
import { presenceApi } from '../../services/api';

// Green = the person's app is open right now (the server counts someone online
// for 3 minutes after their last "I'm here"); grey = it is not. A grey dot does
// NOT mean the person has left - a phone sleeps a background app.

// Everyone online right now, refreshed once a minute.
export const useOnlineIds = (): Set<number> => {
  const [ids, setIds] = useState<Set<number>>(new Set());
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await presenceApi.online();
        if (!cancelled && res.success && Array.isArray(res.data)) setIds(new Set(res.data));
      } catch {
        // keep the last answer; the dots just go stale for a minute
      }
    };
    load();
    const timer = window.setInterval(load, 60000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);
  return ids;
};

export const OnlineDot: React.FC<{ online: boolean }> = ({ online }) => (
  <span
    role="img"
    aria-label={online ? 'Online' : 'Offline'}
    title={online ? 'Online' : 'Offline'}
    className={`inline-block w-2.5 h-2.5 rounded-full mx-1.5 align-middle ${online ? 'bg-green-500' : 'bg-gray-300'}`}
  />
);
