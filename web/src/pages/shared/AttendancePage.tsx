import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Loader2, LogIn, LogOut, MapPin, Users } from 'lucide-react';
import { venueDistanceText } from '../../utils/distance';
import { attendanceApi, ApiAttendanceRecord } from '../../services/api';
import { OnlineDot } from '../../components/shared/OnlineDot';

// Twin of the phone's AttendanceScreen: who has checked in, for one day, with
// the time and place of each check-in and check-out. What a person sees is
// decided by the server: Admin and M&E see everyone, Gideon the operations they
// command, everyone else their own team.
const dayKey = (d: Date) => new Date(d.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10); // Nigerian day (UTC+1)
const shiftDay = (day: string, by: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
};
const timeOf = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
const mapUrl = (lat?: number, lng?: number) => `https://www.google.com/maps?q=${lat},${lng}`;

const AttendancePage: React.FC = () => {
  const today = dayKey(new Date());
  const [day, setDay] = useState(today);
  const [records, setRecords] = useState<ApiAttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await attendanceApi.list({ day });
        if (!cancelled) setRecords(res.success && Array.isArray(res.data) ? res.data : []);
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Could not load attendance.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [day]);

  const groups = new Map<string, ApiAttendanceRecord[]>();
  records.forEach((r) => {
    const key = r.operation_name || 'No operation';
    groups.set(key, [...(groups.get(key) ?? []), r]);
  });

  return (
    <div className="p-6 space-y-5 max-w-3xl">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center"><Users className="w-5 h-5 text-gray-700" /></span>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Attendance</h1>
          <p className="text-sm text-gray-600">Who has checked in</p>
        </div>
      </div>

      <div className="flex items-center justify-center gap-5">
        <button onClick={() => setDay(shiftDay(day, -1))} aria-label="Previous day" className="p-2 rounded-lg hover:bg-gray-100"><ChevronLeft className="w-5 h-5" /></button>
        <span className="text-sm font-bold text-gray-900">{day === today ? `Today · ${day}` : day}</span>
        <button onClick={() => day < today && setDay(shiftDay(day, 1))} aria-label="Next day" disabled={day >= today} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30"><ChevronRight className="w-5 h-5" /></button>
      </div>

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : records.length === 0 ? (
        <div className="text-center text-sm text-gray-500 py-16 bg-white rounded-lg border border-gray-200">No one has checked in on this day.</div>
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
  );
};

export default AttendancePage;
