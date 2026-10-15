import React, { useState, useEffect, useMemo } from 'react';
import { Users, FileText, List, Map as MapIcon, Bell, Star, Mic, AlertTriangle, MessageCircle } from 'lucide-react';
import { PageHeader, StatBox, StatRow, Section, TileGrid, COLORS, STAT } from '../../components/dashboard/DashboardParts';
import { useNavigate } from 'react-router-dom';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
import AttendanceCard from '../../components/shared/AttendanceCard';
import RoleEscalationQueue from '../shared/RoleEscalationQueue';
import { adminApi, incidentApi, ApiUser, ApiIncident } from '../../services/api';

interface PersonnelRow {
  id: number;
  name: string;
  role: string;
  photo: string;
  status: 'On Scene' | 'En Route' | 'Available';
}

const getRoleNames = (user: ApiUser): string[] => {
  const roles = Array.isArray(user.roles) ? user.roles : user.roles ? [user.roles] : [];
  return roles.map(r => r.role?.name?.toLowerCase().replace(/\s+/g, '_')).filter(Boolean) as string[];
};

const CrowdControlDashboard: React.FC = () => {
  const navigate = useNavigate();
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [usersLocations, setUsersLocations] = useState<ApiUser[]>([]);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        setError(null);
        const results = await Promise.allSettled([
          adminApi.getAllUsers(),
          adminApi.getUsersLocations(),
          incidentApi.getIncidents(),
        ]);

        if (results[0].status === 'fulfilled' && results[0].value.success) {
          setUsers(results[0].value.data || []);
        }
        if (results[1].status === 'fulfilled' && results[1].value.success) {
          setUsersLocations(results[1].value.data || []);
        }
        if (results[2].status === 'fulfilled' && results[2].value.success) {
          setIncidents(results[2].value.data || []);
        }
        if (results.every(r => r.status === 'rejected')) {
          setError('Failed to load dashboard data');
        }
      } catch (err) {
        console.error('Error fetching crowd control dashboard data:', err);
        setError('Failed to load dashboard data');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const personnel: PersonnelRow[] = useMemo(() => {
    // Like the phone: the first ten people the server shows this role.
    return users.slice(0, 10).map(u => {
      const locationUser = usersLocations.find(lu => lu.id === u.id);
      let status: PersonnelRow['status'] = 'Available';
      if (locationUser?.current_location) {
        const lastUpdate = new Date(locationUser.current_location.updated_at || '');
        const diffMinutes = (Date.now() - lastUpdate.getTime()) / (1000 * 60);
        if (diffMinutes < 10) status = 'On Scene';
        else if (diffMinutes < 30) status = 'En Route';
      }
      const roleName = getRoleNames(u)[0];
      return {
        id: u.id,
        name: `${u.firstname || ''} ${u.lastname || ''}`.trim() || u.user_name,
        role: roleName ? roleName.replace(/_/g, ' ').toUpperCase() : 'Member',
        photo: u.photo,
        status,
      };
    });
  }, [users, usersLocations]);

  const crowdControlIncidents = useMemo(
    () => incidents.filter(i => i.report_type === 'crowd_control'),
    [incidents]
  );

  const ready = personnel.filter(p => p.status === 'Available').length;
  const inField = personnel.filter(p => p.status === 'On Scene').length;

  const actionLogs = useMemo(
    () => crowdControlIncidents.slice(0, 5).map(i => ({
      id: i.id,
      time: new Date(i.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      title: i.status === 'Closed' ? 'Incident Resolved' : 'Incident Logged',
      subtitle: i.description || i.type || 'Field report',
    })),
    [crowdControlIncidents]
  );

  const go = (page: string) => () => navigate(`/crowd-control?page=${page}`);
  const statusTone = (s: PersonnelRow['status']) =>
    s === 'On Scene' ? 'bg-red-100 text-red-800' : s === 'En Route' ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800';

  // Mirrors frontend/src/features/crowd_control/screens/CommandCenterScreen.tsx (phone).
  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <PageHeader title="Unit Command" subtitle="Crowd Control Operations" Icon={Users} />

      <div data-tour="cc.stats">
      <StatRow>
        <StatBox value={ready} label="Ready" color={STAT.success} />
        <StatBox value={inField} label="In Field" color={STAT.error} />
        <StatBox value={crowdControlIncidents.length} label="Reports" color={STAT.info} />
      </StatRow>
      </div>

      <AttendanceCard />

      <ShiftCheckInCard />

      {error && !loading && <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>}

      <Section title="Quick Actions">
        <TileGrid items={[
          { Icon: FileText, color: COLORS.info, title: 'Reports', subtitle: 'Incident filing', tour: 'incident.report_button', onClick: go('report-incident') },
          { Icon: List, color: COLORS.violet, title: 'Incident Log', subtitle: 'Manage & resolve', tour: 'cc.log_tile', onClick: go('incident-logging') },
          { Icon: MapIcon, color: COLORS.warning, title: 'Live Map', subtitle: 'Unit locations', tour: 'cc.map_tile', onClick: go('map') },
          { Icon: Bell, color: COLORS.error, title: 'Alerts', subtitle: 'Unit wide', tour: 'cc.alerts_tile', onClick: go('alerts') },
          { Icon: Star, color: COLORS.warning, title: 'My Team', subtitle: 'Lead duties', tour: 'team.my_team', onClick: go('my-leadership') },
          { Icon: AlertTriangle, color: COLORS.error, title: 'Emergency Push', subtitle: 'Instant emergency alert', onClick: go('emergency-push') },
          { Icon: MessageCircle, color: COLORS.success, title: 'Broadcast', subtitle: 'Force alert', tour: 'cc.force_alert_tile', onClick: go('emergency-alert') },
        ]} />
      </Section>

      <Section title="Radio Transmission">
        <div className="bg-white rounded-2xl border border-gray-200 p-6 flex flex-col items-center">
          <button onClick={() => alert('Not Available Yet: Radio/voice transmission is not built yet.')} aria-label="Hold to talk, unit channel"
            className="w-20 h-20 rounded-full bg-red-500 flex items-center justify-center shadow-lg hover:bg-red-600">
            <Mic className="w-10 h-10 text-white" />
          </button>
          <p className="text-sm font-semibold text-gray-500 mt-4">Hold to Talk - Unit Channel</p>
        </div>
      </Section>

      <RoleEscalationQueue role="crowd_control" />

      <div data-tour="cc.personnel">
      <Section title="Personnel Status">
        {loading ? (
          <div className="flex justify-center py-4"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" /></div>
        ) : personnel.slice(0, 5).map(p => (
          <div key={p.id} className="flex items-center py-2.5 border-b border-gray-200">
            <img src={p.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(p.name)}&background=e2e8f0&color=334155`} alt="" className="w-11 h-11 rounded-full mr-3" />
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold text-gray-900 truncate">{p.name}</div>
              <div className="text-xs text-gray-500">{p.role}</div>
            </div>
            <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full ${statusTone(p.status)}`}>{p.status}</span>
          </div>
        ))}
        <button onClick={go('team')} aria-label="See all personnel" data-tour="cc.see_all_button" className="w-full py-3 text-sm font-bold text-indigo-600">See All Personnel</button>
      </Section>
      </div>

      <Section title="Recent Activity Log">
        {loading ? (
          <div className="flex justify-center py-3"><div className="animate-spin rounded-full h-5 w-5 border-b-2 border-indigo-600" /></div>
        ) : actionLogs.length > 0 ? (
          <div>
            {actionLogs.map((log, i) => (
              <div key={log.id} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 mt-1.5" />
                  {i < actionLogs.length - 1 && <span className="w-px flex-1 bg-gray-300" />}
                </div>
                <div className="pb-4">
                  <div className="text-xs text-gray-500">{log.time}</div>
                  <div className="text-[15px] font-bold text-gray-900">{log.title}</div>
                  <div className="text-[13px] text-gray-500 line-clamp-2">{log.subtitle}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-center text-sm italic text-gray-500 py-3">No recent activity</p>
        )}
      </Section>
    </div>
  );
};

export default CrowdControlDashboard;