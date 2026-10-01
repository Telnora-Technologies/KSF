import React, { useEffect, useState, useMemo } from 'react';
import { Eye, AlertTriangle, Loader2, Search } from 'lucide-react';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
import { incidentApi, ApiIncident } from '../../services/api';

// Mirrors the phone's SurveillanceLogScreen - "Eyes on the Field". The
// ApiIncident model carries a report_type field ('surveillance',
// 'access_control', 'crowd_control', etc.) set when the report is filed,
// so this filters the shared incidentApi.getIncidents() feed down to
// surveillance-sourced observations only (reports made from TagIncident.tsx
// and Scanner.tsx here both set report_type: 'surveillance').
const severityBadge = (severity: ApiIncident['severity']) => {
  const map: Record<ApiIncident['severity'], string> = {
    critical: 'bg-red-100 text-red-700',
    moderate: 'bg-amber-100 text-amber-700',
    minor: 'bg-gray-100 text-gray-600',
  };
  return <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${map[severity]}`}>{severity}</span>;
};

const SurveillanceLog: React.FC = () => {
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const fetchIncidents = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await incidentApi.getIncidents();
        if (res.success && Array.isArray(res.data)) {
          setIncidents(res.data.filter(i => i.report_type === 'surveillance'));
        } else {
          setError('Failed to fetch surveillance reports.');
        }
      } catch (err: any) {
        setError(err.message || 'Failed to fetch surveillance reports.');
      } finally {
        setLoading(false);
      }
    };
    fetchIncidents();
  }, []);

  const filtered = useMemo(() => {
    const lower = search.toLowerCase();
    return incidents.filter(i =>
      !lower ||
      i.type?.toLowerCase().includes(lower) ||
      i.description?.toLowerCase().includes(lower) ||
      i.incident_location?.address?.toLowerCase().includes(lower)
    );
  }, [incidents, search]);

  const criticalCount = incidents.filter(i => i.severity === 'critical').length;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Surveillance Log</h1>
          <p className="text-sm text-gray-600 mt-1">Eyes on the Field - observations reported by Surveillance</p>
        </div>
      </div>

      <ShiftCheckInCard />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <Eye className="w-6 h-6 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900">{incidents.length}</div>
          <div className="text-sm text-gray-600">My Reports</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <AlertTriangle className="w-6 h-6 text-red-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900">{criticalCount}</div>
          <div className="text-sm text-gray-600">Critical</div>
        </div>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          placeholder="Search observations..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-9 pr-4 py-2 text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 sm:max-w-sm"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm divide-y divide-gray-200">
          {filtered.length === 0 ? (
            <p className="text-center text-gray-500 py-8">No surveillance observations logged yet.</p>
          ) : (
            filtered.map(incident => (
              <div key={incident.id} className="px-6 py-4 flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-gray-900">{incident.type || incident.title || 'Field Observation'}</span>
                    {severityBadge(incident.severity)}
                  </div>
                  <p className="text-sm text-gray-600 mt-1">{incident.description}</p>
                  <div className="text-xs text-gray-500 mt-1">
                    {incident.incident_location?.address || 'Unknown location'} - {new Date(incident.created_at).toLocaleString()}
                  </div>
                </div>
                <span className="text-xs font-medium text-gray-500 whitespace-nowrap">{incident.status}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default SurveillanceLog;
