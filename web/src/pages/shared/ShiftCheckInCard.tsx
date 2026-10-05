import React, { useEffect, useState } from 'react';
import { MapPin, Clock as ClockIcon, CalendarClock, AlertCircle, Loader2 } from 'lucide-react';
import Button from '../../components/ui/Button';
import { useAuth } from '../../hooks/useAuth';
import { shiftsApi, ApiShift } from '../../services/api';

interface ShiftCheckInCardProps {
  /** Rendered instead of the default "No shift assigned right now" text. */
  noShiftFallback?: React.ReactNode;
}

// Web counterpart of the phone's shared ShiftCheckInCard
// (frontend/src/features/shared/components/ShiftCheckInCard.tsx) - every
// field-response role (crowd_control, surveillance, quick_response,
// access_control, traffic_unit) gets this on their dashboard on phone, but
// web had no equivalent anywhere until now. A Shift row always has a single
// assigned_personnel_id, so this only needs the logged-in user's own id to
// find their own current/next shift.
const ShiftCheckInCard: React.FC<ShiftCheckInCardProps> = ({ noShiftFallback }) => {
  const { user } = useAuth();
  const [shifts, setShifts] = useState<ApiShift[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!user?.id) return;
    setLoading(true);
    setError(false);
    try {
      const res = await shiftsApi.getShiftsByUser(Number(user.id));
      if (res.success && Array.isArray(res.data)) {
        setShifts(res.data);
      } else {
        setError(true);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [user?.id]);

  const activeShift = shifts.find((s) => s.status === 'Active');
  // Only 'Upcoming' shifts are startable (pkg/shifts/usecase StartShift
  // rejects anything else) - a shift the Rule Engine already flipped to
  // MissedCheckIn while still in its window must not be picked up here.
  const scheduledNowShift = shifts.find((s) => {
    if (s.status !== 'Upcoming') return false;
    const now = new Date();
    return new Date(s.start_time) <= now && new Date(s.end_time) >= now;
  });
  const currentShift = activeShift || scheduledNowShift;
  const nextShift = shifts
    .filter((s) => s.status === 'Upcoming' && new Date(s.start_time) > new Date())
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())[0];

  const handleStart = async () => {
    if (!currentShift) return;
    setBusy(true);
    try {
      await shiftsApi.startShift(currentShift.id);
      await load();
    } catch (err: any) {
      alert(err.message || 'Failed to start shift.');
    } finally {
      setBusy(false);
    }
  };

  const handleEnd = async () => {
    if (!currentShift) return;
    if (!window.confirm('Are you sure you want to end your shift?')) return;
    setBusy(true);
    try {
      await shiftsApi.endShift(currentShift.id);
      await load();
    } catch (err: any) {
      alert(err.message || 'Failed to end shift.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-5 flex items-center justify-center min-h-[80px]">
        <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-5 flex flex-col items-center justify-center min-h-[80px] gap-2">
        <AlertCircle className="w-5 h-5 text-gray-400" />
        <p className="text-sm text-gray-500">Could not load your shift status.</p>
        <button onClick={load} className="text-sm font-semibold text-blue-600">Retry</button>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-bold text-gray-900">{currentShift ? 'Current Deployment' : 'My Shifts'}</h3>
        <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase ${currentShift?.status === 'Active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
          {currentShift?.status === 'Active' ? 'On Duty' : currentShift ? 'Awaiting Check-In' : 'No shift'}
        </span>
      </div>

      {currentShift && (
        <div className="space-y-2 mb-5">
          <div className="flex items-center gap-2 text-sm font-medium text-gray-900">
            <MapPin className="w-4 h-4 text-gray-500" />
            {currentShift.duty_location || currentShift.special_duty_tag || 'Duty Post'}
          </div>
          <div className="flex items-center gap-2 text-sm font-medium text-gray-900">
            <ClockIcon className="w-4 h-4 text-gray-500" />
            {new Date(currentShift.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            {' - '}
            {new Date(currentShift.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
          {currentShift.is_late_check_in && (
            <div className="flex items-center gap-2 text-sm font-medium text-amber-600">
              <AlertCircle className="w-4 h-4" />
              Checked in late
            </div>
          )}
        </div>
      )}

      {!currentShift && nextShift && (
        <div className="bg-gray-50 border-l-4 border-blue-600 rounded-md p-3 mb-5">
          <div className="text-[10px] font-black text-gray-500 mb-1">UPCOMING NEXT</div>
          <div className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <CalendarClock className="w-4 h-4 text-blue-600" />
            {new Date(nextShift.start_time).toLocaleDateString()} @ {new Date(nextShift.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
        </div>
      )}

      {!currentShift && !nextShift && (
        noShiftFallback || <p className="text-sm text-gray-500 mb-4">No shift scheduled right now. Use Check In above to record your arrival.</p>
      )}

      {currentShift?.status === 'Active' ? (
        <Button className="w-full bg-red-600 hover:bg-red-700 text-white" disabled={busy} onClick={handleEnd}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'End Shift'}
        </Button>
      ) : currentShift ? (
        <Button className="w-full bg-green-600 hover:bg-green-700 text-white" disabled={busy} onClick={handleStart}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Start Shift'}
        </Button>
      ) : null}
    </div>
  );
};

export default ShiftCheckInCard;
