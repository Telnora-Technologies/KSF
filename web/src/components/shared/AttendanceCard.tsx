import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LogIn, LogOut, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { venueDistanceText } from '../../utils/distance';
import { attendanceApi, ApiAttendanceRecord, ApiAttendanceStatus } from '../../services/api';

// Twin of the phone's AttendanceCard: the morning Check In / evening Check Out
// card. Each tap reads the browser's location and the server records the time
// and where the person was. One check-in per person per operation per day.
const timeOf = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

const readPosition = (): Promise<{ latitude: number; longitude: number; address: string }> =>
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
        resolve({ latitude, longitude, address: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}` });
      },
      () => reject(new Error('Location permission is needed so your check-in can show where you are. Allow location for this site and try again.')),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  });

const AttendanceCard: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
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
    try {
      const where = await readPosition();
      const payload = { ...where, operation_id: opId };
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
      setMessage({ ok: false, text: e?.message || 'Please try again.' });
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
    <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 shadow-sm">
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
        <button onClick={() => act(checkedIn ? 'out' : 'in')} disabled={busy}
          className={`w-full h-12 rounded-xl text-white font-bold disabled:opacity-60 ${checkedIn ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}`}>
          {busy ? 'Getting your location...' : checkedIn ? 'Check Out' : 'Check In'}
        </button>
      )}

      {status.can_see_list && (
        <button onClick={() => navigate(`${location.pathname}?page=attendance`)} className="w-full text-center text-sm font-bold text-indigo-600 pt-1">
          See who has checked in
        </button>
      )}

      <button onClick={() => navigate(`${location.pathname}?page=operation-map`)} className="w-full text-center text-sm font-bold text-indigo-600">
        See the team on the map
      </button>

      <button onClick={() => navigate(`${location.pathname}?page=routine-checks`)} className="w-full text-center text-sm font-bold text-indigo-600">
        Send a routine check
      </button>
    </div>
  );
};

export default AttendanceCard;
