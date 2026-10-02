import React, { useEffect, useState } from 'react';
import { Rss, Send, Plus, User, Loader2, X } from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  operationsApi,
  specialRolesApi,
  broadcastApi,
  ApiOperation,
  ApiSpecialRoleAssignment,
  ApiBroadcast,
  ApiBroadcastTarget,
  ApiBroadcastReceipt,
} from '../../services/api';

const formatDate = (dateString: string) => {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'Invalid Date';
    return date.toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return dateString;
  }
};

// Broadcasts scoped to the Gideon's own operation/roster - a cut-down
// version of admin/CommunicationCenter.tsx. The backend rejects an
// operation_id target from a non-admin Gideon, so "Everyone" here resolves
// to individual user_id targets for the whole roster, "Team Leads" means
// the roster's team leads, and "Specific People" is limited to the roster
// rather than every user in the org.
const GideonBroadcast: React.FC = () => {
  const [tab, setTab] = useState<'recent' | 'send'>('recent');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [operation, setOperation] = useState<ApiOperation | null>(null);
  const [roster, setRoster] = useState<ApiSpecialRoleAssignment[]>([]);
  const [broadcasts, setBroadcasts] = useState<ApiBroadcast[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [targetMode, setTargetMode] = useState<'operation' | 'team_leads' | 'users'>('operation');
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [form, setForm] = useState({ title: '', type: 'text', message: '' });

  const [receiptsFor, setReceiptsFor] = useState<ApiBroadcast | null>(null);
  const [receipts, setReceipts] = useState<ApiBroadcastReceipt[]>([]);
  const [loadingReceipts, setLoadingReceipts] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const opsRes = await operationsApi.getGideonOperations();
      const ops = opsRes.success ? opsRes.data : [];
      const activeOp = ops.find((o) => o.status === 'active') || ops[0] || null;
      setOperation(activeOp);

      if (activeOp) {
        const rosterRes = await specialRolesApi.getAssignments(activeOp.id);
        if (rosterRes.success) setRoster(rosterRes.data);
      }

      const bRes = await broadcastApi.getUsersBroadcasts();
      if (bRes.success) setBroadcasts(bRes.data.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));
    } catch (err: any) {
      setError(err.message || 'Failed to load broadcasts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const toggleUser = (userId: number) => {
    setSelectedUserIds((prev) => (prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!operation) return;
    if (!form.title || !form.message) {
      setError('Title and message are required.');
      return;
    }
    if (targetMode === 'users' && selectedUserIds.length === 0) {
      setError('Select at least one roster member.');
      return;
    }
    if (targetMode === 'operation' && roster.length === 0) {
      setError('No one is rostered to this operation yet.');
      return;
    }

    // The backend rejects an operation_id target from a non-admin Gideon
    // (it must reach its own roster through individual user_id targets
    // instead - see pkg/broadcast's validateGideonBroadcastScope), so
    // "Everyone on Roster" resolves to the same roster this screen already
    // fetches, same as "Specific People" but with everyone selected.
    let targets: ApiBroadcastTarget[];
    if (targetMode === 'team_leads') targets = [{ team_leads_only: true }];
    else if (targetMode === 'users') targets = selectedUserIds.map((user_id) => ({ user_id }));
    else targets = roster.map((r) => ({ user_id: r.user_id }));

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await broadcastApi.createBroadcast({ title: form.title, type: form.type, message: form.message, targets });
      if (res.success) {
        setForm({ title: '', type: 'text', message: '' });
        setTargetMode('operation');
        setSelectedUserIds([]);
        setTab('recent');
        load();
      } else {
        throw new Error((res as any).message || 'Failed to send broadcast.');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleViewReceipts = async (broadcast: ApiBroadcast) => {
    setReceiptsFor(broadcast);
    setLoadingReceipts(true);
    try {
      const res = await broadcastApi.getBroadcastReceipts(broadcast.id);
      if (res.success) setReceipts(res.data);
    } catch {
      setReceipts([]);
    } finally {
      setLoadingReceipts(false);
    }
  };

  if (loading) {
    return <div className="p-6 flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>;
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><Rss className="w-5 h-5 text-gray-900" /></div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Broadcasts</h1>
            <p className="text-sm text-gray-600">{operation ? operation.name : 'No operation currently assigned'}</p>
          </div>
        </div>
        {tab === 'recent' && (
          <Button className="bg-gray-900 hover:bg-gray-800 text-white" disabled={!operation} onClick={() => setTab('send')}>
            <Plus className="w-4 h-4 mr-2" /> New Broadcast
          </Button>
        )}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-4">{error}</div>}

      {!operation ? (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm rounded-lg p-4">
          You are not currently commanding an active operation.
        </div>
      ) : tab === 'recent' ? (
        <div className="space-y-4">
          {broadcasts.length === 0 ? (
            <p className="text-center text-gray-500 py-12">No broadcasts found.</p>
          ) : (
            broadcasts.map((broadcast) => (
              <div key={broadcast.id} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                <div className="flex justify-between items-start">
                  <h3 className="text-lg font-semibold text-gray-900">{broadcast.title}</h3>
                  <span className="text-xs text-gray-500 flex-shrink-0 ml-4">{formatDate(broadcast.created_at)}</span>
                </div>
                <div className="flex items-center space-x-2 text-sm text-gray-600 mt-1 mb-3">
                  <User className="w-4 h-4" />
                  <span>by {broadcast.creator?.user_name || 'System'}</span>
                  <span className="text-gray-300">|</span>
                  <span>Type: {broadcast.type}</span>
                </div>
                <p className="text-gray-700 whitespace-pre-wrap">{broadcast.message}</p>
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <Button size="sm" variant="outline" className="text-gray-700 border-gray-300" onClick={() => handleViewReceipts(broadcast)}>
                    Who's Read It?
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm max-w-2xl mx-auto">
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              className="bg-white border-gray-300 text-gray-900" label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Send To</label>
              <div className="flex flex-wrap gap-2 mb-3">
                {([
                  { key: 'operation', label: 'Everyone on Roster' },
                  { key: 'team_leads', label: 'Team Leads Only' },
                  { key: 'users', label: 'Specific People' },
                ] as const).map((opt) => (
                  <button key={opt.key} type="button" onClick={() => setTargetMode(opt.key)}
                    className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${targetMode === opt.key ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}>
                    {opt.label}
                  </button>
                ))}
              </div>

              {targetMode === 'users' && (
                <div className="border border-gray-200 rounded-md max-h-40 overflow-y-auto p-3 space-y-2">
                  {roster.length > 0 ? roster.map((r) => (
                    <label key={r.id} className="flex items-center">
                      <input type="checkbox" checked={selectedUserIds.includes(r.user_id)} onChange={() => toggleUser(r.user_id)} className="h-4 w-4 text-blue-600 border-gray-300 rounded" />
                      <span className="ml-2 text-sm text-gray-700">
                        {r.user ? `${r.user.firstname ?? ''} ${r.user.lastname ?? ''}`.trim() || r.user.user_name : `User #${r.user_id}`}
                        {' '}<span className="text-gray-400 capitalize">({r.role.replace(/_/g, ' ')})</span>
                      </span>
                    </label>
                  )) : <p className="text-sm text-gray-500">No one is rostered to this operation yet.</p>}
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Broadcast Type</label>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md outline-none">
                <option value="text">Text</option>
                <option value="emergency">Emergency</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Message</label>
              <textarea rows={6} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md outline-none" required />
            </div>

            <div className="pt-4 flex justify-end gap-3">
              <Button type="button" variant="outline" className="text-gray-700 border-gray-300" onClick={() => setTab('recent')}>Cancel</Button>
              <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />} Send Broadcast
              </Button>
            </div>
          </form>
        </div>
      )}

      {receiptsFor && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setReceiptsFor(null)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-900">Who's Read "{receiptsFor.title}"</h3>
              <button onClick={() => setReceiptsFor(null)} className="p-1 hover:bg-gray-100 rounded-full"><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            <div className="p-4">
              {loadingReceipts ? (
                <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>
              ) : receipts.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-8">No recipients found.</p>
              ) : (
                <div className="divide-y divide-gray-100">
                  {receipts.map((r) => (
                    <div key={r.user_id} className="flex items-center justify-between py-2 text-sm">
                      <span className="text-gray-900">{r.name}</span>
                      <span className={r.is_read ? 'text-emerald-600 font-medium' : 'text-gray-400'}>{r.is_read ? 'Read' : 'Unread'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GideonBroadcast;
