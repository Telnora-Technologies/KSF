import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, Globe, Loader2, CloudOff, RefreshCw } from 'lucide-react';
import { adminApi, ApiAuditLog, ApiUser } from '../../services/api';
import { auditActionInfo, auditPersonName, formatAuditWhen, isAuditFailure } from '../../utils/auditLabels';

const PAGE_SIZE = 25;

// Mirrors frontend/src/features/admin/screens/AuditLogsScreen.tsx (phone):
// "Audit & Logs / Force Activity Trail", three stat cards, a Select Personnel
// row (All Activity first), one card per entry with a plain-language title,
// and Previous / Next paging that only exists for the All Activity feed.
const AuditLogs: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const [users, setUsers] = useState<ApiUser[]>([]);
  // null = All Activity (system-wide feed), exactly as on the phone.
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [logs, setLogs] = useState<ApiAuditLog[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [failedTotal, setFailedTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    adminApi.getAllUsers()
      .then((res) => { if (res.success && Array.isArray(res.data)) setUsers(res.data); })
      .catch(() => setUsers([]));
  }, []);

  // Back to page 1 whenever the selection changes, so the page number can never
  // point past the end of a shorter, newly selected result set.
  useEffect(() => { setPage(1); }, [selectedUserId]);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      if (selectedUserId === null) {
        const res = await adminApi.getAllAuditLogs({ page, limit: PAGE_SIZE });
        if (!res.success) throw new Error('load failed');
        setLogs(res.data.audits ?? []);
        setTotalLogs(res.data.total ?? 0);
        setFailedTotal(res.data.failed_total ?? 0);
      } else {
        const res = await adminApi.getAuditLogs(selectedUserId);
        if (!res.success || !Array.isArray(res.data)) throw new Error('load failed');
        setLogs(res.data);
        setTotalLogs(res.data.length);
        setFailedTotal(res.data.filter((l) => isAuditFailure(l.action)).length);
      }
    } catch {
      setLogs([]);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [selectedUserId, page]);

  useEffect(() => { load(); }, [load]);

  const totalPages = Math.max(1, Math.ceil(totalLogs / PAGE_SIZE));
  const stats = useMemo(() => ({ total: totalLogs, failed: failedTotal, onPage: logs.length }), [totalLogs, failedTotal, logs.length]);

  // Same fallback the phone uses for a person with no name or username.
  const personName = (u: ApiUser) => auditPersonName(u) ?? `Unnamed user #${u.id}`;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button onClick={onBack} aria-label="Go back" className="p-2 rounded-lg hover:bg-gray-100 text-gray-700">
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Audit &amp; Logs</h1>
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Force Activity Trail</p>
          </div>
        </div>
        <button
          onClick={load}
          disabled={loading}
          title="Refresh"
          className="p-2 border border-gray-300 rounded-lg text-gray-500 hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3 max-w-2xl">
        <div className="rounded-xl bg-blue-700 text-white p-4 text-center shadow-sm">
          <div className="text-3xl font-extrabold">{stats.total}</div>
          <div className="text-xs font-bold mt-1">Total Actions</div>
        </div>
        <div className="rounded-xl bg-red-700 text-white p-4 text-center shadow-sm">
          <div className="text-3xl font-extrabold">{stats.failed}</div>
          <div className="text-xs font-bold mt-1">Failures</div>
        </div>
        <div className="rounded-xl bg-green-700 text-white p-4 text-center shadow-sm">
          <div className="text-3xl font-extrabold">{stats.onPage}</div>
          <div className="text-xs font-bold mt-1">On This Page</div>
        </div>
      </div>

      <div>
        <h2 className="text-sm font-extrabold text-gray-900 uppercase tracking-widest mb-3">Select Personnel</h2>
        <div className="flex gap-3 overflow-x-auto pb-2">
          <button
            onClick={() => setSelectedUserId(null)}
            aria-label="Show all activity"
            className={`flex-shrink-0 w-24 rounded-xl border p-3 flex flex-col items-center ${selectedUserId === null ? 'border-blue-500 bg-indigo-50' : 'border-gray-200 bg-white hover:bg-gray-50'}`}
          >
            <span className="w-11 h-11 rounded-full bg-indigo-100 flex items-center justify-center mb-2">
              <Globe className="w-5 h-5 text-blue-600" />
            </span>
            <span className="text-[11px] font-bold text-gray-900 truncate max-w-full">All Activity</span>
          </button>
          {users.map((u) => (
            <button
              key={u.id}
              onClick={() => setSelectedUserId(u.id)}
              aria-label={`Show activity for ${personName(u)}`}
              className={`flex-shrink-0 w-24 rounded-xl border p-3 flex flex-col items-center ${selectedUserId === u.id ? 'border-blue-500 bg-indigo-50' : 'border-gray-200 bg-white hover:bg-gray-50'}`}
            >
              {u.photo ? (
                <img src={u.photo} alt="" className="w-11 h-11 rounded-full object-cover mb-2" />
              ) : (
                <span className="w-11 h-11 rounded-full bg-gray-200 text-gray-600 text-sm font-bold flex items-center justify-center mb-2">
                  {(u.firstname?.[0] ?? u.user_name?.[0] ?? '?').toUpperCase()}
                </span>
              )}
              <span className="text-[11px] font-bold text-gray-900 truncate max-w-full">{personName(u)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3 max-w-3xl">
        {loading && logs.length === 0 ? (
          <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>
        ) : logs.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-12 text-gray-500">
            {failed ? <CloudOff className="w-12 h-12" /> : <FileText className="w-12 h-12" />}
            <p className="font-semibold">{failed ? 'Failed to load activity. Use the refresh button to retry.' : 'No activity found'}</p>
          </div>
        ) : (
          logs.map((log) => {
            const info = auditActionInfo(log.action);
            const actor = auditPersonName(log.user);
            const target = auditPersonName(log.target_user);
            return (
              <div
                key={log.id}
                className={`bg-white rounded-2xl border p-4 ${isAuditFailure(log.action) ? 'border-red-500' : 'border-gray-200'}`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <info.Icon className="w-5 h-5 text-gray-500" />
                    <span className="text-[15px] font-bold text-gray-900">{info.title}</span>
                  </div>
                  <span className="text-[11px] font-semibold text-gray-500">{formatAuditWhen(log.created_at)}</span>
                </div>
                {actor && (
                  <p className="text-xs font-bold text-blue-600 mb-1">
                    {actor}{target && log.target_user_id !== log.user_id ? `  ->  ${target}` : ''}
                  </p>
                )}
                <p className="text-[13px] text-gray-600 leading-snug">{log.details}</p>
              </div>
            );
          })
        )}
      </div>

      {selectedUserId === null && totalLogs > 0 && (
        <div className="flex items-center justify-between max-w-3xl border-t border-gray-200 pt-3">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            aria-label="Previous page"
            className="flex items-center gap-1 p-2 text-[13px] font-bold text-blue-600 disabled:opacity-50 disabled:text-gray-500"
          >
            <ChevronLeft className="w-4 h-4" /> Previous
          </button>
          <span className="text-xs font-semibold text-gray-500">Page {page} of {totalPages} ({totalLogs} total)</span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            aria-label="Next page"
            className="flex items-center gap-1 p-2 text-[13px] font-bold text-blue-600 disabled:opacity-50 disabled:text-gray-500"
          >
            Next <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};

export default AuditLogs;
