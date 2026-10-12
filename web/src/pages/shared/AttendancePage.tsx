import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Loader2, LogIn, LogOut, MapPin, Users } from 'lucide-react';
import { venueDistanceText } from '../../utils/distance';
import { attendanceApi, operationsApi, ApiAttendanceRecord } from '../../services/api';
import { OnlineDot } from '../../components/shared/OnlineDot';

// Twin of the phone's AttendanceScreen: who has checked in, BY OPERATION (one check-in and one check-out
// per person per operation, made on whichever day of it; a second view lists one chosen date), with
// the date, time and place of each check-in and check-out. What a person sees is
// decided by the server: Admin and M&E see everyone, Gideon the operations they
// command, everyone else their own team.
const dayKey = (d: Date) => new Date(d.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10); // Nigerian day (UTC+1)
const shiftDay = (day: string, by: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
};
const timeOf = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
};
const mapUrl = (lat?: number, lng?: number) => `https://www.google.com/maps?q=${lat},${lng}`;

const AttendancePage: React.FC = () => {
  const today = dayKey(new Date());
  // null = by operation (the running operations, whichever day each check-in was made); a date = that day.
  const [day, setDay] = useState<string | null>(null);
  const [records, setRecords] = useState<ApiAttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // 0 = every operation the person may see (the running ones in "By operation"); otherwise one operation,
  // running or finished, with all of its check-ins.
  const [operationId, setOperationId] = useState(0);
  const [allOperations, setAllOperations] = useState<{ id: number; name: string }[]>([]);

  // Admin and M&E may list every operation; for the others the picker falls back to the operations that
  // appear in what they can see (below).
  useEffect(() => {
    operationsApi.getAllOperations().then((res) => {
      if (res.success && Array.isArray(res.data)) {
        setAllOperations(res.data.map((o: any) => ({ id: o.id, name: o.name })).sort((a: any, b: any) => b.id - a.id));
      }
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await attendanceApi.list({ ...(day ? { day } : {}), ...(operationId ? { operationId } : {}) });
        if (!cancelled) setRecords(res.success && Array.isArray(res.data) ? res.data : []);
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Could not load attendance.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [day, operationId]);

  const pickerOptions = allOperations.length > 0
    ? allOperations
    : Array.from(new Map(records.filter((r) => r.operation_id).map((r) => [r.operation_id, { id: r.operation_id, name: r.operation_name || `Operation #${r.operation_id}` }])).values());

  const groups = new Map<string, ApiAttendanceRecord[]>();
  records.forEach((r) => {
    const key = r.operation_name || 'No operation';
    groups.set(key, [...(groups.get(key) ?? []), r]);
  });

  return (
    // The page scrolls on its own (whatever layout holds it), with room under the last person.
    <div className="h-full overflow-y-auto">
    <div className="p-6 pb-24 space-y-5 max-w-3xl">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center"><Users className="w-5 h-5 text-gray-700" /></span>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Attendance</h1>
          <p className="text-sm text-gray-600">Who has checked in</p>
        </div>
      </div>

      <div className="flex items-center justify-center gap-2">
        <button onClick={() => setDay(null)} aria-pressed={day === null}
          className={`px-4 py-2 rounded-full text-sm font-bold border ${day === null ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}>By operation</button>
        <button onClick={() => setDay(today)} aria-pressed={day !== null}
          className={`px-4 py-2 rounded-full text-sm font-bold border ${day !== null ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}>By date</button>
      </div>

      <div className="flex justify-center">
        <select value={operationId} onChange={(e) => setOperationId(Number(e.target.value))} aria-label="Operation"
          className="h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-700 max-w-full">
          <option value={0}>{day === null ? 'All running operations' : 'All operations'}</option>
          {pickerOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </div>

      {day !== null && (
      <div className="flex items-center justify-center gap-5">
        <button onClick={() => setDay(shiftDay(day, -1))} aria-label="Previous day" className="p-2 rounded-lg hover:bg-gray-100"><ChevronLeft className="w-5 h-5" /></button>
        <span className="text-sm font-bold text-gray-900">{day === today ? `Today · ${day}` : day}</span>
        <button onClick={() => day < today && setDay(shiftDay(day, 1))} aria-label="Next day" disabled={day >= today} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30"><ChevronRight className="w-5 h-5" /></button>
      </div>
      )}

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : records.length === 0 ? (
        <div className="text-center text-sm text-gray-500 py-16 bg-white rounded-lg border border-gray-200">{day === null ? 'No one has checked in on a running operation yet.' : 'No one checked in on this day.'}</div>
      ) : (
        Array.from(groups.entries()).map(([operation, rows]) => (
          <div key={operation} className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{operation} &middot; {rows.length} checked in</div>
            {rows.map((r) => (
              <div key={r.id} className="bg-white rounded-xl border border-gray-200 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-gray-900 flex-1"><OnlineDot online={Boolean(r.online)} userId={r.user_id} />{`${r.firstname} ${r.lastname}`.trim() || `User #${r.user_id}`}</span>
                  <span className={`text-[11px] font-extrabold uppercase ${r.checked_out_at ? 'text-gray-500' : 'text-green-600'}`}>{r.checked_out_at ? 'Checked out' : 'On site'}</span>
                </div>
                <a href={mapUrl(r.in_latitude, r.in_longitude)} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-gray-800 hover:text-indigo-700">
                  <LogIn className="w-4 h-4 text-green-600 shrink-0" />
                  <span className="flex-1">In {timeOf(r.checked_in_at)} &middot; {r.in_address || 'location saved'}</span>
                  <MapPin className="w-4 h-4 text-indigo-600 shrink-0" />
                </a>
                {r.in_distance_m !== undefined && r.in_distance_m !== null && (
                  <div className={`flex items-center gap-2 text-sm ${r.in_outside_venue ? 'text-amber-600 font-semibold' : 'text-green-700'}`}>
                    {r.in_outside_venue ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
                    {venueDistanceText(r.in_distance_m, r.in_outside_venue)}
                  </div>
                )}
                {r.checked_out_at && (
                  <a href={mapUrl(r.out_latitude, r.out_longitude)} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-gray-800 hover:text-indigo-700">
                    <LogOut className="w-4 h-4 text-red-600 shrink-0" />
                    <span className="flex-1">Out {timeOf(r.checked_out_at)} &middot; {r.out_address || 'location saved'} &middot; {r.hours_worked}h</span>
                    <MapPin className="w-4 h-4 text-indigo-600 shrink-0" />
                  </a>
                )}
                {r.mock_location && <div className="text-xs text-amber-600">The device reported a mock location.</div>}
              </div>
            ))}
          </div>
        ))
      )}
    </div>
    </div>
  );
};

export default AttendancePage;
