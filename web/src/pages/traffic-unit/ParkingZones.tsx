import React, { useEffect, useRef, useState } from 'react';
import { Car, Loader2, Plus, Users } from 'lucide-react';
import { trafficControlApi, ApiParkingZone, ApiVehicleRegistration } from '../../services/api';
import { leadershipApi } from '../../services/api';
import ParkingManagement from '../access-control/ParkingManagement';

// Mirrors the phone's traffic_unit ParkingMapScreen ("Zone Logistics /
// Parking & Flow Control"): lead shortcuts, Force Zones / Active Fleet /
// Slots Open, the hybrid Sector Map and the first three zones under Zone
// Status. The full zone configuration + live parking monitor below it is
// the web's richer extra (same endpoints as access-control's page).
const ParkingZones: React.FC<{ onNavigate?: (page: string) => void }> = ({ onNavigate }) => {
  const [zones, setZones] = useState<ApiParkingZone[]>([]);
  const [vehicles, setVehicles] = useState<ApiVehicleRegistration[]>([]);
  const [isLead, setIsLead] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mapReady, setMapReady] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    trafficControlApi.getAllParkingZones()
      .then((res) => setZones(res.success ? res.data || [] : []))
      .catch(() => setZones([]))
      .finally(() => setLoading(false));
    trafficControlApi.getAllVehicles()
      .then((res) => setVehicles(res.success ? res.data || [] : []))
      .catch(() => setVehicles([]));
    leadershipApi.getMyLeadershipDashboard()
      .then((res) => setIsLead(res.success && Array.isArray(res.data) && res.data.some((g) => g.role === 'traffic_unit')))
      .catch(() => setIsLead(false));
  }, []);

  // Google Maps loader - same pattern as quick-response/IncidentsMap.tsx.
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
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

  useEffect(() => {
    const w = window as any;
    if (!mapReady || !mapRef.current || !w.google) return;
    const located = zones.filter((z) => z.location?.latitude && z.location?.longitude);
    const center = located[0]
      ? { lat: Number(located[0].location.latitude), lng: Number(located[0].location.longitude) }
      : { lat: 9.0596301, lng: 7.4855197 };
    const map = new w.google.maps.Map(mapRef.current, { center, zoom: 17, mapTypeId: 'hybrid' });
    located.forEach((z) => {
      new w.google.maps.Marker({ position: { lat: Number(z.location.latitude), lng: Number(z.location.longitude) }, map, title: z.name });
    });
  }, [mapReady, zones]);

  const openSlots = zones.reduce((sum, z) => sum + Math.max((z.capacity || 0) - (z.occupied || 0), 0), 0);
  const statBox = (count: number, label: string, color: string) => (
    <div className="flex-1 bg-white rounded-xl border border-gray-200 p-4 text-center shadow-sm">
      <div className="text-2xl font-extrabold" style={{ color }}>{count}</div>
      <div className="text-xs text-gray-500 mt-1">{label}</div>
    </div>
  );

  return (
    <div>
      <div className="p-6 space-y-6">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
            <Car className="w-5 h-5 text-blue-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Zone Logistics</h1>
            <p className="text-sm text-gray-600">Parking & Flow Control</p>
          </div>
        </div>

        {isLead && onNavigate && (
          <div className="flex gap-2.5 max-w-xl">
            <button onClick={() => document.getElementById('parking-management')?.scrollIntoView({ behavior: 'smooth' })} className="flex-1 flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg py-2.5">
              <Plus className="w-4 h-4" /> Create Zone
            </button>
            <button onClick={() => onNavigate('assign-zone-officers')} className="flex-1 flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg py-2.5">
              <Users className="w-4 h-4" /> Assign Team
            </button>
          </div>
        )}

        <div className="flex gap-3">
          {statBox(zones.length, 'Force Zones', '#3B82F6')}
          {statBox(vehicles.length, 'Active Fleet', '#10B981')}
          {statBox(openSlots, 'Slots Open', '#F59E0B')}
        </div>

        <div>
          <h2 className="text-lg font-bold text-gray-900 mb-3">Sector Map</h2>
          {apiKey ? (
            <div ref={mapRef} className="h-[300px] rounded-2xl border border-gray-200 overflow-hidden" />
          ) : (
            <div className="h-[300px] rounded-2xl border border-gray-200 bg-gray-100 flex items-center justify-center text-sm text-gray-500">
              Map unavailable - zones are listed below
            </div>
          )}
        </div>

        <div>
          <h2 className="text-lg font-bold text-gray-900 mb-3">Zone Status</h2>
          {loading ? (
            <Loader2 className="w-5 h-5 animate-spin text-gray-500" />
          ) : (
            <div className="space-y-2">
              {zones.slice(0, 3).map((z) => (
                <div key={z.id} className="flex items-center bg-white rounded-xl border border-gray-200 p-4">
                  <div className="flex-1">
                    <div className="text-[15px] font-bold text-gray-900">{z.name}</div>
                    <div className="text-[11px] text-gray-500 mt-0.5">{z.occupied}/{z.capacity} Slots Active</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${z.is_open ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                    {z.is_open ? 'OPEN' : 'CLOSED'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-gray-200 mt-2" id="parking-management">
        <ParkingManagement />
      </div>
    </div>
  );
};

export default ParkingZones;
