import React, { useEffect, useState } from 'react';
import { presenceApi } from '../../services/api';

// Green = the person's app is open right now (the server counts someone online
// for 3 minutes after their last "I'm here"); grey = it is not. A grey dot does
// NOT mean the person has left - a phone sleeps a background app. For a grey dot
// we show "last seen ..." when the server knows when the person was last active.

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

// One shared lookup for every dot on the page, refreshed at most once a minute.
let lastActiveCache: Record<string, number> = {};
let lastActiveAt = 0;
let lastActivePending: Promise<void> | null = null;

const loadLastActive = (): Promise<void> => {
  if (Date.now() - lastActiveAt < 45000) return Promise.resolve();
  if (!lastActivePending) {
    lastActivePending = presenceApi.lastActive()
      .then((res) => {
        if (res.success && res.data) { lastActiveCache = res.data; lastActiveAt = Date.now(); }
      })
      .catch(() => { /* keep the last answer */ })
      .finally(() => { lastActivePending = null; });
  }
  return lastActivePending;
};

export const timeAgo = (unixSeconds: number): string => {
  const mins = Math.max(0, Math.floor((Date.now() / 1000 - unixSeconds) / 60));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
};

const useLastActiveAt = (userId: number | undefined, enabled: boolean): number | undefined => {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!enabled || userId == null) return;
    let cancelled = false;
    loadLastActive().then(() => { if (!cancelled) tick((n) => n + 1); });
    const timer = window.setInterval(() => {
      loadLastActive().then(() => { if (!cancelled) tick((n) => n + 1); });
    }, 60000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [userId, enabled]);
  return userId == null ? undefined : lastActiveCache[String(userId)];
};

export const OnlineDot: React.FC<{ online: boolean; userId?: number }> = ({ online, userId }) => {
  const last = useLastActiveAt(userId, !online);
  const seen = !online && last ? `Last seen ${timeAgo(last)}` : null;
  return (
    <>
      <span
        role="img"
        aria-label={online ? 'Online' : seen ?? 'Offline'}
        title={online ? 'Online' : seen ?? 'Offline'}
        className={`inline-block w-2.5 h-2.5 rounded-full mx-1.5 align-middle ${online ? 'bg-green-500' : 'bg-gray-300'}`}
      />
      {seen && <span className="text-[11px] font-medium text-gray-400 mr-1.5 align-middle">{seen}</span>}
    </>
  );
};
