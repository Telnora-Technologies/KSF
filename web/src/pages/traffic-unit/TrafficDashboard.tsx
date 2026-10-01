import React, { useState, useEffect } from 'react';
import {
  Car,
  ParkingCircle,
  AlertTriangle,
  Clock,
  Megaphone,
  MapPin,
  Loader2
} from 'lucide-react';
import Button from '../../components/ui/Button';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
import {
  trafficControlApi,
  incidentApi,
  parkingApi,
  broadcastApi,
  ApiParkingZone,
  ApiIncident,
  ApiParkingSummary,
  ApiBroadcast
} from '../../services/api';

interface TrafficDashboardProps {
  isLead?: boolean;
}

// Matches the phone's TrafficControlScreen: broadcasts, parking-zone
// summary, incidents, and the officer's own zone assignment at a glance.
const TrafficDashboard: React.FC<TrafficDashboardProps> = ({ isLead }) => {
  const [loading, setLoading] = useState(true);
  const [parkingZones, setParkingZones] = useState<ApiParkingZone[]>([]);
  const [parkingSummary, setParkingSummary] = useState<ApiParkingSummary | null>(null);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [broadcasts, setBroadcasts] = useState<ApiBroadcast[]>([]);

  useEffect(() => {
    const fetchDashboard = async () => {
      setLoading(true);
      try {
        const results = await Promise.allSettled([
          trafficControlApi.getAllParkingZones(),
          parkingApi.getSummary(),
          incidentApi.getIncidents(),
          broadcastApi.getUsersBroadcasts(),
        ]);

        if (results[0].status === 'fulfilled' && (results[0].value as any).success) {
          setParkingZones((results[0].value as any).data || []);
        }
        if (results[1].status === 'fulfilled' && (results[1].value as any).success) {
          setParkingSummary((results[1].value as any).data || null);
        }
        if (results[2].status === 'fulfilled' && (results[2].value as any).success) {
          setIncidents((results[2].value as any).data || []);
        }
        if (results[3].status === 'fulfilled' && (results[3].value as any).success) {
          setBroadcasts((results[3].value as any).data || []);
        }
      } catch (err) {
        console.error('Error loading traffic dashboard:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboard();
  }, []);

  const totalOccupied = parkingZones.reduce((acc, z) => acc + (z.occupied || 0), 0);
  const totalCapacity = parkingZones.reduce((acc, z) => acc + (z.capacity || 0), 0);
  const activeAlerts = incidents.filter(inc => (inc.status || '').toLowerCase() === 'open').length;

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Traffic Unit Dashboard</h1>
          <div className="mt-2">
            <h2 className="text-lg font-medium text-gray-900">Flow & Parking</h2>
            <p className="text-sm text-gray-500">{isLead ? 'Team Lead view' : 'Real-time traffic control overview'}</p>
          </div>
        </div>
      </div>

      <ShiftCheckInCard />

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
          <span className="ml-2 text-gray-400">Loading dashboard data...</span>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <Car className="w-6 h-6 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mb-1">{totalOccupied}</div>
          <div className="text-sm text-gray-600">Vehicles In</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <ParkingCircle className="w-6 h-6 text-green-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mb-1">{Math.max(0, totalCapacity - totalOccupied)}</div>
          <div className="text-sm text-gray-600">Slots Left</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <AlertTriangle className="w-6 h-6 text-red-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mb-1">{activeAlerts}</div>
          <div className="text-sm text-gray-600">Active Alerts</div>
        </div>
      </div>

      <div className="flex justify-end">
        <Button
          className="bg-red-600 hover:bg-red-700 text-white"
          onClick={() => window.location.href = '/traffic-unit?page=incident-report'}
        >
          <AlertTriangle className="w-4 h-4 mr-2" /> Report Incident
        </Button>
      </div>

      {/* Broadcasts */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center space-x-2 mb-4">
          <Megaphone className="w-5 h-5 text-gray-700" />
          <h3 className="text-lg font-semibold text-gray-900">Broadcasts</h3>
        </div>
        {broadcasts.length === 0 ? (
          <p className="text-sm text-gray-500 italic">No active broadcasts.</p>
        ) : (
          <div className="space-y-3">
            {broadcasts.map(b => (
              <div key={b.id} className="p-3 bg-gray-50 rounded-lg">
                <div className="text-sm font-medium text-gray-900">{b.title || 'Broadcast'}</div>
                <div className="text-sm text-gray-600">{b.message}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Parking Zones Summary */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900">Parking Zones</h3>
          <div className="text-sm text-gray-500">
            {parkingSummary?.total_records || 0} total moves
          </div>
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

      {/* Recent Incidents */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center space-x-2 mb-4">
          <Clock className="w-5 h-5 text-gray-700" />
          <h3 className="text-lg font-semibold text-gray-900">Recent Incidents</h3>
        </div>
        {incidents.length === 0 ? (
          <p className="text-sm text-gray-500 italic">No incidents reported.</p>
        ) : (
          <div className="divide-y divide-gray-200">
            {incidents.slice(0, 5).map(inc => (
              <div key={inc.id} className="py-3 flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium text-gray-900">{inc.type} <span className="text-xs font-mono text-gray-500 ml-2">{inc.incident_code}</span></div>
                  <div className="text-xs text-gray-500">{inc.incident_location?.address}</div>
                </div>
                <span className="text-xs text-gray-500">{new Date(inc.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default TrafficDashboard;
