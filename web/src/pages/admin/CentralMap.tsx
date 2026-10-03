import React, { useEffect, useRef, useState } from 'react';
import { Map as MapIcon, Loader2, List, CheckCircle2 } from 'lucide-react';
import { incidentApi, trafficControlApi, ApiIncident, ApiParkingZone } from '../../services/api';

declare global {
  interface Window {
    initAdminMap?: () => void;
    google: any;
  }
}

const getSeverityColor = (severity: string) => {
  switch (severity?.toLowerCase()) {
    case 'critical': return '#DC2626';
    case 'moderate': return '#EA580C';
    case 'minor': return '#16A34A';
    default: return '#6B7280';
  }
};

const zoneColor = (zone: ApiParkingZone) => {
  const fill = ((zone.occupied || 0) / (zone.capacity || 10)) * 100;
  if (fill >= 90) return '#DC2626';
  if (fill >= 70) return '#EA580C';
  return '#16A34A';
};

// Mirrors frontend/src/features/qrf/screens/CentralMapScreen.tsx (shared by
// Admin, Gideon and QRF on the phone): a live map plotting both incident
// locations and parking/traffic zones. Same graceful list-fallback pattern
// as quick-response/IncidentsMap.tsx when no Google Maps key is configured.
const CentralMap: React.FC = () => {
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [zones, setZones] = useState<ApiParkingZone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);

  const loadData = () => {
    Promise.all([incidentApi.getIncidents(), trafficControlApi.getAllParkingZones()])
      .then(([incRes, zoneRes]) => {
        setIncidents(incRes.success && Array.isArray(incRes.data) ? incRes.data : []);
        setZones(zoneRes.success && Array.isArray(zoneRes.data) ? zoneRes.data : []);
      })
      .catch((err) => setError(err.message || 'Failed to load map data.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  // Same thresholds and wording as the phone's Parking Zone Status cards.
  const zoneStatus = (zone: ApiParkingZone) => {
    const fill = ((zone.occupied || 0) / (zone.capacity || 10)) * 100;
    if (fill >= 90) return { label: 'Full', cls: 'bg-red-100 text-red-800' };
    if (fill >= 70) return { label: 'Heavy', cls: 'bg-amber-100 text-amber-800' };
    return { label: 'Clear', cls: 'bg-green-100 text-green-800' };
  };

  useEffect(() => {
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      setMapFailed(true);
      return;
    }
    if (window.google?.maps) {
      setMapReady(true);
      return;
    }
    const existing = document.getElementById('googleMapsScript');
    if (existing) {
      window.initAdminMap = () => setMapReady(true);
      return;
    }
    window.initAdminMap = () => setMapReady(true);
    const script = document.createElement('script');
    script.id = 'googleMapsScript';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&callback=initAdminMap`;
    script.async = true;
    script.defer = true;
    script.onerror = () => setMapFailed(true);
    document.head.appendChild(script);
  }, []);

  const incidentsWithLocation = incidents.filter((i) => i.incident_location?.latitude && i.incident_location?.longitude);
  const zonesWithLocation = zones.filter((z) => z.location?.latitude && z.location?.longitude);

  useEffect(() => {
    if (!mapReady || loading || !mapRef.current || !window.google) return;

    const center = incidentsWithLocation[0]?.incident_location
      ? { lat: Number(incidentsWithLocation[0].incident_location.latitude), lng: Number(incidentsWithLocation[0].incident_location.longitude) }
      : { lat: 9.0596301, lng: 7.4855197 };

    const map = new window.google.maps.Map(mapRef.current, { center, zoom: 11, mapTypeId: 'hybrid' });
    const bounds = new window.google.maps.LatLngBounds();

    incidentsWithLocation.forEach((inc) => {
      const position = { lat: Number(inc.incident_location!.latitude), lng: Number(inc.incident_location!.longitude) };
      new window.google.maps.Marker({
        position,
        map,
        title: inc.type,
        label: { text: inc.severity.charAt(0).toUpperCase(), color: 'white', fontWeight: 'bold', fontSize: '12px' },
        icon: {
          path: window.google.maps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: getSeverityColor(inc.severity),
          fillOpacity: 1,
          strokeColor: 'white',
          strokeWeight: 2,
        },
      });
      bounds.extend(position);
    });

    zonesWithLocation.forEach((zone) => {
      const position = { lat: Number(zone.location.latitude), lng: Number(zone.location.longitude) };
      new window.google.maps.Marker({
        position,
        map,
        title: zone.name,
        icon: {
          path: window.google.maps.SymbolPath.BACKWARD_CLOSED_ARROW,
          scale: 6,
          fillColor: zoneColor(zone),
          fillOpacity: 1,
          strokeColor: 'white',
          strokeWeight: 2,
        },
      });
      bounds.extend(position);
    });

    if (incidentsWithLocation.length > 0 || zonesWithLocation.length > 0) {
      map.fitBounds(bounds);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, loading, incidents, zones]);

  return (
    <div className="p-6 space-y-6 h-full overflow-y-auto bg-gray-50">
      <div className="flex items-center gap-4">
        <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0">
          <MapIcon className="w-6 h-6 text-indigo-600" />
        </span>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">Live Traffic Map</h1>
          <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Live Flow Monitoring</p>
        </div>
        <span className="flex items-center gap-1.5 bg-gray-900/30 px-2.5 py-1 rounded-xl">
          <span className="w-2 h-2 rounded-full bg-green-500" />
          <span className="text-[10px] font-extrabold text-green-600">LIVE</span>
        </span>
      </div>

      {error && <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
          <span className="ml-2 text-gray-500">Loading map data...</span>
        </div>
      ) : mapFailed || !import.meta.env.VITE_GOOGLE_MAPS_API_KEY ? (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          <div className="p-4 border-b border-gray-200 flex items-center gap-2 text-sm text-gray-500">
            <List className="w-4 h-4" /> Map unavailable - showing locations as a list
          </div>
          <div className="px-4 pt-3 text-xs font-semibold text-gray-500 uppercase">Incidents</div>
          <div className="divide-y divide-gray-200">
            {incidentsWithLocation.length === 0 ? (
              <p className="p-6 text-center text-gray-500 text-sm">No incidents with a known location.</p>
            ) : (
              incidentsWithLocation.map((inc) => (
                <div key={inc.id} className="w-full p-4 flex items-center justify-between">
                  <div>
                    <div className="font-medium text-gray-900 text-sm">{inc.type}</div>
                    <div className="text-sm text-gray-600">{inc.incident_location?.address}</div>
                  </div>
                  <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: getSeverityColor(inc.severity) }} />
                </div>
              ))
            )}
          </div>
          <div className="px-4 pt-3 text-xs font-semibold text-gray-500 uppercase border-t border-gray-200">Zones</div>
          <div className="divide-y divide-gray-200">
            {zonesWithLocation.length === 0 ? (
              <p className="p-6 text-center text-gray-500 text-sm">No zones with a known location.</p>
            ) : (
              zonesWithLocation.map((zone) => (
                <div key={zone.id} className="w-full p-4 flex items-center justify-between">
                  <div>
                    <div className="font-medium text-gray-900 text-sm">{zone.name}</div>
                    <div className="text-sm text-gray-600">{zone.address}</div>
                  </div>
                  <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: zoneColor(zone) }} />
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div ref={mapRef} className="h-[350px] rounded-2xl border border-gray-200 overflow-hidden" />
      )}

      {!loading && (
        <>
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xl font-extrabold text-gray-900">Traffic Alerts</h2>
              <button onClick={() => { setLoading(true); loadData(); }} className="text-sm font-bold text-indigo-600">Refresh</button>
            </div>
            {incidents.length > 0 ? incidents.slice(0, 3).map((incident) => (
              <div key={incident.id} className="flex items-center bg-white border border-gray-200 rounded-xl p-4">
                <span className="w-1 h-[30px] rounded-sm mr-3" style={{ backgroundColor: incident.severity?.toLowerCase() === 'critical' ? '#EF4444' : '#F59E0B' }} />
                <div className="flex-1 min-w-0 mr-3">
                  <div className="text-[15px] font-bold text-gray-900">{incident.type}</div>
                  <div className="text-[13px] text-gray-500 truncate">{incident.description}</div>
                </div>
                <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full ${incident.severity?.toLowerCase() === 'critical' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>{incident.severity}</span>
              </div>
            )) : (
              <div className="flex flex-col items-center gap-2 bg-white border border-gray-200 rounded-xl p-6">
                <CheckCircle2 className="w-8 h-8 text-green-500" />
                <span className="font-semibold text-gray-500">All routes are currently clear</span>
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-extrabold text-gray-900">Parking Zone Status</h2>
            {zones.map((zone) => {
              const st = zoneStatus(zone);
              return (
                <div key={zone.id} className="bg-white border border-gray-200 rounded-xl p-4">
                  <div className="text-base font-bold text-gray-900">{zone.name}</div>
                  <div className="flex items-center justify-between mt-2">
                    <span className="text-[13px] text-gray-500">{zone.occupied || 0}/{zone.capacity || 10} vehicles</span>
                    <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full ${st.cls}`}>{st.label}</span>
                  </div>
                </div>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
};

export default CentralMap;
