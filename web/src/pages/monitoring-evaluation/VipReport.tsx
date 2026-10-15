import React, { useEffect, useMemo, useState } from 'react';
import { Star, Search, Loader2, RefreshCw } from 'lucide-react';
import { accessControlApi, ApiVipVisitSummary } from '../../services/api';

// Covers M&E's 'vipReport' allowed screen - mirrors
// frontend/src/features/shared/screens/VipReportScreen.tsx (shared between
// Admin and M&E on the phone app). Visit frequency / attendance only, no
// VIP pass create/edit/revoke controls - those belong to
// access-control/VipPassManagement.tsx, which M&E does not have access to
// (vipManagement: false in rolePermissions.ts).
const VipReport: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ApiVipVisitSummary[]>([]);
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await accessControlApi.getVipVisitReport();
      setReport(res.success && Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load the VIP report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = useMemo(() => {
    const filtered = search.trim()
      ? report.filter((r) => `${r.first_name} ${r.last_name}`.toLowerCase().includes(search.trim().toLowerCase()))
      : report;
    return [...filtered].sort((a, b) => b.visit_count - a.visit_count);
  }, [report, search]);

  const totals = useMemo(() => ({
    totalVips: report.length,
    present: report.filter((r) => r.present).length,
    totalVisits: report.reduce((sum, r) => sum + r.visit_count, 0),
  }), [report]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <Star className="w-5 h-5 text-gray-900" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">VIP Report</h1>
        <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">Read-only</span>
      </div>
      <p className="text-sm text-gray-500 -mt-4">Visit frequency & attendance</p>

      <div data-tour="me.vip_stats" className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-xl">
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-gray-900">{totals.totalVips}</div>
          <div className="text-xs text-gray-500 mt-1">VIPs</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-emerald-600">{totals.present}</div>
          <div className="text-xs text-gray-500 mt-1">On Site Now</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-gray-900">{totals.totalVisits}</div>
          <div className="text-xs text-gray-500 mt-1">Total Visits</div>
        </div>
      </div>

      <div data-tour="me.vip_search" className="flex items-center gap-2 max-w-md">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search VIP name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 w-full"
          />
        </div>
        <button
          onClick={load}
          disabled={loading}
          title="Refresh report"
          className="p-2 border border-gray-300 rounded-lg text-gray-500 hover:bg-gray-50 disabled:opacity-50 flex-shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
        </div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  {['Name', 'Status', 'Visits', 'Last Arrival', 'Last Safe Exit'].map((h) => (
                    <th key={h} className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-6 text-center text-sm text-gray-500">{search ? `No VIPs match "${search}"` : 'No visit data yet.'}</td></tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.vip_member_id} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <div className="text-sm font-medium text-gray-900">{r.first_name} {r.last_name}</div>
                        {r.title && <div className="text-xs text-gray-500">{r.title}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${r.present ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}>
                          {r.present ? 'On Site' : 'Away'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900 font-medium">{r.visit_count}</td>
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {r.last_check_in ? new Date(r.last_check_in).toLocaleDateString('en-US', { dateStyle: 'medium' } as any) : '—'}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {r.last_check_out
                          ? new Date(r.last_check_out).toLocaleDateString('en-US', { dateStyle: 'medium' } as any)
                          : (r.visit_count > 0 ? 'Still on site' : '—')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default VipReport;
