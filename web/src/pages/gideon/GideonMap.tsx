import React, { useEffect, useRef, useState } from 'react';
import { Navigation, Loader2, Users, Maximize2, Megaphone, AlertTriangle, List } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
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
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [, setOperation] = useState<ApiOperation | null>(null);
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

  // Like the phone: everyone the server reports a location for (it already scopes this to the Gideon).
  const rosterLocations = locations.filter((u) => u.current_location?.latitude && u.current_location?.longitude);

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
      mapTypeId: 'hybrid',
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

  const statusFor = (u: ApiUser) => {
    if (!u.last_login) return { label: 'UNKNOWN', cls: 'bg-amber-100 text-amber-800' };
    const minutes = (Date.now() - new Date(u.last_login).getTime()) / 60000;
    if (minutes <= 30) return { label: 'ONLINE', cls: 'bg-green-100 text-green-800' };
    if (minutes <= 120) return { label: 'AWAY', cls: 'bg-amber-100 text-amber-800' };
    return { label: 'OFFLINE', cls: 'bg-red-100 text-red-800' };
  };
  const goTo = (page: string) => navigate(`/gideon?page=${page}`);
  const tile = (Icon: React.ElementType, color: string, title: string, subtitle: string, page: string) => (
    <button key={title} onClick={() => goTo(page)} aria-label={`${title} - ${subtitle}`}
      className="text-left bg-white rounded-2xl border border-gray-200 p-5 shadow-sm hover:shadow-md hover:border-gray-300 transition">
      <span className="w-12 h-12 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: color }}><Icon className="w-6 h-6 text-white" /></span>
      <span className="block text-base font-bold text-gray-900">{title}</span>
      <span className="block text-sm text-gray-500 mt-0.5">{subtitle}</span>
    </button>
  );

  // Mirrors frontend/src/features/gideon/screens/GedeonMapScreen.tsx (phone):
  // "Tactical Map / Force Live View", the live map, Personnel in Sector, Field Controls.
  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <div className="flex items-center gap-4">
        <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center"><Navigation className="w-6 h-6 text-indigo-600" /></span>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">Tactical Map</h1>
          <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Force Live View</p>
        </div>
        {!mapFailed && (
          <Button variant="outline" size="sm" className="text-gray-700 border-gray-300"
            onClick={() => {
              const el = mapRef.current?.parentElement;
              if (!el) return;
              if (document.fullscreenElement) document.exitFullscreen();
              else el.requestFullscreen().catch(() => alert('Fullscreen is not supported in this browser.'));
            }}>
            <Maximize2 className="w-4 h-4 mr-2" /> Fullscreen
          </Button>
        )}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-4">{error}</div>}

      {mapFailed ? (
        <div className="bg-white border border-gray-200 rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-3 text-sm text-gray-500"><Users className="w-4 h-4" /> Map unavailable - {rosterLocations.length} reporting a location</div>
          {rosterLocations.length === 0 ? (
            <p className="text-sm text-gray-500">No one is currently reporting a location.</p>
          ) : rosterLocations.map((u) => (
            <div key={u.id} className="py-2 flex items-center justify-between border-b border-gray-100 last:border-0">
              <div className="text-sm font-medium text-gray-900">{u.firstname} {u.lastname}</div>
              <div className="text-xs text-gray-500">{u.current_location?.address || 'Unknown'}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-200 h-[300px] overflow-hidden">
          <div ref={mapRef} style={{ height: '100%', width: '100%' }} />
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-xl font-extrabold text-gray-900">Personnel in Sector</h2>
        {locations.slice(0, 5).map((u) => {
          const st = statusFor(u);
          return (
            <div key={u.id} className="flex items-center py-3 border-b border-gray-200">
              {u.photo
                ? <img src={u.photo} alt="" className="w-11 h-11 rounded-full object-cover mr-3" />
                : <span className="w-11 h-11 rounded-full bg-gray-200 text-gray-600 font-bold flex items-center justify-center mr-3">{(u.firstname?.[0] || '?').toUpperCase()}</span>}
              <div className="flex-1 text-[15px] font-bold text-gray-900">{`${u.firstname || ''} ${u.lastname || ''}`.trim() || u.user_name}</div>
              <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full ${st.cls}`}>{st.label}</span>
            </div>
          );
        })}
        {locations.length === 0 && <p className="text-sm text-gray-500">No one is currently reporting a location.</p>}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-extrabold text-gray-900">Field Controls</h2>
        <div className="grid grid-cols-2 gap-4">
          {tile(Megaphone, '#3B82F6', 'Broadcast', 'Unit Orders', 'broadcast')}
          {tile(AlertTriangle, '#EF4444', 'Emergency', 'QRF Push', 'emergency-push')}
          {tile(List, '#64748B', 'Events', 'Action Log', 'incidents')}
        </div>
      </section>
    </div>
  );
};

export default GideonMap;