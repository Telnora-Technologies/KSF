import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { inventoryApi, ApiInventoryRequest } from '../../services/api';

// Equipment requests from operations (made by a Gideon or a team lead). The Guardian approves, which issues what
// is in the store to the operation at once and says what is still to come, or refuses.
const InventoryRequests: React.FC = () => {
  const [requests, setRequests] = useState<ApiInventoryRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inventoryApi.requests();
      setRequests(res.success && Array.isArray(res.data) ? res.data : []);
    } catch {
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const decide = async (id: number, approve: boolean) => {
    setBusy(id);
    setMessage(null);
    try {
      const res = await inventoryApi.decide(id, approve);
      setMessage(res.data?.message || res.message || 'Done.');
      await load();
    } catch (e: any) {
      setMessage(e?.message || 'Could not decide that request.');
    } finally {
      setBusy(null);
    }
  };

  const waiting = requests.filter((r) => r.status === 'requested');
  const decided = requests.filter((r) => r.status !== 'requested');

  const card = (r: ApiInventoryRequest, actions: boolean) => (
    <div key={r.id} data-tour={actions && waiting[0]?.id === r.id ? 'inv.request_card' : undefined} className="bg-white rounded-xl border border-gray-200 p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="font-extrabold text-gray-900">{r.operation_name}</div>
        <span className="text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-gray-100 text-gray-700">{r.status}</span>
      </div>
      <div className="text-sm text-gray-600">Asked by {r.requester_name}{r.note ? ` · “${r.note}”` : ''}</div>
      <ul className="text-sm text-gray-800 space-y-0.5">
        {r.lines.map((l, i) => (
          <li key={i}>• {l.quantity} {l.name} <span className={l.available >= l.quantity ? 'text-emerald-700' : 'text-amber-700'}>({l.available} available now)</span></li>
        ))}
      </ul>
      {actions && (
        <div className="flex gap-2 pt-1" data-tour={waiting[0]?.id === r.id ? 'inv.request_decide' : undefined}>
          <button onClick={() => decide(r.id, true)} disabled={busy === r.id} className="flex-1 h-11 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold disabled:opacity-60">Approve and issue</button>
          <button onClick={() => decide(r.id, false)} disabled={busy === r.id} className="h-11 px-5 rounded-lg border border-gray-300 text-gray-800 font-extrabold hover:bg-gray-50 disabled:opacity-60">Refuse</button>
        </div>
      )}
    </div>
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="p-6 pb-24 space-y-5 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Requests</h1>
          <p className="text-sm text-gray-600">Equipment asked for by operations</p>
        </div>
        {message && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-gray-900">{message}</div>}
        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>
        ) : (
          <>
            <div className="text-xs font-extrabold uppercase tracking-wide text-gray-500">Waiting for you · {waiting.length}</div>
            {waiting.length === 0 ? <div className="text-center text-sm text-gray-500 py-10 bg-white rounded-lg border border-gray-200">No request is waiting.</div> : waiting.map((r) => card(r, true))}
            {decided.length > 0 && <div className="text-xs font-extrabold uppercase tracking-wide text-gray-500 pt-2">Decided</div>}
            {decided.map((r) => card(r, false))}
          </>
        )}
      </div>
    </div>
  );
};

export default InventoryRequests;
