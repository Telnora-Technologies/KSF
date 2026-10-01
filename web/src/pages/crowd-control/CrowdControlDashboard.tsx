import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  ClipboardList,
  FileWarning,
  Map as MapIcon,
  Megaphone,
  Activity,
  Clock,
  AlertTriangle
} from 'lucide-react';
import Button from '../../components/ui/Button';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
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

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-6">
        <div
          onClick={() => window.location.href = '/crowd-control?page=incident-logging'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-purple-50 rounded-lg flex items-center justify-center group-hover:bg-purple-100 transition-colors">
              <ClipboardList className="w-5 h-5 text-purple-600" />
            </div>
            <h3 className="text-base font-semibold text-gray-900">Incident Log</h3>
          </div>
          <p className="text-sm text-gray-600 mb-4">Manage &amp; resolve active incidents.</p>
          <Button className="w-full bg-gray-900 hover:bg-gray-800 text-white" size="sm">Open</Button>
        </div>

        <div
          onClick={() => window.location.href = '/crowd-control?page=report-incident'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center group-hover:bg-blue-100 transition-colors">
              <FileWarning className="w-5 h-5 text-blue-600" />
            </div>
            <h3 className="text-base font-semibold text-gray-900">Report</h3>
          </div>
          <p className="text-sm text-gray-600 mb-4">File a field incident report.</p>
          <Button className="w-full bg-gray-900 hover:bg-gray-800 text-white" size="sm">Open</Button>
        </div>

        <div
          onClick={() => window.location.href = '/crowd-control?page=map'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-amber-50 rounded-lg flex items-center justify-center group-hover:bg-amber-100 transition-colors">
              <MapIcon className="w-5 h-5 text-amber-600" />
            </div>
            <h3 className="text-base font-semibold text-gray-900">Field Map</h3>
          </div>
          <p className="text-sm text-gray-600 mb-4">Unit &amp; incident locations.</p>
          <Button className="w-full bg-gray-900 hover:bg-gray-800 text-white" size="sm">Open</Button>
        </div>

        <div
          onClick={() => window.location.href = '/crowd-control?page=emergency-alert'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-red-50 rounded-lg flex items-center justify-center group-hover:bg-red-100 transition-colors">
              <Megaphone className="w-5 h-5 text-red-600" />
            </div>
            <h3 className="text-base font-semibold text-gray-900">Emergency Alert</h3>
          </div>
          <p className="text-sm text-gray-600 mb-4">Broadcast a force-wide alert.</p>
          <Button className="w-full bg-gray-900 hover:bg-gray-800 text-white" size="sm">Open</Button>
        </div>

        <div
          onClick={() => window.location.href = '/crowd-control?page=team'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-green-50 rounded-lg flex items-center justify-center group-hover:bg-green-100 transition-colors">
              <Users className="w-5 h-5 text-green-600" />
            </div>
            <h3 className="text-base font-semibold text-gray-900">My Team</h3>
          </div>
          <p className="text-sm text-gray-600 mb-4">Personnel &amp; lead duties.</p>
          <Button className="w-full bg-gray-900 hover:bg-gray-800 text-white" size="sm">Open</Button>
        </div>
      </div>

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
