import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Calendar, CheckCircle2, ClipboardList, Clock, FileText, MapPin, RefreshCw, Search, UserPlus, Users, X, Award } from 'lucide-react';
import { loadPhoneOps, PhoneOp } from '../../utils/phoneOps';

// Same list the phone keeps an ended operation's roster out of reach with.
const ENDED_STATUSES = ['Completed', 'Archived', 'Cancelled'];

// Mirrors frontend/src/features/admin/screens/OperationHistoryScreen.tsx (phone).
// me: M&E opens the same screen from its dashboard's Operations tile; like the
// phone it cannot assign a Gideon, and the roster/summary links stay inside M&E.
const OperationHistory: React.FC<{ me?: boolean }> = ({ me = false }) => {
  const navigate = useNavigate();
  const [ops, setOps] = useState<PhoneOp[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'Active'>('all');

  const load = async () => {
    setLoading(true);
    try { setOps(await loadPhoneOps()); } catch { setOps([]); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const q = search.trim().toLowerCase();
  const filtered = ops
    .filter((o) => filter === 'all' || o.status === filter)
    .filter((o) => !q || o.title.toLowerCase().includes(q) || o.location.toLowerCase().includes(q) || o.gideon.toLowerCase().includes(q));

  const stats = [
    { label: 'Total', val: ops.length, color: '#4F46E5' },
    { label: 'Active', val: ops.filter((o) => o.status === 'Active').length, color: '#10B981' },
    { label: 'Assigned', val: ops.filter((o) => o.gideonAssigned).length, color: '#8B5CF6' },
  ];

  return (
    <div className="p-6 bg-gray-50 h-full overflow-y-auto">
      <div className="max-w-3xl space-y-4">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(me ? '/m-and-e?page=dashboard' : '/admin?page=operations')} aria-label="Go back" className="p-2 text-gray-900 hover:bg-gray-100 rounded-lg">←</button>
          <div className="flex-1">
            <h1 className="text-2xl font-extrabold text-gray-900">Operation History</h1>
            <p className="text-sm text-gray-500">{ops.length} total operations</p>
          </div>
          <button onClick={load} aria-label="Refresh operation history" className="p-2 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100">
            <RefreshCw className="w-5 h-5" />
          </button>
        </div>

        <div className="flex bg-white border border-gray-200 rounded-2xl overflow-hidden divide-x divide-gray-200">
          {stats.map((s) => (
            <div key={s.label} className="flex-1 text-center py-3">
              <div className="text-2xl font-extrabold" style={{ color: s.color }}>{s.val}</div>
              <div className="text-[10px] font-semibold uppercase text-gray-500 mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input type="text" placeholder="Search operations…" value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-9 py-2.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500" />
          {search && (
            <button onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex gap-2">
          {(['all', 'Active'] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} aria-label={`Filter: ${f === 'all' ? 'All' : f}`}
              className={`px-3.5 py-1.5 rounded-full text-sm font-semibold border ${filter === f ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-gray-200 text-gray-500'}`}>
              {f === 'all' ? 'All' : f}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="text-center text-gray-500 py-12">Loading history…</p>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12">
            <span className="inline-flex w-[72px] h-[72px] rounded-2xl bg-indigo-50 items-center justify-center mb-4">
              <Clock className="w-9 h-9 text-indigo-600" />
            </span>
            <p className="text-[17px] font-bold text-gray-900 mb-1.5">No operations found</p>
            <p className="text-[13px] text-gray-500">
              {search || filter !== 'all' ? 'Try changing your search or filter.' : 'No operations have been created yet.'}
            </p>
          </div>
        ) : (
          <>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              {filtered.length} result{filtered.length !== 1 ? 's' : ''}
            </p>
            {filtered.map((op) => {
              const color = op.status === 'Active' ? '#10B981' : '#F59E0B';
              const meta = (Icon: React.ElementType, text: string) => (
                <span className="flex items-center gap-1 text-xs text-gray-500"><Icon className="w-3.5 h-3.5" />{text}</span>
              );
              const chip = (Icon: React.ElementType, val: number, label: string, c: string) => (
                <span className="flex-1 flex items-center justify-center gap-1 bg-gray-100 rounded-lg p-2">
                  <Icon className="w-3 h-3" style={{ color: c }} />
                  <span className="text-sm font-extrabold" style={{ color: c }}>{val}</span>
                  <span className="text-[10px] font-semibold text-gray-500">{label}</span>
                </span>
              );
              const btn = 'flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-sm font-semibold text-indigo-600';
              return (
                <div key={op.id} className="flex bg-white rounded-2xl border border-gray-200 overflow-hidden">
                  <div className="w-1" style={{ backgroundColor: color }} />
                  <div className="flex-1 p-4 min-w-0">
                    <div className="flex items-start mb-2.5">
                      <div className="flex-1 min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-0.5">OP-{op.id}</div>
                        <div className="text-base font-bold text-gray-900 truncate">{op.title}</div>
                      </div>
                      <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold" style={{ backgroundColor: `${color}20`, color }}>
                        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />{op.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-2 mb-3">
                      {meta(Calendar, op.date)}
                      {meta(Clock, op.time)}
                      {meta(MapPin, op.location)}
                      {meta(Award, op.gideon)}
                    </div>
                    <div className="flex gap-2 mb-3">
                      {chip(Users, op.personnel, 'Personnel', '#4F46E5')}
                      {chip(AlertCircle, op.incidents, 'Incidents', '#EF4444')}
                      {chip(CheckCircle2, op.checkins, 'Check-ins', '#10B981')}
                    </div>
                    <div className="flex gap-2">
                      <button className={btn} onClick={() => navigate(me ? `/m-and-e?page=operation-summaries&opId=${op.id}` : `/admin?page=operation-reports&opId=${op.id}`)}
                        aria-label={`${op.hasSummary ? 'View' : 'Add'} summary for ${op.title}`}>
                        <FileText className="w-3.5 h-3.5" /> {op.hasSummary ? 'View Summary' : 'Add Summary'}
                      </button>
                      {!me && (
                        <button className={btn} onClick={() => navigate(`/admin?page=operation-records&opId=${op.id}`)} aria-label={`Full record for ${op.title}`}>
                          <ClipboardList className="w-3.5 h-3.5" /> Full record
                        </button>
                      )}
                      {!me && !ENDED_STATUSES.includes(op.status) && (
                        <button className={btn} onClick={() => navigate(`/admin?page=operations&roster=${op.id}`)} aria-label={`View roster for ${op.title}`}>
                          <Users className="w-3.5 h-3.5" /> Roster
                        </button>
                      )}
                      {!me && !op.gideonAssigned && (
                        <button onClick={() => navigate(`/admin?page=assign-gideon&operationId=${op.id}`)} aria-label={`Assign Gideon for ${op.title}`}
                          className="flex items-center justify-center gap-1.5 py-2 px-3.5 rounded-lg bg-indigo-600 text-sm font-semibold text-white">
                          <UserPlus className="w-3.5 h-3.5" /> Assign
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
};

export default OperationHistory;