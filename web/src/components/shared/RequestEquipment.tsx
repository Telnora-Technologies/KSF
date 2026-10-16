import React, { useCallback, useEffect, useState } from 'react';
import { PackagePlus, Plus, Minus, X, Loader2 } from 'lucide-react';
import { inventoryApi, ApiInventoryRequest } from '../../services/api';

// "Request equipment": anyone on an operation (Gideon, team lead or field officer) can ask the Guardian for
// what the team needs. The server decides who may ask: the card is hidden when the person has no operation
// to ask for. The Guardian decides; the person is told, and can follow it under "My requests".
// Twin of the phone's RequestEquipmentCard.

interface Line { name: string; quantity: number }

const statusText = (r: ApiInventoryRequest): { label: string; tone: string } => {
  switch (r.status) {
    case 'requested': return { label: 'Waiting for the Guardian', tone: 'bg-amber-100 text-amber-900' };
    case 'issued': {
      if (r.handed_to_requester) return { label: 'Approved - handed to you. Confirm it on your home screen.', tone: 'bg-emerald-100 text-emerald-900' };
      if (r.received) {
        const d = r.received_at ? new Date(r.received_at) : null;
        const day = d && !isNaN(d.getTime()) ? ` ${d.toLocaleDateString()}` : '';
        return { label: `Approved - you confirmed it arrived${day}`, tone: 'bg-emerald-100 text-emerald-900' };
      }
      return { label: 'Approved - items are with the operation', tone: 'bg-emerald-100 text-emerald-900' };
    }
    case 'approved': return { label: 'Approved', tone: 'bg-emerald-100 text-emerald-900' };
    case 'refused': return { label: 'Declined', tone: 'bg-red-100 text-red-900' };
    default: return { label: r.status, tone: 'bg-gray-100 text-gray-900' };
  }
};

const RequestEquipment: React.FC = () => {
  const [operations, setOperations] = useState<{ id: number; name: string; status: string }[]>([]);
  const [items, setItems] = useState<string[]>([]);
  const [mine, setMine] = useState<ApiInventoryRequest[]>([]);
  const [open, setOpen] = useState(false);
  const [operationId, setOperationId] = useState<number>(0);
  const [lines, setLines] = useState<Line[]>([{ name: '', quantity: 1 }]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [receivingId, setReceivingId] = useState<number | null>(null);
  const [receivedNote, setReceivedNote] = useState('');
  const [thanksId, setThanksId] = useState<number | null>(null);
  const [receiveError, setReceiveError] = useState<string | null>(null);

  const loadMine = useCallback(async () => {
    try {
      const res = await inventoryApi.myRequests();
      setMine(res.success && Array.isArray(res.data) ? res.data : []);
    } catch {
      setMine([]);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await inventoryApi.requestOptions();
        if (res.success && res.data) {
          setOperations(res.data.operations || []);
          setItems(res.data.items || []);
          if ((res.data.operations || []).length >= 1) setOperationId(res.data.operations[0].id);
        }
      } catch {
        setOperations([]);
      }
    })();
    loadMine();
  }, [loadMine]);

  const setLine = (i: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const ready = operationId > 0 && lines.some((l) => l.name) && !busy;

  const send = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const chosen = lines.filter((l) => l.name).map((l) => ({ name: l.name, quantity: Math.max(1, Math.floor(l.quantity || 1)) }));
      await inventoryApi.ask({ operation_id: operationId, lines: chosen, note: note.trim() || undefined });
      setMessage('Sent. The Guardian will decide and you will be told.');
      setLines([{ name: '', quantity: 1 }]);
      setNote('');
      setOpen(false);
      await loadMine();
    } catch (e: any) {
      setError(e?.message || 'Could not send the request. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const confirmReceived = async (id: number) => {
    setBusy(true);
    setReceiveError(null);
    try {
      await inventoryApi.received(id, receivedNote.trim() || undefined);
      setThanksId(id);
      setReceivingId(null);
      setReceivedNote('');
      await loadMine();
    } catch (e: any) {
      setReceiveError(e?.message || 'Could not save that. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (operations.length === 0) return null;
  const recent = mine.slice(0, 5);

  return (
    <div data-tour="equip.ask_card" className="bg-white rounded-2xl border border-indigo-200 p-5 space-y-3 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="w-12 h-12 rounded-2xl bg-indigo-600 flex items-center justify-center shrink-0"><PackagePlus className="w-6 h-6 text-white" /></span>
        <div className="flex-1">
          <h3 className="text-xl font-black text-gray-900">Request equipment</h3>
          <p className="text-sm text-gray-600">Need vests, radios or anything else for your team? Ask the Guardian here.</p>
        </div>
      </div>

      {!open && (
        <button data-tour="equip.ask_open" onClick={() => { setOpen(true); setMessage(null); setError(null); }}
          className="w-full min-h-[44px] h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-base font-extrabold flex items-center justify-center gap-2">
          <PackagePlus className="w-5 h-5" /> Request equipment
        </button>
      )}

      {open && (
        <div className="space-y-3">
          {operations.length > 1 ? (
            <label className="block">
              <span className="text-sm font-bold text-gray-900">Which operation is it for?</span>
              <select value={operationId} onChange={(e) => setOperationId(Number(e.target.value))}
                className="mt-1 w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-base text-gray-900">
                {operations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          ) : (
            <p className="text-sm font-bold text-gray-900">For: <span className="font-black">{operations[0].name}</span></p>
          )}

          <div data-tour="equip.ask_lines" className="space-y-2">
            <span className="text-sm font-bold text-gray-900">What do you need?</span>
            {items.length === 0 && <p className="text-sm text-gray-600">The store has no items listed yet. Please ask the Guardian.</p>}
            {lines.map((l, i) => (
              <div key={i} className="flex items-center gap-2">
                <select value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} aria-label="Thing you need"
                  className="flex-1 min-w-0 min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-base text-gray-900">
                  <option value="">Choose a thing...</option>
                  {items.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <div className="flex items-center rounded-lg border border-gray-300 bg-white">
                  <button type="button" aria-label="One less" onClick={() => setLine(i, { quantity: Math.max(1, l.quantity - 1) })}
                    className="w-11 h-11 flex items-center justify-center text-gray-900"><Minus className="w-4 h-4" /></button>
                  <input type="number" min={1} max={100000} value={l.quantity} aria-label="How many"
                    onChange={(e) => setLine(i, { quantity: Math.min(100000, Math.max(1, Number(e.target.value) || 1)) })}
                    className="w-14 h-11 text-center text-base font-bold bg-white text-gray-900 border-0 outline-none" />
                  <button type="button" aria-label="One more" onClick={() => setLine(i, { quantity: Math.min(100000, l.quantity + 1) })}
                    className="w-11 h-11 flex items-center justify-center text-gray-900"><Plus className="w-4 h-4" /></button>
                </div>
                {lines.length > 1 && (
                  <button type="button" aria-label="Remove this line" onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}
                    className="w-11 h-11 flex items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100"><X className="w-4 h-4" /></button>
                )}
              </div>
            ))}
            <button type="button" onClick={() => setLines((ls) => [...ls, { name: '', quantity: 1 }])}
              className="min-h-[44px] px-3 rounded-lg border border-indigo-300 text-indigo-700 text-sm font-bold flex items-center gap-2">
              <Plus className="w-4 h-4" /> Add another thing
            </button>
          </div>

          <label className="block">
            <span className="text-sm font-bold text-gray-900">A note for the Guardian (optional)</span>
            <textarea value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} rows={2}
              placeholder="For example: needed at the main gate by 6pm"
              className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 placeholder-gray-500" />
          </label>

          {error && <div className="text-sm font-semibold text-red-700">{error}</div>}
          <div className="flex gap-2">
            <button data-tour="equip.ask_send" onClick={send} disabled={!ready}
              className="flex-1 min-h-[44px] h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-base font-extrabold disabled:opacity-50 flex items-center justify-center gap-2">
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : null} Send
            </button>
            <button onClick={() => setOpen(false)} disabled={busy}
              className="min-h-[44px] h-12 px-5 rounded-xl border border-gray-300 bg-white text-gray-900 text-base font-bold">Cancel</button>
          </div>
        </div>
      )}

      {message && <div className="text-sm font-semibold text-emerald-700">{message}</div>}

      {recent.length > 0 && (
        <div data-tour="equip.ask_mine" className="space-y-2 pt-1">
          <h4 className="text-sm font-black text-gray-900">My requests</h4>
          {recent.map((r) => {
            const s = statusText(r);
            return (
              <div key={r.id} className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-1">
                <div className="flex items-start gap-2">
                  <span className="flex-1 text-sm font-semibold text-gray-900">
                    {(r.lines || []).map((l) => `${l.quantity} ${l.name}`).join(', ')}
                  </span>
                  <span className={`shrink-0 text-xs font-extrabold rounded-full px-2 py-1 ${s.tone}`}>{s.label}</span>
                </div>
                <p className="text-xs text-gray-600">{r.operation_name}</p>
                {r.status === 'refused' && r.decision_note && <p className="text-sm text-gray-900">The Guardian says: {r.decision_note}</p>}
                {thanksId === r.id && <p className="text-sm font-semibold text-emerald-700">Thank you. The Guardian has been told.</p>}
                {r.status === 'issued' && !r.handed_to_requester && !r.received && receivingId !== r.id && (
                  <button type="button" onClick={() => { setReceivingId(r.id); setReceivedNote(''); setReceiveError(null); setThanksId(null); }}
                    className="w-full min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold">I received it</button>
                )}
                {r.status === 'issued' && !r.handed_to_requester && !r.received && receivingId === r.id && (
                  <div className="space-y-2">
                    <label className="block">
                      <span className="text-sm font-bold text-gray-900">Did the equipment arrive? Add a note if you like (optional).</span>
                      <input type="text" value={receivedNote} maxLength={255} onChange={(e) => setReceivedNote(e.target.value)}
                        placeholder="For example: all there, thank you"
                        className="mt-1 w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-base text-gray-900 placeholder-gray-500" />
                    </label>
                    {receiveError && <div className="text-sm font-semibold text-red-700">{receiveError}</div>}
                    <div className="flex gap-2">
                      <button type="button" onClick={() => confirmReceived(r.id)} disabled={busy}
                        className="flex-1 min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold disabled:opacity-50">Yes, I received it</button>
                      <button type="button" onClick={() => setReceivingId(null)} disabled={busy}
                        className="min-h-[44px] px-4 rounded-lg border border-gray-300 bg-white text-gray-900 font-bold">Not yet</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default RequestEquipment;
