import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock, MapPin, ChevronRight, Loader2, Search } from 'lucide-react';
import { incidentApi, ApiIncident } from '../../services/api';

interface AssignedIncidentsProps {
  onOpenIncident: (incidentId: number) => void;
}

const formatDate = (dateString?: string) => {
  if (!dateString) return '';
  try {
    return new Date(dateString).toLocaleString();
  } catch {
    return dateString;
  }
};

const getSeverityClasses = (severity: string): string => {
  switch (severity?.toLowerCase()) {
    case 'critical': return 'text-red-700 bg-red-100 border-red-200';
    case 'moderate': return 'text-orange-700 bg-orange-100 border-orange-200';
    case 'minor': return 'text-green-700 bg-green-100 border-green-200';
    default: return 'text-gray-700 bg-gray-100 border-gray-200';
  }
};

const AssignedIncidents: React.FC<AssignedIncidentsProps> = ({ onOpenIncident }) => {
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    setLoading(true);
    incidentApi.getQRFAssignedIncidents()
      .then(res => {
        if (res.success) {
          setIncidents(res.data || []);
        } else {
          setError('Failed to fetch assigned incidents.');
        }
      })
      .catch(err => setError(err.message || 'Failed to fetch assigned incidents.'))
      .finally(() => setLoading(false));
  }, []);

  const filtered = incidents.filter(inc => {
    const q = searchTerm.toLowerCase();
    if (!q) return true;
    return (
      inc.type?.toLowerCase().includes(q) ||
      inc.description?.toLowerCase().includes(q) ||
      inc.incident_code?.toLowerCase().includes(q) ||
      inc.incident_location?.address?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-red-100 rounded-lg flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Assigned Incidents</h1>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search incidents..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
          <span className="ml-2 text-gray-500">Loading incidents...</span>
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm divide-y divide-gray-200">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-gray-500">No assigned incidents found.</p>
          ) : (
            filtered.map((inc) => (
              <button
                key={inc.id}
                onClick={() => onOpenIncident(inc.id)}
                className="w-full p-4 flex items-center justify-between gap-4 text-left hover:bg-gray-50 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-semibold text-gray-900 truncate">{inc.type}</span>
                    <span className="text-xs font-mono text-gray-400">{inc.incident_code}</span>
                    <span className={`px-2 py-0.5 rounded text-xs font-medium border uppercase ${getSeverityClasses(inc.severity)}`}>
                      {inc.severity}
                    </span>
                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-700 border border-blue-200">
                      {inc.qrf_status || 'Pending'}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 truncate">{inc.description}</p>
                  <div className="flex items-center gap-4 mt-1">
                    <span className="text-xs text-gray-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {formatDate(inc.created_at)}
                    </span>
                    {inc.incident_location?.address && (
                      <span className="text-xs text-gray-400 flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3" /> {inc.incident_location.address}
                      </span>
                    )}
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-gray-400 flex-shrink-0" />
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default AssignedIncidents;
