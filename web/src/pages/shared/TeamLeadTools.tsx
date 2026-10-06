import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Loader2, AlertTriangle, CheckCircle2, MapPin, X, Calendar } from 'lucide-react';
import { adminApi, incidentApi, leadershipApi, shiftsApi, ApiIncident, ApiLeadershipGroup, ApiShift, ApiUser } from '../../services/api';
import { GOOGLE_MAPS_KEY, loadGoogleMaps } from '../../utils/googleMaps';

// The three pages a Team Lead opens from My Team (phone: TeamIncidentsScreen,
// TeamMapScreen and CreateShiftScreen). Each shows its own header with a back arrow
// and calls onBack to return to the My Team page.

type Member = { user_id: number; name: string; is_lead?: boolean };
const membersOf = (groups: ApiLeadershipGroup[]): Member[] => {
  const seen = new Map<number, Member>();
  groups.forEach((g) => ((g.members as Member[]) || []).forEach((m) => { if (!seen.has(m.user_id)) seen.set(m.user_id, m); }));
  return Array.from(seen.values());
};

const PageHeader: React.FC<{ title: string; subtitle: string; onBack: () => void }> = ({ title, subtitle, onBack }) => (
  <div className="flex items-center gap-3">
    <button onClick={onBack} aria-label="Back to My Team" className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-700 hover:border-gray-300">
      <ArrowLeft className="w-5 h-5" />
    </button>
    <div>
      <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
      <p className="text-sm text-gray-600">{subtitle}</p>
    </div>
  </div>
);

const Spinner = () => <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>;

// ---------- View Team Incidents ----------
const isOpenStatus = (s: string) => s === 'Open' || s === 'In Progress' || s === 'Pending';

export const TeamIncidentsPage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);

  useEffect(() => {
    incidentApi.getIncidentsByTeamLead()
      .then((r) => setIncidents(r.success && Array.isArray(r.data) ? r.data : []))
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  const open = incidents.filter((i) => isOpenStatus(i.status)).length;
  const resolved = incidents.filter((i) => i.status === 'Closed' || (i.status as string) === 'Resolved').length;
  const stat = (n: number, label: string, color: string) => (
    <div className="flex-1 bg-white border border-gray-200 rounded-xl p-3 text-center">
      <div className="text-2xl font-extrabold" style={{ color }}>{n}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  );

  return (
    <div className="p-6 space-y-5 max-w-3xl">
      <PageHeader title="Team Incidents" subtitle="Reports filed by people you lead" onBack={onBack} />
      <div className="flex gap-3">{stat(incidents.length, 'Total', '#2563EB')}{stat(open, 'Open', '#DC2626')}{stat(resolved, 'Resolved', '#16A34A')}</div>
      <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Reports</h3>
      {loading ? <Spinner /> : failed ? (
        <p className="text-center text-sm text-gray-500 p-5">Could not load your team incidents. Please try again later.</p>
      ) : incidents.length === 0 ? (
        <div className="text-center text-sm text-gray-500 py-10 bg-white rounded-lg border border-gray-200">
          <CheckCircle2 className="w-8 h-8 mx-auto text-gray-300 mb-2" />No incidents filed by anyone you currently lead.
        </div>
      ) : (
        <div className="space-y-2">
          {incidents.map((inc) => (
            <div key={inc.id} className="flex items-center gap-3 bg-white border border-gray-200 rounded-xl p-3">
              {isOpenStatus(inc.status) ? <AlertTriangle className="w-5 h-5 text-red-500 flex-shrink-0" /> : <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0" />}
              <div className="min-w-0">
                <div className="text-sm font-bold text-gray-900">{inc.type}</div>
                <div className="text-xs text-gray-500">
                  {(inc.severity || '').toUpperCase()} &bull; {inc.creator?.firstname || 'Unknown'} {inc.creator?.lastname || ''} &bull; {new Date(inc.created_at).toLocaleDateString()}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------- View Team Map ----------
export const TeamMapPage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<ApiLeadershipGroup[]>([]);
  const [locations, setLocations] = useState<ApiUser[]>([]);
  const mapDiv = useRef<HTMLDivElement>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      leadershipApi.getMyLeadershipDashboard().then((r) => (r.success && Array.isArray(r.data) ? r.data : [])).catch(() => []),
      adminApi.getUsersLocations().then((r) => (r.success && Array.isArray(r.data) ? r.data : [])).catch(() => []),
    ]).then(([g, l]) => { setGroups(g as ApiLeadershipGroup[]); setLocations(l as ApiUser[]); }).finally(() => setLoading(false));
  }, []);

  const team = useMemo(() => membersOf(groups), [groups]);
  const teamIds = useMemo(() => new Set(team.map((m) => m.user_id)), [team]);
  const onMap = useMemo(
    () => locations
      .filter((u) => teamIds.has(Number(u.id)) && u.current_location?.latitude)
      .map((u) => ({ id: u.id, name: `${u.firstname || ''} ${u.lastname || ''}`.trim() || u.user_name, lat: u.current_location!.latitude, lon: u.current_location!.longitude })),
    [locations, teamIds],
  );

  useEffect(() => {
    if (loading || !GOOGLE_MAPS_KEY || !mapDiv.current || onMap.length === 0) return;
    let cancelled = false;
    loadGoogleMaps().then((g) => {
      if (cancelled || !mapDiv.current) return;
      const map = new g.Map(mapDiv.current, { center: { lat: onMap[0].lat, lng: onMap[0].lon }, zoom: 14, mapTypeId: 'hybrid' });
      const bounds = new g.LatLngBounds();
      onMap.forEach((m) => {
        new g.Marker({ map, position: { lat: m.lat, lng: m.lon }, title: m.name, label: { text: (m.name[0] || '?').toUpperCase(), color: '#FFFFFF', fontWeight: '800' } });
        bounds.extend({ lat: m.lat, lng: m.lon });
      });
      if (onMap.length > 1) map.fitBounds(bounds, 60);
    }).catch((e: Error) => { if (!cancelled) setMapError(e.message); });
    return () => { cancelled = true; };
  }, [loading, onMap]);

  const stat = (n: number, label: string) => (
    <div className="flex-1 bg-white border border-gray-200 rounded-xl p-3 text-center">
      <div className="text-xl font-extrabold text-gray-900">{n}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  );

  return (
    <div className="p-6 space-y-5 max-w-3xl">
      <PageHeader title="Team Map" subtitle="Where your team is right now" onBack={onBack} />
      {loading ? <Spinner /> : groups.length === 0 ? (
        <div className="text-center text-sm text-gray-500 py-10 bg-white rounded-lg border border-gray-200">
          <MapPin className="w-8 h-8 mx-auto text-gray-300 mb-2" />You aren&apos;t the team lead for any role on any operation right now.
        </div>
      ) : (
        <>
          <div className="flex gap-3">{stat(onMap.length, 'On Map')}{stat(teamIds.size, 'Team Size')}</div>
          {GOOGLE_MAPS_KEY && !mapError ? (
            <div ref={mapDiv} className="w-full h-[420px] rounded-xl border border-gray-200 bg-gray-100" />
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-sm p-4">
              {mapError ? mapError + ' ' : 'The map view needs a web Google Maps key. '}
              The people below are the same ones the map would show; each has a link that opens their spot in Google Maps.
              <div className="mt-3 divide-y divide-amber-100 text-gray-800">
                {onMap.map((m) => (
                  <div key={m.id} className="py-2 flex items-center justify-between">
                    <span className="text-sm font-semibold">{m.name}</span>
                    <a href={'https://www.google.com/maps?q=' + m.lat + ',' + m.lon} target="_blank" rel="noreferrer" className="text-xs font-extrabold text-indigo-600">Open in Google Maps</a>
                  </div>
                ))}
              </div>
            </div>
          )}
          {onMap.length < teamIds.size && (
            <p className="text-xs text-gray-500 text-center">
              {teamIds.size - onMap.length} of your team {teamIds.size - onMap.length === 1 ? "member hasn't" : "members haven't"} shared a location yet.
            </p>
          )}
        </>
      )}
    </div>
  );
};

// ---------- Schedule a Shift (phone: Create Shift) ----------
export const TeamShiftPage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [loading, setLoading] = useState(true);
  const [team, setTeam] = useState<Member[]>([]);
  const [shifts, setShifts] = useState<ApiShift[]>([]);
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const [tag, setTag] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    leadershipApi.getMyLeadershipDashboard()
      .then((r) => setTeam(membersOf(r.success && Array.isArray(r.data) ? r.data : [])))
      .catch(() => undefined)
      .finally(() => setLoading(false));
    shiftsApi.getAllShifts().then((r) => { if (r.success && Array.isArray(r.data)) setShifts(r.data); }).catch(() => undefined);
  }, []);

  const start = startAt ? new Date(startAt) : null;
  const end = endAt ? new Date(endAt) : null;
  const conflicts = useMemo(() => {
    const set = new Set<number>();
    if (!start || !end) return set;
    shifts.forEach((s) => { if (start < new Date(s.end_time) && end > new Date(s.start_time)) set.add(Number(s.assigned_personnel_id)); });
    return set;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startAt, endAt, shifts]);

  const toggle = (id: number) => setSelectedIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const create = async () => {
    if (!start || !end || selectedIds.length === 0 || !tag.trim()) { alert('Please fill all required fields.'); return; }
    if (end <= start) { alert('End time must be after start time.'); return; }
    setCreating(true);
    try {
      const res = await shiftsApi.batchCreateShifts({ start_time: start.toISOString(), end_time: end.toISOString(), personnel_ids: selectedIds, special_duty_tag: tag.trim() });
      if (!res.success) throw new Error(res.message || 'Could not create shifts.');
      alert('Shifts created successfully.');
      onBack();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not create shifts.');
    } finally {
      setCreating(false);
    }
  };

  const nameOf = (id: number) => team.find((m) => m.user_id === id)?.name || 'User #' + id;
  const field = 'w-full bg-white border border-gray-200 rounded-xl px-3 py-3.5 text-sm text-gray-900';

  return (
    <div className="p-6 space-y-5 max-w-lg">
      <PageHeader title="Create Shift" subtitle="Add new shifts" onBack={onBack} />
      {loading ? <Spinner /> : (
        <>
          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">Start Time</label>
            <input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} className={field} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">End Time</label>
            <input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} className={field} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">Assigned Team Members ({selectedIds.length})</label>
            <button onClick={() => setShowPicker(true)} aria-label="Select team members" className="w-full text-left bg-white border border-gray-200 rounded-lg p-3.5 text-base">
              <span className={selectedIds.length ? 'text-gray-900' : 'text-gray-400'}>{selectedIds.length ? selectedIds.map(nameOf).join(', ') : 'Select Team Members'}</span>
            </button>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">Special Duty Tag</label>
            <input type="text" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Enter special duty tag (e.g., Sector A)" className="w-full bg-white border border-gray-200 rounded-lg p-3.5 text-base text-gray-900 placeholder-gray-500" />
          </div>
          <button onClick={create} disabled={creating} aria-label="Create shifts" className="w-full p-4 rounded-xl bg-indigo-600 text-white text-base font-bold disabled:opacity-60">
            {creating ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : 'Create Shifts'}
          </button>
        </>
      )}

      {showPicker && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden">
            <div className="flex justify-between items-center p-5 border-b border-gray-200">
              <h3 className="text-lg font-bold text-gray-900">Select Team Members</h3>
              <button onClick={() => setShowPicker(false)} aria-label="Close"><X className="w-6 h-6 text-gray-900" /></button>
            </div>
            <div className="overflow-y-auto p-3">
              {team.length === 0 ? <p className="text-center text-sm text-gray-500 p-6">No team members available</p> : team.map((m) => {
                const picked = selectedIds.includes(m.user_id);
                const clash = conflicts.has(m.user_id);
                return (
                  <button key={m.user_id} onClick={() => toggle(m.user_id)} aria-label={(picked ? 'Remove ' : 'Add ') + m.name + (clash ? ', schedule overlap' : '')}
                    className={'w-full flex items-center gap-3 p-3 rounded-xl mb-1 text-left border ' + (picked ? 'border-indigo-600 bg-indigo-50' : clash ? 'border-red-200 bg-red-50' : 'border-transparent hover:bg-gray-50')}>
                    <Calendar className="w-4 h-4 text-gray-400" />
                    <span className="flex-1 text-sm font-semibold text-gray-900">{m.name}{m.is_lead ? ' \u2605' : ''}</span>
                    {clash && <span className="text-[11px] font-bold text-red-600">Overlap</span>}
                    {picked && <CheckCircle2 className="w-5 h-5 text-indigo-600" />}
                  </button>
                );
              })}
            </div>
            <div className="p-4 border-t border-gray-200">
              <button onClick={() => setShowPicker(false)} aria-label="Done selecting team members" className="w-full p-3 rounded-xl bg-indigo-600 text-white font-bold">Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};