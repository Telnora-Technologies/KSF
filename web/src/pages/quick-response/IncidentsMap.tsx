import React, { useEffect, useRef, useState } from 'react';
import { Navigation, Loader2, AlertTriangle } from 'lucide-react';
import { incidentApi, ApiIncident } from '../../services/api';

declare global {
  interface Window {
    initQRFMap?: () => void;
    google: any;
  }
}

interface IncidentsMapProps {
  onOpenIncident: (incidentId: number) => void;
  onUrgentBackup: () => void;
}

const getSeverityColor = (severity: string) => {
  switch (severity?.toLowerCase()) {
    case 'critical': return '#DC2626';
    case 'moderate': return '#EA580C';
    case 'minor': return '#16A34A';
    default: return '#6B7280';
  }
};

const IncidentsMap: React.FC<IncidentsMapProps> = ({ onOpenIncident, onUrgentBackup }) => {
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);

  useEffect(() => {
    incidentApi.getIncidents()
      .then(res => {
        if (res.success) {
          setIncidents(res.data || []);
        } else {
          setError('Failed to fetch incidents.');
        }
      })
      .catch(err => setError(err.message || 'Failed to fetch incidents.'))
      .finally(() => setLoading(false));
  }, []);

  // Load Google Maps script (same pattern as admin/GPSTracking.tsx)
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
      window.initQRFMap = () => setMapReady(true);
      return;
    }
    window.initQRFMap = () => setMapReady(true);
    const script = document.createElement('script');
    script.id = 'googleMapsScript';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&callback=initQRFMap`;
    script.async = true;
    script.defer = true;
    script.onerror = () => setMapFailed(true);
    document.head.appendChild(script);
  }, []);

  // Render markers once the map script is ready and incidents are loaded
  useEffect(() => {
    if (!mapReady || loading || !mapRef.current || !window.google) return;

    const withLocation = incidents.filter(i => i.incident_location?.latitude && i.incident_location?.longitude);
    const center = withLocation[0]?.incident_location
      ? { lat: Number(withLocation[0].incident_location.latitude), lng: Number(withLocation[0].incident_location.longitude) }
      : { lat: 9.0596301, lng: 7.4855197 };

    const map = new window.google.maps.Map(mapRef.current, {
      center,
      zoom: 11,
      mapTypeId: 'hybrid',
    });
    mapInstanceRef.current = map;

    const bounds = new window.google.maps.LatLngBounds();

    withLocation.forEach((inc) => {
      const position = {
        lat: Number(inc.incident_location!.latitude),
        lng: Number(inc.incident_location!.longitude),
      };
      const marker = new window.google.maps.Marker({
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
      marker.addListener('click', () => onOpenIncident(inc.id));
      bounds.extend(position);
    });

    if (withLocation.length > 0) {
      map.fitBounds(bounds);
    }
  }, [mapReady, loading, incidents, onOpenIncident]);

  const statBox = (count: number | string, label: string, color: string) => (
    <div className="flex-1 bg-white rounded-xl border border-gray-200 p-4 text-center shadow-sm">
      <div className="text-2xl font-extrabold" style={{ color }}>{count}</div>
      <div className="text-xs text-gray-500 mt-1">{label}</div>
    </div>
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
          <Navigation className="w-5 h-5 text-blue-700" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Tactical Map</h1>
          <p className="text-sm text-gray-600">QRF Real-time Overlay</p>
        </div>
      </div>

      {error && (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      )}

      <div className="flex gap-3">
        {statBox(incidents.length, 'Sector Alerts', '#DC2626')}
        {statBox('LIVE', 'Force Link', '#10B981')}
        {statBox('A', 'Response', '#3B82F6')}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
        </div>
      ) : mapFailed || !import.meta.env.VITE_GOOGLE_MAPS_API_KEY ? (
        <div className="h-[300px] rounded-2xl border border-gray-200 bg-gray-100 flex items-center justify-center text-sm text-gray-500">
          Map unavailable - the incident locations are listed in the Live Incident Feed below
        </div>
      ) : (
        <div ref={mapRef} className="h-[300px] rounded-2xl border border-gray-200 overflow-hidden" />
      )}

      <div>
        <h2 className="text-lg font-bold text-gray-900 mb-3">Live Incident Feed</h2>
        <div className="space-y-2">
          {incidents.slice(0, 5).map(inc => (
            <button
              key={inc.id}
              onClick={() => onOpenIncident(inc.id)}
              className="w-full flex items-center bg-white rounded-xl border border-gray-200 p-4 text-left hover:bg-gray-50"
            >
              <div className="flex-1 min-w-0">
                <div className="text-[15px] font-bold text-gray-900">{inc.type}</div>
                <div className="text-[11px] text-gray-500 mt-0.5">{inc.incident_location?.region || 'Sector Active'}</div>
              </div>
              <span className={`px-2 py-0.5 rounded text-xs font-medium uppercase ${inc.severity === 'critical' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                {inc.severity}
              </span>
            </button>
          ))}
        </div>
      </div>

      <button
        onClick={onUrgentBackup}
        className="w-full flex items-center justify-center gap-3 bg-red-600 hover:bg-red-700 text-white font-black text-[15px] tracking-wider rounded-2xl p-4"
      >
        <AlertTriangle className="w-6 h-6" /> URGENT BACKUP REQUEST
      </button>
    </div>
  );
};

export default IncidentsMap;