import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { errText, opsRecordApi, RecCategory, RecFilters, RecItem, RecPerson } from '../../../services/opsRecordApi';
import { ACTIVITY_KINDS, Badge, CHECK_STATUSES, dayHeading, EmptyState, ErrorState, ExportBar, extraFields, humanize, INCIDENT_STATUSES, kindLabel, localParts, personRoleLabel, SEVERITIES, Sheet, Spinner, TAB_LABEL, TIMELINE_KINDS, whenText } from './shared';

const inputCls = 'w-full min-h-[44px] px-3 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500';
const PAGE = 50;

// One list tab (Timeline, Incidents, Routine checks, Attendance, Activity): filters, rows grouped by day,
// "Load more", a pop-up with every field of a row, and the download buttons for what is on screen.
const RecordList: React.FC<{ opId: number; category: RecCategory }> = ({ opId, category }) => {
  const [applied, setApplied] = useState<RecFilters>({ order: 'desc' });
  const [qDraft, setQDraft] = useState('');
  const [items, setItems] = useState<RecItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<RecItem | null>(null);
  // Choices for the drop-downs come from what the server has already shown us (so they never offer a value that does not exist).
  const [people, setPeople] = useState<Record<number, RecPerson>>({});
  const seq = useRef(0);

  const learn = useCallback((list: RecItem[], named?: string, namedId?: number) => {
    setPeople((prev) => {
      const next = { ...prev };
      list.forEach((i) => { if (i.person) next[i.person.id] = i.person; });
      if (named && namedId && !next[namedId]) next[namedId] = { id: namedId, name: named };
      return next;
    });
  }, []);

  const load = useCallback(async (f: RecFilters, p: number) => {
    const my = ++seq.current;
    if (p === 1) { setLoading(true); } else { setMore(true); }
    setError('');
    try {
      const r = await opsRecordApi.list(opId, category, f, p, PAGE);
      if (my !== seq.current) return;
      const list = Array.isArray(r.items) ? r.items : [];
      setItems((prev) => (p === 1 ? list : [...prev, ...list]));
      setTotal(r.total || 0);
      setPage(p);
      learn(list, r.filters_used?.person_name, f.person_id);
    } catch (e) {
      if (my === seq.current) setError(errText(e));
    } finally {
      if (my === seq.current) { setLoading(false); setMore(false); }
    }
  }, [opId, category, learn]);

  useEffect(() => { load(applied, 1); }, [applied, load]);

  const set = (patch: Partial<RecFilters>) => setApplied((a) => ({ ...a, ...patch }));
  const exportFilters: RecFilters = useMemo(() => applied, [applied]);

  const groups = useMemo(() => {
    const out: { day: string; rows: RecItem[] }[] = [];
    items.forEach((it) => {
      const day = localParts(it.at, it.at_local as string | undefined).day;
      const last = out[out.length - 1];
      if (last && last.day === day) last.rows.push(it); else out.push({ day, rows: [it] });
    });
    return out;
  }, [items]);

  const showSeverity = category === 'incidents';
  const kindOptions = category === 'routine_checks' ? ['check', 'request'] : category === 'attendance' ? ['check_in', 'check_out']
    : category === 'activity' ? ACTIVITY_KINDS : category === 'timeline' ? TIMELINE_KINDS : [];
  const showKind = kindOptions.length > 1;
  const statuses = category === 'incidents' ? INCIDENT_STATUSES : category === 'routine_checks' ? CHECK_STATUSES : [];
  const showStatus = statuses.length > 0;
  const peopleList = Object.values(people).sort((a, b) => a.name.localeCompare(b.name));
  const hasFilter = !!(applied.person_id || applied.from || applied.to || applied.q || applied.severity || applied.status || applied.kind);

  return (
    <div className="space-y-3">
      <form className="bg-white border border-gray-200 rounded-2xl p-3 space-y-3 text-gray-900" onSubmit={(e) => { e.preventDefault(); set({ q: qDraft.trim() || undefined }); }}>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input className={`${inputCls} pl-9`} placeholder="Search words or a person's name…" value={qDraft} onChange={(e) => setQDraft(e.target.value)} aria-label="Search" />
          </div>
          <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-indigo-600 text-white text-sm font-semibold">Search</button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="text-xs font-semibold text-gray-700">From
            <input type="date" className={`${inputCls} mt-1`} value={applied.from || ''} max={applied.to || undefined} onChange={(e) => set({ from: e.target.value || undefined })} />
          </label>
          <label className="text-xs font-semibold text-gray-700">To
            <input type="date" className={`${inputCls} mt-1`} value={applied.to || ''} min={applied.from || undefined} onChange={(e) => set({ to: e.target.value || undefined })} />
          </label>
          <label className="text-xs font-semibold text-gray-700">Person
            <select className={`${inputCls} mt-1`} value={applied.person_id || ''} onChange={(e) => set({ person_id: e.target.value ? Number(e.target.value) : undefined })}>
              <option value="">Everyone</option>
              {peopleList.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {category === 'routine_checks' && <span className="block text-[11px] font-normal text-gray-600 mt-1">Also finds checks that were asked of this person.</span>}
          </label>
          {showSeverity && (
            <label className="text-xs font-semibold text-gray-700">How serious
              <select className={`${inputCls} mt-1`} value={applied.severity || ''} onChange={(e) => set({ severity: e.target.value || undefined })}>
                <option value="">Any</option>
                {SEVERITIES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
              </select>
            </label>
          )}
          {showStatus && (
            <label className="text-xs font-semibold text-gray-700">Status
              <select className={`${inputCls} mt-1`} value={applied.status || ''} onChange={(e) => set({ status: e.target.value || undefined })}>
                <option value="">Any</option>
                {statuses.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
              </select>
            </label>
          )}
          {showKind && (
            <label className="text-xs font-semibold text-gray-700">Kind
              <select className={`${inputCls} mt-1`} value={applied.kind || ''} onChange={(e) => set({ kind: e.target.value || undefined })}>
                <option value="">Any</option>
                {kindOptions.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 min-h-[44px] text-sm font-semibold text-gray-900 cursor-pointer">
            <input type="checkbox" className="w-5 h-5" checked={applied.order === 'asc'} onChange={(e) => set({ order: e.target.checked ? 'asc' : 'desc' })} />
            Oldest first
          </label>
          {hasFilter && (
            <button type="button" className="min-h-[44px] px-3 text-sm font-semibold text-indigo-700" onClick={() => { setQDraft(''); setApplied({ order: applied.order }); }}>
              Clear filters
            </button>
          )}
        </div>
      </form>

      <ExportBar opId={opId} category={category} filters={exportFilters} tabLabel={TAB_LABEL[category]} />

      {loading ? <Spinner text="Loading the record…" />
        : error && items.length === 0 ? <ErrorState message={error} onRetry={() => load(applied, 1)} />
        : items.length === 0 ? <EmptyState title="Nothing recorded here yet." hint={hasFilter ? 'Try changing or clearing the filters.' : undefined} />
        : (
          <>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">{total} {total === 1 ? 'entry' : 'entries'}</p>
            {groups.map((g) => (
              <section key={g.day || 'none'} className="space-y-2">
                <h3 className="text-sm font-bold text-gray-900 pt-2">{dayHeading(g.day)}</h3>
                {g.rows.map((it, n) => {
                  const t = localParts(it.at, it.at_local as string | undefined);
                  return (
                    <button key={`${it.category}-${it.id}-${n}`} onClick={() => setOpen(it)}
                      className="w-full text-left bg-white border border-gray-200 rounded-2xl p-3 min-h-[44px] hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-gray-900">
                      <div className="flex items-start gap-3">
                        <div className="w-12 flex-shrink-0 text-sm font-bold tabular-nums text-gray-900">{t.time}</div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-bold text-gray-900 break-words">{it.title}</div>
                          {it.person && <div className="text-xs text-gray-700">{category === 'routine_checks' || category === 'timeline' && it.category === 'routine_checks' ? `${personRoleLabel(it)}: ` : ''}{it.person.name}{it.person.role_labels && it.person.role_labels.length > 0 ? ` · ${it.person.role_labels.join(', ')}` : ''}</div>}
                          {it.detail && <div className="text-xs text-gray-600 mt-0.5 line-clamp-2 break-words">{it.detail}</div>}
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {it.severity && <Badge kind="severity" value={it.severity} />}
                            {it.status && <Badge kind="status" value={it.status} />}
                            {category === 'timeline' && <span className="inline-block px-2 py-0.5 rounded-full border border-gray-300 bg-gray-100 text-gray-800 text-[11px] font-semibold">{humanize(it.category)}</span>}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </section>
            ))}
            {items.length < total && (
              <div className="text-center pt-2">
                <button disabled={more} onClick={() => load(applied, page + 1)} className="min-h-[44px] px-6 rounded-xl bg-white border border-gray-300 text-sm font-semibold text-gray-900 disabled:opacity-50">
                  {more ? 'Loading…' : `Load more (${items.length} of ${total})`}
                </button>
                {error && <p className="text-xs text-red-700 mt-2" role="alert">{error}</p>}
              </div>
            )}
          </>
        )}

      {open && (
        <Sheet title={open.title} onClose={() => setOpen(null)}>
          <dl className="space-y-3 text-sm">
            <Row k="When" v={whenText(open.at)} />
            <Row k="What" v={humanize(open.category)} />
            {open.person && <Row k={personRoleLabel(open)} v={`${open.person.name}${open.person.role_labels && open.person.role_labels.length ? ` (${open.person.role_labels.join(', ')})` : ''}`} />}
            {open.detail && <Row k="Details" v={open.detail} />}
            {open.severity && <div><dt className="text-xs font-semibold text-gray-600">How serious</dt><dd className="mt-0.5"><Badge kind="severity" value={open.severity} /></dd></div>}
            {open.status && <div><dt className="text-xs font-semibold text-gray-600">Status</dt><dd className="mt-0.5"><Badge kind="status" value={open.status} /></dd></div>}
            {extraFields(open).map((f) => <Row key={f.label} k={f.label} v={f.value} />)}
          </dl>
        </Sheet>
      )}
    </div>
  );
};

const Row: React.FC<{ k: string; v: string }> = ({ k, v }) => (
  <div><dt className="text-xs font-semibold text-gray-600">{k}</dt><dd className="text-gray-900 whitespace-pre-wrap break-words">{v}</dd></div>
);

export default RecordList;
