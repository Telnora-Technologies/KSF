import React, { useEffect, useState } from 'react';
import { Star, Loader2, Flag, Calendar, AlertTriangle, MapPin } from 'lucide-react';
import { leadershipApi, incidentApi, ApiLeadershipGroup, ApiOversightTeams } from '../../services/api';
import { OnlineDot, useOnlineIds } from '../../components/shared/OnlineDot';
import { TeamIncidentsPage, TeamMapPage, TeamShiftPage } from '../shared/TeamLeadTools';

// Covers M&E's 'myLeadership' allowed screen - mirrors
// frontend/src/features/shared/screens/MyLeadershipScreen.tsx, but
// read-only: that phone screen lets a team lead escalate/close a team
// member's incident, which M&E's features block (incidentManagement: false,
// incidentClose: false, incidentEscalate: false) does not grant. This page
// only shows the team and their incidents, no action links.
const ROLE_LABELS: Record<string, string> = {
  monitoring_evaluation: 'M&E',
  surveillance: 'Surveillance',
  access_control: 'Access Control',
  traffic_unit: 'Traffic Unit',
  crowd_control: 'Crowd Control',
  quick_response: 'Quick Response (QRF)',
  gideon: 'Gideon',
  team_member: 'Team member',
  transport_lead: 'Transport Lead',
  transport_dispatcher: 'Transport Dispatcher',
  transport_coordinator: 'Transport Coordinator',
  transport_conductor: 'Transport Conductor',
};
const roleLabel = (role: string) => ROLE_LABELS[role] || role;

const severityClasses = (severity: string) => {
  switch ((severity || '').toLowerCase()) {
    case 'critical': return 'bg-red-100 text-red-800';
    case 'moderate': return 'bg-amber-100 text-amber-800';
    default: return 'bg-gray-100 text-gray-700';
  }
};

const statusClasses = (status: string) => {
  switch ((status || '').toLowerCase()) {
    case 'closed': return 'bg-green-100 text-green-800';
    case 'open':
    case 'pending': return 'bg-amber-100 text-amber-800';
    default: return 'bg-gray-100 text-gray-700';
  }
};

// M&E / Admin overview: the M&E team itself, then every team on every running operation,
// grouped by operation. Names only; the Online dot / last seen follows each person.
const OversightSection: React.FC<{ data: ApiOversightTeams; onlineIds: Set<number> }> = ({ data, onlineIds }) => {
  const byOperation = new Map<number, { name: string; groups: ApiOversightTeams['operation_groups'] }>();
  data.operation_groups.forEach((g) => {
    const entry = byOperation.get(g.operation_id) || { name: g.operation_name || `Operation #${g.operation_id}`, groups: [] };
    entry.groups.push(g);
    byOperation.set(g.operation_id, entry);
  });
  const chip = (m: { user_id: number; name: string; is_lead: boolean }) => (
    <span key={m.user_id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-gray-200 text-xs text-gray-700">
      <OnlineDot online={onlineIds.has(m.user_id)} userId={m.user_id} />{m.is_lead && <Star className="w-3 h-3 text-amber-500" />}
      {m.name || `User #${m.user_id}`}
    </span>
  );
  return (
    <div className="space-y-4">
      <div data-tour="me.team_card" className="bg-white rounded-lg border border-gray-200 p-4 sm:p-6 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-900">M&amp;E team</h3>
        <p className="text-sm text-gray-500 mb-3">{data.monitoring_team.length} on the team</p>
        <div className="flex flex-wrap gap-2">
          {data.monitoring_team.map(chip)}
          {data.monitoring_team.length === 0 && <span className="text-xs text-gray-400">No M&amp;E accounts yet.</span>}
        </div>
      </div>
      {byOperation.size === 0 ? (
        <div className="text-center text-sm text-gray-500 py-10 bg-white rounded-lg border border-gray-200">No teams on a running operation right now.</div>
      ) : (
        [...byOperation.entries()].map(([opId, op], opIdx) => (
          <div key={opId} data-tour={opIdx === 0 ? 'me.operation_teams' : undefined} className="bg-white rounded-lg border border-gray-200 p-4 sm:p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-gray-900 mb-3">{op.name}</h3>
            <div className="space-y-4">
              {op.groups.map((g, i) => (
                <div key={`-${i}`}>
                  <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{roleLabel(g.role)} &middot; {g.members.length}</h4>
                  <div className="flex flex-wrap gap-2">{g.members.map(chip)}</div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
};

const MyLeadership: React.FC<{ readOnly?: boolean; showOversight?: boolean }> = ({ readOnly = false, showOversight = false }) => {
  const onlineIds = useOnlineIds();
  const [oversight, setOversight] = useState<ApiOversightTeams | null>(null);
  const [oversightError, setOversightError] = useState(false);
  const [actingId, setActingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [groups, setGroups] = useState<ApiLeadershipGroup[]>([]);
  const [teammateGroups, setTeammateGroups] = useState<ApiLeadershipGroup[]>([]);
  // The three pages a Team Lead opens from this one (phone: Schedule a Shift, View Team Incidents, View Team Map).
  const [view, setView] = useState<'list' | 'shift' | 'incidents' | 'map'>('list');

  const act = async (incidentId: number, fn: () => Promise<unknown>, failure: string) => {
    setActingId(incidentId);
    try {
      await fn();
      const res = await leadershipApi.getMyLeadershipDashboard();
      setGroups(res.success && Array.isArray(res.data) ? res.data : []);
    } catch (e: any) {
      alert(e?.message || failure);
    } finally {
      setActingId(null);
    }
  };

  useEffect(() => {
    if (!showOversight) return;
    leadershipApi.getOversightTeams()
      .then((res) => { if (res.success && res.data) setOversight({ monitoring_team: res.data.monitoring_team || [], operation_groups: res.data.operation_groups || [] }); else setOversightError(true); })
      .catch(() => setOversightError(true));
  }, [showOversight]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await leadershipApi.getMyLeadershipDashboard();
        setGroups(res.success && Array.isArray(res.data) ? res.data : []);
        // Teams the person is on but doesn't lead - a failure here must not
        // hide the lead view above.
        try {
          const mates = await leadershipApi.getMyTeammates();
          setTeammateGroups(mates.success && Array.isArray(mates.data) ? mates.data : []);
        } catch {
          setTeammateGroups([]);
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load your leadership groups.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  // Teams the person is on but does not lead (read-only teammate cards).
  const memberOnlyGroups = teammateGroups.filter(
    (tg) => !groups.some((g) => g.operation_id === tg.operation_id && g.role === tg.role),
  );

  if (view === 'shift') return <TeamShiftPage onBack={() => setView('list')} />;
  if (view === 'incidents') return <TeamIncidentsPage onBack={() => setView('list')} />;
  if (view === 'map') return <TeamMapPage onBack={() => setView('list')} />;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <Star className="w-5 h-5 text-amber-600" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Team</h1>
          <p className="text-sm text-gray-600">{showOversight ? 'The M&E team and every team on a running operation' : 'Lead duties for this operation'}</p>
        </div>
        {readOnly && <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">Read-only</span>}
      </div>

      {showOversight && oversight && <OversightSection data={oversight} onlineIds={onlineIds} />}
      {showOversight && oversightError && !oversight && (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">Could not load the team overview.</div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
        </div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : groups.length === 0 && memberOnlyGroups.length > 0 ? (
        <div className="space-y-4">
          {memberOnlyGroups.map((g, idx) => (
            <div key={`m-${g.operation_id}-${g.role}-${idx}`} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
              <h3 className="text-lg font-semibold text-gray-900">{g.operation_name || `Operation #${g.operation_id}`}</h3>
              <p className="text-sm text-gray-500 mb-4">{roleLabel(g.role)} &middot; {(g.members || []).length} on the team</p>
              <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Team</h4>
              <div data-tour={idx === 0 ? 'team.members' : undefined} className="flex flex-wrap gap-2">
                {(g.members || []).map((m: any) => (
                  <span key={m.user_id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-gray-200 text-xs text-gray-700">
                    <OnlineDot online={onlineIds.has(m.user_id)} userId={m.user_id} />{m.is_lead && <Star className="w-3 h-3 text-amber-500" />}
                    {m.name || `User #${m.user_id}`}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : groups.length === 0 && showOversight ? null : groups.length === 0 ? (
        <div className="text-center text-sm text-gray-500 py-16 bg-white rounded-lg border border-gray-200">
          <Star className="w-8 h-8 mx-auto text-gray-300 mb-2" />
          You aren&apos;t on a team for any operation right now.
        </div>
      ) : (
        <div className="space-y-4">
          {/* One button each covers every team this person leads, same as the phone. */}
          {!readOnly && (
            <div className="space-y-3">
              <button onClick={() => setView('shift')} aria-label="Schedule a Shift"
                className="w-full flex items-center justify-center gap-2 bg-indigo-600 text-white rounded-xl py-3.5 text-[15px] font-bold hover:bg-indigo-700">
                <Calendar className="w-[18px] h-[18px]" /> Schedule a Shift
              </button>
              <button onClick={() => setView('incidents')} aria-label="View Team Incidents"
                className="w-full flex items-center justify-center gap-2 bg-white border border-gray-200 text-gray-900 rounded-xl py-3.5 text-[15px] font-bold hover:border-gray-300">
                <AlertTriangle className="w-[18px] h-[18px]" /> View Team Incidents
              </button>
              <button onClick={() => setView('map')} aria-label="View Team Map"
                className="w-full flex items-center justify-center gap-2 bg-white border border-gray-200 text-gray-900 rounded-xl py-3.5 text-[15px] font-bold hover:border-gray-300">
                <MapPin className="w-[18px] h-[18px]" /> View Team Map
              </button>
            </div>
          )}
          {groups.map((g, idx) => (
            <div key={`${g.operation_id}-${g.role}-${idx}`} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-semibold text-gray-900">{g.operation_name || `Operation #${g.operation_id}`}</h3>
                  <p className="text-sm text-gray-500">{roleLabel(g.role)} lead &middot; {(g.members || []).length} on the team</p>
                </div>
              </div>

              <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Team</h4>
              <div data-tour={idx === 0 ? 'team.members' : undefined} className="flex flex-wrap gap-2 mb-5">
                {(g.members || []).map((m: any) => (
                  <span key={m.user_id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-gray-200 text-xs text-gray-700">
                    <OnlineDot online={onlineIds.has(m.user_id)} userId={m.user_id} />{m.is_lead && <Star className="w-3 h-3 text-amber-500" />}
                    {m.name || `User #${m.user_id}`}
                  </span>
                ))}
                {(g.members || []).length === 0 && <span className="text-xs text-gray-400">No team members assigned.</span>}
              </div>

              <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                Incidents &middot; {(g.incidents || []).length}
              </h4>
              {(g.incidents || []).length === 0 ? (
                <p className="text-sm text-gray-500">No one on this team has filed a report for this operation yet.</p>
              ) : (
                <div className="space-y-2">
                  {(g.incidents || []).map((inc: any) => (
                    <div key={inc.id} className="flex items-start justify-between border rounded-lg p-3 bg-gray-50">
                      <div>
                        <p className="text-sm font-medium text-gray-900">{inc.description}</p>
                        <p className="text-xs text-gray-500 mt-1">
                          {inc.creator?.firstname} {inc.creator?.lastname} &middot; {new Date(inc.created_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-start gap-3 shrink-0 ml-3">
                        {inc.status !== 'Closed' && !readOnly && (
                          <div className="flex flex-col items-end gap-1.5 order-last text-xs font-extrabold">
                            {!inc.escalated_to_qrf && (
                              <button disabled={actingId === inc.id} className="text-blue-600 hover:underline disabled:opacity-50"
                                onClick={() => act(inc.id, () => incidentApi.escalateIncidentToQRF(inc.id), 'Failed to escalate this incident.')}>
                                {actingId === inc.id ? '…' : 'Escalate'}
                              </button>
                            )}
                            <button disabled={actingId === inc.id} className="text-red-600 hover:underline disabled:opacity-50"
                              onClick={() => act(inc.id, () => incidentApi.updateIncidentStatus(inc.id, { status: 'Closed' }), 'Failed to close this incident.')}>
                              {actingId === inc.id ? '…' : 'Close'}
                            </button>
                          </div>
                        )}
                        <span className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${severityClasses(inc.severity)}`}>{inc.severity}</span>
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${statusClasses(inc.status)}`}>{inc.status}</span>
                        {inc.escalated_to_qrf && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-gray-200 text-gray-700">
                            <Flag className="w-3 h-3" /> Escalated
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          {memberOnlyGroups.map((g, idx) => (
            <div key={`m-${g.operation_id}-${g.role}-${idx}`} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
              <h3 className="text-lg font-semibold text-gray-900">{g.operation_name || `Operation #${g.operation_id}`}</h3>
              <p className="text-sm text-gray-500 mb-4">{roleLabel(g.role)} &middot; {(g.members || []).length} on the team</p>
              <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Team</h4>
              <div className="flex flex-wrap gap-2">
                {(g.members || []).map((m: any) => (
                  <span key={m.user_id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-gray-200 text-xs text-gray-700">
                    <OnlineDot online={onlineIds.has(m.user_id)} userId={m.user_id} />{m.is_lead && <Star className="w-3 h-3 text-amber-500" />}
                    {m.name || `User #${m.user_id}`}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default MyLeadership;
