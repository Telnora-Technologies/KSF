import React, { useEffect, useState } from 'react';
import { Smartphone, Loader2 } from 'lucide-react';
import Button from '../../components/ui/Button';
import { checkInSecurityApi, ApiCheckInPhone } from '../../services/api';

// The Admin's "Check-in phone" section for one person. Check-in is tied to ONE registered device
// per person (the phone app and the browser share that single slot). Resetting lets the person
// check in from a new device, which then becomes their only one. Admin only: this page is.
const CheckInPhoneSection: React.FC<{ userId: number; firstName: string }> = ({ userId, firstName }) => {
  const [status, setStatus] = useState<ApiCheckInPhone | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await checkInSecurityApi.status(userId);
      setStatus(res.success ? res.data : null);
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setNote(null);
    setConfirming(false);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const reset = async () => {
    setBusy(true);
    setConfirming(false);
    try {
      const res = await checkInSecurityApi.resetPhone(userId);
      setNote({ ok: res.success, text: res.message || (res.success ? 'Phone reset.' : 'Could not reset the phone.') });
    } catch (e: any) {
      setNote({ ok: false, text: e?.message || 'Could not reset the phone. Please try again.' });
    } finally {
      setBusy(false);
      load();
    }
  };

  const registeredOn = status?.registered_at
    ? new Date(status.registered_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
  const summary = loading
    ? 'Checking...'
    : !status
      ? 'Could not load the phone status.'
      : status.registered
        ? `Registered ${registeredOn}`
        : 'No phone registered yet';

  return (
    <div className="mt-6 pt-6 border-t border-gray-200">
      <h3 className="text-sm font-semibold text-gray-900 mb-1 flex items-center gap-2"><Smartphone className="h-4 w-4" />Check-in phone</h3>
      <p className="text-xs text-gray-500 mb-3">
        Each person checks in from one registered phone. The app and the browser share it.
      </p>
      <p className="text-sm text-gray-800 mb-3" data-testid="checkin-phone-summary">{summary}</p>
      {note && (
        <div className={`mb-3 p-3 rounded-md border text-sm ${note.ok ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-red-50 border-red-300 text-red-700'}`}>{note.text}</div>
      )}
      {confirming ? (
        <div className="p-3 bg-amber-50 border border-amber-300 rounded-md">
          <p className="text-sm text-amber-900 mb-3">
            Reset {firstName}'s phone? {firstName} can then check in from a new phone, which becomes their only phone. This is recorded.
          </p>
          <div className="flex gap-2">
            <Button type="button" onClick={reset} className="bg-red-600 hover:bg-red-700 text-white">Yes, reset</Button>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" disabled={busy || loading || !status?.registered} onClick={() => setConfirming(true)} className="text-gray-700 border-gray-300 hover:bg-gray-50">
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Smartphone className="mr-2 h-4 w-4" />}
          Reset phone
        </Button>
      )}
    </div>
  );
};

export default CheckInPhoneSection;
