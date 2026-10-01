import React, { useEffect, useMemo, useState } from 'react';
import {
  Layers,
  Search,
  Loader2,
  X,
  ClipboardList,
  Star,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { operationsApi, specialRolesApi, ApiOperation, ApiSpecialRoleAssignment } from '../../services/api';

// M&E read-only coverage of operationHistory, operationRoster and
// eventSummary (see frontend/src/utils/rolePermissions.ts
// monitoring_evaluation.allowedScreens). Reuses the same operationsApi /
// specialRolesApi calls Admin's OperationReports.tsx and LiveOperations.tsx
// use, but drops every edit/create/delete/status-change/summary-edit control
// - M&E's features block shows operationManagement: false, so this page
// only ever reads.
const formatDate = (dateString?: string) => {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return 'N/A';
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

const STATUS_OPTIONS = ['active', 'completed', 'archived', 'cancelled'] as const;

// Matches frontend/src/features/admin/screens/EventSummaryScreen.tsx's
// SUMMARY_FIELDS so a summary filled in from either app reads the same way
// here.
const SUMMARY_FIELDS: { key: string; label: string }[] = [
  { key: 'total_attendees', label: 'Total Attendees' },
  { key: 'personnel_deployed', label: 'Personnel Deployed' },
  { key: 'incidents_reported', label: 'Incidents Reported' },
  { key: 'arrests_made', label: 'Arrests Made' },
  { key: 'medical_cases', label: 'Medical Cases' },
  { key: 'vehicles_on_ground', label: 'Vehicles on Ground' },
  { key: 'duration_hours', label: 'Duration (hours)' },
  { key: 'overall_rating', label: 'Overall Rating (1-5)' },
  { key: 'notable_incidents', label: 'Notable Incidents' },
  { key: 'recommendations', label: 'Recommendations' },
  { key: 'conclusion', label: 'Overall Conclusion' },
];

// Mirrors OperationRosterScreen's ROLE_LABELS.
const ROLE_LABELS: Record<string, string> = {
  monitoring_evaluation: 'M&E',
  surveillance: 'Surveillance',
  access_control: 'Access Control',
  traffic_unit: 'Traffic Unit',
  crowd_control: 'Crowd Control',
  quick_response: 'Quick Response (QRF)',
  transport_lead: 'Transport Lead',
};
const roleLabel = (role: string) => ROLE_LABELS[role] || role;

const statusBadgeClass = (status?: string) => {
  switch ((status || '').toLowerCase()) {
    case 'active': return 'bg-green-100 text-green-800';
    case 'completed': return 'bg-blue-100 text-blue-800';
    case 'archived': return 'bg-gray-200 text-gray-700';
    case 'cancelled': return 'bg-red-100 text-red-800';
    default: return 'bg-gray-100 text-gray-600';
  }
};

const Operations: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [operations, setOperations] = useState<ApiOperation[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');

  const [selectedOp, setSelectedOp] = useState<ApiOperation | null>(null);
  const [activeTab, setActiveTab] = useState<'summary' | 'roster'>('summary');
  const [roster, setRoster] = useState<ApiSpecialRoleAssignment[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);

  const loadOperations = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = statusFilter || searchTerm
        ? await operationsApi.searchOperations({
            name: searchTerm || undefined,
            status: statusFilter || undefined,
          })
        : await operationsApi.getAllOperations();
      setOperations(res.success && Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load operations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOperations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    loadOperations();
  };

  const handleView = async (op: ApiOperation) => {
    setSelectedOp(op);
    setActiveTab('summary');
    setRoster([]);
    setLoadingRoster(true);
    try {
      const res = await specialRolesApi.getAssignments(op.id);
      setRoster(res.success && Array.isArray(res.data) ? res.data : []);
    } catch {
      setRoster([]);
    } finally {
      setLoadingRoster(false);
    }
  };

  const filteredLocal = useMemo(() => operations, [operations]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full p-10">
        <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
        <span className="ml-3 text-gray-600">Loading Operation History...</span>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
            <Layers className="w-5 h-5 text-gray-900" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Operation History</h1>
          <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">Read-only</span>
        </div>
      </div>

      <form onSubmit={handleApplyFilters} className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Search</label>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Name or venue..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 w-64"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-white border border-gray-300 rounded-md text-sm text-gray-900 focus:outline-none focus:ring-blue-500 focus:border-blue-500"
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
        </div>
        <Button type="submit" size="sm" className="bg-gray-900 hover:bg-gray-800 text-white">Apply</Button>
      </form>

      {error && <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>}

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {['Name', 'Venue', 'Date', 'Status', 'Summary', ''].map((h) => (
                  <th key={h} className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredLocal.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-gray-500">No operations found.</td></tr>
              ) : (
                filteredLocal.map((op) => (
                  <tr key={op.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm text-gray-900">{op.name}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{op.venue}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{formatDate(op.event_date)}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${statusBadgeClass(op.status)}`}>
                        {op.status || 'unknown'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {op.event_summary && Object.keys(op.event_summary).length > 0 ? (
                        <span className="text-emerald-700 text-xs font-medium">Submitted</span>
                      ) : (
                        <span className="text-gray-400 text-xs">None</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="ghost" className="text-blue-600 hover:bg-blue-50" onClick={() => handleView(op)}>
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

      {selectedOp && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-start mb-4 border-b pb-3">
              <div>
                <h3 className="text-lg font-bold text-gray-900">{selectedOp.name}</h3>
                <p className="text-sm text-gray-500">{selectedOp.venue} &middot; {formatDate(selectedOp.event_date)}</p>
              </div>
              <button onClick={() => setSelectedOp(null)}><X className="text-gray-500" /></button>
            </div>

            <div className="mb-4 flex items-center gap-2">
              <span className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${statusBadgeClass(selectedOp.status)}`}>
                {selectedOp.status || 'unknown'}
              </span>
              {selectedOp.operational_zone?.name && (
                <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700">
                  {selectedOp.operational_zone.name}
                </span>
              )}
            </div>

            <div className="flex border-b border-gray-200 mb-4">
              <button
                onClick={() => setActiveTab('summary')}
                className={`px-4 py-2 text-sm font-medium ${activeTab === 'summary' ? 'border-b-2 border-gray-900 text-gray-900' : 'text-gray-500'}`}
              >
                Event Summary
              </button>
              <button
                onClick={() => setActiveTab('roster')}
                className={`px-4 py-2 text-sm font-medium ${activeTab === 'roster' ? 'border-b-2 border-gray-900 text-gray-900' : 'text-gray-500'}`}
              >
                Roster
              </button>
            </div>

            {activeTab === 'summary' ? (
              selectedOp.event_summary && Object.keys(selectedOp.event_summary).length > 0 ? (
                <div className="bg-gray-50 border rounded-lg p-3 space-y-1">
                  {SUMMARY_FIELDS.filter((f) => (selectedOp.event_summary as any)[f.key] !== undefined).map((f) => (
                    <div key={f.key} className="flex justify-between text-sm gap-4">
                      <span className="text-gray-500">{f.label}</span>
                      <span className="text-gray-900 font-medium text-right">{String((selectedOp.event_summary as any)[f.key])}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500">No event summary has been submitted for this operation yet.</p>
              )
            ) : loadingRoster ? (
              <div className="flex justify-center p-6"><Loader2 className="animate-spin h-6 w-6 text-blue-600" /></div>
            ) : roster.length > 0 ? (
              <div className="space-y-2">
                {roster.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between border p-3 rounded-lg bg-gray-50">
                    <div className="flex items-center gap-2">
                      {entry.is_lead && <Star className="w-4 h-4 text-amber-500" />}
                      <div>
                        <p className="text-sm font-medium text-gray-900">
                          {entry.user?.firstname} {entry.user?.lastname}
                        </p>
                        <p className="text-xs text-gray-500">{roleLabel(entry.role)}{entry.is_lead ? ' · Team Lead' : ''}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center text-sm text-gray-500 py-6">
                <ClipboardList className="w-8 h-8 mx-auto text-gray-300 mb-2" />
                No roster has been assigned for this operation yet.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Operations;
