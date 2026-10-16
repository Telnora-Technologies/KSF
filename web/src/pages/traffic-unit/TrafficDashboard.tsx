import React, { useState, useEffect } from 'react';
import { Car, AlertTriangle, MapPin, Loader2, List, Star, PlusCircle, Users as UsersIcon, Map } from 'lucide-react';
import { PageHeader, StatBox, StatRow, Section, TileGrid, COLORS, STAT, TileItem } from '../../components/dashboard/DashboardParts';
import { useNavigate } from 'react-router-dom';
import AttendanceCard from '../../components/shared/AttendanceCard';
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

  const go = (page: string) => () => navigate(`/traffic-unit?page=${page}`);
  const tiles: TileItem[] = [
    { title: 'VIP Vehicles', subtitle: 'Entry & Exit', tour: 'traffic.vip_tile', Icon: Car, color: '#9333EA', onClick: go('vip-vehicles') },
    { title: 'Live Map', subtitle: 'Parking Zones', Icon: Map, color: COLORS.success, onClick: go('parking-zones') },
    { title: 'Incidents', subtitle: 'Report Traffic', tour: 'incident.report_button', Icon: AlertTriangle, color: COLORS.error, onClick: go('incident-report') },
    { title: 'History', subtitle: 'Traffic Logs', tour: 'traffic.history_tile', Icon: List, color: COLORS.warning, onClick: go('incident-history') },
    { title: 'My Team', subtitle: 'Lead duties', tour: 'team.my_team', Icon: Star, color: COLORS.warning, onClick: go('my-leadership') },
    { title: 'Vehicles', subtitle: 'Access & entry logs', Icon: Car, color: '#0EA5E9', onClick: go('vehicles') },
    ...(isLead ? [
      { title: 'Create Zone', subtitle: 'New parking zone', Icon: PlusCircle, color: '#4F46E5', onClick: go('parking-zones') },
      { title: 'Assign Team', subtitle: 'Officers to zones', tour: 'traffic.assign_tile', Icon: UsersIcon, color: '#4F46E5', onClick: go('assign-zone-officers') },
    ] : []),
  ];

  // Mirrors frontend/src/features/traffic_unit/screens/TrafficControlScreen.tsx (phone).
  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <PageHeader title="Traffic Unit" subtitle="Flow & Parking" Icon={Car} />

      {loading ? (
        <div className="flex items-center justify-center py-8"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>
      ) : (
        <>
          <div data-tour="traffic.stats">
          <StatRow>
            <StatBox value={totalOccupied} label="Vehicles In" color={STAT.info} />
            <StatBox value={Math.max(0, totalCapacity - totalOccupied)} label="Slots Left" color={STAT.success} />
            <StatBox value={activeAlerts} label="Alerts" color={STAT.error} />
          </StatRow>
          </div>

          <AttendanceCard />

          <EmergencyAlertButton basePath="/traffic-unit" />

          {myZone && (
            <div className="bg-white rounded-xl border border-gray-200 p-3.5 flex items-center gap-2.5">
              <MapPin className="w-5 h-5 text-indigo-600 flex-shrink-0" />
              <div>
                <div className="text-sm font-bold text-gray-900">My Zone: {myZone.zone?.name || `Zone #${myZone.zone_id}`}</div>
                <div className="text-xs text-gray-500">{myZone.zone?.address}</div>
              </div>
            </div>
          )}

          <Section title="Operations">
            <TileGrid items={tiles} />
          </Section>

          <RoleEscalationQueue role="traffic" />

          <div data-tour="traffic.parking_list">
          <Section title="Parking Zones">
            {parkingZones.map((z) => (
              <div key={z.id} className="flex items-center bg-white rounded-xl border border-gray-200 p-4">
                <div className="flex-1">
                  <div className="text-base font-bold text-gray-900">{z.name}</div>
                  <div className="text-xs text-gray-500 mt-0.5">{z.occupied}/{z.capacity} slots filled</div>
                </div>
                <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full ${z.is_open ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                  {z.is_open ? 'OPEN' : 'CLOSED'}
                </span>
              </div>
            ))}
          </Section>
          </div>
        </>
      )}
    </div>
  );
};

export default TrafficDashboard;