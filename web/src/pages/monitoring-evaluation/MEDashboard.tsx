import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  UserX,
  Zap,
  Clock,
  Loader2,
  ShieldCheck,
  BarChart3,
  Layers,
  Star,
  Award,
  Car,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import {
  broadcastApi,
  blacklistApi,
  incidentApi,
  ruleEngineApi,
  ApiBroadcast,
  ApiBlacklistEntry,
  ApiIncident,
  ApiTriggerLog,
} from '../../services/api';

const formatDate = (dateString: string) => {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'Invalid Date';
    return date.toLocaleString();
  } catch {
    return dateString;
  }
};

const MEDashboard: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [broadcasts, setBroadcasts] = useState<ApiBroadcast[]>([]);
  const [blacklist, setBlacklist] = useState<ApiBlacklistEntry[]>([]);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [triggerLogs, setTriggerLogs] = useState<ApiTriggerLog[]>([]);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const results = await Promise.allSettled([
          broadcastApi.getUsersBroadcasts(),
          blacklistApi.getBlacklistedUsers(),
          incidentApi.getIncidents(),
          ruleEngineApi.getTriggerLogs(),
        ]);

        if (results[0].status === 'fulfilled' && results[0].value.success) {
          setBroadcasts(results[0].value.data || []);
        }
        if (results[1].status === 'fulfilled' && results[1].value.success) {
          setBlacklist(results[1].value.data || []);
        }
        if (results[2].status === 'fulfilled' && results[2].value.success) {
          setIncidents(results[2].value.data || []);
        }
        if (results[3].status === 'fulfilled' && results[3].value.success) {
          setTriggerLogs(results[3].value.data || []);
        }
      } catch (err) {
        console.error('Error loading M&E dashboard data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const activeIncidents = incidents.filter(
    (i) => !['Closed', 'Resolved'].includes(i.status)
  ).length;

  const stats = [
    { title: 'Active Incidents', value: activeIncidents.toString(), icon: AlertTriangle, color: 'text-red-600' },
    { title: 'Blacklist Entries', value: blacklist.length.toString(), icon: UserX, color: 'text-orange-600' },
    { title: 'Trigger Events', value: triggerLogs.length.toString(), icon: Zap, color: 'text-purple-600' },
    { title: 'Broadcasts', value: broadcasts.length.toString(), icon: ShieldCheck, color: 'text-blue-600' },
  ];

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">M&amp;E Dashboard</h1>
          <div className="mt-2">
            <h2 className="text-lg font-medium text-gray-900">Monitoring &amp; Evaluation Overview</h2>
            <p className="text-sm text-gray-500">Broadcasts, blacklist, trigger activity, and incidents at a glance</p>
          </div>
        </div>
        <div className="flex items-center space-x-2 text-sm text-gray-500">
          <Clock className="w-4 h-4" />
          <span>Last updated: Just now</span>
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="animate-spin h-8 w-8 text-primary-500" />
          <span className="ml-2 text-gray-400">Loading dashboard data...</span>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat, index) => (
          <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <stat.icon className={`w-6 h-6 ${stat.color}`} />
            </div>
            <div className="text-2xl font-bold text-gray-900 mb-1">{stat.value}</div>
            <div className="text-sm text-gray-600">{stat.title}</div>
          </div>
        ))}
      </div>

      {/* Recent Trigger Events */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Recent Trigger Events</h3>
        <div className="space-y-3">
          {triggerLogs.length > 0 ? (
            triggerLogs.slice(0, 5).map((log) => (
              <div key={log.id} className="flex items-start justify-between p-3 bg-gray-50 rounded-lg">
                <div>
                  <div className="text-sm font-medium text-gray-900">{log.trigger?.name || 'System Alert'}</div>
                  <div className="text-xs text-gray-600 mt-1">{log.details}</div>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">
                    {log.trigger?.escalation_target || 'INFO'}
                  </span>
                  <span className="text-xs text-gray-500 whitespace-nowrap">{formatDate(log.created_at)}</span>
                </div>
              </div>
            ))
          ) : (
            <p className="text-sm text-gray-500 text-center py-6">No recent trigger events.</p>
          )}
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div
          onClick={() => window.location.href = '/monitoring-evaluation?page=blacklist'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-red-50 rounded-lg flex items-center justify-center group-hover:bg-red-100 transition-colors">
              <UserX className="w-5 h-5 text-red-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900">Blacklist</h3>
          </div>
          <p className="text-sm text-gray-600 mb-6">Review and manage the threat blacklist.</p>
          <Button className="w-full bg-gray-900 hover:bg-gray-800 text-white">Manage Blacklist</Button>
        </div>

        <div
          onClick={() => window.location.href = '/monitoring-evaluation?page=triggers'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-purple-50 rounded-lg flex items-center justify-center group-hover:bg-purple-100 transition-colors">
              <Zap className="w-5 h-5 text-purple-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900">Triggers</h3>
          </div>
          <p className="text-sm text-gray-600 mb-6">Configure detection rules and review fired logs.</p>
          <Button className="w-full bg-gray-900 hover:bg-gray-800 text-white">Manage Triggers</Button>
        </div>

        <div
          onClick={() => window.location.href = '/monitoring-evaluation?page=compliance'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-green-50 rounded-lg flex items-center justify-center group-hover:bg-green-100 transition-colors">
              <BarChart3 className="w-5 h-5 text-green-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900">Compliance</h3>
          </div>
          <p className="text-sm text-gray-600 mb-6">Org-wide attendance and incident-handling metrics.</p>
          <Button className="w-full bg-gray-900 hover:bg-gray-800 text-white">View Compliance</Button>
        </div>
      </div>

      {/* Read-only report links */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div
          onClick={() => window.location.href = '/monitoring-evaluation?page=operations'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-3">
            <div className="w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center group-hover:bg-blue-100 transition-colors">
              <Layers className="w-5 h-5 text-blue-600" />
            </div>
            <h3 className="text-base font-semibold text-gray-900">Operation History</h3>
          </div>
          <p className="text-sm text-gray-600">View operations, event summaries and rosters.</p>
        </div>

        <div
          onClick={() => window.location.href = '/monitoring-evaluation?page=my-leadership'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-3">
            <div className="w-10 h-10 bg-amber-50 rounded-lg flex items-center justify-center group-hover:bg-amber-100 transition-colors">
              <Star className="w-5 h-5 text-amber-600" />
            </div>
            <h3 className="text-base font-semibold text-gray-900">My Leadership</h3>
          </div>
          <p className="text-sm text-gray-600">Teams and operations where you are lead.</p>
        </div>

        <div
          onClick={() => window.location.href = '/monitoring-evaluation?page=vip-report'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-3">
            <div className="w-10 h-10 bg-emerald-50 rounded-lg flex items-center justify-center group-hover:bg-emerald-100 transition-colors">
              <Award className="w-5 h-5 text-emerald-600" />
            </div>
            <h3 className="text-base font-semibold text-gray-900">VIP Report</h3>
          </div>
          <p className="text-sm text-gray-600">Visit frequency and attendance.</p>
        </div>

        <div
          onClick={() => window.location.href = '/monitoring-evaluation?page=transport-reports'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-3">
            <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center group-hover:bg-gray-200 transition-colors">
              <Car className="w-5 h-5 text-gray-700" />
            </div>
            <h3 className="text-base font-semibold text-gray-900">Transport Reports</h3>
          </div>
          <p className="text-sm text-gray-600">Routes, vehicles & alert activity log.</p>
        </div>
      </div>
    </div>
  );
};

export default MEDashboard;
