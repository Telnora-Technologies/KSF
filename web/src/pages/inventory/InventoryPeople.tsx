import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, Plus, Minus, Loader2, X, Undo2, ChevronLeft, Clock, CheckCircle2 } from 'lucide-react';
import {
  inventoryApi, ApiInventoryPerson, ApiInventoryPersonView, ApiInventoryPersonHolding, ApiInventoryHandOutOptions,
} from '../../services/api';
import { itemParts, itemSentence } from '../../utils/inventoryLabel';

// The Hand-out desk: start from a PERSON. A searchable list of everyone, and for each person what they hold now
// (with "Mark returned" and "Lost" on every line), what they gave back before, and a form to hand out several
// things in one go. A hand-out waits for the person to confirm in their own app, unless the Guardian ticks
// "They collected it in person". There is no money anywhere. Everything can be undone for 10 minutes.

const field = 'w-full h-11 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500';
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
const roleWords = (r: string) => r.replace(/_/g, ' ');
const firstName = (name: string) => name.split(' ')[0] || name;

type Note = { text: string; undoId?: number; warn?: string[] } | null;

const NoteBox: React.FC<{ note: Note; onUndo: () => void; onClose: () => void }> = ({ note, onUndo, onClose }) => {
  if (!note) return null;
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-gray-900 flex items-start gap-3">
      <div className="flex-1">
        <div className="font-semibold">{note.text}</div>
        {note.warn?.map((w, i) => <div key={i} className="text-amber-700">Note: {w}</div>)}
      </div>
      {note.undoId && <button onClick={onUndo} className="shrink-0 min-h-[44px] px-2 flex items-center gap-1 text-sm font-bold text-indigo-700"><Undo2 className="w-4 h-4" /> Undo</button>}
      <button onClick={onClose} aria-label="Close" className="shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-500"><X className="w-4 h-4" /></button>
    </div>
  );
};

// ---------------------------------------------------------------- the list

const InventoryPeople: React.FC = () => {
  const [search, setSearch] = useState('');
  const [onlyHolding, setOnlyHolding] = useState(false);
  const [people, setPeople] = useState<ApiInventoryPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  const load = useCallback(async (q: string, holding: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const res = await inventoryApi.people(q.trim() || undefined, holding);
      setPeople(res.success && Array.isArray(res.data) ? res.data : []);
    } catch (e: any) {
      setPeople([]);
      setError(e?.message || 'Could not load the people. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selected !== null) return;
    const t = setTimeout(() => load(search, onlyHolding), 250);
    return () => clearTimeout(t);
  }, [search, onlyHolding, load, selected]);

  if (selected !== null) return <PersonPage id={selected} onBack={() => setSelected(null)} />;

  return (
    <div className="h-full overflow-y-auto">
      <div className="p-6 pb-24 space-y-4 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Hand-out desk</h1>
          <p className="text-sm text-gray-600">Pick a person to see what they hold, hand things out, or mark things returned.</p>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search a name"
            className="w-full h-12 pl-10 pr-3 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500" aria-label="Search people" data-tour="inv.people_search" />
        </div>

        <button onClick={() => setOnlyHolding((v) => !v)} aria-pressed={onlyHolding}
          className={`min-h-[44px] px-4 rounded-lg border text-sm font-bold ${onlyHolding ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-800 border-gray-200'}`}>
          Only people holding equipment
        </button>

        {error && <div className="text-sm font-semibold text-red-600">{error}</div>}

        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>
        ) : people.length === 0 && !error ? (
          <div className="text-center text-sm text-gray-600 py-16 bg-white rounded-lg border border-gray-200">
            {onlyHolding && !search.trim() ? 'Nobody is holding anything right now.' : 'Nobody matches that.'}
          </div>
        ) : (
          <div className="space-y-2">
            {people.map((p) => (
              <button key={p.id} onClick={() => setSelected(p.id)} data-tour={people[0]?.id === p.id ? 'inv.person_row' : undefined}
                className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 min-h-[56px] flex items-center gap-3 hover:border-indigo-400">
                <div className="min-w-0 flex-1">
                  <div className="font-extrabold text-gray-900 truncate">{p.name}{p.inactive && <span className="ml-2 text-[11px] font-bold uppercase text-gray-500">account switched off</span>}</div>
                  <div className="text-xs text-gray-600 truncate">{p.roles.length ? p.roles.map(roleWords).join(', ') : 'Team member'}</div>
                </div>
                {p.overdue > 0 && <span className="shrink-0 text-[11px] font-extrabold uppercase px-2 py-1 rounded-full bg-red-100 text-red-800">Overdue</span>}
                {p.holding > 0 && <span className="shrink-0 text-[11px] font-extrabold uppercase px-2 py-1 rounded-full bg-indigo-100 text-indigo-800">Holding {p.holding} {p.holding === 1 ? 'thing' : 'things'}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- one person

type LineDialog = { kind: 'return' | 'lost'; line: ApiInventoryPersonHolding } | { kind: 'all' } | null;

function statusOf(h: ApiInventoryPersonHolding, first: string): { text: string; tone: string } {
  if (h.confirmed && h.confirm_method === 'in_person') return { text: `Collected in person, recorded by ${h.recorded_by || 'the Guardian'}`, tone: 'text-emerald-700' };
  if (h.confirmed) return { text: `${first} confirmed receiving it`, tone: 'text-emerald-700' };
  return { text: `Waiting for ${first} to confirm`, tone: 'text-amber-700' };
}

const PersonPage: React.FC<{ id: number; onBack: () => void }> = ({ id, onBack }) => {
  const [view, setView] = useState<ApiInventoryPersonView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [dialog, setDialog] = useState<LineDialog>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await inventoryApi.person(id);
      setView(res.success ? res.data : null);
    } catch (e: any) {
      setError(e?.message || 'Could not load this person. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const done = (res: { message?: string; data?: any }) => {
    setDialog(null);
    setNote({ text: res.data?.message || res.message || 'Done.', undoId: res.data?.moves?.[0]?.id, warn: res.data?.warnings });
    load();
  };
  const undo = async () => {
    if (!note?.undoId) return;
    try {
      const r = await inventoryApi.undo(note.undoId);
      setNote({ text: r.message || 'Undone.' });
      load();
    } catch (e: any) {
      setNote({ text: e?.message || 'Could not undo.' });
    }
  };

  if (loading) return <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>;
  if (!view) {
    return (
      <div className="p-6 space-y-3 max-w-3xl">
        <button onClick={onBack} className="min-h-[44px] flex items-center gap-1 text-sm font-bold text-indigo-700"><ChevronLeft className="w-4 h-4" /> All people</button>
        <div className="text-sm font-semibold text-red-600">{error || 'That person was not found.'}</div>
      </div>
    );
  }
  const first = firstName(view.name);

  return (
    <div className="h-full overflow-y-auto">
      <div className="p-6 pb-24 space-y-5 max-w-3xl">
        <button onClick={onBack} className="min-h-[44px] flex items-center gap-1 text-sm font-bold text-indigo-700"><ChevronLeft className="w-4 h-4" /> All people</button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{view.name}</h1>
          <p className="text-sm text-gray-600">
            {view.roles.length ? view.roles.map(roleWords).join(', ') : 'Team member'}
            {view.inactive ? ' · account switched off' : ''}
          </p>
        </div>

        <NoteBox note={note} onUndo={undo} onClose={() => setNote(null)} />

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold text-gray-900">What {first} is holding</h2>
            {view.holding.length > 1 && (
              <button onClick={() => setDialog({ kind: 'all' })} className="min-h-[44px] px-3 rounded-lg border border-gray-300 bg-white text-gray-800 text-sm font-extrabold">Mark everything returned</button>
            )}
          </div>
          {view.holding.length === 0 ? (
            <div className="text-sm text-gray-600 bg-white rounded-xl border border-gray-200 p-4">{first} is not holding anything right now.</div>
          ) : view.holding.map((h) => {
            const st = statusOf(h, first);
            return (
              <div key={`${h.item_id}-${h.operation_id ?? 0}`} data-tour={view.holding[0] === h ? 'inv.person_holding' : undefined} className="bg-white rounded-xl border border-gray-200 p-4 space-y-2">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-extrabold text-gray-900">
                      {h.kind === 'counted' ? `${h.quantity} ${h.item_name}` : itemParts(h.item_name, h.item_code, h.item_renamed).main}
                      {h.overdue && <span className="ml-2 text-[11px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-red-100 text-red-800">Overdue</span>}
                    </div>
                    {h.kind !== 'counted' && itemParts(h.item_name, h.item_code, h.item_renamed).sub && <div className="text-xs text-gray-500">{itemParts(h.item_name, h.item_code, h.item_renamed).sub}</div>}
                    <div className="text-sm text-gray-600">
                      Since {day(h.since)}{h.due_at ? ` · back by ${day(h.due_at)}` : ''}{h.operation_name ? ` · for ${h.operation_name}` : ''}
                    </div>
                    <div className={`text-sm font-semibold flex items-center gap-1 ${st.tone}`}>
                      {h.confirmed ? <CheckCircle2 className="w-4 h-4" /> : <Clock className="w-4 h-4" />} {st.text}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setDialog({ kind: 'return', line: h })} data-tour={view.holding[0] === h ? 'inv.mark_returned' : undefined} className="h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold">Mark returned</button>
                  <button onClick={() => setDialog({ kind: 'lost', line: h })} data-tour={view.holding[0] === h ? 'inv.mark_lost' : undefined} className="h-11 px-4 rounded-lg border border-gray-300 bg-white text-gray-800 text-sm font-extrabold">Lost</button>
                </div>
              </div>
            );
          })}
        </div>

        <HandOutForm personId={id} first={first} name={view.name} onDone={done} />

        <div className="space-y-2">
          <h2 className="text-lg font-extrabold text-gray-900">Earlier</h2>
          {view.earlier.length === 0 ? (
            <div className="text-sm text-gray-600 bg-white rounded-xl border border-gray-200 p-4">Nothing has been returned or lost yet.</div>
          ) : view.earlier.map((e) => (
            <div key={e.move_id} className="bg-white rounded-xl border border-gray-200 p-3 text-sm text-gray-800">
              <b>{e.quantity > 1 ? `${e.quantity} ${e.item_name}` : itemSentence(e.item_name, e.item_code, e.item_renamed)}</b>{' '}
              {e.outcome === 'lost' ? <span className="text-red-700 font-bold">lost</span> : <span className="text-emerald-700 font-bold">returned</span>}
              <span className="text-gray-600"> · {day(e.at)}{e.condition ? ` · ${e.condition}` : ''}{e.operation_name ? ` · ${e.operation_name}` : ''}{e.note ? ` · “${e.note}”` : ''}</span>
            </div>
          ))}
        </div>
      </div>

      {dialog && <LineDialogView dialog={dialog} view={view} onClose={() => setDialog(null)} onDone={done} />}
    </div>
  );
};

// ---------------------------------------------------------------- return / lost

const Stepper: React.FC<{ value: number; min: number; max: number; onChange: (n: number) => void; label: string }> = ({ value, min, max, onChange, label }) => (
  <div className="flex items-center gap-3" role="group" aria-label={label}>
    <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Less" className="w-11 h-11 rounded-lg border border-gray-300 bg-white text-gray-900 flex items-center justify-center disabled:opacity-40"><Minus className="w-4 h-4" /></button>
    <div className="min-w-[2.5rem] text-center text-lg font-extrabold text-gray-900">{value}</div>
    <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="More" className="w-11 h-11 rounded-lg border border-gray-300 bg-white text-gray-900 flex items-center justify-center disabled:opacity-40"><Plus className="w-4 h-4" /></button>
  </div>
);

const LineDialogView: React.FC<{
  dialog: NonNullable<LineDialog>;
  view: ApiInventoryPersonView;
  onClose: () => void;
  onDone: (res: { message?: string; data?: any }) => void;
}> = ({ dialog, view, onClose, onDone }) => {
  const line = dialog.kind === 'all' ? null : dialog.line;
  const [qty, setQty] = useState(line ? line.quantity : 1);
  const [condition, setCondition] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = firstName(view.name);

  const go = async () => {
    setError(null);
    setBusy(true);
    try {
      if (dialog.kind === 'all') {
        const res = await inventoryApi.returnMany(view.id, {
          lines: view.holding.map((h) => ({ item_id: h.item_id, quantity: h.quantity, operation_id: h.operation_id || undefined })),
          condition: condition || undefined, note: text.trim() || undefined,
        });
        onDone({ message: res.message, data: res.data });
      } else if (dialog.kind === 'return') {
        const l = dialog.line;
        const res = await inventoryApi.giveBack({ item_id: l.item_id, quantity: l.kind === 'tracked' ? 1 : qty, holder_type: 'user', holder_id: view.id, operation_id: l.operation_id || undefined, condition: condition || undefined, note: text.trim() || undefined });
        onDone({ message: res.message, data: res.data });
      } else {
        const l = dialog.line;
        if (!text.trim()) throw new Error('Please give a short reason, for example “left on a bus”.');
        const res = await inventoryApi.lost({ item_id: l.item_id, quantity: l.kind === 'tracked' ? 1 : qty, holder_type: 'user', holder_id: view.id, operation_id: l.operation_id || undefined, note: text.trim() });
        onDone({ message: res.message, data: res.data });
      }
    } catch (e: any) {
      setError(e?.message || 'Could not do that. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const title = dialog.kind === 'all' ? `Take everything back from ${first}` : dialog.kind === 'return' ? `Mark returned: ${itemSentence(dialog.line.item_name, dialog.line.item_code, dialog.line.item_renamed)}` : `Lost: ${itemSentence(dialog.line.item_name, dialog.line.item_code, dialog.line.item_renamed)}`;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-white rounded-2xl p-5 space-y-3 max-h-[90vh] overflow-y-auto text-gray-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-lg font-extrabold text-gray-900">{title}</h2><button onClick={onClose} aria-label="Close" className="min-w-[44px] min-h-[44px] flex items-center justify-center"><X className="w-5 h-5 text-gray-500" /></button></div>
        {dialog.kind === 'all' && <p className="text-sm text-gray-700">This marks all {view.holding_count} things {first} holds as returned, in one go. One Undo takes it all back.</p>}
        {line && line.kind === 'counted' && line.quantity > 1 && (
          <div className="space-y-1">
            <div className="text-sm font-bold text-gray-800">How many {dialog.kind === 'lost' ? 'are lost' : 'came back'}? ({first} holds {line.quantity})</div>
            <Stepper value={qty} min={1} max={line.quantity} onChange={setQty} label="Quantity" />
          </div>
        )}
        {dialog.kind !== 'lost' && (
          <select className={field} value={condition} onChange={(e) => setCondition(e.target.value)} aria-label="Condition">
            <option value="">In good condition</option><option value="damaged">Damaged</option><option value="needs_service">Needs service</option>
          </select>
        )}
        <input className={field} placeholder={dialog.kind === 'lost' ? 'A short reason (needed)' : 'A note (optional)'} value={text} onChange={(e) => setText(e.target.value)} maxLength={200} aria-label="Note" />
        {error && <div className="text-sm font-semibold text-red-600">{error}</div>}
        <button onClick={go} disabled={busy} className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold disabled:opacity-60 flex items-center justify-center gap-2">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} {dialog.kind === 'lost' ? 'Record as lost' : 'Mark returned'}
        </button>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- the hand-out form

type Row = { key: number; name: string; itemId: number; qty: number };

const HandOutForm: React.FC<{ personId: number; first: string; name: string; onDone: (res: { message?: string; data?: any }) => void }> = ({ personId, first, name, onDone }) => {
  const [opts, setOpts] = useState<ApiInventoryHandOutOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([{ key: 1, name: '', itemId: 0, qty: 1 }]);
  const [due, setDue] = useState('');
  const [opId, setOpId] = useState(0);
  const [note, setNote] = useState('');
  const [inPerson, setInPerson] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    inventoryApi.handOutOptions().then((r) => { if (r.success) setOpts(r.data); }).catch((e: any) => setLoadError(e?.message || 'Could not load the store list.'));
  }, []);

  const byName = useMemo(() => new Map((opts?.items ?? []).map((i) => [i.name, i])), [opts]);
  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const label = (r: Row) => {
    const it = byName.get(r.name);
    if (!it) return '';
    if (it.kind === 'tracked' && r.itemId) {
      const c = it.codes?.find((x) => x.item_id === r.itemId)?.code;
      return c ? itemSentence(it.name, c) : it.name;
    }
    return `${r.qty} ${it.name}`;
  };

  const problem = (): string | null => {
    const picked = rows.filter((r) => r.name);
    if (picked.length === 0) return 'Pick at least one thing to hand out.';
    if (picked.length !== rows.length) return 'One line has no item yet. Pick one, or remove the line.';
    const used = new Map<string, number>();
    for (const r of picked) {
      const it = byName.get(r.name);
      if (!it) return 'One of the items is not in the store list any more.';
      if (it.kind === 'tracked' && r.itemId) { if (used.get(`c${r.itemId}`)) return `${label(r)} is picked twice.`; used.set(`c${r.itemId}`, 1); continue; }
      used.set(it.name, (used.get(it.name) ?? 0) + r.qty);
      if ((used.get(it.name) ?? 0) > it.in_store) return `Only ${it.in_store} ${it.name} in the store, and you picked ${used.get(it.name)}.`;
    }
    return null;
  };

  const sentence = () => {
    const parts = rows.filter((r) => r.name).map(label);
    const joined = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] ?? '';
    return `Hand out ${joined} to ${name}?`;
  };

  const record = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await inventoryApi.handOut(personId, {
        lines: rows.map((r) => {
          const it = byName.get(r.name)!;
          return r.itemId ? { item_id: r.itemId, quantity: 1 } : it.kind === 'counted' && it.item_id ? { item_id: it.item_id, quantity: r.qty } : { name: it.name, quantity: r.qty };
        }),
        due_at: due || undefined, operation_id: opId || undefined, note: note.trim() || undefined, in_person: inPerson || undefined,
      });
      setConfirming(false);
      setRows([{ key: Date.now(), name: '', itemId: 0, qty: 1 }]);
      setDue(''); setOpId(0); setNote(''); setInPerson(false);
      onDone({ message: res.message, data: res.data });
    } catch (e: any) {
      setConfirming(false);
      setError(e?.message || 'Could not record that. Nothing was handed out.');
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    const p = problem();
    setError(p);
    if (!p) setConfirming(true);
  };

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-extrabold text-gray-900">Hand out</h2>
      <div data-tour="inv.handout_form" className="bg-white rounded-xl border border-gray-200 p-4 space-y-4 text-gray-900">
        {loadError && <div className="text-sm font-semibold text-red-600">{loadError}</div>}
        {!opts && !loadError && <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>}
        {opts && rows.map((r, idx) => {
          const it = byName.get(r.name);
          return (
            <div key={r.key} className="space-y-2 border-b border-gray-100 pb-4 last:border-0 last:pb-0">
              <div className="flex items-center gap-2">
                <select className={field} value={r.name} aria-label={`Thing ${idx + 1}`} onChange={(e) => update(r.key, { name: e.target.value, itemId: 0, qty: 1 })}>
                  <option value="">Pick a thing from the store…</option>
                  {opts.items.map((i) => <option key={i.name} value={i.name} disabled={i.in_store < 1}>{i.name} ({i.in_store} in the store)</option>)}
                </select>
                {rows.length > 1 && <button onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label="Remove this line" className="shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-500"><X className="w-5 h-5" /></button>}
              </div>
              {it && it.kind === 'tracked' && (
                <select className={field} value={r.itemId} aria-label="Which number" onChange={(e) => update(r.key, { itemId: Number(e.target.value), qty: 1 })}>
                  <option value={0}>Any {it.name} that is free</option>
                  {(it.codes ?? []).map((c) => <option key={c.item_id} value={c.item_id}>{itemSentence(it.name, c.code)}</option>)}
                </select>
              )}
              {it && !(it.kind === 'tracked' && r.itemId) && (
                <div className="space-y-1">
                  <div className="text-sm font-bold text-gray-800">How many?</div>
                  <Stepper value={r.qty} min={1} max={Math.max(1, it.in_store)} onChange={(n) => update(r.key, { qty: n })} label="Quantity" />
                </div>
              )}
            </div>
          );
        })}
        {opts && (
          <button onClick={() => setRows((rs) => [...rs, { key: Date.now(), name: '', itemId: 0, qty: 1 }])} className="min-h-[44px] px-3 rounded-lg border border-dashed border-gray-300 bg-white text-gray-800 text-sm font-extrabold flex items-center gap-1"><Plus className="w-4 h-4" /> Add another thing</button>
        )}
        {opts && (
          <>
            <label data-tour="inv.handout_due" className="block text-sm font-bold text-gray-800">Back by (optional)
              <input className={`${field} mt-1`} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </label>
            <label className="block text-sm font-bold text-gray-800">For an operation (optional)
              <select className={`${field} mt-1`} value={opId} onChange={(e) => setOpId(Number(e.target.value))}>
                <option value={0}>No operation</option>
                {opts.operations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-bold text-gray-800">A note (optional)
              <input className={`${field} mt-1`} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
            </label>
            <label data-tour="inv.handout_in_person" className="flex items-start gap-3 min-h-[44px] text-sm text-gray-900 cursor-pointer">
              <input type="checkbox" className="mt-1 w-5 h-5" checked={inPerson} onChange={(e) => setInPerson(e.target.checked)} />
              <span><b>They collected it in person (no confirmation needed)</b><br /><span className="text-gray-600">Tick this for someone who does not use the app. It is recorded as received at once, on your word. Without the tick, {first} is asked to confirm in their own app.</span></span>
            </label>
          </>
        )}
        {error && <div className="text-sm font-semibold text-red-600">{error}</div>}
        {opts && (
          <button onClick={next} data-tour="inv.handout_record" className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold px-3">Record that {first} collected these</button>
        )}
      </div>

      {confirming && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4" onClick={() => setConfirming(false)}>
          <div className="w-full max-w-md bg-white rounded-2xl p-5 space-y-3 text-gray-900" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-extrabold text-gray-900">{sentence()}</h2>
            <p className="text-sm text-gray-700">
              {inPerson
                ? `${first} collected it in person. It is recorded as received at once, on your word, and ${first} gets no notice.`
                : `${first} will be asked to confirm receiving it in their own app. Until then it shows as waiting.`}
              {' '}It is all recorded together, or not at all.
            </p>
            <div className="flex gap-2">
              <button onClick={() => setConfirming(false)} className="flex-1 h-12 rounded-xl border border-gray-300 bg-white text-gray-800 font-extrabold">Go back</button>
              <button onClick={record} disabled={busy} className="flex-1 h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold disabled:opacity-60 flex items-center justify-center gap-2">{busy && <Loader2 className="w-4 h-4 animate-spin" />} Yes, record it</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InventoryPeople;
