import React, { useEffect, useState } from 'react';
import { List, Loader2, Search } from 'lucide-react';
import { incidentApi, ApiIncident } from '../../services/api';

interface AssignedIncidentsProps {
  onOpenIncident: (incidentId: number) => void;
}

// Mirrors frontend/app/(app)/qrfIncidentHistory.tsx: StatusBadge shows the
// incident status, coloured by severity (critical red, moderate amber, else blue).
const getBadgeClasses = (severity: string): string => {
  switch (severity?.toLowerCase()) {
    case 'critical': return 'text-red-700 bg-red-100 border-red-200';
    case 'moderate': return 'text-amber-700 bg-amber-100 border-amber-200';
    default: return 'text-blue-700 bg-blue-100 border-blue-200';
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
          <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center flex-shrink-0">
            <List className="w-5 h-5 text-blue-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Incident History</h1>
            <p className="text-sm text-gray-600">QRF Assignments</p>
          </div>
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
        </div>
      ) : filtered.length === 0 ? (
        <p className="p-10 text-center text-gray-500 text-base">No incident history</p>
      ) : (
        <div className="space-y-3">
          {filtered.map((inc) => (
            <button
              key={inc.id}
              onClick={() => onOpenIncident(inc.id)}
              className="w-full p-4 text-left bg-white rounded-xl border border-gray-200 hover:bg-gray-50 transition-colors"
            >
              <div className="flex items-center justify-between mb-2 gap-2">
                <span className="text-xs font-semibold text-gray-500">#{inc.incident_code}</span>
                <span className={`px-2 py-0.5 rounded text-xs font-medium border uppercase ${getBadgeClasses(inc.severity)}`}>
                  {inc.status}
                </span>
              </div>
              <p className="text-base font-bold text-gray-900 mb-1">{inc.type}</p>
              <p className="text-sm text-gray-600 mb-2 line-clamp-2">{inc.description}</p>
              <p className="text-xs text-gray-500">{new Date(inc.created_at).toLocaleDateString()}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default AssignedIncidents;
