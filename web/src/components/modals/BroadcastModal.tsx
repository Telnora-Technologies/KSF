import React, { useState, useEffect } from 'react';
import { X, Send, Clock, Loader2, User } from 'lucide-react';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { broadcastApi, ApiBroadcast } from '../../services/api';

interface BroadcastModalProps {
  onClose: () => void;
}

const BroadcastModal: React.FC<BroadcastModalProps> = ({ onClose }) => {
  const [activeTab, setActiveTab] = useState<'send' | 'history'>('send');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [broadcasts, setBroadcasts] = useState<ApiBroadcast[]>([]);
  
  const [formData, setFormData] = useState({
    title: '',
    type: 'text',
    message: ''
  });

  useEffect(() => {
    if (activeTab === 'history') {
      fetchHistory();
    }
  }, [activeTab]);

  const fetchHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await broadcastApi.getUsersBroadcasts();
      if (res.success && Array.isArray(res.data)) {
        setBroadcasts(res.data);
      }
    } catch (error) {
      console.error("Failed to fetch broadcasts");
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await broadcastApi.createBroadcast({
        title: formData.title,
        type: formData.type,
        message: formData.message
      });
      alert('Broadcast sent successfully');
      setFormData({ title: '', type: 'text', message: '' });
      setActiveTab('history'); // Switch to history to see it
    } catch (error: any) {
      alert(`Failed to send: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg w-full max-w-lg overflow-hidden flex flex-col max-h-[80vh]">
        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
          <h3 className="text-lg font-bold text-gray-900">Communication Center</h3>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex border-b border-gray-200">
          <button
            className={`flex-1 py-3 text-sm font-medium ${activeTab === 'send' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
            onClick={() => setActiveTab('send')}
          >
            Send Broadcast
          </button>
          <button
            className={`flex-1 py-3 text-sm font-medium ${activeTab === 'history' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
            onClick={() => setActiveTab('history')}
          >
            Recent History
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          {activeTab === 'send' ? (
            <form onSubmit={handleSend} className="space-y-4">
              <Input
              className="bg-white border-gray-300 text-gray-900" 
                label="Title" 
                value={formData.title} 
                onChange={e => setFormData({...formData, title: e.target.value})}
                required 
              />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                <select 
                  value={formData.type}
                  onChange={e => setFormData({...formData, type: e.target.value})}
                  className="w-full border border-gray-300 rounded-md px-3 py-2"
                >
                  <option value="text">Text Message</option>
                  <option value="emergency">Emergency Alert</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Message</label>
                <textarea 
                  rows={4}
                  value={formData.message}
                  onChange={e => setFormData({...formData, message: e.target.value})}
                  className="w-full border border-gray-300 rounded-md px-3 py-2"
                  required
                />
              </div>
              <Button type="submit" disabled={isSubmitting} className="w-full bg-blue-600 text-white">
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Send className="w-4 h-4 mr-2" />}
                Broadcast Now
              </Button>
            </form>
          ) : (
            <div className="space-y-4">
              {loadingHistory ? (
                <div className="text-center py-8"><Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-500"/></div>
              ) : broadcasts.length === 0 ? (
                <p className="text-center text-gray-500 py-4">No recent broadcasts found.</p>
              ) : (
                broadcasts.map((b) => (
                  <div key={b.id} className="border border-gray-200 rounded-lg p-3">
                    <div className="flex justify-between items-start mb-1">
                      <h4 className="font-medium text-gray-900">{b.title}</h4>
                      <span className="text-xs text-gray-500 flex items-center">
                        <Clock className="w-3 h-3 mr-1" />
                        {new Date(b.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                      </span>
                    </div>
                    <p className="text-sm text-gray-600 mb-2">{b.message}</p>
                    <div className="flex items-center text-xs text-gray-400">
                      <User className="w-3 h-3 mr-1" />
                      {b.creator ? `${b.creator.firstname ?? ''} ${b.creator.lastname ?? ''}`.trim() || 'System' : 'System'}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BroadcastModal;