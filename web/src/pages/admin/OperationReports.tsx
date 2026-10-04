import React, { useEffect, useMemo, useState } from 'react';
import {
  FileBarChart,
  Search,
  Loader2,
  X,
  CheckCircle2,
  ShieldAlert,
  Archive,
  Activity,
  UserCheck,
  UserX,
  ClipboardList,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { operationsApi, ApiOperation, ApiIncident, ApiZone } from '../../services/api';
import { exportToCsv } from '../../utils/exportCsv';

const formatDate = (dateString?: string) => {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return 'N/A';
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

const STATUS_OPTIONS = ['active', 'completed', 'archived', 'cancelled'] as const;

// Matches frontend/src/features/admin/screens/EventSummaryScreen.tsx's
// SUMMARY_FIELDS exactly, so a summary filled in from either app looks the
// same.
const SUMMARY_FIELDS: { key: string; label: string; multiline?: boolean }[] = [
  { key: 'total_attendees', label: 'Total Attendees' },
  { key: 'personnel_deployed', label: 'Personnel Deployed' },
  { key: 'incidents_reported', label: 'Incidents Reported' },
  { key: 'arrests_made', label: 'Arrests Made' },
  { key: 'medical_cases', label: 'Medical Cases' },
  { key: 'vehicles_on_ground', label: 'Vehicles on Ground' },
  { key: 'duration_hours', label: 'Duration (hours)' },
  { key: 'overall_rating', label: 'Overall Rating (1-5)' },
  { key: 'notable_incidents', label: 'Notable Incidents', multiline: true },
  { key: 'recommendations', label: 'Recommendations', multiline: true },
  { key: 'conclusion', label: 'Overall Conclusion', multiline: true },
];

const statusBadgeClass = (status?: string) => {
  switch ((status || '').toLowerCase()) {
    case 'active': return 'bg-green-100 text-green-800';
    case 'completed': return 'bg-blue-100 text-blue-800';
    case 'archived': return 'bg-gray-200 text-gray-700';
    case 'cancelled': return 'bg-red-100 text-red-800';
    default: return 'bg-gray-100 text-gray-600';
  }
};

interface OperationRow extends ApiOperation {
  incidentCount: number;
}

const OperationReports: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<OperationRow[]>([]);
  const [zones, setZones] = useState<ApiZone[]>([]);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [zoneFilter, setZoneFilter] = useState<string>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Detail modal
  const [selectedOp, setSelectedOp] = useState<OperationRow | null>(null);
  const [selectedIncidents, setSelectedIncidents] = useState<ApiIncident[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  // Mirrors EventSummaryScreen.tsx - web could previously only ever *view*
  // an existing summary, never fill one in or correct it (O-summary).
  const [isEditingSummary, setIsEditingSummary] = useState(false);
  const [summaryForm, setSummaryForm] = useState<Record<string, string>>({});
  const [savingSummary, setSavingSummary] = useState(false);

  const handleOpenEditSummary = () => {
    if (!selectedOp) return;
    const source = (selectedOp.event_summary as any) || {};
    const prefilled: Record<string, string> = {};
    SUMMARY_FIELDS.forEach(f => {
      if (source[f.key] !== undefined) prefilled[f.key] = String(source[f.key]);
    });
    setSummaryForm(prefilled);
    setIsEditingSummary(true);
  };

  const handleSaveSummary = async () => {
    if (!selectedOp) return;
    for (const f of SUMMARY_FIELDS) {
      if (f.multiline) continue;
      const val = summaryForm[f.key]?.trim();
      if (val && Number.isNaN(Number(val))) {
        alert(`"${f.label}" must be a number (you entered "${val}").`);
        return;
      }
    }
    setSavingSummary(true);
    try {
      const payload: Record<string, any> = {};
      SUMMARY_FIELDS.forEach(f => {
        const val = summaryForm[f.key]?.trim();
        if (val === undefined || val === '') return;
        payload[f.key] = f.multiline ? val : Number(val);
      });
      const res = await operationsApi.updateEventSummary(selectedOp.id, payload);
      if (!res.success) throw new Error((res as any).message || 'Failed to save summary.');
      setSelectedOp({ ...selectedOp, event_summary: payload });
      setIsEditingSummary(false);
      loadReports();
    } catch (err: any) {
      alert(err.message || 'Failed to save summary.');
    } finally {
      setSavingSummary(false);
    }
  };

  const loadReports = async () => {
    setLoading(true);
    setError(null);
    try {
      const hasFilters = statusFilter || zoneFilter || fromDate || toDate || searchTerm;
      const [opsRes, zonesRes] = await Promise.all([
        hasFilters
          ? operationsApi.searchOperations({
              name: searchTerm || undefined,
              status: statusFilter || undefined,
              zone_id: zoneFilter ? Number(zoneFilter) : undefined,
              from: fromDate ? new Date(fromDate).toISOString() : undefined,
              to: toDate ? new Date(toDate).toISOString() : undefined,
            })
          : operationsApi.getAllOperations(),
        operationsApi.getAllZones(),
      ]);

      // searchOperations answers {data: {operations, total}}; getAllOperations a bare list.
      const opsData: any = opsRes.data;
      const operations: ApiOperation[] = opsRes.success
        ? (Array.isArray(opsData) ? opsData : opsData?.operations || [])
        : [];
      setZones(zonesRes.success ? zonesRes.data : []);

      // Fetch incident counts per operation (bounded by how many operations exist for this org).
      const withIncidentCounts = await Promise.all(
        operations.map(async (op) => {
          try {
            const incidentsRes = await operationsApi.getOperationIncidents(op.id);
            const count = incidentsRes.success && Array.isArray(incidentsRes.data) ? incidentsRes.data.length : 0;
            return { ...op, incidentCount: count };
          } catch {
            return { ...op, incidentCount: 0 };
          }
        })
      );

      setRows(withIncidentCounts);
    } catch (err: any) {
      console.error('Failed to load operation reports:', err);
      setError(err.message || 'Failed to load operation reports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    loadReports();
  };

  const handleClearFilters = () => {
    setSearchTerm('');
    setStatusFilter('');
    setZoneFilter('');
    setFromDate('');
    setToDate('');
    setTimeout(loadReports, 0);
  };

  const handleViewOperation = async (op: OperationRow) => {
    setSelectedOp(op);
    setLoadingDetail(true);
    try {
      const res = await operationsApi.getOperationIncidents(op.id);
      setSelectedIncidents(res.success && Array.isArray(res.data) ? res.data : []);
    } catch {
      setSelectedIncidents([]);
    } finally {
      setLoadingDetail(false);
    }
  };

  // Deep link from Operation Control / History ("Add Summary" / "View Summary"):
  // ?opId=<id> opens that operation's details once the list has loaded.
  const [deepLinked, setDeepLinked] = useState(false);
  useEffect(() => {
    if (deepLinked || loading || rows.length === 0) return;
    setDeepLinked(true);
    const id = new URLSearchParams(window.location.search).get('opId');
    const op = id ? rows.find((r) => String(r.id) === id) : undefined;
    if (op) handleViewOperation(op);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, loading]);

  const kpis = useMemo(() => {
    const total = rows.length;
    const active = rows.filter((r) => (r.status || '').toLowerCase() === 'active').length;
    const completed = rows.filter((r) => (r.status || '').toLowerCase() === 'completed').length;
    const archived = rows.filter((r) => (r.status || '').toLowerCase() === 'archived').length;
    const cancelled = rows.filter((r) => (r.status || '').toLowerCase() === 'cancelled').length;
    const assigned = rows.filter((r) => !!r.gideon_id).length;
    const unassigned = total - assigned;
    const withSummary = rows.filter((r) => r.event_summary && Object.keys(r.event_summary).length > 0).length;
    const totalIncidents = rows.reduce((sum, r) => sum + r.incidentCount, 0);

    const completionRate = total > 0 ? Math.round(((completed + archived) / total) * 100) : 0;
    const summaryRate = total > 0 ? Math.round((withSummary / total) * 100) : 0;

    return { total, active, completed, archived, cancelled, assigned, unassigned, totalIncidents, completionRate, summaryRate };
  }, [rows]);

  const topByIncidents = useMemo(() => {
    return [...rows]
      .filter((r) => r.incidentCount > 0)
      .sort((a, b) => b.incidentCount - a.incidentCount)
      .slice(0, 5);
  }, [rows]);

  const maxIncidents = topByIncidents[0]?.incidentCount || 1;

  const handleExport = () => {
    exportToCsv(
      'operation-reports',
      rows.map((op) => ({
        id: op.id,
        name: op.name,
        venue: op.venue,
        event_date: op.event_date,
        status: op.status,
        zone: op.operational_zone?.name || '',
        assigned_gideon_id: op.gideon_id || '',
        incidents: op.incidentCount,
        has_summary: op.event_summary && Object.keys(op.event_summary).length > 0 ? 'yes' : 'no',
      }))
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
        <span className="ml-3 text-gray-600">Loading Operation Reports...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-center text-red-600">
        <p>Error: {error}</p>
        <Button onClick={loadReports} className="mt-4">Try Again</Button>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center flex-shrink-0">
            <FileBarChart className="w-5 h-5 text-gray-900" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Operation Reports</h1>
        </div>
        <Button
          variant="outline"
          className="text-gray-600 border-gray-300 hover:bg-gray-900"
          onClick={handleExport}
        >
          Export CSV
        </Button>
      </div>

      {/* Filters */}
      <form onSubmit={handleApplyFilters} className="bg-white rounded-lg border border-gray-200 p-4 mb-6 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div className="md:col-span-1">
            <label className="block text-xs font-medium text-gray-600 mb-1">Search</label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Name or venue..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 w-full"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md text-sm text-gray-900 focus:outline-none focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">All statuses</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Zone</label>
            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md text-sm text-gray-900 focus:outline-none focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">All zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </div>
          <Input
            label="From"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="bg-white border-gray-300 text-gray-900"
          />
          <Input
            label="To"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="bg-white border-gray-300 text-gray-900"
          />
        </div>
        <div className="flex justify-end gap-2 mt-3">
          <Button type="button" variant="outline" size="sm" onClick={handleClearFilters} className="text-gray-600 border-gray-300">
            Clear
          </Button>
          <Button type="submit" size="sm" className="bg-gray-900 hover:bg-gray-800 text-white">
            Apply Filters
          </Button>
        </div>
      </form>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4 mb-6">
        {[
          { title: 'Total', value: kpis.total, icon: ClipboardList },
          { title: 'Active', value: kpis.active, icon: Activity },
          { title: 'Completed', value: kpis.completed, icon: CheckCircle2 },
          { title: 'Archived', value: kpis.archived, icon: Archive },
          { title: 'Cancelled', value: kpis.cancelled, icon: ShieldAlert },
          { title: 'Assigned', value: kpis.assigned, icon: UserCheck },
          { title: 'Unassigned', value: kpis.unassigned, icon: UserX },
        ].map((kpi) => (
          <div key={kpi.title} className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-gray-600">{kpi.title}</span>
              <kpi.icon className="w-4 h-4 text-gray-500" />
            </div>
            <div className="text-xl font-bold text-gray-900">{kpi.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Rate bars */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">Completion Rate</h3>
          <div className="flex items-center justify-between text-xs text-gray-600 mb-1">
            <span>Completed / Archived</span>
            <span>{kpis.completionRate}%</span>
          </div>
          <div className="w-full bg-gray-100 rounded-full h-2 mb-4">
            <div className="bg-blue-600 h-2 rounded-full" style={{ width: `${kpis.completionRate}%` }} />
          </div>

          <div className="flex items-center justify-between text-xs text-gray-600 mb-1">
            <span>Event Summary Completion</span>
            <span>{kpis.summaryRate}%</span>
          </div>
          <div className="w-full bg-gray-100 rounded-full h-2">
            <div className="bg-emerald-600 h-2 rounded-full" style={{ width: `${kpis.summaryRate}%` }} />
          </div>

          <div className="mt-4 text-xs text-gray-500">
            Total incidents across filtered operations: <span className="font-semibold text-gray-800">{kpis.totalIncidents}</span>
          </div>
        </div>

        {/* Top operations by incidents */}
        <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">Top Operations by Incidents</h3>
          {topByIncidents.length === 0 ? (
            <p className="text-sm text-gray-500">No incidents recorded for the current filter.</p>
          ) : (
            <div className="space-y-3">
              {topByIncidents.map((op) => (
                <div key={op.id} className="flex items-center gap-3">
                  <div className="w-40 truncate text-sm text-gray-700" title={op.name}>{op.name}</div>
                  <div className="flex-1 bg-gray-100 rounded-full h-3">
                    <div
                      className="bg-red-500 h-3 rounded-full"
                      style={{ width: `${(op.incidentCount / maxIncidents) * 100}%` }}
                    />
                  </div>
                  <div className="w-8 text-right text-sm font-semibold text-gray-900">{op.incidentCount}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Summary table */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h3 className="text-sm font-semibold text-gray-900">Operations Summary</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {['Name', 'Venue', 'Date', 'Zone', 'Status', 'Incidents', 'Summary', ''].map((h) => (
                  <th key={h} className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-sm text-gray-500">No operations match the current filters.</td>
                </tr>
              ) : (
                rows.map((op) => (
                  <tr key={op.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm text-gray-900">{op.name}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{op.venue}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{formatDate(op.event_date)}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{op.operational_zone?.name || '—'}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${statusBadgeClass(op.status)}`}>
                        {op.status || 'unknown'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">{op.incidentCount}</td>
                    <td className="px-4 py-3 text-sm">
                      {op.event_summary && Object.keys(op.event_summary).length > 0 ? (
                        <span className="text-emerald-700 text-xs font-medium">Yes</span>
                      ) : (
                        <span className="text-gray-400 text-xs">No</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="ghost" className="text-blue-600 hover:bg-blue-50" onClick={() => handleViewOperation(op)}>
                        View
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail modal */}
      {selectedOp && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-start mb-4 border-b pb-3">
              <div>
                <h3 className="text-lg font-bold text-gray-900">{selectedOp.name}</h3>
                <p className="text-sm text-gray-500">{selectedOp.venue} &middot; {formatDate(selectedOp.event_date)}</p>
              </div>
              <button onClick={() => { setSelectedOp(null); setIsEditingSummary(false); }}><X className="text-gray-500" /></button>
            </div>

            <div className="mb-4">
              <span className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${statusBadgeClass(selectedOp.status)}`}>
                {selectedOp.status || 'unknown'}
              </span>
            </div>

            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-semibold text-gray-900">Event Summary</h4>
              {!isEditingSummary && (
                <Button size="sm" variant="outline" className="text-gray-700 border-gray-300" onClick={handleOpenEditSummary}>
                  {selectedOp.event_summary && Object.keys(selectedOp.event_summary).length > 0 ? 'Edit' : 'Add Summary'}
                </Button>
              )}
            </div>
            {isEditingSummary ? (
              <div className="bg-gray-50 border rounded-lg p-3 mb-4 space-y-3">
                {SUMMARY_FIELDS.map(f => (
                  <div key={f.key}>
                    <label className="block text-xs font-medium text-gray-600 mb-1">{f.label}</label>
                    {f.multiline ? (
                      <textarea
                        rows={2}
                        value={summaryForm[f.key] || ''}
                        onChange={(e) => setSummaryForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded-md text-sm"
                      />
                    ) : (
                      <input
                        type="text"
                        value={summaryForm[f.key] || ''}
                        onChange={(e) => setSummaryForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded-md text-sm"
                      />
                    )}
                  </div>
                ))}
                <div className="flex justify-end gap-2 pt-2">
                  <Button size="sm" type="button" variant="outline" onClick={() => setIsEditingSummary(false)} className="text-gray-700 border-gray-300">Cancel</Button>
                  <Button size="sm" type="button" disabled={savingSummary} onClick={handleSaveSummary} className="bg-gray-900 hover:bg-gray-800 text-white">
                    {savingSummary ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null} Save
                  </Button>
                </div>
              </div>
            ) : selectedOp.event_summary && Object.keys(selectedOp.event_summary).length > 0 ? (
              <div className="bg-gray-50 border rounded-lg p-3 mb-4 space-y-1">
                {Object.entries(selectedOp.event_summary).map(([key, value]) => (
                  <div key={key} className="flex justify-between text-sm">
                    <span className="text-gray-500 capitalize">{key.replace(/_/g, ' ')}</span>
                    <span className="text-gray-900 font-medium">{String(value)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-500 mb-4">No event summary has been submitted for this operation yet.</p>
            )}

            <h4 className="text-sm font-semibold text-gray-900 mb-2">Incidents</h4>
            {loadingDetail ? (
              <div className="flex justify-center p-6"><Loader2 className="animate-spin h-6 w-6 text-blue-600" /></div>
            ) : selectedIncidents.length > 0 ? (
              <div className="space-y-2">
                {selectedIncidents.map((incident) => (
                  <div key={incident.id} className="border p-3 rounded-lg bg-gray-50">
                    <div className="flex justify-between items-start mb-1">
                      <div>
                        <p className="text-sm font-medium text-gray-900">{incident.type}</p>
                        <p className="text-xs text-gray-500">
                          {incident.creator?.firstname} {incident.creator?.lastname} &middot; {new Date(incident.created_at).toLocaleString()}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        incident.severity === 'critical' ? 'bg-red-100 text-red-800' :
                        incident.severity === 'moderate' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-700'
                      }`}>
                        {incident.severity}
                      </span>
                    </div>
                    <p className="text-sm text-gray-700">{incident.description}</p>
                    <span className="inline-block mt-2 text-xs text-gray-500">Status: {incident.status}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-500">No incidents recorded for this operation.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default OperationReports;
