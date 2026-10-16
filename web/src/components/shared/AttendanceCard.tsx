import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LogIn, LogOut, Loader2, AlertTriangle, CheckCircle2, Bell, ClipboardList, Map as MapIcon, MapPin, Megaphone, Send, HelpCircle, MessageCircleQuestion, Bot } from 'lucide-react';
import { venueDistanceText } from '../../utils/distance';
import { splitMyRequests, waitingDetail, waitingTitle } from '../../utils/routineRequests';
import { attendanceApi, routineCheckApi, guideApi, ApiAttendanceRecord, ApiAttendanceStatus, ApiRoutineCheckRequest } from '../../services/api';
import GuidePanel from './GuidePanel';
import AssistantPanel from './AssistantPanel';
import PendingEquipment from './PendingEquipment';
import RequestEquipment from './RequestEquipment';
import ForYouCard from './ForYouCard';
import { setGuideOpen, useGuideOpen } from './guideOpenState';
import { useAuth } from '../../hooks/useAuth';
import { roleDetails } from '../../constants/roleDetails';
import { getDeviceId } from '../../utils/secureCheckIn';
import { geolocationErrorMessage, refusalMessage, tooFarFromVenue, tooFarMessage, withComputerHint } from '../../utils/venueCheck';

// Twin of the phone's AttendanceCard: the morning Check In / evening Check Out
// card. Each tap reads the browser's location and the server records the time
// and where the person was. One check-in and one check-out per person per operation, made on whichever
// day of it, so the time shows the date too when it was not today.
const timeOf = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
};

const readPosition = (): Promise<{ latitude: number; longitude: number; address: string; accuracy_m?: number }> =>
  new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('This browser cannot share its location, so a check-in cannot show where you are.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latitude = pos.coords.latitude;
        const longitude = pos.coords.longitude;
        // No street-name lookup on the web (no maps key); the exact position is
        // what is saved, and it opens on a map from the check-in list.
        resolve({ latitude, longitude, address: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`, accuracy_m: pos.coords.accuracy > 0 ? pos.coords.accuracy : undefined });
      },
      (err) => reject(new Error(geolocationErrorMessage(err?.code))),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  });

const AttendanceMain: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [status, setStatus] = useState<ApiAttendanceStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [chosenOp, setChosenOp] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await attendanceApi.getMine();
      setStatus(res.success ? res.data : null);
      setFailed(!res.success);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const operations = status?.operations ?? [];
  const needsChoice = operations.length > 1;
  const opId = needsChoice ? chosenOp ?? undefined : operations[0]?.id;
  const record: ApiAttendanceRecord | undefined = (status?.records ?? []).find((r) =>
    opId === undefined ? true : r.operation_id === opId,
  );
  const checkedIn = Boolean(record);
  const checkedOut = Boolean(record?.checked_out_at);

  const act = async (kind: 'in' | 'out') => {
    setMessage(null);
    if (needsChoice && opId === undefined) {
      setMessage({ ok: false, text: 'You are on more than one running operation. Choose the one you are checking in for.' });
      return;
    }
    setBusy(true);
    let tooFarSentence = '';
    try {
      // Admin and M&E are exempt on the server, so they are not checked against the venue.
      const exempt = user?.selectedRole === 'admin' || user?.selectedRole === 'monitoring_evaluation';
      // The only rule is the venue. The attempt always goes to the server (it decides, and records a refused
      // attempt for the Admin). If it refuses, the server's own words are shown; the app's too-far sentence
      // is only used when the server's reply carries no message.
      const where = await readPosition();
      if (!exempt) {
        const far = tooFarFromVenue(operations.find((o) => o.id === opId), where);
        if (far) tooFarSentence = tooFarMessage(far.meters, far.radius, kind);
      }
      // Admin and M&E are exempt on the server, so they send no device id. Everyone else sends this browser's id: the server
      // allows only the ONE device registered to the person (shared with the phone app); no fingerprint is asked.
      const payload = { ...where, operation_id: opId, device_id: exempt ? undefined : getDeviceId() };
      const res = kind === 'in' ? await attendanceApi.checkIn(payload) : await attendanceApi.checkOut(payload);
      if (!res.success) throw new Error(res.message || 'Please try again.');
      const dist = kind === 'in'
        ? venueDistanceText(res.data.in_distance_m, res.data.in_outside_venue)
        : venueDistanceText(res.data.out_distance_m, res.data.out_outside_venue);
      setMessage({
        ok: true,
        text: (kind === 'in'
          ? `Checked in at ${timeOf(res.data.checked_in_at)}.`
          : `Checked out at ${timeOf(res.data.checked_out_at)}. Hours worked: ${res.data.hours_worked}.`) + (dist ? ` ${dist}.` : ''),
      });
      await load();
    } catch (e: any) {
      setMessage({ ok: false, text: withComputerHint(refusalMessage(e?.message, tooFarSentence || 'Please try again.')) });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="bg-white rounded-2xl border border-gray-200 p-5 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-indigo-600" /></div>;
  }
  if (failed || !status) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-5 text-sm text-gray-500">
        Could not load your check-in status. <button onClick={load} className="font-bold text-indigo-600">Retry</button>
      </div>
    );
  }

  const badge = checkedOut ? ['Checked out', 'bg-gray-100 text-gray-600'] : checkedIn ? ['On duty', 'bg-green-100 text-green-700'] : ['Not checked in', 'bg-amber-100 text-amber-700'];

  return (
    <div data-tour="dashboard.attendance_card" className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-extrabold text-gray-900">Attendance</h3>
        <span className={`text-[10px] font-extrabold uppercase px-3 py-1 rounded-full ${badge[1]}`}>{badge[0]}</span>
      </div>

      {needsChoice ? (
        <div className="flex flex-wrap gap-2">
          {operations.map((o) => (
            <button key={o.id} onClick={() => setChosenOp(o.id)}
              className={`px-3 py-1.5 rounded-full border text-xs font-bold ${opId === o.id ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 text-gray-800'}`}>
              {o.name}
            </button>
          ))}
        </div>
      ) : operations[0] ? <p className="text-sm text-gray-500">{operations[0].name}</p> : null}

      {record && (
        <div className="space-y-1.5 text-sm font-semibold text-gray-800">
          <div className="flex items-center gap-2"><LogIn className="w-4 h-4 text-green-600 shrink-0" /> In {timeOf(record.checked_in_at)} &middot; {record.in_address || 'location saved'}</div>
          {record.in_distance_m !== undefined && record.in_distance_m !== null && (
            <div className={`flex items-center gap-2 ${record.in_outside_venue ? 'text-amber-600' : 'text-green-700'}`}>
              {record.in_outside_venue ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {venueDistanceText(record.in_distance_m, record.in_outside_venue)}
            </div>
          )}
          {record.checked_out_at && (
            <div className="flex items-center gap-2"><LogOut className="w-4 h-4 text-red-600 shrink-0" /> Out {timeOf(record.checked_out_at)} &middot; {record.out_address || 'location saved'} &middot; {record.hours_worked}h</div>
          )}
          {record.checked_out_at && record.out_distance_m !== undefined && record.out_distance_m !== null && (
            <div className={`flex items-center gap-2 ${record.out_outside_venue ? 'text-amber-600' : 'text-green-700'}`}>
              {record.out_outside_venue ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {venueDistanceText(record.out_distance_m, record.out_outside_venue)}
            </div>
          )}
        </div>
      )}

      {message && (
        <div className={`text-sm rounded-md border p-2 ${message.ok ? 'text-green-700 bg-green-50 border-green-200' : 'text-red-700 bg-red-50 border-red-200'}`}>{message.text}</div>
      )}

      {!checkedOut && (
        <button onClick={() => act(checkedIn ? 'out' : 'in')} disabled={busy} data-tour={checkedIn ? 'dashboard.checkout_button' : 'dashboard.checkin_button'}
          className={`w-full h-12 rounded-xl text-white font-bold disabled:opacity-60 ${checkedIn ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}`}>
          {busy ? 'Getting your location...' : checkedIn ? 'Check Out' : 'Check In'}
        </button>
      )}

      {status.can_see_list && (
        <button onClick={() => navigate(`${location.pathname}?page=attendance`)} data-tour="attendance.see_who_button" className="w-full text-center text-sm font-bold text-indigo-600 pt-1">
          See who has checked in
        </button>
      )}
    </div>
  );
};

// Routine Check: its own big card (it used to be a small link under Attendance).
// A bright banner shows while someone has asked this person for a routine check and
// they have not answered yet; team leads, Gideon and Admin also get an Ask button.
const RoutineCheckCard: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [waitingList, setWaitingList] = useState<ApiRoutineCheckRequest[]>([]);
  const waiting = waitingList.length;
  const [canAsk, setCanAsk] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const [reqs, opts] = await Promise.allSettled([routineCheckApi.requests(), routineCheckApi.askOptions()]);
      if (cancelled) return;
      if (reqs.status === 'fulfilled' && reqs.value.success) {
        setWaitingList(splitMyRequests(reqs.value.data ?? []).waiting);
      }
      if (opts.status === 'fulfilled' && opts.value.success) setCanAsk((opts.value.data ?? []).length > 0);
    };
    run();
    const t = window.setInterval(run, 30000);
    return () => { cancelled = true; window.clearInterval(t); };
  }, []);

  const goes = user?.selectedRole === 'gideon' ? 'Your report goes to Admin and M&E.' : 'Tell your team lead, Gideon and Admin what is going on.';
  const open = () => navigate(`${location.pathname}?page=routine-checks`);
  const answer = (id: number) => navigate(`${location.pathname}?page=routine-checks&request=${id}`);

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 shadow-sm">
      <div className="flex items-center gap-4">
        <span className="w-14 h-14 rounded-2xl bg-amber-500 flex items-center justify-center shrink-0"><ClipboardList className="w-7 h-7 text-white" /></span>
        <div className="min-w-0">
          <h3 className="text-2xl font-black text-gray-900">Routine Check</h3>
          <p className="text-sm text-gray-500">{goes}</p>
        </div>
      </div>
      {waiting > 0 && (
        <div className="flex items-center gap-2 bg-red-600 text-white rounded-xl px-3 py-2.5 font-extrabold text-sm">
          <Bell className="w-4 h-4 shrink-0" /> {waiting === 1 ? '1 request is waiting for you' : `${waiting} requests are waiting for you`}
        </div>
      )}
      {waitingList.map((r) => (
        <button key={`waiting-${r.id}`} onClick={() => answer(r.id)} className="w-full text-left flex items-center gap-2 border border-red-200 bg-red-50 hover:bg-red-100 rounded-xl px-3 py-2.5">
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-extrabold text-gray-900">{waitingTitle(r)}</span>
            <span className="block text-xs text-gray-600">{waitingDetail(r)}</span>
            <span className="block text-sm font-extrabold text-red-700 mt-0.5">Click to answer</span>
          </span>
        </button>
      ))}
      <button onClick={open} className={`w-full h-14 rounded-2xl text-white text-lg font-extrabold flex items-center justify-center gap-2 ${waiting > 0 ? 'bg-red-600 hover:bg-red-700' : 'bg-indigo-600 hover:bg-indigo-700'}`}>
        <Send className="w-5 h-5" /> Send Routine Check
      </button>
      {canAsk && (
        <button onClick={open} className="w-full h-14 rounded-2xl border-2 border-indigo-600 text-indigo-600 text-lg font-extrabold flex items-center justify-center gap-2 hover:bg-indigo-50">
          <Megaphone className="w-5 h-5" /> Ask for a Routine Check
        </button>
      )}
    </div>
  );
};

// Operation Map: its own big card too.
const OperationMapCard: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [canSeeTeam, setCanSeeTeam] = useState(false);
  useEffect(() => {
    attendanceApi.getMine().then((res) => { if (res.success) setCanSeeTeam(Boolean(res.data.can_see_list)); }).catch(() => undefined);
  }, []);
  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 shadow-sm">
      <div className="flex items-center gap-4">
        <span className="w-14 h-14 rounded-2xl bg-blue-600 flex items-center justify-center shrink-0"><MapIcon className="w-7 h-7 text-white" /></span>
        <div className="min-w-0">
          <h3 className="text-2xl font-black text-gray-900">Operation Map</h3>
          <p className="text-sm text-gray-500">{canSeeTeam ? 'See where your team is, on the map.' : 'See the venue and how far you are from it.'}</p>
        </div>
      </div>
      <button onClick={() => navigate(`${location.pathname}?page=operation-map`)} className="w-full h-14 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-lg font-extrabold flex items-center justify-center gap-2">
        <MapPin className="w-5 h-5" /> Open the Operation Map
      </button>
    </div>
  );
};

// KSF Guide: a welcome by name (from real facts about the person's day) and the way in to the
// rule-based how-to helper. It is not AI: the server writes the greeting and holds the guides.
// The Admin has its own bigger Assistant card, so it asks for this one without the Assistant button.
export const GuideCard: React.FC<{ withAssistant?: boolean }> = ({ withAssistant = true }) => {
  const [hello, setHello] = useState('Ask me how to do things.');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const open = useGuideOpen();
  const { user } = useAuth();
  const role = user?.selectedRole;
  const actingAs = role && (user?.roles?.length ?? 0) > 1 ? roleDetails[role]?.title : undefined;
  useEffect(() => {
    // the greeting follows the role being acted as, so ask again when the person switches role
    guideApi.me().then((res) => {
      if (res.success) setHello([res.data.greeting, res.data.lines[0]].filter(Boolean).join(' '));
    }).catch(() => undefined);
  }, [role]);
  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 shadow-sm">
      <div className="flex items-center gap-4">
        <span className="w-14 h-14 rounded-2xl bg-indigo-600 flex items-center justify-center shrink-0"><HelpCircle className="w-7 h-7 text-white" /></span>
        <div className="min-w-0">
          <h3 className="text-2xl font-black text-gray-900">KSF Guide</h3>
          <p className="text-sm text-gray-500">{hello}</p>
          {actingAs && <p className="text-xs font-bold text-indigo-700">You are acting as {actingAs}.</p>}
        </div>
      </div>
      <button onClick={() => setGuideOpen(true)} data-tour="nav.guide" className="w-full h-14 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-lg font-extrabold flex items-center justify-center gap-2">
        <MessageCircleQuestion className="w-5 h-5" /> Ask KSF Guide
      </button>
      {open && <GuidePanel onClose={() => setGuideOpen(false)} />}
      {withAssistant && (
        <button onClick={() => setAssistantOpen(true)} data-tour="nav.assistant" className="w-full h-14 rounded-2xl border-2 border-indigo-600 text-indigo-600 hover:bg-indigo-50 text-lg font-extrabold flex items-center justify-center gap-2">
          <Bot className="w-5 h-5" /> Open the Assistant
        </button>
      )}
      {assistantOpen && <AssistantPanel onClose={() => setAssistantOpen(false)} />}
    </div>
  );
};

// Shown on every working role's dashboard: the KSF Guide, then Attendance, then the Routine
// Check and Operation Map cards.
const AttendanceCard: React.FC = () => (
  <div className="space-y-4">
    <GuideCard />
    <PendingEquipment />
    <RequestEquipment />
    <ForYouCard />
    <AttendanceMain />
    <RoutineCheckCard />
    <OperationMapCard />
  </div>
);

export default AttendanceCard;
