import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Award, Calendar, Layers, MapPin, Newspaper, PlusCircle, RefreshCw, Search, UserPlus } from 'lucide-react';
import { loadPhoneOps, PhoneOp } from '../../utils/phoneOps';

// Mirrors frontend/src/features/admin/screens/OperationControlScreen.tsx (phone).
const OperationControl: React.FC = () => {
  const navigate = useNavigate();
  const [ops, setOps] = useState<PhoneOp[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    try { setOps(await loadPhoneOps()); } catch { setOps([]); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const q = search.trim().toLowerCase();
  const filtered = q ? ops.filter((o) => o.title.toLowerCase().includes(q) || o.location.toLowerCase().includes(q)) : ops;
  const active = ops.filter((o) => o.status === 'Active');
  const unassigned = ops.filter((o) => !o.gideonAssigned);

  const assign = (op?: PhoneOp) =>
    navigate(op ? `/admin?page=assign-gideon&operationId=${op.id}` : '/admin?page=assign-gideon');
  const summary = (op: PhoneOp) => navigate(`/admin?page=operation-reports&opId=${op.id}`);
  const fix = () => (unassigned.length === 1 ? assign(unassigned[0]) : assign());

  const stat = (n: number, label: string, color: string) => (
    <div className="flex-1 text-center py-3">
      <div className="text-2xl font-extrabold" style={{ color }}>{n}</div>
      <div className="text-[10px] font-semibold uppercase text-gray-500 mt-0.5">{label}</div>
    </div>
  );

  return (
    <div className="p-6 bg-gray-50 h-full overflow-y-auto">
      <div className="max-w-3xl space-y-4">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/admin?page=operations')} aria-label="Go back" className="p-2 text-gray-900 hover:bg-gray-100 rounded-lg">←</button>
          <div className="flex-1">
            <h1 className="text-2xl font-extrabold text-gray-900">Operation Control</h1>
            <p className="text-sm text-gray-500">Manage, monitor &amp; command operations</p>
          </div>
          <button onClick={load} aria-label="Refresh operations" className="p-2 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100">
            <RefreshCw className="w-5 h-5" />
          </button>
        </div>

        {!loading && unassigned.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl p-3 border border-amber-200 bg-amber-50">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span className="flex-1 text-sm font-semibold text-amber-700">
              {unassigned.length} operation{unassigned.length > 1 ? 's' : ''} without a Gideon assigned
            </span>
            <button onClick={fix} aria-label="Fix unassigned operations" className="text-sm font-extrabold text-amber-700">Fix →</button>
          </div>
        )}

        {!loading && (
          <div className="flex bg-white border border-gray-200 rounded-2xl overflow-hidden divide-x divide-gray-200">
            {stat(ops.length, 'Total', '#4F46E5')}
            {stat(active.length, 'Active', '#10B981')}
            {stat(unassigned.length, 'Unassigned', '#EF4444')}
            {stat(ops.filter((o) => o.hasSummary).length, 'Summarised', '#8B5CF6')}
          </div>
        )}

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input type="text" placeholder="Search operations…" value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </div>

        <div className="flex gap-2">
          <button onClick={() => navigate('/admin?page=operations&new=1')}
            className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg px-3 py-2 text-sm font-bold">
            <PlusCircle className="w-4 h-4" /> New Op
          </button>
          <button onClick={fix}
            className="flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 text-indigo-600 rounded-lg px-3 py-2 text-sm font-bold">
            <Award className="w-4 h-4" /> Assign Gideon
          </button>
        </div>

        {loading ? (
          <p className="text-center text-gray-500 py-12">Loading operations…</p>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12">
            <span className="inline-flex w-[72px] h-[72px] rounded-2xl bg-indigo-50 items-center justify-center mb-4">
              <Layers className="w-9 h-9 text-indigo-600" />
            </span>
            <p className="text-[17px] font-bold text-gray-900 mb-4">No operations found</p>
            <button onClick={() => navigate('/admin?page=operations&new=1')}
              className="inline-flex items-center gap-1.5 bg-indigo-600 text-white rounded-xl px-5 py-3 text-sm font-bold">
              <PlusCircle className="w-4 h-4" /> Create First Operation
            </button>
          </div>
        ) : filtered.map((op) => {
          const isActive = op.status === 'Active';
          const accent = isActive ? '#10B981' : '#F59E0B';
          return (
            <div key={op.id} className="bg-white rounded-2xl border border-gray-200 p-4" style={{ borderLeft: `4px solid ${accent}` }}>
              <div className="flex items-start mb-3">
                <div className="flex-1 min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-gray-500">OP-{op.id}</div>
                  <div className="text-base font-extrabold text-gray-900 my-0.5 truncate">{op.title}</div>
                  <div className="text-xs text-gray-500 flex items-center gap-1"><MapPin className="w-3 h-3" />{op.location}</div>
                </div>
                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold" style={{ backgroundColor: `${accent}20`, color: accent }}>
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: accent }} />{op.status}
                </span>
              </div>
              <div className="flex items-center bg-gray-50 rounded-xl p-2.5 mb-3">
                <span className="w-[34px] h-[34px] rounded-lg flex items-center justify-center" style={{ backgroundColor: op.gideonAssigned ? '#4F46E520' : '#6B728015' }}>
                  <Award className="w-4 h-4" style={{ color: op.gideonAssigned ? '#4F46E5' : '#6B7280' }} />
                </span>
                <div className="flex-1 ml-2.5">
                  <div className="text-[11px] font-semibold uppercase text-gray-500">Gideon Commander</div>
                  <div className={`text-sm font-bold mt-0.5 ${op.gideonAssigned ? 'text-gray-900' : 'text-red-500'}`}>{op.gideon}</div>
                </div>
                <div className="text-center ml-2">
                  <div className="text-xl font-extrabold text-indigo-600">{op.personnel}</div>
                  <div className="text-[10px] font-semibold text-gray-500">Assigned</div>
                </div>
              </div>
              <div className="h-px bg-gray-200 mb-3" />
              <div className="flex gap-2 mb-2.5">
                <button onClick={() => assign(op)} aria-label={`${op.gideonAssigned ? 'Reassign' : 'Assign'} Gideon for ${op.title}`}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-sm font-semibold text-indigo-600">
                  <UserPlus className="w-3.5 h-3.5" /> {op.gideonAssigned ? 'Reassign Gideon' : 'Assign Gideon'}
                </button>
                <button onClick={() => summary(op)} aria-label={`${op.hasSummary ? 'Edit' : 'Add'} summary for ${op.title}`}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-gray-100 border border-gray-200 text-sm font-semibold text-gray-500">
                  <Newspaper className="w-3.5 h-3.5" /> {op.hasSummary ? 'Edit Summary' : 'Add Summary'}
                </button>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-gray-500">
                <Calendar className="w-3 h-3" /> {op.date} &nbsp;·&nbsp; {op.time}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default OperationControl;