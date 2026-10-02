import React, { useState, useEffect } from 'react';
import {
  Car,
  AlertTriangle,
  MapPin,
  Loader2,
  FileText,
  List,
  Star,
  PlusCircle,
  Users as UsersIcon,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
import EmergencyAlertButton from '../shared/EmergencyAlertButton';
import RoleEscalationQueue from '../shared/RoleEscalationQueue';
import {
  trafficControlApi,
  incidentApi,
  ApiParkingZone,
  ApiIncident,
  ApiZoneOfficerAssignment,
} from '../../services/api';

interface TrafficDashboardProps {
  isLead?: boolean;
}

// Matches frontend/src/features/traffic_unit/screens/TrafficControlScreen.tsx
// exactly: three stats, shift check-in, emergency alert, my-zone card, the
// Operations action grid (with the two lead-only tiles appended the same
// way the phone's isTrafficTeamLead check does), the role escalation
// queue, and the parking zones list.
const TrafficDashboard: React.FC<TrafficDashboardProps> = ({ isLead }) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [parkingZones, setParkingZones] = useState<ApiParkingZone[]>([]);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [myZone, setMyZone] = useState<ApiZoneOfficerAssignment | null>(null);

  useEffect(() => {
    const fetchDashboard = async () => {
      setLoading(true);
      try {
        const results = await Promise.allSettled([
          trafficControlApi.getAllParkingZones(),
          incidentApi.getIncidents(),
          trafficControlApi.getMyZoneAssignment(),
        ]);

        if (results[0].status === 'fulfilled' && results[0].value.success) {
          setParkingZones(results[0].value.data || []);
        }
        if (results[1].status === 'fulfilled' && results[1].value.success) {
          setIncidents(results[1].value.data || []);
        }
        if (results[2].status === 'fulfilled' && results[2].value.success) {
          setMyZone(results[2].value.data || null);
        }
      } finally {
        setLoading(false);
      }
    };

    fetchDashboard();
  }, []);

  const totalOccupied = parkingZones.reduce((acc, z) => acc + (z.occupied || 0), 0);
  const totalCapacity = parkingZones.reduce((acc, z) => acc + (z.capacity || 0), 0);
  const activeAlerts = incidents.filter(inc => (inc.status || '').toLowerCase() === 'open').length;

  const tiles = [
    { title: 'VIP Vehicles', subtitle: 'Entry & Exit', icon: Car, color: 'text-violet-600', bg: 'bg-violet-50', page: 'vip-vehicles' },
    { title: 'Live Map', subtitle: 'Parking Zones', icon: MapPin, color: 'text-green-600', bg: 'bg-green-50', page: 'parking-zones' },
    { title: 'Incidents', subtitle: 'Report Traffic', icon: AlertTriangle, color: 'text-red-600', bg: 'bg-red-50', page: 'incident-report' },
    { title: 'History', subtitle: 'Traffic Logs', icon: List, color: 'text-amber-600', bg: 'bg-amber-50', page: 'incident-history' },
    { title: 'My Team', subtitle: 'Lead duties', icon: Star, color: 'text-amber-600', bg: 'bg-amber-50', page: 'my-leadership' },
    { title: 'Vehicles', subtitle: 'Access & entry logs', icon: FileText, color: 'text-sky-600', bg: 'bg-sky-50', page: 'vehicles' },
    ...(isLead ? [
      { title: 'Create Zone', subtitle: 'New parking zone', icon: PlusCircle, color: 'text-blue-600', bg: 'bg-blue-50', page: 'parking-zones' },
      { title: 'Assign Team', subtitle: 'Officers to zones', icon: UsersIcon, color: 'text-blue-600', bg: 'bg-blue-50', page: 'assign-zone-officers' },
    ] : []),
  ];

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Traffic Unit</h1>
        <p className="text-sm text-gray-600 mt-1">Flow &amp; Parking</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
          <span className="ml-2 text-gray-400">Loading dashboard data...</span>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
              <div className="text-xs text-gray-500 mb-1">Vehicles In</div>
              <div className="text-2xl font-bold text-blue-600">{totalOccupied}</div>
            </div>
            <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
              <div className="text-xs text-gray-500 mb-1">Slots Left</div>
              <div className="text-2xl font-bold text-green-600">{Math.max(0, totalCapacity - totalOccupied)}</div>
            </div>
            <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
              <div className="text-xs text-gray-500 mb-1">Alerts</div>
              <div className="text-2xl font-bold text-red-600">{activeAlerts}</div>
            </div>
          </div>

          <ShiftCheckInCard />

          <EmergencyAlertButton basePath="/traffic-unit" />

          {myZone && (
            <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm flex items-center gap-3">
              <MapPin className="w-5 h-5 text-blue-600 flex-shrink-0" />
              <div>
                <div className="text-sm font-semibold text-gray-900">My Zone: {myZone.zone?.name || `Zone #${myZone.zone_id}`}</div>
                <div className="text-xs text-gray-500">{myZone.zone?.address}</div>
              </div>
            </div>
          )}

          <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6">
            <h3 className="text-sm font-semibold text-gray-900 mb-4">Operations</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {tiles.map((tile, i) => (
                <button
                  key={`${tile.page}-${i}`}
                  onClick={() => navigate(`/traffic-unit?page=${tile.page}`)}
                  className="flex flex-col items-center gap-2 p-4 rounded-lg border border-gray-200 hover:bg-gray-50 text-center"
                >
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${tile.bg}`}>
                    <tile.icon className={`w-5 h-5 ${tile.color}`} />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-gray-900">{tile.title}</div>
                    <div className="text-xs text-gray-500">{tile.subtitle}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <RoleEscalationQueue role="traffic" />

          <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Parking Zones</h3>
            </div>
            <div className="space-y-3">
              {parkingZones.length > 0 ? parkingZones.map(z => (
                <div key={z.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div className="flex items-center space-x-3">
                    <MapPin className="w-4 h-4 text-gray-400" />
                    <div>
                      <div className="text-sm font-medium text-gray-900">{z.name}</div>
                      <div className="text-xs text-gray-500">{z.occupied || 0}/{z.capacity || 0} slots filled</div>
                    </div>
                  </div>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${z.is_open ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                    {z.is_open ? 'OPEN' : 'CLOSED'}
                  </span>
                </div>
              )) : (
                <p className="text-sm text-gray-500 italic">No parking zones found.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default TrafficDashboard;
