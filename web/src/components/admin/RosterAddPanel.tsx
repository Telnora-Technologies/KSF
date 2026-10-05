import React, { useMemo, useState } from 'react';
import { Copy, Loader2, Plus, Users } from 'lucide-react';
import { specialRolesApi, ApiSpecialRoleAssignment, ApiUser } from '../../services/api';

// Add many people to an operation's roster at once (twin of the phone's roster
// screen): pick a role, tick everyone to add (search + Select all, people already
// on the roster for that role are greyed out), one button adds them all; or copy
// another operation's roster. People are added one after another with the normal
// single-add request, so one failure never stops the rest, and the summary says
// exactly what happened. Team leads are never copied - set the star afterwards.

interface Props {
  operationId: number;
  entries: ApiSpecialRoleAssignment[];
  users: ApiUser[];
  operations: { id: number; title?: string; name?: string; status?: string }[];
  roleOptions: { value: string; label: string }[];
  onChanged: () => Promise<void> | void;
}

const nameOf = (u: ApiUser) => `${u.firstname || ''} ${u.lastname || ''}`.trim() || u.user_name;

const RosterAddPanel: React.FC<Props> = ({ operationId, entries, users, operations, roleOptions, onChanged }) => {
  const [mode, setMode] = useState<'people' | 'copy'>('people');
  const [role, setRole] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [sourceId, setSourceId] = useState<number | ''>('');
  const [copyItems, setCopyItems] = useState<{ key: string; role: string; userId: number; name: string; already: boolean }[]>([]);
  const [selCopy, setSelCopy] = useState<Set<string>>(new Set());
  const [loadingSource, setLoadingSource] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const activeUsers = useMemo(() => users.filter((u: any) => !u.status || u.status === 'active'), [users]);
  const labelOf = (value: string) => roleOptions.find((r) => r.value === value)?.label || value;
  const userName = (id: number) => { const u = users.find((x) => x.id === id); return u ? nameOf(u) : `User #${id}`; };

  const alreadyForRole = useMemo(() => new Set(entries.filter((e) => e.role === role).map((e) => e.user_id)), [entries, role]);
  const shownUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? activeUsers.filter((u) => `${nameOf(u)} ${u.user_name}`.toLowerCase().includes(q)) : activeUsers;
  }, [activeUsers, search]);
  const selectable = shownUsers.filter((u) => !alreadyForRole.has(u.id));
  const allSelected = selectable.length > 0 && selectable.every((u) => selected.has(u.id));

  const toggle = (id: number) => setSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = () => setSelected((prev) => { const n = new Set(prev); selectable.forEach((u) => (allSelected ? n.delete(u.id) : n.add(u.id))); return n; });

  const addMany = async (items: { role: string; userId: number }[], alreadyCount = 0) => {
    setMessage(null);
    let added = 0;
    const failed: string[] = [];
    setProgress({ done: 0, total: items.length });
    for (let i = 0; i < items.length; i++) {
      try {
        await specialRolesApi.createAssignment({ role: items[i].role, user_id: items[i].userId, operation_id: operationId });
        added++;
      } catch (e: any) {
        failed.push(`${userName(items[i].userId)} (${labelOf(items[i].role)}): ${e?.message || 'could not be added'}`);
      }
      setProgress({ done: i + 1, total: items.length });
    }
    setProgress(null);
    const lines = [`${added} added to the roster.`];
    if (alreadyCount > 0) lines.push(`${alreadyCount} already on the roster, skipped.`);
    if (failed.length > 0) lines.push(`${failed.length} could not be added: ${failed.join('; ')}`);
    setMessage({ ok: failed.length === 0, text: lines.join(' ') });
    if (added > 0) { setSelected(new Set()); setSelCopy(new Set()); setCopyItems([]); setSourceId(''); }
    await onChanged();
  };

  const loadSource = async (id: number) => {
    setSourceId(id);
    setCopyItems([]);
    setSelCopy(new Set());
    setLoadingSource(true);
    setMessage(null);
    try {
      const res = await specialRolesApi.getAssignments(id);
      const rows = res.success && Array.isArray(res.data) ? res.data : [];
      const onNow = new Set(entries.map((e) => `${e.role}:${e.user_id}`));
      const activeIds = new Set(activeUsers.map((u) => u.id));
      const items = rows
        .filter((r) => roleOptions.some((o) => o.value === r.role) && activeIds.has(r.user_id))
        .map((r) => ({ key: `${r.role}:${r.user_id}`, role: r.role, userId: r.user_id, name: userName(r.user_id), already: onNow.has(`${r.role}:${r.user_id}`) }));
      setCopyItems(items);
      setSelCopy(new Set(items.filter((i) => !i.already).map((i) => i.key)));
    } catch (e: any) {
      setMessage({ ok: false, text: e?.message || "Could not load that operation's roster." });
    } finally {
      setLoadingSource(false);
    }
  };

  const chosenCopy = copyItems.filter((i) => selCopy.has(i.key) && !i.already);
  const busy = progress !== null;

  return (
    <div className="mb-4 bg-gray-50 p-3 rounded-lg border border-gray-200 space-y-3">
      <div className="flex gap-2">
        <button type="button" onClick={() => setMode('people')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium border ${mode === 'people' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300'}`}>
          <Users className="w-4 h-4" /> Add people
        </button>
        <button type="button" onClick={() => setMode('copy')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium border ${mode === 'copy' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300'}`}>
          <Copy className="w-4 h-4" /> Copy from another operation
        </button>
      </div>

      {mode === 'people' ? (
        <>
          <div className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-[160px]">
              <label className="block text-xs font-medium text-gray-700 mb-1">Role</label>
              <select value={role} onChange={(e) => { setRole(e.target.value); setSelected(new Set()); }}
                className="w-full px-2 py-2 bg-white border border-gray-300 rounded-md text-sm">
                <option value="" disabled>Select a role</option>
                {roleOptions.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
            <div className="flex-1 min-w-[160px]">
              <label className="block text-xs font-medium text-gray-700 mb-1">Search people</label>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or username"
                className="w-full px-2 py-2 bg-white border border-gray-300 rounded-md text-sm" />
            </div>
          </div>

          {role ? (
            <>
              <div className="flex items-center justify-between text-xs text-gray-600">
                <span>{selected.size} selected</span>
                <button type="button" onClick={toggleAll} className="font-bold text-indigo-600">{allSelected ? 'Clear all' : 'Select all'}</button>
              </div>
              <div className="max-h-56 overflow-y-auto bg-white border border-gray-200 rounded-md divide-y divide-gray-100">
                {shownUsers.length === 0 && <p className="text-sm text-gray-500 p-3">No one matches.</p>}
                {shownUsers.map((u) => {
                  const already = alreadyForRole.has(u.id);
                  return (
                    <label key={u.id} className={`flex items-center gap-3 px-3 py-2 text-sm ${already ? 'opacity-50' : 'cursor-pointer hover:bg-gray-50'}`}>
                      <input type="checkbox" disabled={already} checked={already || selected.has(u.id)} onChange={() => toggle(u.id)} />
                      <span className="flex-1">{nameOf(u)} <span className="text-gray-400">({u.user_name})</span></span>
                      {already && <span className="text-xs text-gray-500">Already added</span>}
                    </label>
                  );
                })}
              </div>
              <button type="button" disabled={busy || selected.size === 0}
                onClick={() => addMany(Array.from(selected).map((id) => ({ role, userId: id })))}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-md bg-gray-900 hover:bg-gray-800 text-white text-sm font-bold disabled:opacity-50">
                {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Adding {progress!.done}/{progress!.total}...</> : <><Plus className="w-4 h-4" /> {selected.size === 1 ? 'Add 1 person' : `Add ${selected.size} people`}</>}
              </button>
            </>
          ) : <p className="text-xs text-gray-500">Pick a role, then tick everyone to add.</p>}
        </>
      ) : (
        <>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Copy the roster of</label>
            <select value={sourceId} onChange={(e) => e.target.value && loadSource(Number(e.target.value))}
              className="w-full px-2 py-2 bg-white border border-gray-300 rounded-md text-sm">
              <option value="">Select an operation</option>
              {operations.filter((o) => o.id !== operationId).map((o) => (
                <option key={o.id} value={o.id}>{o.title || o.name}{o.status ? ` (${o.status})` : ''}</option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">Same people, same roles. Team leads are not copied - set the star again afterwards.</p>
          </div>
          {loadingSource ? (
            <div className="flex justify-center p-3"><Loader2 className="w-5 h-5 animate-spin text-indigo-600" /></div>
          ) : sourceId !== '' && (
            copyItems.length === 0 ? <p className="text-sm text-gray-500">That operation has nobody on its roster to copy.</p> : (
              <>
                <div className="max-h-56 overflow-y-auto bg-white border border-gray-200 rounded-md divide-y divide-gray-100">
                  {copyItems.map((i) => (
                    <label key={i.key} className={`flex items-center gap-3 px-3 py-2 text-sm ${i.already ? 'opacity-50' : 'cursor-pointer hover:bg-gray-50'}`}>
                      <input type="checkbox" disabled={i.already} checked={i.already || selCopy.has(i.key)}
                        onChange={() => setSelCopy((prev) => { const n = new Set(prev); n.has(i.key) ? n.delete(i.key) : n.add(i.key); return n; })} />
                      <span className="flex-1">{i.name} <span className="text-gray-400">· {labelOf(i.role)}</span></span>
                      {i.already && <span className="text-xs text-gray-500">Already added</span>}
                    </label>
                  ))}
                </div>
                <button type="button" disabled={busy || chosenCopy.length === 0}
                  onClick={() => addMany(chosenCopy.map((i) => ({ role: i.role, userId: i.userId })), copyItems.filter((i) => i.already).length)}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-md bg-gray-900 hover:bg-gray-800 text-white text-sm font-bold disabled:opacity-50">
                  {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Adding {progress!.done}/{progress!.total}...</> : <><Copy className="w-4 h-4" /> {chosenCopy.length === 1 ? 'Copy 1 person' : `Copy ${chosenCopy.length} people`}</>}
                </button>
              </>
            )
          )}
        </>
      )}

      {message && <div className={`text-sm rounded-md border p-2 ${message.ok ? 'text-green-700 bg-green-50 border-green-200' : 'text-red-700 bg-red-50 border-red-200'}`}>{message.text}</div>}
    </div>
  );
};

export default RosterAddPanel;
