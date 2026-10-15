import React, { useState } from 'react';
import { AlertTriangle, Loader2, Send } from 'lucide-react';
import { broadcastApi } from '../../services/api';

interface EmergencyPushProps {
  /** Who this reaches, matching frontend/src/utils/reportFlow.ts's emergencyReach() for this role. */
  reach: string;
}

// Mirrors frontend/src/features/admin/screens/EmergencyPushScreen.tsx, the
// same screen every role reaches via /(app)/emergencyPush - only the "who
// this reaches" text changes per role (emergencyReach() on the phone).
// Admin's own web page (admin/EmergencyPush.tsx) predates this shared
// version and keeps its own copy since its reach text ("everyone") and
// confirmation wording are already correct and tested.
const EmergencyPush: React.FC<EmergencyPushProps> = ({ reach }) => {
  const [title, setTitle] = useState('EMERGENCY ALERT');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const handleSend = async () => {
    if (!title.trim()) {
      setError('Title is required');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await broadcastApi.createBroadcast({
        title: title.trim(),
        message: message.trim() || 'URGENT: Immediate attention required. Check your command center for details.',
        type: 'emergency',
      });
      setMessage('');
      setConfirming(false);
      alert(`Alert sent to ${reach}.`);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Nobody has been told - the alert was not sent. Please try again.');
      setConfirming(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-full">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center">
          <AlertTriangle className="w-6 h-6 mr-3 text-red-600" />
          Emergency Push
        </h1>
        <p data-tour="emergency.reach" className="text-sm text-gray-600 mt-1">One-tap alert to {reach}.</p>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>
      )}

      <div className="bg-white rounded-xl border-2 border-red-200 shadow-sm max-w-2xl p-6 space-y-5">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-red-500"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Message</label>
          <textarea
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="URGENT: Immediate attention required. Check your command center for details."
            className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
          />
        </div>

        {!confirming ? (
          <div data-tour="emergency.send_button">
          <button
            onClick={() => setConfirming(true)}
            data-tour="trn.broadcast_send"
            disabled={sending}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-red-600 text-white font-extrabold tracking-wide hover:bg-red-700 disabled:opacity-50"
          >
            <Send className="w-5 h-5" /> SEND EMERGENCY ALERT
          </button>
          </div>
        ) : (
          <div className="border border-red-300 bg-red-50 rounded-lg p-4 space-y-3">
            <p className="text-sm text-red-800 font-medium">This will send an emergency alert to {reach} instantly. Are you sure?</p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirming(false)}
                disabled={sending}
                className="flex-1 py-2.5 rounded-lg border border-gray-300 text-gray-700 font-semibold hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSend}
                disabled={sending}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {sending ? 'Sending...' : 'SEND EMERGENCY'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default EmergencyPush;
