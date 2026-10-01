import React, { useState, useEffect, useMemo } from 'react';
import { Loader2, MapPin, RefreshCw, Users as UsersIcon } from 'lucide-react';
import Button from '../../components/ui/Button';
import { adminApi, incidentApi, ApiUser, ApiIncident } from '../../services/api';

const getRoleNames = (user: ApiUser): string[] => {
  const roles = Array.isArray(user.roles) ? user.roles : user.roles ? [user.roles] : [];
  return roles.map(r => r.role?.name?.toLowerCase().replace(/\s+/g, '_')).filter(Boolean) as string[];
};

const severityColor = (severity: string) =>
  severity === 'critical' ? 'bg-red-500' : severity === 'moderate' ? 'bg-amber-500' : 'bg-blue-500';

// Simplified list-style stand-in for CrowdControlMapScreen.tsx's live map.
// web has Google Maps infrastructure elsewhere (GPSTracking.tsx), but pulling
// a full marker map into this role would meaningfully expand scope for a
// first web pass - a list keeps incidents + team locations one click away
// without adding that overhead.
const FieldMap: React.FC = () => {
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [team, setTeam] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [incidentsRes, usersRes, locationsRes] = await Promise.all([
        incidentApi.getIncidents(),
        adminApi.getAllUsers(),
        adminApi.getUsersLocations(),
      ]);

      if (incidentsRes.success) {
        setIncidents((incidentsRes.data || []).filter(i => i.status !== 'Closed' && i.report_type === 'crowd_control'));
      }
      if (usersRes.success && locationsRes.success) {
        const crowdControlIds = new Set(
          usersRes.data.filter(u => getRoleNames(u).includes('crowd_control')).map(u => u.id)
        );
        setTeam((locationsRes.data || []).filter(u => crowdControlIds.has(u.id) && u.current_location));
      }
    } catch (err) {
      console.error('Error loading field map data:', err);
      setError('Failed to load field map data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const incidentMarkers = useMemo(
    () => incidents.filter(i => i.incident_location?.latitude && i.incident_location?.longitude),
    [incidents]
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Field Map</h1>
          <p className="text-sm text-gray-500 mt-1">Crowd control incidents &amp; team locations</p>
        </div>
        <Button variant="outline" className="text-gray-600 border-gray-300 hover:bg-gray-100 self-start" onClick={fetchData}>
          <RefreshCw className="w-4 h-4 mr-2" /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4 max-w-sm">
        <div className="bg-white rounded-lg border border-gray-200 p-4 text-center shadow-sm">
          <div className="text-xl font-bold text-gray-900">{incidents.length}</div>
          <div className="text-xs text-gray-600 mt-1">Active Incidents</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 text-center shadow-sm">
          <div className="text-xl font-bold text-gray-900">{team.length}</div>
          <div className="text-xs text-gray-600 mt-1">On Map</div>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-300" /></div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <MapPin className="w-5 h-5 text-red-500" /> Active Incidents
            </h3>
            {incidents.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No active incidents</p>
            ) : (
              <div className="space-y-3">
                {incidents.map(inc => (
                  <div key={inc.id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                    <div className={`w-2.5 h-2.5 rounded-full ${severityColor(inc.severity)}`}></div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-gray-900">{inc.type || 'Incident'}</div>
                      <div className="text-xs text-gray-500">{inc.incident_location?.address || 'Unknown location'}</div>
                    </div>
                    <span className="text-xs text-gray-400">{inc.status}</span>
                  </div>
                ))}
                {incidentMarkers.length === 0 && (
                  <p className="text-xs text-gray-400 pt-2">No incidents have GPS coordinates on file yet.</p>
                )}
              </div>
            )}
          </div>

          <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <UsersIcon className="w-5 h-5 text-blue-500" /> Team On Map
            </h3>
            {team.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No team locations available</p>
            ) : (
              <div className="space-y-3">
                {team.map(m => (
                  <div key={m.id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                    <img
                      src={m.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(`${m.firstname} ${m.lastname}`)}&background=e2e8f0&color=334155`}
                      alt={m.firstname}
                      className="w-8 h-8 rounded-full"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-gray-900">{m.firstname} {m.lastname}</div>
                      <div className="text-xs text-gray-500">{m.current_location?.address || 'Unknown location'}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default FieldMap;
