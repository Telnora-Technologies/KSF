import React, { useEffect, useState } from 'react';
import {
  Crosshair,
  Users,
  AlertTriangle,
  Radio,
  ShieldAlert,
  Clock,
  FileText,
  Star,
  CalendarClock,
  GitBranch,
  Bell,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  operationsApi,
  specialRolesApi,
  broadcastApi,
  adminApi,
  ApiOperation,
  ApiSpecialRoleAssignment,
  ApiIncident,
  ApiBroadcast,
  ApiUser,
} from '../../services/api';

const GideonDashboard: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [operation, setOperation] = useState<ApiOperation | null>(null);
  const [roster, setRoster] = useState<ApiSpecialRoleAssignment[]>([]);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [broadcasts, setBroadcasts] = useState<ApiBroadcast[]>([]);
  const [locations, setLocations] = useState<ApiUser[]>([]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const opsRes = await operationsApi.getGideonOperations();
        const ops = opsRes.success ? opsRes.data : [];
        // Prefer the currently active operation; fall back to the most
        // recently created one so a Gideon between operations still sees
        // their last command, not a blank screen.
        const activeOp = ops.find((o) => o.status === 'active') || ops[0] || null;
        setOperation(activeOp);

        if (activeOp) {
          const [rosterRes, incidentsRes] = await Promise.allSettled([
            specialRolesApi.getAssignments(activeOp.id),
            operationsApi.getOperationIncidents(activeOp.id),
          ]);
          if (rosterRes.status === 'fulfilled' && rosterRes.value.success) {
            setRoster(rosterRes.value.data);
          }
          if (incidentsRes.status === 'fulfilled' && incidentsRes.value.success) {
            setIncidents(incidentsRes.value.data);
          }
        }

        const [broadcastsRes, locationsRes] = await Promise.allSettled([
          broadcastApi.getUsersBroadcasts(),
          adminApi.getUsersLocations(),
        ]);
        if (broadcastsRes.status === 'fulfilled' && broadcastsRes.value.success) {
          setBroadcasts(broadcastsRes.value.data);
        }
        if (locationsRes.status === 'fulfilled' && locationsRes.value.success) {
          setLocations(locationsRes.value.data);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load command dashboard');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const onlineUserIds = new Set(
    locations
      .filter((u) => u.current_location)
      .map((u) => u.id)
  );

  const openIncidents = incidents.filter((i) => i.status === 'Open' || i.status === 'In Progress');
  const criticalIncidents = incidents.filter((i) => i.severity === 'critical' && i.status !== 'Closed');

  const stats = [
    { title: 'Team on Roster', value: roster.length.toString(), icon: Users },
    { title: 'Open Incidents', value: openIncidents.length.toString(), icon: AlertTriangle },
    { title: 'Critical Incidents', value: criticalIncidents.length.toString(), icon: ShieldAlert },
    { title: 'Recent Broadcasts', value: broadcasts.length.toString(), icon: Radio },
  ];

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-red-600"></div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 bg-red-600 rounded-lg flex items-center justify-center">
          <Crosshair className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Command Center</h1>
          <p className="text-sm text-gray-600">
            {operation ? operation.name : 'No operation currently assigned'}
          </p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-4">
          {error}
        </div>
      )}

      {!operation && !error && (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm rounded-lg p-4">
          You are not currently commanding an active operation. Once assigned by Admin, the roster,
          incidents and broadcasts for that operation will appear here.
        </div>
      )}

      {operation && (
        <div className="bg-white border border-gray-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <div className="text-xs text-gray-500 uppercase mb-1">Venue</div>
            <div className="text-sm font-medium text-gray-900">{operation.venue}</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase mb-1">Date</div>
            <div className="text-sm font-medium text-gray-900">{operation.event_date}</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase mb-1">Status</div>
            <div className="text-sm font-medium text-gray-900 capitalize">{operation.status}</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase mb-1">Operation ID</div>
            <div className="text-sm font-medium text-gray-900">OP-{operation.id}</div>
          </div>
        </div>
      )}

      {/* Quick Actions - mirrors CommandScreen.tsx's action rows exactly */}
      <div className="bg-white border border-gray-200 rounded-xl p-6">
        <h2 className="text-sm font-semibold text-gray-900 mb-4">Quick Actions</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { title: 'Send Operation Report', icon: FileText, color: 'text-blue-600', bg: 'bg-blue-50', page: 'operation-report' },
            { title: 'VIP Directory', icon: Star, color: 'text-violet-600', bg: 'bg-violet-50', page: 'badge-pass' },
            { title: 'Shift Schedule', icon: CalendarClock, color: 'text-green-600', bg: 'bg-green-50', page: 'shifts' },
            { title: 'Central Map', icon: Crosshair, color: 'text-violet-600', bg: 'bg-violet-50', page: 'central-map' },
            { title: 'Reports', icon: AlertTriangle, color: 'text-red-600', bg: 'bg-red-50', page: 'incidents' },
            { title: 'Escalations', icon: GitBranch, color: 'text-amber-600', bg: 'bg-amber-50', page: 'escalations' },
            { title: 'Alerts', icon: Bell, color: 'text-amber-600', bg: 'bg-amber-50', page: 'alerts' },
          ].map(tile => (
            <button
              key={tile.page}
              onClick={() => navigate(`/gideon?page=${tile.page}`)}
              className="flex flex-col items-center gap-2 p-4 rounded-lg border border-gray-200 hover:bg-gray-50 text-center"
            >
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${tile.bg}`}>
                <tile.icon className={`w-5 h-5 ${tile.color}`} />
              </div>
              <div className="text-xs font-semibold text-gray-900">{tile.title}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat) => (
          <div key={stat.title} className="bg-white border border-gray-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-2">
              <stat.icon className="w-5 h-5 text-red-600" />
            </div>
            <div className="text-2xl font-bold text-gray-900">{stat.value}</div>
            <div className="text-sm text-gray-600">{stat.title}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Team Roster</h2>
          {roster.length === 0 ? (
            <p className="text-sm text-gray-500">No one is rostered to this operation yet.</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {roster.map((r) => (
                <div key={r.id} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                  <div className="flex items-center space-x-3">
                    <div
                      className={`w-2 h-2 rounded-full ${onlineUserIds.has(r.user_id) ? 'bg-green-500' : 'bg-gray-300'}`}
                      title={onlineUserIds.has(r.user_id) ? 'Reporting location' : 'No recent location'}
                    />
                    <div>
                      <div className="text-sm font-medium text-gray-900">
                        {r.user ? `${r.user.firstname ?? ''} ${r.user.lastname ?? ''}`.trim() || r.user.user_name : `User #${r.user_id}`}
                        {r.is_lead && (
                          <span className="ml-2 text-xs bg-red-100 text-red-700 px-1.5 py-0.5 rounded">Lead</span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500 capitalize">{r.role.replace(/_/g, ' ')}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Recent Incidents</h2>
          {incidents.length === 0 ? (
            <p className="text-sm text-gray-500">No incidents reported for this operation yet.</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {incidents.slice(0, 8).map((inc) => (
                <div key={inc.id} className="py-2 border-b border-gray-100 last:border-0">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-gray-900">{inc.type}</span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        inc.severity === 'critical'
                          ? 'bg-red-100 text-red-700'
                          : inc.severity === 'moderate'
                          ? 'bg-yellow-100 text-yellow-700'
                          : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {inc.severity}
                    </span>
                  </div>
                  <div className="flex items-center text-xs text-gray-500 mt-1">
                    <Clock className="w-3 h-3 mr-1" />
                    {new Date(inc.created_at).toLocaleString()} &middot; {inc.status}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default GideonDashboard;
