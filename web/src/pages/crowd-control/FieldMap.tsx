import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Loader2, Map as MapIcon, RefreshCw, Layers, AlertTriangle, Users as UsersIcon } from 'lucide-react';
import { adminApi, incidentApi, leadershipApi, ApiUser, ApiIncident } from '../../services/api';

type Filter = 'all' | 'incidents' | 'team';

const severityHex = (severity: string) =>
  severity === 'critical' ? '#EF4444' : severity === 'moderate' ? '#F59E0B' : '#10B981';
const severityBg = (severity: string) =>
  severity === 'critical' ? 'bg-red-500' : severity === 'moderate' ? 'bg-amber-500' : 'bg-green-500';

// Mirrors frontend/.../crowd_control/screens/CrowdControlMapScreen.tsx:
// "Field Map / Crowd Control View", All/Incidents/Team chips, Active + On Map
// stats, the hybrid map, Map Legend and up to three Active Incidents. As on
// the phone, "team" is whoever this person currently leads (their
// operation+role groups), not every crowd control user. Without a Google
// Maps key in the web build the map area says so and the lists still work.
const FieldMap: React.FC = () => {
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [team, setTeam] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  // Only a team lead sees the team and the operation's reports here; an ordinary member sees
  // no other people, no incident pins and no report counts (same as the phone).
  const [isLead, setIsLead] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [incidentsRes, leadRes, locationsRes] = await Promise.all([
        incidentApi.getIncidents(),
        leadershipApi.getMyLeadershipDashboard(),
        adminApi.getUsersLocations(),
      ]);
      const lead = leadRes.success && Array.isArray(leadRes.data) && leadRes.data.length > 0;
      setIsLead(lead);
      if (incidentsRes.success && lead) {
        setIncidents((incidentsRes.data || []).filter(i => i.status !== 'Closed' && i.report_type === 'crowd_control'));
      } else {
        setIncidents([]);
        setTeam([]);
      }
      if (lead && locationsRes.success) {
        const teamIds = new Set<number>(
          (Array.isArray(leadRes.data) ? leadRes.data : []).flatMap((g: any) => (g.members || []).map((m: any) => Number(m.user_id)))
        );
        setTeam((locationsRes.data || []).filter(u => teamIds.has(Number(u.id)) && u.current_location?.latitude));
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

  useEffect(() => {
    const w = window as any;
    if (!apiKey) return;
    if (w.google?.maps) { setMapReady(true); return; }
    w.initQRFMap = () => setMapReady(true);
    if (!document.getElementById('googleMapsScript')) {
      const script = document.createElement('script');
      script.id = 'googleMapsScript';
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&callback=initQRFMap`;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  }, [apiKey]);

  const incidentMarkers = useMemo(
    () => incidents.filter(i => i.incident_location?.latitude && i.incident_location?.longitude),
    [incidents]
  );

  useEffect(() => {
    const w = window as any;
    if (!mapReady || loading || !mapRef.current || !w.google) return;
    const first = incidentMarkers[0]?.incident_location;
    const center = first
      ? { lat: Number(first.latitude), lng: Number(first.longitude) }
      : { lat: 9.0596301, lng: 7.4855197 };
    const map = new w.google.maps.Map(mapRef.current, { center, zoom: 16, mapTypeId: 'hybrid' });
    const dot = (color: string) => ({ path: w.google.maps.SymbolPath.CIRCLE, scale: 9, fillColor: color, fillOpacity: 1, strokeColor: 'white', strokeWeight: 2 });
    if (filter === 'all' || filter === 'incidents') {
      incidentMarkers.forEach(inc => new w.google.maps.Marker({
        position: { lat: Number(inc.incident_location!.latitude), lng: Number(inc.incident_location!.longitude) },
        map, title: `${inc.type} - ${inc.severity?.toUpperCase()} - ${inc.status}`, icon: dot(severityHex(inc.severity)),
      }));
    }
    if (filter === 'all' || filter === 'team') {
      team.forEach(m => new w.google.maps.Marker({
        position: { lat: Number(m.current_location!.latitude), lng: Number(m.current_location!.longitude) },
        map, title: `${m.firstname} ${m.lastname}`, icon: dot('#3B82F6'),
      }));
    }
  }, [mapReady, loading, incidentMarkers, team, filter]);

  const chips: { key: Filter; label: string; Icon: React.ElementType }[] = [
    { key: 'all', label: 'All', Icon: Layers },
    { key: 'incidents', label: 'Incidents', Icon: AlertTriangle },
    { key: 'team', label: 'Team', Icon: UsersIcon },
  ];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
          <MapIcon className="w-5 h-5 text-blue-700" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Field Map</h1>
          <p className="text-sm text-gray-600">Crowd Control View</p>
        </div>
      </div>

      {!isLead && !loading && (
        <p className="text-sm text-gray-600">You can see your own position on the phone app. Your team lead sees the team and the reports here.</p>
      )}

      {isLead && (
      <div className="flex flex-wrap items-center gap-2">
        {chips.map(({ key, label, Icon }) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold border ${
              filter === key ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-800 border-gray-300 hover:bg-gray-50'
            }`}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
        <button onClick={fetchData} aria-label="Refresh map data" className="p-2 text-blue-600 hover:bg-blue-50 rounded-full">
          <RefreshCw className="w-5 h-5" />
        </button>
      </div>
      )}

      {isLead && (
      <div className="grid grid-cols-2 gap-4 max-w-sm">
        <div className="bg-white rounded-xl border border-gray-200 p-3 text-center shadow-sm">
          <div className="text-xl font-bold text-gray-900">{incidents.length}</div>
          <div className="text-[11px] text-gray-500 mt-0.5">Active</div>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-3 text-center shadow-sm">
          <div className="text-xl font-bold text-gray-900">{team.length}</div>
          <div className="text-[11px] text-gray-500 mt-0.5">On Map</div>
        </div>
      </div>
      )}

      {!isLead && !loading ? null : loading ? (
        <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-300" /></div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : apiKey ? (
        <div ref={mapRef} className="h-[400px] rounded-2xl border border-gray-200 overflow-hidden" />
      ) : (
        <div className="h-[200px] rounded-2xl border border-gray-200 bg-gray-100 flex items-center justify-center text-sm text-gray-500 text-center px-4">
          Map unavailable - incidents and team locations are listed below
        </div>
      )}

      {isLead && (
      <div>
        <h2 className="text-lg font-bold text-gray-900 mb-3">Map Legend</h2>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-700">
          {[['bg-red-500', 'Critical Incident'], ['bg-amber-500', 'Moderate Incident'], ['bg-green-500', 'Minor Incident'], ['bg-blue-500', 'Team Member']].map(([c, t]) => (
            <span key={t} className="flex items-center gap-2"><span className={`w-3 h-3 rounded-full ${c}`} /> {t}</span>
          ))}
        </div>
      </div>
      )}

      {incidents.length > 0 && (
        <div>
          <h2 className="text-lg font-bold text-gray-900 mb-3">Active Incidents</h2>
          <div className="space-y-2">
            {incidents.slice(0, 3).map(inc => (
              <div key={inc.id} className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 p-3">
                <div className={`w-1.5 self-stretch rounded ${severityBg(inc.severity)}`} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-gray-900">{inc.type}</div>
                  <div className="text-xs text-gray-500">{inc.incident_location?.address || 'Unknown location'}</div>
                </div>
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${inc.severity === 'critical' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>{inc.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {team.length > 0 && (
        <div>
          <h2 className="text-lg font-bold text-gray-900 mb-3">Team On Map</h2>
          <div className="space-y-2">
            {team.map(m => (
              <div key={m.id} className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 p-3">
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
        </div>
      )}
    </div>
  );
};

export default FieldMap;
