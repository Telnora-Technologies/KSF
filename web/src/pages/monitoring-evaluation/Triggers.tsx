import React, { useState, useEffect } from 'react';
import {
  Zap,
  Plus,
  Trash2,
  Loader2,
  X,
  List,
  History,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  ruleEngineApi,
  ApiTrigger,
  ApiTriggerLog,
  ApiTriggerConditionType,
} from '../../services/api';

const formatDate = (dateString: string) => {
  try {
    return new Date(dateString).toLocaleString();
  } catch {
    return dateString;
  }
};

const CONDITION_TYPES: { value: ApiTriggerConditionType; label: string }[] = [
  { value: 'blacklist_match', label: 'Blacklist Match' },
  { value: 'gps_anomaly', label: 'GPS Anomaly' },
  { value: 'incident_frequency', label: 'Incident Frequency' },
  { value: 'missed_checkin', label: 'Missed Check-in' },
];

const Triggers: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'triggers' | 'logs'>('triggers');
  const [triggers, setTriggers] = useState<ApiTrigger[]>([]);
  const [logs, setLogs] = useState<ApiTriggerLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: '',
    condition_type: 'incident_frequency' as ApiTriggerConditionType,
    threshold_value: '',
    escalation_target: 'QRF',
  });

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [triggersRes, logsRes] = await Promise.all([
        ruleEngineApi.listTriggers(),
        ruleEngineApi.getTriggerLogs(),
      ]);
      if (triggersRes.success) setTriggers(triggersRes.data || []);
      if (logsRes.success) setLogs(logsRes.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load trigger data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.threshold_value.trim() || !form.escalation_target.trim()) {
      setError('Name, threshold, and escalation target are required.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await ruleEngineApi.createTrigger({
        name: form.name.trim(),
        condition_type: form.condition_type,
        threshold_value: form.threshold_value.trim(),
        escalation_target: form.escalation_target.trim(),
        is_active: true,
      });
      if (res.success) {
        setIsModalOpen(false);
        setForm({ name: '', condition_type: 'incident_frequency', threshold_value: '', escalation_target: 'QRF' });
        fetchData();
      } else {
        throw new Error((res as any).message || 'Failed to create trigger.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create trigger.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (trigger: ApiTrigger) => {
    try {
      const res = await ruleEngineApi.updateTrigger(trigger.id, { is_active: !trigger.is_active });
      if (res.success) {
        setTriggers((prev) => prev.map((t) => (t.id === trigger.id ? res.data : t)));
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Delete this trigger?')) return;
    try {
      const res = await ruleEngineApi.deleteTrigger(id);
      if (res.success) {
        setTriggers((prev) => prev.filter((t) => t.id !== id));
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    }
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
            <Zap className="w-5 h-5 text-gray-900" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Triggers</h1>
        </div>
        {activeTab === 'triggers' && (
          <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => setIsModalOpen(true)}>
            <Plus className="w-4 h-4 mr-2" />
            New Trigger
          </Button>
        )}
      </div>

      <div className="flex items-center space-x-1 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('triggers')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 ${
            activeTab === 'triggers' ? 'border-gray-900 text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <List className="w-4 h-4" /> Configured Triggers
        </button>
        <button
          onClick={() => setActiveTab('logs')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 ${
            activeTab === 'logs' ? 'border-gray-900 text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <History className="w-4 h-4" /> Trigger Logs
        </button>
      </div>

      {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}

      {loading ? (
        <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>
      ) : activeTab === 'triggers' ? (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
          <div className="min-w-[800px]">
          <div className="grid grid-cols-6 gap-4 px-6 py-4 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
            <div className="col-span-2">Name</div>
            <div>Condition</div>
            <div>Threshold</div>
            <div>Escalates To</div>
            <div className="text-right">Actions</div>
          </div>
          <div className="divide-y divide-gray-200">
            {triggers.length === 0 ? (
              <p className="text-center text-gray-500 py-8">No triggers configured yet.</p>
            ) : (
              triggers.map((trigger) => (
                <div key={trigger.id} className="grid grid-cols-6 gap-4 px-6 py-4 items-center">
                  <div className="col-span-2">
                    <div className="text-sm font-medium text-gray-900">{trigger.name}</div>
                    <div className="text-xs text-gray-500">{trigger.is_active ? 'Active' : 'Disabled'}</div>
                  </div>
                  <div className="text-sm text-gray-700 capitalize">{trigger.condition_type.replace(/_/g, ' ')}</div>
                  <div className="text-sm text-gray-700">{trigger.threshold_value}</div>
                  <div className="text-sm text-gray-700">{trigger.escalation_target}</div>
                  <div className="text-right flex items-center justify-end space-x-1">
                    <Button
                      title={trigger.is_active ? 'Disable' : 'Enable'}
                      size="sm"
                      variant="ghost"
                      className="text-gray-600 hover:text-gray-900"
                      onClick={() => handleToggleActive(trigger)}
                    >
                      {trigger.is_active ? <ToggleRight className="w-5 h-5 text-green-600" /> : <ToggleLeft className="w-5 h-5 text-gray-400" />}
                    </Button>
                    <Button
                      title="Delete Trigger"
                      size="sm"
                      variant="ghost"
                      className="text-red-600 hover:text-red-700 hover:bg-red-50"
                      onClick={() => handleDelete(trigger.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm divide-y divide-gray-200">
          {logs.length === 0 ? (
            <p className="text-center text-gray-500 py-8">No trigger events logged yet.</p>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="p-4 flex items-center justify-between hover:bg-gray-50">
                <div>
                  <div className="font-medium text-gray-900">{log.trigger?.name || 'System Alert'}</div>
                  <div className="text-sm text-gray-600">{log.details}</div>
                  {log.related_incident_id && (
                    <div className="text-xs text-gray-400 mt-1">Related Incident #{log.related_incident_id}</div>
                  )}
                </div>
                <div className="flex items-center space-x-3">
                  <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">
                    {log.trigger?.escalation_target || 'INFO'}
                  </span>
                  <span className="text-xs text-gray-500 whitespace-nowrap">{formatDate(log.created_at)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">New Trigger</h3>
              <Button variant="ghost" size="sm" onClick={() => { setIsModalOpen(false); setError(null); }}><X className="w-4 h-4" /></Button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <Input
              className="bg-white border-gray-300 text-gray-900"
                label="Name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Condition Type</label>
                <select
                  value={form.condition_type}
                  onChange={(e) => setForm((f) => ({ ...f, condition_type: e.target.value as ApiTriggerConditionType }))}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                >
                  {CONDITION_TYPES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
              <Input
              className="bg-white border-gray-300 text-gray-900"
                label="Threshold Value (e.g. 5 minutes, 3 incidents)"
                value={form.threshold_value}
                onChange={(e) => setForm((f) => ({ ...f, threshold_value: e.target.value }))}
                required
              />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Escalation Target</label>
                <select
                  value={form.escalation_target}
                  onChange={(e) => setForm((f) => ({ ...f, escalation_target: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="QRF">QRF</option>
                  <option value="Gideon">Gideon</option>
                  <option value="Admin">Admin</option>
                </select>
              </div>
              <div className="mt-6 flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Zap className="mr-2 h-4 w-4" />}
                  Create Trigger
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Triggers;
