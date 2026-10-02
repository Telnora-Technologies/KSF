import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  ClipboardList,
  FileWarning,
  Map as MapIcon,
  Megaphone,
  Activity,
  Clock,
  AlertTriangle,
  Bell,
  AlertCircle,
  Star,
  Mic,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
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

  const crowdControlUsers = useMemo(
    () => users.filter(u => getRoleNames(u).includes('crowd_control')),
    [users]
  );

  const personnel: PersonnelRow[] = useMemo(() => {
    return crowdControlUsers.slice(0, 10).map(u => {
      const locationUser = usersLocations.find(lu => lu.id === u.id);
      let status: PersonnelRow['status'] = 'Available';
      if (locationUser?.current_location) {
        const lastUpdate = new Date(locationUser.current_location.updated_at || '');
        const diffMinutes = (Date.now() - lastUpdate.getTime()) / (1000 * 60);
        if (diffMinutes < 10) status = 'On Scene';
        else if (diffMinutes < 30) status = 'En Route';
      }
      return {
        id: u.id,
        name: `${u.firstname || ''} ${u.lastname || ''}`.trim() || u.user_name,
        role: u.rank || 'Crowd Control',
        photo: u.photo,
        status,
      };
    });
  }, [crowdControlUsers, usersLocations]);

  const crowdControlIncidents = useMemo(
    () => incidents.filter(i => i.report_type === 'crowd_control'),
    [incidents]
  );

  const stats = useMemo(() => {
    const ready = personnel.filter(p => p.status === 'Available').length;
    const inField = personnel.filter(p => p.status === 'On Scene').length;
    const today = new Date().toDateString();
    const reportsToday = crowdControlIncidents.filter(
      i => new Date(i.created_at).toDateString() === today
    ).length;
    return { ready, inField, reportsToday };
  }, [personnel, crowdControlIncidents]);

  const recentActivity = useMemo(() => {
    return [...crowdControlIncidents]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 6)
      .map(i => ({
        id: i.id,
        title: i.status === 'Closed' ? 'Incident Resolved' : 'Incident Logged',
        subtitle: i.description || i.type || 'Field report',
        time: new Date(i.created_at).toLocaleString(),
      }));
  }, [crowdControlIncidents]);

  const statCards = [
    { title: 'Ready', value: stats.ready, icon: Users, color: 'text-green-600' },
    { title: 'In Field', value: stats.inField, icon: Activity, color: 'text-red-600' },
    { title: 'Reports Today', value: stats.reportsToday, icon: FileWarning, color: 'text-blue-600' },
  ];

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Crowd Control Dashboard</h1>
          <div className="mt-2">
            <h2 className="text-lg font-medium text-gray-900">Unit Command</h2>
            <p className="text-sm text-gray-500">Crowd control operations overview</p>
          </div>
        </div>
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2 text-sm text-gray-500">
            <Clock className="w-4 h-4" />
            <span>Last updated: Just now</span>
          </div>
          <div className="flex items-center space-x-2 text-sm text-green-600">
            <div className="w-2 h-2 bg-green-500 rounded-full"></div>
            <span>System Operational</span>
          </div>
        </div>
      </div>

      <ShiftCheckInCard />

      {loading && (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-500"></div>
          <span className="ml-2 text-gray-400">Loading dashboard data...</span>
        </div>
      )}

      {error && !loading && (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {statCards.map((stat, index) => (
          <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <stat.icon className={`w-6 h-6 ${stat.color}`} />
            </div>
            <div className="text-2xl font-bold text-gray-900 mb-1">{stat.value}</div>
            <div className="text-sm text-gray-600">{stat.title}</div>
          </div>
        ))}
      </div>

      {/* Quick Actions - mirrors CommandCenterScreen.tsx's Quick Actions grid exactly */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6">
        <h3 className="text-sm font-semibold text-gray-900 mb-4">Quick Actions</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { title: 'Reports', subtitle: 'Incident filing', icon: FileWarning, color: 'text-blue-600', bg: 'bg-blue-50', page: 'report-incident' },
            { title: 'Incident Log', subtitle: 'Manage & resolve', icon: ClipboardList, color: 'text-violet-600', bg: 'bg-violet-50', page: 'incident-logging' },
            { title: 'Live Map', subtitle: 'Unit locations', icon: MapIcon, color: 'text-amber-600', bg: 'bg-amber-50', page: 'map' },
            { title: 'Alerts', subtitle: 'Unit wide', icon: Bell, color: 'text-red-600', bg: 'bg-red-50', page: 'alerts' },
            { title: 'My Team', subtitle: 'Lead duties', icon: Star, color: 'text-amber-600', bg: 'bg-amber-50', page: 'my-leadership' },
            { title: 'Emergency Push', subtitle: 'Instant emergency alert', icon: AlertCircle, color: 'text-red-600', bg: 'bg-red-50', page: 'emergency-push' },
            { title: 'Broadcast', subtitle: 'Force alert', icon: Megaphone, color: 'text-green-600', bg: 'bg-green-50', page: 'emergency-alert' },
          ].map(tile => (
            <button
              key={tile.page + tile.title}
              onClick={() => navigate(`/crowd-control?page=${tile.page}`)}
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

      {/* Radio Transmission - matches the phone's stub exactly (not built yet) */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6 flex flex-col items-center">
        <h3 className="text-sm font-semibold text-gray-900 self-start mb-4">Radio Transmission</h3>
        <button
          onClick={() => alert('Not Available Yet: Radio/voice transmission is not built yet.')}
          className="w-20 h-20 rounded-full bg-red-600 flex items-center justify-center shadow-lg hover:bg-red-700"
        >
          <Mic className="w-8 h-8 text-white" />
        </button>
        <p className="text-sm font-semibold text-gray-700 mt-4">Hold to Talk - Unit Channel</p>
      </div>

      <RoleEscalationQueue role="crowd_control" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Personnel Status */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Personnel Status</h3>
          <div className="space-y-3">
            {personnel.length > 0 ? (
              personnel.slice(0, 5).map(p => (
                <div key={p.id} className="flex items-center space-x-3 p-3 bg-gray-50 rounded-lg">
                  <img
                    src={p.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(p.name)}&background=e2e8f0&color=334155`}
                    alt={p.name}
                    className="w-9 h-9 rounded-full"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-gray-900 truncate">{p.name}</div>
                    <div className="text-xs text-gray-500">{p.role}</div>
                  </div>
                  <span className={`text-xs font-medium px-2 py-1 rounded-full ${
                    p.status === 'On Scene' ? 'bg-red-100 text-red-700' :
                    p.status === 'En Route' ? 'bg-amber-100 text-amber-700' :
                    'bg-green-100 text-green-700'
                  }`}>
                    {p.status}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-center text-gray-500 py-6 text-sm">No crowd control personnel found.</p>
            )}
          </div>
          <button
            onClick={() => navigate('/crowd-control?page=team')}
            className="w-full text-center text-sm font-semibold text-blue-600 hover:text-blue-800 mt-3 pt-3 border-t border-gray-100"
          >
            See All Personnel
          </button>
        </div>

        {/* Recent Activity */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Recent Activity Log</h3>
          <div className="space-y-3">
            {recentActivity.length > 0 ? (
              recentActivity.map(a => (
                <div key={a.id} className="flex items-start space-x-3 p-3 bg-gray-50 rounded-lg">
                  <div className="w-8 h-8 bg-white rounded-full border border-gray-200 flex items-center justify-center flex-shrink-0">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-gray-900">{a.title}</div>
                    <div className="text-xs text-gray-600 truncate">{a.subtitle}</div>
                    <div className="text-xs text-gray-400 mt-1">{a.time}</div>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-center text-gray-500 py-6 text-sm">No recent activity</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CrowdControlDashboard;
