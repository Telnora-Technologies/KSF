import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, Plus, Loader2, X, Undo2, Pencil } from 'lucide-react';
import { apiClient, inventoryApi, chatApi, ApiInventoryItem, ApiChatParticipant } from '../../services/api';
import { itemParts, itemSentence } from '../../utils/inventoryLabel';

// Items and stock: one list with a search box (type a name, or what you need it for: "something to light the
// venue"), and big Issue / Take back buttons. The Assistant does the same by typing a sentence. Every action
// can be undone for 10 minutes. There is no money anywhere.

type Dialog =
  | { kind: 'issue'; item: ApiInventoryItem }
  | { kind: 'return'; item: ApiInventoryItem }
  | { kind: 'add' }
  | { kind: 'rename'; item: ApiInventoryItem }
  | null;

const InventoryItems: React.FC = () => {
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<ApiInventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [note, setNote] = useState<{ text: string; undoId?: number; warn?: string[] } | null>(null);
  const [people, setPeople] = useState<ApiChatParticipant[]>([]);

  const load = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const res = await inventoryApi.items(q.trim() || undefined);
      setItems(res.success && Array.isArray(res.data) ? res.data : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // typing searches as you go (a short pause so it does not ask on every key)
  useEffect(() => {
    const t = setTimeout(() => load(search), 250);
    return () => clearTimeout(t);
  }, [search, load]);

  useEffect(() => {
    chatApi.getChatUsers().then((r) => { if (r.success && Array.isArray(r.data)) setPeople(r.data); }).catch(() => undefined);
  }, []);

  const groups = useMemo(() => {
    const m = new Map<string, ApiInventoryItem[]>();
    items.forEach((i) => m.set(i.category || 'General', [...(m.get(i.category || 'General') ?? []), i]));
    return Array.from(m.entries());
  }, [items]);

  const done = (res: { message?: string; data?: any }, undoId?: number) => {
    setDialog(null);
    setNote({ text: res.data?.message || res.message || 'Done.', undoId, warn: res.data?.warnings });
    load(search);
  };

  const undo = async () => {
    if (!note?.undoId) return;
    try {
      const r = await inventoryApi.undo(note.undoId);
      setNote({ text: r.message || 'Undone.' });
      load(search);
    } catch (e: any) {
      setNote({ text: e?.message || 'Could not undo.' });
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="p-6 pb-24 space-y-5 max-w-3xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Items &amp; stock</h1>
            <p className="text-sm text-gray-600">What the force owns, and who has it</p>
          </div>
          <button data-tour="inv.add_stock_button" onClick={() => setDialog({ kind: 'add' })} className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold flex items-center gap-2">
            <Plus className="w-5 h-5" /> Add stock
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search: vest, radio 14, or something to light the venue"
            className="w-full h-12 pl-10 pr-3 rounded-xl border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" aria-label="Search items" data-tour="inv.search" />
        </div>

        {note && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-gray-900 flex items-start gap-3">
            <div className="flex-1">
              <div className="font-semibold">{note.text}</div>
              {note.warn?.map((w, i) => <div key={i} className="text-amber-700">Note: {w}</div>)}
            </div>
            {note.undoId && <button onClick={undo} className="shrink-0 flex items-center gap-1 text-sm font-bold text-indigo-700"><Undo2 className="w-4 h-4" /> Undo</button>}
            <button onClick={() => setNote(null)} aria-label="Close" className="shrink-0 text-gray-500"><X className="w-4 h-4" /></button>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>
        ) : items.length === 0 ? (
          <div className="text-center text-sm text-gray-500 py-16 bg-white rounded-lg border border-gray-200">
            {search.trim() ? 'Nothing matches that.' : 'The store is empty. Tap “Add stock”, or tell the Assistant: add 50 vests.'}
          </div>
        ) : (
          groups.map(([category, rows]) => (
            <div key={category} className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{category}</div>
              {rows.map((i) => (
                <div key={i.id} className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-extrabold text-gray-900">{itemParts(i.name, i.code, i.renamed).main}
                      {i.low && <span className="ml-2 text-[11px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Low</span>}
                      {(i.due_service || (i.condition && i.condition !== 'good')) && <span className="ml-2 text-[11px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">{i.condition === 'good' ? 'Service due' : i.condition.replace('_', ' ')}</span>}
                    </div>
                    {itemParts(i.name, i.code, i.renamed).sub && <div className="text-xs text-gray-500">{itemParts(i.name, i.code, i.renamed).sub}</div>}
                    <div className="text-sm text-gray-600">{i.on_hand} in the store · {i.out} out{i.location_name ? ` · ${i.location_name}` : ''}</div>
                  </div>
                  <button data-tour={groups[0]?.[1][0]?.id === i.id ? 'inv.issue_button' : undefined} onClick={() => setDialog({ kind: 'issue', item: i })} disabled={i.on_hand < 1}
                    className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold disabled:opacity-40">Issue</button>
                  <button data-tour={groups[0]?.[1][0]?.id === i.id ? 'inv.return_button' : undefined} onClick={() => setDialog({ kind: 'return', item: i })} disabled={i.out < 1}
                    className="h-10 px-4 rounded-lg border border-gray-300 text-gray-800 text-sm font-extrabold hover:bg-gray-50 disabled:opacity-40">Take back</button>
                  <button data-tour={groups[0]?.[1][0]?.id === i.id ? 'inv.rename_button' : undefined} onClick={() => setDialog({ kind: 'rename', item: i })} aria-label={`Rename ${itemSentence(i.name, i.code, i.renamed)}`}
                    className="h-10 px-3 rounded-lg text-indigo-700 text-sm font-extrabold hover:bg-indigo-50 flex items-center gap-1"><Pencil className="w-4 h-4" /> Rename</button>
                </div>
              ))}
            </div>
          ))
        )}
      </div>

      {dialog && <ActionDialog dialog={dialog} people={people} onClose={() => setDialog(null)} onDone={done} />}
    </div>
  );
};

const ActionDialog: React.FC<{
  dialog: NonNullable<Dialog>;
  people: ApiChatParticipant[];
  onClose: () => void;
  onDone: (res: { message?: string; data?: any }, undoId?: number) => void;
}> = ({ dialog, people, onClose, onDone }) => {
  const [qty, setQty] = useState('1');
  const [personSearch, setPersonSearch] = useState('');
  const [personId, setPersonId] = useState(0);
  const [due, setDue] = useState('');
  const [condition, setCondition] = useState('');
  const [name, setName] = useState(dialog.kind === 'rename' ? dialog.item.name : '');
  const [kind, setKind] = useState('counted');
  const [place, setPlace] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const matches = useMemo(() => {
    const words = personSearch.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return people.slice(0, 6);
    return people.filter((p) => words.every((w) => `${p.name} ${p.user_name}`.toLowerCase().includes(w))).slice(0, 6);
  }, [people, personSearch]);

  const single = dialog.kind !== 'add' && dialog.kind !== 'rename' && dialog.item.kind === 'tracked';
  const title = dialog.kind === 'add' ? 'Add stock' : dialog.kind === 'rename' ? `Rename ${itemSentence(dialog.item.name, dialog.item.code, dialog.item.renamed)}` : dialog.kind === 'issue' ? `Issue ${itemSentence(dialog.item.name, dialog.item.code, dialog.item.renamed)}` : `Take back ${itemSentence(dialog.item.name, dialog.item.code, dialog.item.renamed)}`;

  const go = async () => {
    setError(null);
    setBusy(true);
    try {
      if (dialog.kind === 'rename') {
        const newName = name.trim();
        if (!newName) throw new Error('Please type the new name.');
        const res = await apiClient.request<{ success: boolean; message?: string }>(`/inventory/items/${dialog.item.id}`, { method: 'PATCH', body: JSON.stringify({ name: newName }) });
        if (!res.success) throw new Error(res.message || 'Could not rename it.');
        onDone({ message: `Renamed to ${newName}. Its code, count and history are unchanged.` });
      } else if (dialog.kind === 'add') {
        const res = await inventoryApi.addStock({ name, quantity: Number(qty), kind, location: place || undefined });
        onDone({ message: res.message, data: res.data }, res.data?.move_ids?.length === 1 ? res.data.move_ids[0] : undefined);
      } else if (dialog.kind === 'issue') {
        if (!personId) throw new Error('Choose who it is for.');
        const res = await inventoryApi.issue({ item_id: dialog.item.id, quantity: single ? 1 : Number(qty), holder_type: 'user', holder_id: personId, due_at: due || undefined });
        onDone({ message: res.message, data: res.data }, res.data?.moves?.[0]?.id);
      } else {
        if (!personId) throw new Error('Choose who is returning it.');
        const res = await inventoryApi.giveBack({ item_id: dialog.item.id, quantity: single ? 1 : Number(qty), holder_type: 'user', holder_id: personId, condition: condition || undefined });
        onDone({ message: res.message, data: res.data }, res.data?.moves?.[0]?.id);
      }
    } catch (e: any) {
      setError(e?.message || 'Could not do that.');
    } finally {
      setBusy(false);
    }
  };

  const field = 'w-full h-11 rounded-lg border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-white rounded-2xl p-5 space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-lg font-extrabold text-gray-900">{title}</h2><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>

        {dialog.kind === 'add' && (
          <>
            <input className={field} placeholder="What is it called? (Vest, Radio...)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Item name" />
            <div className="flex gap-2" data-tour="inv.add_kind">
              {[['counted', 'Counted in numbers'], ['tracked', 'One by one, numbered']].map(([k, l]) => (
                <button key={k} onClick={() => setKind(k)} className={`flex-1 h-11 rounded-lg border text-sm font-bold ${kind === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-700 border-gray-200'}`}>{l}</button>
              ))}
            </div>
            <input className={field} placeholder="Where is it kept? (optional)" value={place} onChange={(e) => setPlace(e.target.value)} aria-label="Storage place" />
          </>
        )}

        {dialog.kind === 'rename' && (
          <>
            <input className={field} placeholder="The new name" value={name} onChange={(e) => setName(e.target.value)} aria-label="New name" maxLength={80} autoFocus />
            <p className="text-sm text-gray-600">Only the name changes. The code, the count and the whole history stay as they are.</p>
          </>
        )}

        {dialog.kind !== 'rename' && !single && <input className={field} type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} aria-label="Quantity" placeholder="How many?" />}

        {dialog.kind !== 'add' && dialog.kind !== 'rename' && (
          <>
            <input className={field} placeholder="Search a person by name" value={personSearch} onChange={(e) => setPersonSearch(e.target.value)} aria-label="Search people" />
            <div className="space-y-1">
              {matches.map((p) => (
                <button key={p.id} onClick={() => setPersonId(p.id)} className={`w-full text-left rounded-lg border px-3 py-2 text-sm ${personId === p.id ? 'border-indigo-600 bg-indigo-50 font-bold' : 'border-gray-200 bg-white'}`}>
                  {p.name} <span className="text-gray-500">@{p.user_name}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {dialog.kind === 'issue' && <input className={field} type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Return date" />}
        {dialog.kind === 'return' && (
          <select className={field} value={condition} onChange={(e) => setCondition(e.target.value)} aria-label="Condition">
            <option value="">In good condition</option><option value="damaged">Damaged</option><option value="needs_service">Needs service</option>
          </select>
        )}

        {error && <div className="text-sm font-semibold text-red-600">{error}</div>}
        <button data-tour={dialog.kind === 'add' ? 'inv.add_confirm' : dialog.kind === 'rename' ? 'inv.rename_save' : dialog.kind === 'issue' ? 'inv.issue_confirm' : 'inv.return_confirm'} onClick={go} disabled={busy} className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold disabled:opacity-60 flex items-center justify-center gap-2">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} {dialog.kind === 'add' ? 'Add' : dialog.kind === 'rename' ? 'Save' : dialog.kind === 'issue' ? 'Issue it' : 'Take it back'}
        </button>
      </div>
    </div>
  );
};

export default InventoryItems;
