import React, { useEffect, useRef, useState } from 'react';
import { MapPin, Loader2, List } from 'lucide-react';
import { incidentApi, ApiIncident } from '../../services/api';

declare global {
  interface Window {
    initQRFMap?: () => void;
    google: any;
  }
}

interface IncidentsMapProps {
  onOpenIncident: (incidentId: number) => void;
}

const getSeverityColor = (severity: string) => {
  switch (severity?.toLowerCase()) {
    case 'critical': return '#DC2626';
    case 'moderate': return '#EA580C';
    case 'minor': return '#16A34A';
    default: return '#6B7280';
  }
};

const IncidentsMap: React.FC<IncidentsMapProps> = ({ onOpenIncident }) => {
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);

  useEffect(() => {
    incidentApi.getQRFAssignedIncidents()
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
      mapTypeId: 'roadmap',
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

  const withLocation = incidents.filter(i => i.incident_location?.latitude && i.incident_location?.longitude);

  return (
    <div className="p-6 space-y-6 h-full flex flex-col">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center">
          <MapPin className="w-5 h-5 text-purple-600" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Tactical Map</h1>
      </div>

      {error && (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
          <span className="ml-2 text-gray-500">Loading incidents...</span>
        </div>
      ) : mapFailed || !import.meta.env.VITE_GOOGLE_MAPS_API_KEY ? (
        // Fallback: filterable list, no map library/key available
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          <div className="p-4 border-b border-gray-200 flex items-center gap-2 text-sm text-gray-500">
            <List className="w-4 h-4" /> Map unavailable - showing incident locations as a list
          </div>
          <div className="divide-y divide-gray-200">
            {withLocation.length === 0 ? (
              <p className="p-6 text-center text-gray-500">No incidents with a known location.</p>
            ) : (
              withLocation.map(inc => (
                <button
                  key={inc.id}
                  onClick={() => onOpenIncident(inc.id)}
                  className="w-full p-4 flex items-center justify-between text-left hover:bg-gray-50 transition-colors"
                >
                  <div>
                    <div className="font-medium text-gray-900">{inc.type}</div>
                    <div className="text-sm text-gray-600">{inc.incident_location?.address}</div>
                  </div>
                  <span
                    className="w-3 h-3 rounded-full flex-shrink-0"
                    style={{ backgroundColor: getSeverityColor(inc.severity) }}
                  />
                </button>
              ))
            )}
          </div>
        </div>
      ) : (
        <div ref={mapRef} className="flex-1 min-h-[400px] rounded-lg border border-gray-200 overflow-hidden" />
      )}
    </div>
  );
};

export default IncidentsMap;
