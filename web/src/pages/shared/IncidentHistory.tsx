import React, { useState, useEffect, useMemo } from 'react';
import { History, Search, Loader2, AlertCircle, CheckCircle, Clock } from 'lucide-react';
import { incidentApi, ApiIncident } from '../../services/api';

const formatDate = (dateString: string) => {
  try {
    return new Date(dateString).toLocaleString();
  } catch {
    return dateString;
  }
};

const getStatusIcon = (status: string) => {
  switch (status.toLowerCase()) {
    case 'open': return <AlertCircle className="w-4 h-4 text-red-600" />;
    case 'in progress': return <Clock className="w-4 h-4 text-yellow-600" />;
    case 'closed': return <CheckCircle className="w-4 h-4 text-green-600" />;
    default: return <AlertCircle className="w-4 h-4 text-gray-500" />;
  }
};

const getSeverityClasses = (severity: string): string => {
  switch (severity.toLowerCase()) {
    case 'critical': return 'text-red-700 bg-red-100 border-red-200';
    case 'moderate': return 'text-orange-700 bg-orange-100 border-orange-200';
    case 'minor': return 'text-green-700 bg-green-100 border-green-200';
    default: return 'text-gray-700 bg-gray-100 border-gray-200';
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
    let list = reportType ? incidents.filter(inc => inc.report_type === reportType) : incidents;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      list = list.filter(inc =>
        inc.type.toLowerCase().includes(q) ||
        inc.description.toLowerCase().includes(q) ||
        inc.incident_code?.toLowerCase().includes(q) ||
        inc.incident_location?.address?.toLowerCase().includes(q)
      );
    }
    return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [incidents, searchTerm, reportType]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center flex-shrink-0">
            <History className="w-5 h-5 text-gray-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Incident History</h1>
            <p className="text-sm text-gray-600">{subtitle}</p>
          </div>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            placeholder="Search history..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center h-64 items-center"><Loader2 className="animate-spin w-8 h-8 text-gray-500" /></div>
      ) : error ? (
        <div className="p-4 bg-red-50 text-red-700 rounded-md border border-red-200">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm divide-y divide-gray-200">
          {filteredIncidents.length === 0 ? (
            <p className="p-8 text-center text-gray-500">No incidents found.</p>
          ) : (
            filteredIncidents.map(inc => (
              <div key={inc.id} className="p-4 hover:bg-gray-50 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    {getStatusIcon(inc.status)}
                    <span className="text-sm font-semibold text-gray-900">{inc.incident_code}</span>
                    <span className={`px-2 py-0.5 rounded text-xs font-medium border uppercase ${getSeverityClasses(inc.severity)}`}>
                      {inc.severity}
                    </span>
                  </div>
                  <span className="text-xs text-gray-500">{formatDate(inc.created_at)}</span>
                </div>
                <p className="text-sm text-gray-600 mt-2">{inc.description}</p>
                <div className="mt-1 text-xs text-gray-400">
                  {inc.type} &middot; {inc.incident_location?.address || 'No location'} &middot; Status: {inc.status}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default IncidentHistory;
