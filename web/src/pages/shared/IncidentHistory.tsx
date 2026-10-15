import React, { useState, useEffect, useMemo } from 'react';
import { AlertTriangle, Search, Loader2, ShieldCheck, Clock, PenLine, User } from 'lucide-react';
import { incidentApi, ApiIncident } from '../../services/api';

const getSeverityClasses = (severity: string): string => {
  switch ((severity || '').toLowerCase()) {
    case 'critical': return 'text-red-700 bg-red-100 border-red-200';
    case 'moderate': return 'text-amber-700 bg-amber-100 border-amber-200';
    default: return 'text-blue-700 bg-blue-100 border-blue-200';
  }
};

interface IncidentHistoryProps {
  /** Which report_type to scope the list to. Omit for the full force audit. */
  reportType?: 'traffic' | 'surveillance';
  subtitle: string;
}

// Mirrors frontend/src/features/traffic_unit/screens/IncidentHistoryScreen.tsx
// exactly - the same shared screen reached from every role's "Incident
// History" entry (traffic_unit, surveillance, and everyone else who gets
// the unfiltered "Full Force Audit"). Scoping is passed in by the caller
// rather than detected, since web splits roles into separate layouts
// instead of one role-switched screen.
const IncidentHistory: React.FC<IncidentHistoryProps> = ({ reportType, subtitle }) => {
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterSeverity, setFilterSeverity] = useState<string | null>(null);

  useEffect(() => {
    incidentApi.getIncidents()
      .then(res => {
        if (res.success) {
          setIncidents(res.data);
        } else {
          setError('Failed to load incident history.');
        }
      })
      .catch(err => setError(err.message || 'Failed to load incident history.'))
      .finally(() => setLoading(false));
  }, []);

  const filteredIncidents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return incidents
      .filter(inc => {
        const scopeMatch = !reportType || inc.report_type === reportType;
        const severityMatch = !filterSeverity || inc.severity === filterSeverity;
        const searchMatch = !q ||
          (inc.incident_code || '').toLowerCase().includes(q) ||
          (inc.type || '').toLowerCase().includes(q) ||
          (inc.description || '').toLowerCase().includes(q);
        return scopeMatch && severityMatch && searchMatch;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [incidents, searchTerm, reportType, filterSeverity]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-red-100 rounded-lg flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Incident History</h1>
            <p className="text-sm text-gray-600">{subtitle}</p>
          </div>
        </div>
        <div data-tour="me.incident_search" className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            placeholder="Search incident logs..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      <div data-tour="me.incident_severity" className="flex flex-wrap gap-2">
        {[null, 'critical', 'moderate', 'minor'].map(sev => (
          <button
            key={sev || 'all'}
            onClick={() => setFilterSeverity(sev)}
            className={`px-4 py-2 rounded-full text-xs font-extrabold border ${
              filterSeverity === sev
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
            }`}
          >
            {sev ? sev.toUpperCase() : 'ALL'}
          </button>
        ))}
      </div>

      <h2 className="text-lg font-bold text-gray-900">Incidents ({filteredIncidents.length})</h2>

      {loading ? (
        <div className="flex justify-center h-64 items-center"><Loader2 className="animate-spin w-8 h-8 text-gray-500" /></div>
      ) : error ? (
        <div className="p-4 bg-red-50 text-red-700 rounded-md border border-red-200">{error}</div>
      ) : filteredIncidents.length === 0 ? (
        <div className="flex flex-col items-center gap-3 p-10 text-gray-500">
          <ShieldCheck className="w-12 h-12" />
          <p className="font-bold text-center">No logs matching search criteria</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredIncidents.map(inc => {
            const reporter = [inc.creator?.firstname, inc.creator?.lastname].filter(Boolean).join(' ');
            return (
              <div key={inc.id} className="p-4 bg-white rounded-2xl border border-gray-200">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium border uppercase ${getSeverityClasses(inc.severity)}`}>
                    {inc.severity}
                  </span>
                  <span className="text-[11px] font-extrabold text-gray-500 truncate max-w-[40%]">#{inc.incident_code}</span>
                  {(inc.status || '').toLowerCase() === 'closed' && (
                    <span className="px-2 py-0.5 rounded text-xs font-medium border uppercase text-green-700 bg-green-100 border-green-200">
                      RESOLVED
                    </span>
                  )}
                </div>
                <p className="text-base font-extrabold text-gray-900 mb-1.5">{inc.type}</p>
                <p className="text-sm text-gray-600 line-clamp-3">{inc.description}</p>
                <div className="flex flex-wrap gap-4 mt-3 pt-3 border-t border-gray-200 text-[11px] font-bold text-gray-500">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    {new Date(inc.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  {reporter && (
                    <span className="flex items-center gap-1.5">
                      <PenLine className="w-3.5 h-3.5" /> Reported by {reporter}
                    </span>
                  )}
                  {inc.name_of_responder && (
                    <span className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5" /> {inc.name_of_responder}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default IncidentHistory;
