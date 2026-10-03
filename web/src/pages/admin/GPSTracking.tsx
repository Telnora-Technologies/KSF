import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Navigation,
  Download,
  Megaphone,
  Clock,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { adminApi, ApiUser, ApiLocationHistoryEntry } from '../../services/api';
import { exportToCsv } from '../../utils/exportCsv';

declare global {
  interface Window {
    initMap: () => void;
    google: any;
  }
}

// Mirrors frontend/src/features/admin/screens/TrackingScreen.tsx exactly:
// one screen (not Live Tracking/History tabs), live map, an Active
// Personnel list (only people with a current_location, Active/Idle by the
// same 15-minute threshold), a per-person history icon opening a history
// view, and the "Tracking Commands" actions (Export, Alert Unit). The
// phone has no Locate Me, Settings, or Fullscreen controls, so those are
// gone here too - Settings in particular was a stub that just alerted
// "not configurable yet".
const GPSTracking: React.FC = () => {
  const navigate = useNavigate();
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);

  const [historyMember, setHistoryMember] = useState<{ id: number; name: string } | null>(null);
  const [locationHistory, setLocationHistory] = useState<ApiLocationHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const teamMembers = useMemo(() => {
    return users
      .filter(u => u.current_location)
      .map(u => {
        const lastUpdate = new Date(u.current_location!.updated_at || u.updated_at).getTime();
        const diffMinutes = (Date.now() - lastUpdate) / (1000 * 60);
        const status: 'Active' | 'Idle' = diffMinutes > 15 ? 'Idle' : 'Active';
        const lastSeen = diffMinutes < 1 ? 'Just now' : `${Math.floor(diffMinutes)}m ago`;
        return { ...u, status, lastSeen };
      });
  }, [users]);

  useEffect(() => {
    const fetchUsers = async () => {
      setLoading(true);
      try {
        const res = await adminApi.getAllUsers();
        if (res.success && Array.isArray(res.data)) setUsers(res.data);
      } catch (error) {
        console.error('Failed to fetch tracking data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchUsers();
    const interval = setInterval(fetchUsers, 10000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!historyMember) {
      setLocationHistory([]);
      return;
    }
    setLoadingHistory(true);
    adminApi.getUserLocationHistory(historyMember.id, 100)
      .then(res => setLocationHistory(res.success ? res.data : []))
      .catch(() => setLocationHistory([]))
      .finally(() => setLoadingHistory(false));
  }, [historyMember]);

  const initMap = React.useCallback(() => {
    if (!mapRef.current || !window.google) return;
    let defaultCenter = { lat: 9.005401, lng: 38.763611 };
    if (teamMembers[0]?.current_location) {
      defaultCenter = {
        lat: Number(teamMembers[0].current_location.latitude),
        lng: Number(teamMembers[0].current_location.longitude),
      };
    }

    const map = new window.google.maps.Map(mapRef.current, {
      center: defaultCenter,
      zoom: 12,
      mapTypeId: 'hybrid',
    });
    mapInstanceRef.current = map;

    const bounds = new window.google.maps.LatLngBounds();
    let markersAdded = 0;

    teamMembers.forEach(user => {
      const loc = user.current_location;
      if (!loc?.latitude || !loc?.longitude) return;
      const position = { lat: Number(loc.latitude), lng: Number(loc.longitude) };
      const marker = new window.google.maps.Marker({
        position,
        map,
        title: `${user.firstname} ${user.lastname}`,
        label: { text: user.firstname.charAt(0).toUpperCase(), color: 'white', fontWeight: 'bold', fontSize: '12px' },
      });
      const infoWindow = new window.google.maps.InfoWindow({
        content: `
          <div style="color: black; padding: 8px; min-width: 150px;">
            <h4 style="margin: 0 0 5px 0; font-weight: bold; font-size: 14px;">${user.firstname} ${user.lastname}</h4>
            <p style="margin: 0; font-size: 12px; color: #333;">@${user.user_name}</p>
            <p style="margin: 5px 0 0 0; font-size: 11px; color: #666;">${loc.address || 'Unknown'}</p>
          </div>
        `,
      });
      marker.addListener('click', () => infoWindow.open(map, marker));
      bounds.extend(position);
      markersAdded++;
    });

    if (markersAdded > 0) {
      map.fitBounds(bounds);
      if (markersAdded === 1) {
        const listener = window.google.maps.event.addListener(map, 'idle', () => {
          map.setZoom(15);
          window.google.maps.event.removeListener(listener);
        });
      }
    }
  }, [teamMembers]);

  useEffect(() => {
    if (loading) return;
    if (window.google && window.google.maps) {
      initMap();
      return;
    }
    const existingScript = document.getElementById('googleMapsScript');
    if (!existingScript) {
      const script = document.createElement('script');
      script.id = 'googleMapsScript';
      const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&callback=initMap`;
      script.async = true;
      script.defer = true;
      window.initMap = initMap;
      document.head.appendChild(script);
      script.onerror = () => console.error('Google Maps script failed to load.');
    } else {
      window.initMap = initMap;
      if (window.google && window.google.maps) initMap();
    }
  }, [loading, initMap]);

  const handleExport = () => {
    if (teamMembers.length === 0) {
      alert('There is no currently-tracked personnel data to export.');
      return;
    }
    setExporting(true);
    try {
      exportToCsv('tracking-export', teamMembers.map(m => ({
        Name: `${m.firstname} ${m.lastname}`,
        Role: Array.isArray(m.roles) ? m.roles[0]?.role?.name : 'No role',
        Status: m.status,
        'Last Seen': m.lastSeen,
        Latitude: m.current_location!.latitude,
        Longitude: m.current_location!.longitude,
        Address: m.current_location!.address || '',
      })));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="p-6 overflow-y-auto h-full">
      <div className="flex items-center gap-4 mb-3">
        <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0">
          <Navigation className="w-6 h-6 text-indigo-600" />
        </span>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">GPS Tracking</h1>
          <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Force Live Map</p>
        </div>
      </div>
      <div className="flex items-center gap-2 mb-3">
        <span className="w-2 h-2 bg-green-500 rounded-full" />
        <span className="text-[10px] font-black text-green-600 tracking-[1px]">LIVE TRACKING ACTIVE</span>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm h-[400px] mb-6 overflow-hidden relative">
        <div ref={mapRef} style={{ height: '100%', width: '100%' }} />
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-gray-100">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
          </div>
        )}
      </div>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm mb-6">
        <div className="px-6 py-4 border-b border-gray-200">
          <h3 className="text-xl font-extrabold text-gray-900">Active Personnel</h3>
        </div>
        <div className="divide-y divide-gray-100">
          {loading ? (
            <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500" /></div>
          ) : teamMembers.length === 0 ? (
            <p className="text-center text-gray-500 text-sm py-8">No personnel currently reporting a location.</p>
          ) : (
            teamMembers.map(m => (
              <div key={m.id} className="flex items-center gap-3 px-6 py-3">
                <div className="w-9 h-9 rounded-full bg-gray-200 flex items-center justify-center text-xs font-bold text-gray-600 flex-shrink-0">
                  {m.firstname.charAt(0)}{m.lastname.charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-gray-900 truncate">{m.firstname} {m.lastname}</div>
                  <div className="text-xs text-gray-500 capitalize">
                    {(Array.isArray(m.roles) ? m.roles[0]?.role?.name : 'No role')?.replace(/_/g, ' ')} &middot; {m.lastSeen}
                  </div>
                </div>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${m.status === 'Active' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                  {m.status}
                </span>
                <button
                  onClick={() => setHistoryMember({ id: m.id, name: `${m.firstname} ${m.lastname}` })}
                  title={`View location history for ${m.firstname} ${m.lastname}`}
                  className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-full"
                >
                  <Clock className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      <h2 className="text-xl font-extrabold text-gray-900 mb-3">Tracking Commands</h2>
      <div className="grid grid-cols-2 gap-4 max-w-2xl">
        <button onClick={handleExport} disabled={exporting} className="text-left bg-white rounded-2xl border border-gray-200 p-5 shadow-sm hover:shadow-md transition disabled:opacity-60">
          <span className="w-12 h-12 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: '#10B981' }}><Download className="w-6 h-6 text-white" /></span>
          <span className="block text-base font-bold text-gray-900">{exporting ? 'Exporting…' : 'Export'}</span>
          <span className="block text-sm text-gray-500 mt-0.5">CSV data</span>
        </button>
        <button onClick={() => navigate('/admin?page=communication')} className="text-left bg-white rounded-2xl border border-gray-200 p-5 shadow-sm hover:shadow-md transition">
          <span className="w-12 h-12 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: '#EF4444' }}><Megaphone className="w-6 h-6 text-white" /></span>
          <span className="block text-base font-bold text-gray-900">Alert Unit</span>
          <span className="block text-sm text-gray-500 mt-0.5">Broadcast</span>
        </button>
      </div>

      {/* History modal */}
      {historyMember && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={() => setHistoryMember(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
              <h3 className="font-bold text-gray-900 truncate">{historyMember.name} — Location History</h3>
              <button onClick={() => setHistoryMember(null)} aria-label="Close location history" className="font-bold text-indigo-600 flex-shrink-0">Close</button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {loadingHistory ? (
                <div className="flex justify-center py-6"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500" /></div>
              ) : locationHistory.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-6">No location history recorded for this person yet.</p>
              ) : (
                <div className="space-y-3">
                  {locationHistory.map(h => (
                    <div key={h.id} className="border-b border-gray-100 pb-3">
                      <div className="text-sm font-semibold text-gray-900">{new Date(h.created_at).toLocaleString()}</div>
                      <div className="text-xs text-gray-500 mt-0.5">{h.address || `${h.latitude.toFixed(5)}, ${h.longitude.toFixed(5)}`}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GPSTracking;
