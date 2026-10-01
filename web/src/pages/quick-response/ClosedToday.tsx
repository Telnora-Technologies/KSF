import React, { useEffect, useState } from 'react';
import { CheckCircle, Clock, Gauge, Loader2 } from 'lucide-react';
import { incidentApi, ApiClosedTodayIncident } from '../../services/api';

interface ClosedTodayProps {
  onOpenIncident: (incidentId: number) => void;
}

const formatTime = (dateString?: string) => {
  if (!dateString) return 'N/A';
  try {
    return new Date(dateString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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

const ClosedToday: React.FC<ClosedTodayProps> = ({ onOpenIncident }) => {
  const [items, setItems] = useState<ApiClosedTodayIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    incidentApi.getClosedTodayIncidents()
      .then(res => {
        if (res.success) {
          setItems(res.data || []);
        } else {
          setError('Failed to fetch closed-today incidents.');
        }
      })
      .catch(err => setError(err.message || 'Failed to fetch closed-today incidents.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
          <CheckCircle className="w-5 h-5 text-green-600" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Closed Today</h1>
      </div>

      <div className="bg-green-50 border border-green-200 rounded-lg p-4 flex items-center gap-3">
        <CheckCircle className="w-6 h-6 text-green-600" />
        <span className="text-green-800 font-medium">{items.length} incident(s) closed today</span>
      </div>

      {error && (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
          <span className="ml-2 text-gray-500">Loading...</span>
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm divide-y divide-gray-200">
          {items.length === 0 ? (
            <p className="p-6 text-center text-gray-500">No incidents closed today.</p>
          ) : (
            items.map(({ incident, response_duration }) => (
              <button
                key={incident.id}
                onClick={() => onOpenIncident(incident.id)}
                className="w-full p-4 flex items-center justify-between gap-4 text-left hover:bg-gray-50 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-semibold text-gray-900 truncate">{incident.type}</span>
                    <span className={`px-2 py-0.5 rounded text-xs font-medium border uppercase ${getSeverityClasses(incident.severity)}`}>
                      {incident.severity}
                    </span>
                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700 border border-green-200">
                      {incident.resolution_type || 'Closed'}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 truncate">{incident.description}</p>
                  <div className="flex items-center gap-4 mt-1">
                    <span className="text-xs text-gray-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Closed: {formatTime(incident.time_resolved)}
                    </span>
                    <span className="text-xs text-gray-400 flex items-center gap-1">
                      <Gauge className="w-3 h-3" /> Response: {response_duration || 'N/A'}
                    </span>
                    {incident.name_of_responder && (
                      <span className="text-xs text-gray-400">Responder: {incident.name_of_responder}</span>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default ClosedToday;
