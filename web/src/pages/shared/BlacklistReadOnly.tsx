import React, { useState, useEffect, useMemo } from 'react';
import { UserX, Search, X, Eye, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import Button from '../../components/ui/Button';
import { blacklistApi, ApiBlacklistEntry } from '../../services/api';

const formatDate = (dateString: string) => {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'Invalid Date';
    return date.toLocaleString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return dateString;
  }
};

const threatBadge = (level: string) => {
  const map: Record<string, string> = {
    Low: 'bg-gray-100 text-gray-700',
    Medium: 'bg-amber-100 text-amber-800',
    High: 'bg-orange-100 text-orange-800',
    Critical: 'bg-red-100 text-red-800',
  };
  return <span className={`inline-block px-2 py-0.5 text-xs rounded-full font-medium ${map[level] || map.Low}`}>{level}</span>;
};

interface BlacklistReadOnlyProps {
  /** Shown under the page title, e.g. "Outsiders barred from the organization (read-only)". */
  subtitle?: string;
}

// Read-only counterpart to the phone's shared BlacklistScreen.tsx, used by
// every role that can only VIEW the blacklist (conductor, crowd_control,
// traffic_unit, quick_response, surveillance - only Admin and Monitoring &
// Evaluation can add/edit/remove/bulk-import, see admin/PerformanceAnalytics.tsx).
// Search, status filter, stats row, threat/status badges and the details
// view all mirror what every role sees on phone; there is no add/edit/
// remove/bulk UI here at all, matching the backend's write-gate
// (AuthMiddlewareAdminOrMonitoring on pkg/blacklist's write routes).
const BlacklistReadOnly: React.FC<BlacklistReadOnlyProps> = ({ subtitle = 'Outsiders barred from the organization (read-only)' }) => {
  const [blacklist, setBlacklist] = useState<ApiBlacklistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [activeEntry, setActiveEntry] = useState<ApiBlacklistEntry | null>(null);

  useEffect(() => {
    const fetchBlacklist = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await blacklistApi.getBlacklistedUsers();
        if (res.success && Array.isArray(res.data)) {
          setBlacklist(res.data);
        } else {
          throw new Error('Failed to fetch blacklist');
        }
      } catch (err) {
        console.error('Failed to fetch blacklist:', err);
        setError('Failed to load the blacklist. Please try again.');
      } finally {
        setLoading(false);
      }
    };
    fetchBlacklist();
  }, []);

  const stats = useMemo(() => {
    const total = blacklist.length;
    const active = blacklist.filter(e => e.is_active).length;
    const highRisk = blacklist.filter(e => e.threat_level === 'High' || e.threat_level === 'Critical').length;
    return { total, active, highRisk };
  }, [blacklist]);

  const filteredBlacklist = useMemo(() => {
    return blacklist.filter(entry => {
      if (statusFilter === 'active' && !entry.is_active) return false;
      if (statusFilter === 'inactive' && entry.is_active) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        entry.name?.toLowerCase().includes(q) ||
        entry.reason?.toLowerCase().includes(q) ||
        entry.identification?.toLowerCase().includes(q) ||
        entry.other_user?.name?.toLowerCase().includes(q)
      );
    });
  }, [blacklist, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <UserX className="w-5 h-5 text-gray-900" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Blacklist</h1>
          <p className="text-sm text-gray-500">{subtitle}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-sm text-gray-500">Total Entries</div>
          <div className="text-2xl font-bold text-gray-900">{stats.total}</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-sm text-gray-500 flex items-center"><ShieldCheck className="w-4 h-4 mr-1" />Active</div>
          <div className="text-2xl font-bold text-gray-900">{stats.active}</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-sm text-gray-500 flex items-center"><ShieldAlert className="w-4 h-4 mr-1" />High Risk</div>
          <div className="text-2xl font-bold text-red-600">{stats.highRisk}</div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name, reason or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <div className="flex items-center bg-white border border-gray-200 rounded-md overflow-hidden self-start">
          {(['all', 'active', 'inactive'] as const).map(f => (
            <button
              key={f}
              onClick={() => setStatusFilter(f)}
              className={`px-3 py-2 text-sm capitalize ${statusFilter === f ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center items-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
        </div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
          <div className="min-w-[800px]">
            <div className="grid grid-cols-6 gap-4 px-6 py-4 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
              <div className="col-span-2">Name</div>
              <div>Threat Level</div>
              <div>Status</div>
              <div>Date Added</div>
              <div className="text-right">Actions</div>
            </div>
            <div className="divide-y divide-gray-200">
              {filteredBlacklist.length === 0 ? (
                <p className="text-center text-gray-500 py-8">
                  {blacklist.length === 0 ? 'The blacklist is currently empty.' : 'No entries match your search/filter.'}
                </p>
              ) : (
                filteredBlacklist.map(entry => (
                  <div key={entry.id} className="grid grid-cols-6 gap-4 px-6 py-4 items-center">
                    <div className="col-span-2 flex items-center space-x-3">
                      <img
                        src={entry.other_user?.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(entry.name || 'Unknown')}&background=e2e8f0&color=334155`}
                        alt="avatar"
                        className="w-8 h-8 rounded-full"
                      />
                      <div>
                        <div className="text-sm font-medium text-gray-900">{entry.name}</div>
                        <div className="text-xs text-gray-600">{entry.reason}</div>
                      </div>
                    </div>
                    <div>{threatBadge(entry.threat_level)}</div>
                    <div>
                      <span className={`inline-block px-2 py-0.5 text-xs rounded-full font-medium ${entry.is_active ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-600'}`}>
                        {entry.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <div className="text-sm text-gray-700">{formatDate(entry.created_at)}</div>
                    <div className="text-right">
                      <Button title="View Details" size="sm" variant="ghost" className="text-gray-600 hover:text-gray-900 hover:bg-gray-100" onClick={() => setActiveEntry(entry)}>
                        <Eye className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeEntry && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-lg mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Blacklist Entry Details</h3>
              <Button variant="ghost" size="sm" onClick={() => setActiveEntry(null)}><X className="w-4 h-4" /></Button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex items-center space-x-3">
                <img src={activeEntry.other_user?.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(activeEntry.name)}&background=e2e8f0&color=334155`} alt="avatar" className="w-12 h-12 rounded-full" />
                <div>
                  <div className="font-semibold text-gray-900">{activeEntry.name}</div>
                  <div className="flex items-center space-x-2 mt-1">
                    {threatBadge(activeEntry.threat_level)}
                    <span className={`inline-block px-2 py-0.5 text-xs rounded-full font-medium ${activeEntry.is_active ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-600'}`}>
                      {activeEntry.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><span className="text-gray-500">Type</span><div className="font-medium capitalize">{activeEntry.blacklist_type}</div></div>
                <div><span className="text-gray-500">Identification</span><div className="font-medium">{activeEntry.identification || 'N/A'}</div></div>
                <div><span className="text-gray-500">Contact</span><div className="font-medium">{activeEntry.contact || activeEntry.other_user?.contact || 'N/A'}</div></div>
                <div><span className="text-gray-500">Incident Date</span><div className="font-medium">{activeEntry.incident_date || 'N/A'}</div></div>
                <div><span className="text-gray-500">Incident Location</span><div className="font-medium">{activeEntry.incident_location || 'N/A'}</div></div>
                <div><span className="text-gray-500">Date Added</span><div className="font-medium">{formatDate(activeEntry.created_at)}</div></div>
              </div>
              <div>
                <span className="text-gray-500">Reason</span>
                <div className="font-medium whitespace-pre-wrap">{activeEntry.reason}</div>
              </div>
              {activeEntry.notes && (
                <div>
                  <span className="text-gray-500">Notes</span>
                  <div className="font-medium whitespace-pre-wrap">{activeEntry.notes}</div>
                </div>
              )}
            </div>
            <div className="mt-6 flex justify-end">
              <Button variant="outline" onClick={() => setActiveEntry(null)} className="text-gray-700 border-gray-300 hover:bg-gray-50">Close</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BlacklistReadOnly;
