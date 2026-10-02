import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { History, Search, Loader2, RefreshCw } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { incidentApi, ApiIncident } from '../../services/api';

const severityColors: Record<string, string> = {
  critical: 'bg-red-100 text-red-700',
  moderate: 'bg-amber-100 text-amber-700',
  minor: 'bg-green-100 text-green-700',
};

const statusColors: Record<string, string> = {
  Open: 'bg-blue-100 text-blue-700',
  'In Progress': 'bg-amber-100 text-amber-700',
  Resolved: 'bg-green-100 text-green-700',
  Closed: 'bg-gray-100 text-gray-600',
};

// Mirrors frontend/app/(app)/accessControlIncidents.tsx exactly - a
// distinct screen from the shared IncidentHistoryScreen, with its own
// Mine/All toggle (My Reports = this user's own submissions via
// getIncidentsByUser; All = every incident, unfiltered by report_type
// despite the "All (Access Control)" label - that's the phone screen's
// own behavior, not a web-side filtering bug) and severity chips.
const AccessControlIncidentHistory: React.FC = () => {
  const { user } = useAuth();
  const [viewMode, setViewMode] = useState<'mine' | 'all'>('mine');
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSeverity, setFilterSeverity] = useState<string | null>(null);

  const fetchIncidents = useCallback(async () => {
    setLoading(true);
    try {
      const res = viewMode === 'mine' && user
        ? await incidentApi.getIncidentsByUser(Number(user.id))
        : await incidentApi.getIncidents();
      setIncidents(res.success && Array.isArray(res.data) ? res.data : []);
    } catch {
      setIncidents([]);
    } finally {
      setLoading(false);
    }
  }, [viewMode, user]);

  useEffect(() => {
    fetchIncidents();
  }, [fetchIncidents]);

  const filteredIncidents = useMemo(() => {
    const lower = searchQuery.toLowerCase();
    return incidents.filter(inc => {
      const severityMatch = !filterSeverity || inc.severity === filterSeverity;
      const searchMatch = !lower ||
        inc.incident_code?.toLowerCase().includes(lower) ||
        inc.type?.toLowerCase().includes(lower) ||
        inc.description?.toLowerCase().includes(lower);
      return severityMatch && searchMatch;
    });
  }, [incidents, searchQuery, filterSeverity]);

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
            <History className="w-5 h-5 text-gray-700" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Incident History</h1>
        </div>
        <button onClick={fetchIncidents} className="p-2 rounded-lg hover:bg-gray-100 text-gray-600" title="Refresh">
          <RefreshCw className="w-5 h-5" />
        </button>
      </div>

      <div className="flex gap-2">
        {(['mine', 'all'] as const).map(mode => (
          <button
            key={mode}
            onClick={() => setViewMode(mode)}
            className={`flex-1 py-2.5 rounded-lg text-sm font-bold border transition-colors ${viewMode === mode ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-300'}`}
          >
            {mode === 'mine' ? 'My Reports' : 'All (Access Control)'}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          placeholder="Search incidents..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-9 pr-4 py-2 bg-white text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <div className="flex gap-2">
        {(['all', 'critical', 'moderate', 'minor'] as const).map(s => {
          const selected = s === 'all' ? !filterSeverity : filterSeverity === s;
          return (
            <button
              key={s}
              onClick={() => setFilterSeverity(s === 'all' ? null : s)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize border ${selected ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-300'}`}
            >
              {s}
            </button>
          );
        })}
      </div>

      <p className="text-xs text-gray-500">
        Showing {filteredIncidents.length} of {incidents.length} {viewMode === 'mine' ? 'of your incidents' : 'incidents'}
      </p>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : filteredIncidents.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          <History className="w-10 h-10 mx-auto mb-3 text-gray-300" />
          <p className="font-semibold text-gray-700">No incidents found</p>
          <p className="text-sm mt-1">{searchQuery || filterSeverity ? 'Try adjusting your filters' : 'Create your first incident report'}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredIncidents.map(inc => (
            <div key={inc.id} className="bg-white rounded-lg border border-gray-200 p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${severityColors[inc.severity] || 'bg-gray-100 text-gray-600'}`}>{inc.severity}</span>
                  <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${statusColors[inc.status] || 'bg-gray-100 text-gray-600'}`}>{inc.status || 'Open'}</span>
                </div>
                <span className="text-xs text-gray-400 font-mono">#{inc.incident_code}</span>
              </div>
              <div className="text-sm font-bold text-gray-900 uppercase">{(inc.type || '').replace(/_/g, ' ')}</div>
              <p className="text-sm text-gray-600 mt-1">{inc.description || 'No description'}</p>
              {inc.incident_location?.address && (
                <p className="text-xs text-blue-600 mt-2">{inc.incident_location.address}</p>
              )}
              {inc.creator && (
                <p className="text-xs text-gray-500 mt-1">Reported by {inc.creator.firstname} {inc.creator.lastname}</p>
              )}
              <div className="flex items-center justify-between mt-3 pt-2 border-t border-gray-100 text-xs text-gray-500">
                <span>{inc.created_at ? new Date(inc.created_at).toLocaleString() : 'Unknown time'}</span>
                {inc.media_urls && <span>Has Media</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AccessControlIncidentHistory;
