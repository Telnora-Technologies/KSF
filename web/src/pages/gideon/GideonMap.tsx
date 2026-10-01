import React, { useEffect, useRef, useState } from 'react';
import { Map, Loader2, Users, Locate, Maximize2 } from 'lucide-react';
import Button from '../../components/ui/Button';
import {
  operationsApi,
  specialRolesApi,
  adminApi,
  ApiOperation,
  ApiSpecialRoleAssignment,
  ApiUser,
} from '../../services/api';

declare global {
  interface Window {
    initGideonMap: () => void;
    google: any;
  }
}

// Tactical map for the Gideon's own operation only - plots the live
// location (from adminApi.getUsersLocations, the same feed GideonDashboard
// uses) of everyone rostered to the operation. Falls back to a plain list if
// the Google Maps JS API key/script isn't available, matching the fallback
// rule used for the other role dashboards built tonight.
const GideonMap: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [operation, setOperation] = useState<ApiOperation | null>(null);
  const [roster, setRoster] = useState<ApiSpecialRoleAssignment[]>([]);
  const [locations, setLocations] = useState<ApiUser[]>([]);
  const [mapFailed, setMapFailed] = useState(false);

  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const opsRes = await operationsApi.getGideonOperations();
      const ops = opsRes.success ? opsRes.data : [];
      const activeOp = ops.find((o) => o.status === 'active') || ops[0] || null;
      setOperation(activeOp);

      if (activeOp) {
        const rosterRes = await specialRolesApi.getAssignments(activeOp.id);
        if (rosterRes.success) setRoster(rosterRes.data);
      }

      const locRes = await adminApi.getUsersLocations();
      if (locRes.success) setLocations(locRes.data);
    } catch (err: any) {
      setError(err.message || 'Failed to load tactical map data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const rosterUserIds = new Set(roster.map((r) => r.user_id));
  const rosterLocations = locations.filter((u) => rosterUserIds.has(u.id) && u.current_location?.latitude && u.current_location?.longitude);

  const initMap = React.useCallback(() => {
    if (!mapRef.current || !window.google) return;
    let center = { lat: 9.005401, lng: 38.763611 };
    if (rosterLocations[0]?.current_location) {
      center = {
        lat: Number(rosterLocations[0].current_location.latitude),
        lng: Number(rosterLocations[0].current_location.longitude),
      };
    }

    const map = new window.google.maps.Map(mapRef.current, {
      center,
      zoom: 13,
      mapTypeId: 'roadmap',
    });
    mapInstanceRef.current = map;

    const bounds = new window.google.maps.LatLngBounds();
    let count = 0;

    rosterLocations.forEach((u) => {
      const assignment = roster.find((r) => r.user_id === u.id);
      const position = {
        lat: Number(u.current_location!.latitude),
        lng: Number(u.current_location!.longitude),
      };
      const marker = new window.google.maps.Marker({
        position,
        map,
        title: `${u.firstname} ${u.lastname}`,
        label: { text: u.firstname.charAt(0).toUpperCase(), color: 'white', fontWeight: 'bold', fontSize: '12px' },
      });
      const infoWindow = new window.google.maps.InfoWindow({
        content: `
          <div style="color:black;padding:8px;min-width:150px;">
            <h4 style="margin:0 0 5px 0;font-weight:bold;font-size:14px;">${u.firstname} ${u.lastname}${assignment?.is_lead ? ' (Lead)' : ''}</h4>
            <p style="margin:0;font-size:12px;color:#333;">${(assignment?.role || '').replace(/_/g, ' ')}</p>
            <p style="margin:5px 0 0 0;font-size:11px;color:#666;">${u.current_location?.address || 'Unknown location'}</p>
          </div>
        `,
      });
      marker.addListener('click', () => infoWindow.open(map, marker));
      bounds.extend(position);
      count++;
    });

    if (count > 0) {
      map.fitBounds(bounds);
      if (count === 1) {
        const listener = window.google.maps.event.addListener(map, 'idle', () => {
          map.setZoom(15);
          window.google.maps.event.removeListener(listener);
        });
      }
    }
  }, [rosterLocations, roster]);

  useEffect(() => {
    if (loading) return;
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      setMapFailed(true);
      return;
    }
    if (window.google && window.google.maps) {
      initMap();
      return;
    }
    const existing = document.getElementById('googleMapsScript');
    if (!existing) {
      const script = document.createElement('script');
      script.id = 'googleMapsScript';
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&callback=initGideonMap`;
      script.async = true;
      script.defer = true;
      window.initGideonMap = initMap;
      script.onerror = () => setMapFailed(true);
      document.head.appendChild(script);
    } else {
      window.initGideonMap = initMap;
      if (window.google && window.google.maps) initMap();
    }
  }, [loading, initMap]);

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
            <Map className="w-5 h-5 text-gray-900" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Tactical Map</h1>
            <p className="text-sm text-gray-600">{operation ? operation.name : 'No operation currently assigned'}</p>
          </div>
        </div>
        {!mapFailed && (
          <Button
            variant="outline"
            size="sm"
            className="text-gray-700 border-gray-300"
            onClick={() => {
              const el = mapRef.current?.parentElement;
              if (!el) return;
              if (document.fullscreenElement) document.exitFullscreen();
              else el.requestFullscreen().catch(() => alert('Fullscreen is not supported in this browser.'));
            }}
          >
            <Maximize2 className="w-4 h-4 mr-2" /> Fullscreen
          </Button>
        )}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-4">{error}</div>}

      {!operation && !error && (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm rounded-lg p-4">
          You are not currently commanding an active operation.
        </div>
      )}

      {operation && (
        mapFailed ? (
          <div className="bg-white border border-gray-200 rounded-xl p-6">
            <div className="flex items-center space-x-2 mb-4 text-sm text-gray-600">
              <Users className="w-4 h-4" /> <span>{rosterLocations.length} of {roster.length} roster members reporting a location</span>
            </div>
            {rosterLocations.length === 0 ? (
              <p className="text-sm text-gray-500">No roster members are currently reporting a location.</p>
            ) : (
              <div className="divide-y divide-gray-100">
                {rosterLocations.map((u) => {
                  const assignment = roster.find((r) => r.user_id === u.id);
                  return (
                    <div key={u.id} className="py-3 flex items-center justify-between">
                      <div>
                        <div className="text-sm font-medium text-gray-900">
                          {u.firstname} {u.lastname}
                          {assignment?.is_lead && <span className="ml-2 text-xs bg-red-100 text-red-700 px-1.5 py-0.5 rounded">Lead</span>}
                        </div>
                        <div className="text-xs text-gray-500 capitalize">{assignment?.role?.replace(/_/g, ' ')}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-gray-700">{u.current_location?.address || 'Unknown'}</div>
                        <div className="text-xs text-gray-400">{u.current_location?.updated_at ? new Date(u.current_location.updated_at).toLocaleTimeString() : ''}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm h-[600px] flex flex-col">
            <div className="flex-1 bg-gray-100 rounded-lg border border-gray-200 relative overflow-hidden">
              <div ref={mapRef} style={{ height: '100%', width: '100%' }}></div>
            </div>
            <div className="mt-4 flex items-center gap-2 text-sm text-gray-600">
              <Locate className="w-4 h-4" /> {rosterLocations.length} of {roster.length} roster members reporting a location
            </div>
          </div>
        )
      )}
    </div>
  );
};

export default GideonMap;
