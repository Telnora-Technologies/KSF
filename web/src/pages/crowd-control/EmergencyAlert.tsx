import React, { useState } from 'react';
import { AlertTriangle, Send } from 'lucide-react';
import Button from '../../components/ui/Button';
import { broadcastApi } from '../../services/api';

// Mirrors frontend/src/features/crowd_control/screens/ForceAlertScreen.tsx -
// sends an emergency broadcast to the force (reuses the same real broadcast
// endpoint used elsewhere on web, not a separate push system).
const EmergencyAlert: React.FC = () => {
  const [title, setTitle] = useState('FORCE ALERT');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const handleSend = async () => {
    if (!title.trim()) {
      setError('Title is required');
      return;
    }
    setSending(true);
    setError(null);
    setSuccess(null);
    try {
      await broadcastApi.createBroadcast({
        title: title.trim(),
        message: message.trim() || 'URGENT: Immediate attention required. Check your command center for details.',
        type: 'emergency',
      });
      setMessage('');
      setConfirming(false);
      setSuccess('Emergency alert sent to your team and command.');
    } catch (err: any) {
      console.error(err);
      setError(err?.data?.message || 'Nobody has been told - the alert was not sent. Please try again.');
      setConfirming(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Emergency Alert</h1>
        <p className="text-sm text-gray-500 mt-1">Emergency alert to your team and command</p>
      </div>

      <div className="bg-white rounded-lg border border-red-200 p-6 shadow-sm space-y-5">
        <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-lg p-4">
          <AlertTriangle className="w-6 h-6 text-red-600 flex-shrink-0" />
          <p className="text-sm text-red-700">
            This sends an emergency alert to your team and command. Use only for high-priority incidents.
          </p>
        </div>

        {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}
        {success && <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">{success}</div>}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="input w-full bg-white border-gray-300 text-gray-900"
            placeholder="Alert title"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Message (Optional)</label>
          <textarea
            className="input w-full bg-white border-gray-300 text-gray-900"
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Add details..."
          />
        </div>

        {!confirming ? (
          <div data-tour="cc.force_alert_send">
          <Button
            className="w-full bg-red-600 hover:bg-red-700 text-white"
            onClick={() => setConfirming(true)}
            disabled={sending}
          >
            <Send className="w-4 h-4 mr-2" /> Send Force Alert
          </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-gray-700">This will send an emergency alert immediately. Proceed?</p>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setConfirming(false)} disabled={sending}>
                Cancel
              </Button>
              <Button className="flex-1 bg-red-600 hover:bg-red-700 text-white" isLoading={sending} onClick={handleSend}>
                Confirm Send
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default EmergencyAlert;
