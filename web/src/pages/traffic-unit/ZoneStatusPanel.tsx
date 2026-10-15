import React, { useCallback, useEffect, useState } from 'react';
import { History, Loader2, X } from 'lucide-react';
import { trafficControlApi, ApiParkingZone, ApiZoneLog } from '../../services/api';
import { cn } from '../../utils/cn';

// Zone status for the Traffic Unit: how full every zone is, kept up to date by the officers
// on it. Every zone can take cars at the same time. An officer updates the parked count
// ("now 500"), and marks a zone FULL (it also happens by itself when the count reaches
// capacity). The alert then names the other zones that still have room, so cars can be sent
// to several zones. The server decides who may update a zone (the officers on it, the
// Traffic Team Lead, Admin) and shows a plain message to anyone else.
type Modal =
  | { kind: 'count'; zone: ApiParkingZone }
  | { kind: 'full'; zone: ApiParkingZone }
  | { kind: 'reopen'; zone: ApiParkingZone }
  | { kind: 'history'; zone: ApiParkingZone }
  | null;

const POLL_MS = 20000;

const spacesText = (z: { capacity?: number; occupied?: number }) => {
  const cap = z.capacity || 0;
  if (cap <= 0) return 'no limit set';
  const over = (z.occupied || 0) - cap;
  if (over > 0) return `OVER by ${over}`;
  return `${Math.max(cap - (z.occupied || 0), 0)} spaces left`;
};

const ZoneStatusPanel: React.FC = () => {
  const [zones, setZones] = useState<ApiParkingZone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<Modal>(null);

  const load = useCallback(async () => {
    try {
      const res = await trafficControlApi.getAllParkingZones();
      if (res.success) setZones(res.data || []);
    } catch {
      /* keep the last list */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(t);
  }, [load]);

  return (
    <div data-tour="zone.status_section">
      <h2 className="text-lg font-bold text-gray-900 mb-3">Zone Status</h2>
      {error && <div className="mb-3 p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>}
      {loading ? (
        <Loader2 className="w-5 h-5 animate-spin text-gray-500" />
      ) : zones.length === 0 ? (
        <p className="text-sm text-gray-500">No parking zone to show. If you are a Traffic officer, ask your team lead to assign you to a zone.</p>
      ) : (
        <div className="space-y-3">
          {zones.map((z, zi) => {
            const cap = z.capacity || 0;
            const occ = z.occupied || 0;
            const pct = cap > 0 ? Math.min(100, Math.round((occ / cap) * 100)) : 0;
            return (
              <div key={z.id} className={cn('bg-white rounded-xl border p-4', z.is_full ? 'border-red-300' : 'border-gray-200')}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-gray-900 truncate">{z.name}</div>
                    <div className={cn('text-xs mt-0.5', cap > 0 && occ > cap ? 'text-red-700 font-bold' : 'text-gray-500')}>
                      {occ}{cap > 0 ? ` / ${cap}` : ''} cars parked · {spacesText(z)}
                    </div>
                  </div>
                  <span className={cn('shrink-0 px-2 py-0.5 rounded text-xs font-bold', z.is_full ? 'bg-red-100 text-red-700' : z.is_open ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-700')}>
                    {z.is_full ? 'FULL' : z.is_open ? 'OPEN' : 'CLOSED'}
                  </span>
                </div>
                {cap > 0 && (
                  <div className="mt-3 h-2 rounded-full bg-gray-100 overflow-hidden">
                    <div className={cn('h-full rounded-full', z.is_full ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-green-500')} style={{ width: `${pct}%` }} />
                  </div>
                )}
                {z.is_full && (
                  <div className="mt-3 text-sm text-red-800 bg-red-50 rounded-lg p-3">
                    {z.full_note && <div className="font-medium mb-1 break-words">{z.full_note}</div>}
                    {(z.route_to_zones || []).length === 0 ? (
                      <div>No other zone has room right now.</div>
                    ) : (
                      <div>
                        Send cars to:{' '}
                        {(z.route_to_zones || []).map((r, i) => (
                          <span key={r.id} className="font-semibold">
                            {i > 0 ? ', ' : ''}{r.name}{r.spaces_left >= 0 ? ` (${r.spaces_left} left)` : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button onClick={() => setModal({ kind: 'count', zone: z })} data-tour={zi === 0 ? 'zone.update_count_button' : undefined} className="min-h-[40px] px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">
                    Update count
                  </button>
                  {z.is_full ? (
                    <button onClick={() => setModal({ kind: 'reopen', zone: z })} className="min-h-[40px] px-3 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-bold">
                      Reopen
                    </button>
                  ) : (
                    <button onClick={() => setModal({ kind: 'full', zone: z })} data-tour={zi === 0 ? 'zone.mark_full_button' : undefined} className="min-h-[40px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold">
                      Mark full
                    </button>
                  )}
                  <button onClick={() => setModal({ kind: 'history', zone: z })} data-tour={zi === 0 ? 'traffic.zone_history' : undefined} className="min-h-[40px] px-3 rounded-lg border border-gray-300 text-gray-700 text-xs font-bold flex items-center gap-1">
                    <History className="w-3.5 h-3.5" /> History
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {modal && (
        <ZoneModal
          modal={modal}
          zones={zones}
          onClose={() => setModal(null)}
          onDone={() => { setModal(null); setError(''); load(); }}
          onError={(m) => { setModal(null); setError(m); }}
        />
      )}
    </div>
  );
};

const ZoneModal: React.FC<{
  modal: NonNullable<Modal>;
  zones: ApiParkingZone[];
  onClose: () => void;
  onDone: () => void;
  onError: (message: string) => void;
}> = ({ modal, zones, onClose, onDone, onError }) => {
  const zone = modal.zone;
  const [count, setCount] = useState(String(zone.occupied ?? 0));
  const [note, setNote] = useState('');
  const [routeTo, setRouteTo] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<ApiZoneLog[] | null>(null);

  useEffect(() => {
    if (modal.kind !== 'history') return;
    trafficControlApi.getZoneHistory(zone.id)
      .then((res) => setHistory(res.success ? res.data || [] : []))
      .catch(() => setHistory([]));
  }, [modal.kind, zone.id]);

  const run = async (fn: () => Promise<{ success: boolean }>) => {
    setBusy(true);
    try {
      const res: any = await fn();
      if (res.success) onDone();
      else onError(res.message || 'Could not save this update.');
    } catch (e: any) {
      onError(e?.message || 'Could not save this update.');
    }
  };

  const others = zones.filter((z) => z.id !== zone.id);
  const title = { count: 'Update count', full: 'Mark zone full', reopen: 'Reopen zone', history: 'History' }[modal.kind];
  const eventLabel = (e: string) => (e === 'full' ? 'Marked full' : e === 'reopen' ? 'Reopened' : 'Count');

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[85vh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-900">{title}</h3>
            <p className="text-sm text-gray-500">{zone.name}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="-m-2 p-2 rounded-full text-gray-500 hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>

        {modal.kind === 'count' && (
          <div className="mt-4 space-y-3">
            <label className="block text-sm font-medium text-gray-700">
              Cars parked now{(zone.capacity || 0) > 0 ? ` (this zone holds ${zone.capacity}; if more are parked, enter the real number and your team lead is told)` : ''}
              <input type="number" inputMode="numeric" min={0} value={count} onChange={(e) => setCount(e.target.value)}
                className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base" />
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Note (optional)
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. second row filling fast"
                className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base" />
            </label>
            <p className="text-xs text-gray-500">If the count reaches the zone's capacity, the zone is marked full and the team is alerted.</p>
            <button disabled={busy || count.trim() === '' || Number(count) < 0}
              onClick={() => run(() => trafficControlApi.updateZoneCount(zone.id, { count: Math.floor(Number(count)), note }))}
              className="w-full min-h-[44px] rounded-lg bg-blue-600 text-white font-bold text-sm disabled:opacity-50">
              {busy ? 'Saving…' : 'Save count'}
            </button>
          </div>
        )}

        {modal.kind === 'full' && (
          <div className="mt-4 space-y-3">
            <label className="block text-sm font-medium text-gray-700">
              Note (optional)
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. 250 cars parked, zone is full"
                className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base" />
            </label>
            <div>
              <div className="text-sm font-medium text-gray-700">Send cars to</div>
              <p className="text-xs text-gray-500 mb-2">Leave all unticked to name every other zone that still has room.</p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {others.length === 0 && <p className="text-sm text-gray-500">There are no other zones.</p>}
                {others.map((o) => (
                  <label key={o.id} className="flex items-center gap-2 text-sm text-gray-800 min-h-[36px]">
                    <input type="checkbox" checked={routeTo.includes(o.id)}
                      onChange={(e) => setRouteTo((prev) => (e.target.checked ? [...prev, o.id] : prev.filter((x) => x !== o.id)))} />
                    <span className="flex-1">{o.name}</span>
                    <span className="text-xs text-gray-500">{o.is_full ? 'full' : spacesText(o)}</span>
                  </label>
                ))}
              </div>
            </div>
            <p className="text-xs text-gray-500">Traffic officers, the Traffic Team Lead, the Gideons and Admin are alerted.</p>
            <button disabled={busy} onClick={() => run(() => trafficControlApi.markZoneFull(zone.id, { note, route_to: routeTo }))}
              className="w-full min-h-[44px] rounded-lg bg-red-600 text-white font-bold text-sm disabled:opacity-50">
              {busy ? 'Saving…' : 'Mark zone full'}
            </button>
          </div>
        )}

        {modal.kind === 'reopen' && (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-gray-700">This tells the team the zone has space again.</p>
            <label className="block text-sm font-medium text-gray-700">
              Cars parked now{(zone.capacity || 0) > 0 ? ` (this zone holds ${zone.capacity})` : ''}
              <input type="number" inputMode="numeric" min={0} value={count} onChange={(e) => setCount(e.target.value)}
                className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base" />
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Note (optional)
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base" />
            </label>
            <button disabled={busy || count.trim() === ''} onClick={() => run(() => trafficControlApi.reopenZone(zone.id, { note, count: Math.floor(Number(count)) }))}
              className="w-full min-h-[44px] rounded-lg bg-green-600 text-white font-bold text-sm disabled:opacity-50">
              {busy ? 'Saving…' : 'Reopen zone'}
            </button>
          </div>
        )}

        {modal.kind === 'history' && (
          <div className="mt-4">
            {history === null ? (
              <Loader2 className="w-5 h-5 animate-spin text-gray-500" />
            ) : history.length === 0 ? (
              <p className="text-sm text-gray-500">No updates yet.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {history.map((h) => (
                  <li key={h.id} className="py-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-gray-900">{eventLabel(h.event)} · {h.count}{h.capacity > 0 ? ` / ${h.capacity}` : ''}</span>
                      <span className="text-xs text-gray-500 shrink-0">{new Date(h.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <div className="text-xs text-gray-500">{`${h.by_user?.firstname || ''} ${h.by_user?.lastname || ''}`.trim() || 'Someone'}</div>
                    {h.note && <div className="text-xs text-gray-700 mt-0.5 break-words">{h.note}</div>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ZoneStatusPanel;
