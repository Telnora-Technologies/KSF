import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Gem, FileText, Star, Calendar, Map as MapIcon, GitBranch, Bell, ChevronRight, MessageCircle, Loader2,
} from 'lucide-react';
import { adminApi, incidentApi, ApiIncident, ApiUser } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import AttendanceCard from '../../components/shared/AttendanceCard';
import { OnlineDot, useOnlineIds } from '../../components/shared/OnlineDot';

// Mirrors frontend/src/features/gideon/screens/CommandScreen.tsx (phone):
// "Gideon Command / Operational Center", Personnel + Incidents boxes, Quick
// Actions, Live Operations Map, Active Incidents, Team Coordination.
const INFO = '#3B82F6';
const SUCCESS = '#10B981';
const WARNING = '#F59E0B';
const ERROR = '#EF4444';
const VIOLET = '#8B5CF6';

const GideonDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const onlineIds = useOnlineIds();
  const [loading, setLoading] = useState(true);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [members, setMembers] = useState<ApiUser[]>([]);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [inc, loc] = await Promise.allSettled([incidentApi.getIncidents(), adminApi.getUsersLocations()]);
      if (cancelled) return;
      if (inc.status === 'fulfilled' && inc.value.success && Array.isArray(inc.value.data)) setIncidents(inc.value.data);
      if (loc.status === 'fulfilled' && loc.value.success && Array.isArray(loc.value.data)) setMembers(loc.value.data);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const go = (page: string) => navigate(`/gideon?page=${page}`);

  const activeIncidents = incidents.filter((i) => i.status === 'Open');
  // Reports this Gideon wrote themselves, any status, grouped by operation.
  const myReportGroups = (() => {
    const groups = new Map<string, any[]>();
    incidents
      .filter((i) => Number((i as any).creator_id) === Number(user?.id))
      .forEach((i) => {
        const key = (i as any).operation?.name || 'No operation';
        groups.set(key, [...(groups.get(key) ?? []), i]);
      });
    return Array.from(groups.entries()).map(([operation, reports]) => ({
      operation,
      reports: [...reports].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    }));
  })();
  const roleOf = (u: ApiUser) => (Array.isArray(u.roles) ? u.roles[0]?.role?.name : undefined) || 'Personnel';
  const nameOf = (u: ApiUser) => `${u.firstname || ''} ${u.lastname || ''}`.trim() || u.user_name;
  const shown = showAll ? members : members.slice(0, 5);

  const actions = [
    { Icon: FileText, color: INFO, title: 'Send Operation Report', subtitle: 'Compile incidents + summary, send to Admin', page: 'operation-report', tour: 'gideon.report_row' },
    { Icon: Star, color: VIOLET, title: 'VIP Directory', subtitle: 'View VIPs, presence, and visit history (read-only)', page: 'badge-pass' },
    { Icon: Calendar, color: SUCCESS, title: 'Shift Schedule', subtitle: "View who's on duty (read-only)", page: 'shifts' },
    { Icon: MapIcon, color: INFO, title: 'Operation Map', subtitle: 'Venue, people (with names) and incidents', page: 'operation-map' },
    { Icon: MapIcon, color: VIOLET, title: 'Central Map', subtitle: 'Live operations map', page: 'central-map' },
    { Icon: FileText, color: ERROR, title: 'Reports', subtitle: 'Incident management', page: 'incidents', tour: 'gideon.incidents_row' },
    { Icon: GitBranch, color: WARNING, title: 'Escalations', subtitle: 'Escalate to Admin or reassign to a unit', page: 'escalations', tour: 'gideon.escalations_row' },
    { Icon: Bell, color: WARNING, title: 'Alerts', subtitle: 'System alerts & notices', page: 'alerts' },
  ];

  const SECTION_TOUR: Record<string, string> = { 'Team Coordination': 'gideon.team_list' };
  const section = (title: string, body: React.ReactNode, action?: React.ReactNode) => (
    <section data-tour={SECTION_TOUR[title]} className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xl font-extrabold text-gray-900">{title}</h2>
        {action}
      </div>
      {body}
    </section>
  );

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <div className="flex items-center gap-4">
        <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center">
          <Gem className="w-6 h-6 text-indigo-600" />
        </span>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Gideon Command</h1>
          <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Operational Center</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl text-white p-5 text-center shadow-sm" style={{ backgroundColor: '#2563EB' }}>
          <div className="text-4xl font-extrabold">{members.length}</div>
          <div className="text-sm font-bold mt-1">Personnel</div>
        </div>
        <div className="rounded-xl text-white p-5 text-center shadow-sm" style={{ backgroundColor: '#9B2C2C' }}>
          <div className="text-4xl font-extrabold">{activeIncidents.length}</div>
          <div className="text-sm font-bold mt-1">Incidents</div>
        </div>
      </div>

      <AttendanceCard />

      {section('Quick Actions', (
        <div className="space-y-3">
          {actions.map(({ Icon, color, title, subtitle, page, tour }) => (
            <button key={title} data-tour={tour} onClick={() => go(page)} aria-label={`${title} - ${subtitle}`}
              className="w-full flex items-center gap-4 text-left bg-white rounded-2xl border border-gray-200 p-4 shadow-sm hover:shadow-md hover:border-gray-300 transition">
              <span className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: color }}>
                <Icon className="w-6 h-6 text-white" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-base font-bold text-gray-900">{title}</span>
                <span className="block text-sm text-gray-500">{subtitle}</span>
              </span>
              <ChevronRight className="w-5 h-5 text-gray-400 flex-shrink-0" />
            </button>
          ))}
        </div>
      ))}

      {section('Live Operations Map', (
        <div className="bg-white rounded-2xl border border-gray-200 p-5 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-green-500" />
            <span className="text-[10px] font-extrabold text-gray-900">LIVE SYNC ACTIVE</span>
          </span>
          <button onClick={() => go('map')} aria-label="View full map" className="text-xs font-bold text-indigo-600">FULL MAP</button>
        </div>
      ))}

      {section('Active Incidents', (
        loading ? <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div> :
        activeIncidents.length > 0 ? (
          <div className="space-y-3">
            {activeIncidents.map((inc) => {
              const tone = inc.severity === 'critical' ? 'bg-red-100 text-red-800' : inc.severity === 'moderate' ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800';
              return (
                <button key={inc.id} onClick={() => go('incidents')} aria-label={`View details for incident: ${inc.type}`}
                  className="w-full flex items-center justify-between text-left bg-white rounded-xl border border-gray-200 p-4 hover:border-gray-300">
                  <span className="flex-1 min-w-0 mr-3">
                    <span className="block text-base font-bold text-gray-900">{inc.type}</span>
                    <span className="block text-xs text-gray-500 mt-1">By: {(inc as any).creator?.firstname || 'System'} • {inc.description}</span>
                  </span>
                  <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full ${tone}`}>{String(inc.severity || '').toUpperCase()}</span>
                </button>
              );
            })}
          </div>
        ) : <p className="text-center text-sm italic text-gray-500 py-4">No active incidents.</p>
      ), <button onClick={() => go('incidents')} className="text-sm font-bold text-indigo-600">Full History</button>)}

      {section('My Reports', (
        loading ? <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div> :
        myReportGroups.length > 0 ? (
          <div className="space-y-4">
            {myReportGroups.map((group) => (
              <div key={group.operation} className="space-y-2">
                <div className="text-xs font-semibold text-gray-500">
                  {group.operation} &middot; {group.reports.length} {group.reports.length === 1 ? 'report' : 'reports'}
                </div>
                {group.reports.slice(0, 5).map((inc: any) => {
                  const tone = inc.status === 'Closed' || inc.status === 'Resolved' ? 'bg-green-100 text-green-800' : inc.status === 'Open' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800';
                  return (
                    <button key={inc.id} onClick={() => go('incidents')} aria-label={`View your report: ${inc.type}`}
                      className="w-full flex items-center justify-between text-left bg-white rounded-xl border border-gray-200 p-4 hover:border-gray-300">
                      <span className="flex-1 min-w-0 mr-3">
                        <span className="block text-base font-bold text-gray-900">{inc.type}</span>
                        <span className="block text-xs text-gray-500 mt-1">{new Date(inc.created_at).toLocaleString()} &bull; {inc.description}</span>
                      </span>
                      <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full ${tone}`}>{String(inc.status || '').toUpperCase()}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        ) : <p className="text-center text-sm italic text-gray-500 py-4">You haven&apos;t sent any reports yet.</p>
      ), <button onClick={() => go('incidents')} className="text-sm font-bold text-indigo-600">Full History</button>)}

      {section('Team Coordination', (
        loading ? <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div> : (
          <div>
            {shown.map((m) => (
              <div key={m.id} className="flex items-center py-2.5 border-b border-gray-200">
                {m.photo
                  ? <img src={m.photo} alt="" className="w-11 h-11 rounded-full object-cover mr-3" />
                  : <span className="w-11 h-11 rounded-full bg-gray-200 text-gray-600 font-bold flex items-center justify-center mr-3">{(nameOf(m)[0] || '?').toUpperCase()}</span>}
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] font-semibold text-gray-900"><OnlineDot online={onlineIds.has(Number(m.id))} userId={Number(m.id)} />{nameOf(m)}</div>
                  <div className="text-xs text-gray-500">{roleOf(m)}</div>
                </div>
                <button onClick={() => go('chat')} aria-label={`Message ${nameOf(m)}`} className="p-2 text-indigo-600 hover:bg-indigo-50 rounded-lg">
                  <MessageCircle className="w-5 h-5" />
                </button>
              </div>
            ))}
            {members.length > 5 && (
              <button onClick={() => setShowAll((v) => !v)} data-tour="gideon.see_all_button" aria-label={`See all ${members.length} members`} className="w-full py-3 text-sm font-bold text-indigo-600">
                {showAll ? 'Show Fewer' : `See All ${members.length} Members`}
              </button>
            )}
          </div>
        )
      ))}
    </div>
  );
};

export default GideonDashboard;