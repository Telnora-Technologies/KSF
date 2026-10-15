import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ClipboardList, RefreshCw, Search, X } from 'lucide-react';
import { errText, opsRecordApi, RecPickOp } from '../../services/opsRecordApi';
import { dayHeading, EmptyState, ErrorState, humanize, Spinner } from './operationRecord/shared';
import RecordPage from './operationRecord/RecordPage';

type Filter = 'all' | 'running' | 'scheduled' | 'finished';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'running', label: 'Running' }, { id: 'scheduled', label: 'Scheduled' }, { id: 'finished', label: 'Finished' },
];
const DOT: Record<RecPickOp['status'], string> = { running: '#10B981', scheduled: '#6366F1', finished: '#6B7280' };
const WORD: Record<RecPickOp['status'], string> = { running: 'Running', scheduled: 'Scheduled', finished: 'Finished' };

// Admin only. "Operation records": pick an operation, then browse everything that happened on it.
// The chosen operation lives in the web address (?opId=) so the "Full record" links from Operation History open it directly.
const OperationRecords: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const opIdParam = Number(new URLSearchParams(location.search).get('opId')) || 0;

  const [ops, setOps] = useState<RecPickOp[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setOps(await opsRecordApi.operations()); } catch (e) { setError(errText(e)); setOps([]); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ops
      .filter((o) => filter === 'all' || o.status === filter)
      .filter((o) => !q || o.name.toLowerCase().includes(q) || o.venue.toLowerCase().includes(q) || o.gideon_name.toLowerCase().includes(q))
      .sort((a, b) => (b.event_date || '').localeCompare(a.event_date || '') || b.id - a.id); // newest first
  }, [ops, search, filter]);

  if (opIdParam) {
    return (
      <div className="p-4 sm:p-6 bg-gray-50 h-full overflow-y-auto">
        <div className="max-w-4xl mx-auto"><RecordPage opId={opIdParam} onBack={() => navigate('/admin?page=operation-records')} /></div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 bg-gray-50 h-full overflow-y-auto">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0"><ClipboardList className="w-6 h-6 text-indigo-600" /></span>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-extrabold text-gray-900">Operation records</h1>
            <p className="text-sm text-gray-700">Pick an operation to see everything that happened on it.</p>
          </div>
          <button onClick={load} aria-label="Refresh the list" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100"><RefreshCw className="w-5 h-5" /></button>
        </div>

        <div data-tour="rec.filters" className="space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input type="text" placeholder="Search by name, place or Gideon…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search operations"
            className="w-full min-h-[44px] pl-9 pr-10 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          {search && <button onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-600"><X className="w-4 h-4" /></button>}
        </div>

        <div className="flex gap-2 flex-wrap">
          {FILTERS.map((f) => (
            <button key={f.id} onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
              className={`min-h-[44px] px-4 rounded-full border text-sm font-semibold ${filter === f.id ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-gray-300 text-gray-900'}`}>
              {f.label}
            </button>
          ))}
        </div>
        </div>

        {loading ? <Spinner text="Loading operations…" />
          : error ? <ErrorState message={error} onRetry={load} />
          : list.length === 0 ? <EmptyState title={ops.length === 0 ? 'No operations yet.' : 'No operations match.'} hint={ops.length === 0 ? 'Once an operation has been created it will appear here.' : 'Try another word or filter.'} />
          : (
            <div className="space-y-2">
              {list.map((o) => (
                <button key={o.id} data-tour={list[0]?.id === o.id ? 'rec.operation_row' : undefined} onClick={() => navigate(`/admin?page=operation-records&opId=${o.id}`)}
                  className="w-full text-left flex bg-white border border-gray-200 rounded-2xl overflow-hidden hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-gray-900">
                  <span className="w-1.5 flex-shrink-0" style={{ backgroundColor: DOT[o.status] }} aria-hidden="true" />
                  <span className="flex-1 min-w-0 p-3.5">
                    <span className="flex items-start gap-2">
                      <span className="flex-1 min-w-0">
                        <span className="block text-[11px] font-semibold uppercase tracking-wide text-gray-600">OP-{o.id}</span>
                        <span className="block text-base font-bold text-gray-900 break-words">{o.name}</span>
                      </span>
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold border" style={{ color: DOT[o.status] === '#6B7280' ? '#374151' : DOT[o.status], borderColor: DOT[o.status], backgroundColor: `${DOT[o.status]}18` }}>{WORD[o.status]}</span>
                    </span>
                    <span className="block text-xs text-gray-700 mt-1">
                      {[o.event_date ? dayHeading(o.event_date) : '', o.venue, o.gideon_name ? `Gideon: ${o.gideon_name}` : ''].filter(Boolean).join(' · ') || humanize(o.rawStatus)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
      </div>
    </div>
  );
};

export default OperationRecords;
