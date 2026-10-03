import React, { useState, useEffect } from 'react';
import { Zap, Plus, Pencil, Trash2, Loader2, ArrowUpCircle, List, ArrowLeft } from 'lucide-react';
import {
  ruleEngineApi,
  ApiTrigger,
  ApiTriggerLog,
  ApiTriggerConditionType,
} from '../../services/api';

// Mirrors frontend/app/(app)/rule_engine/index.tsx and logs.tsx (phone):
// "Rule Engine / Automated Triggers" with the cards, switch, edit and delete,
// the New / Edit Trigger form, and "Trigger Logs / Fired Rules History" opened
// by tapping a card. The phone reads a few fields the server never sends
// (trigger description, log severity, log escalation target); those fall back
// exactly as on the phone ("No description", info blue) and the escalation
// badge reads the trigger the log belongs to, which is the real data.
const CONDITION_TYPES: { value: ApiTriggerConditionType; label: string }[] = [
  { value: 'blacklist_match', label: 'Blacklist Match' },
  { value: 'gps_anomaly', label: 'GPS Anomaly' },
  { value: 'incident_frequency', label: 'Incident Frequency' },
  { value: 'missed_checkin', label: 'Missed Check-in' },
];

const ESCALATION_TARGETS = ['QRF', 'Gideon', 'Admin'];

const PRIMARY = '#4F46E5';

const Triggers: React.FC = () => {
  const [view, setView] = useState<'rules' | 'logs'>('rules');
  const [triggers, setTriggers] = useState<ApiTrigger[]>([]);
  const [logs, setLogs] = useState<ApiTriggerLog[]>([]);
  const [loading, setLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [conditionType, setConditionType] = useState<ApiTriggerConditionType>(CONDITION_TYPES[0].value);
  const [thresholdValue, setThresholdValue] = useState('');
  const [escalationTarget, setEscalationTarget] = useState(ESCALATION_TARGETS[0]);
  const [saving, setSaving] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [triggersRes, logsRes] = await Promise.all([
        ruleEngineApi.listTriggers(),
        ruleEngineApi.getTriggerLogs(),
      ]);
      if (triggersRes.success) setTriggers(triggersRes.data || []);
      if (logsRes.success) setLogs(logsRes.data || []);
    } catch {
      // keep what is shown
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const resetForm = () => {
    setName('');
    setConditionType(CONDITION_TYPES[0].value);
    setThresholdValue('');
    setEscalationTarget(ESCALATION_TARGETS[0]);
    setEditingId(null);
  };

  const openCreate = () => { resetForm(); setIsModalOpen(true); };
  const openEdit = (t: ApiTrigger) => {
    setEditingId(t.id);
    setName(t.name || '');
    setConditionType(t.condition_type || CONDITION_TYPES[0].value);
    setThresholdValue(t.threshold_value != null ? String(t.threshold_value) : '');
    setEscalationTarget(t.escalation_target || ESCALATION_TARGETS[0]);
    setIsModalOpen(true);
  };
  const closeModal = () => { setIsModalOpen(false); resetForm(); };

  const handleSave = async () => {
    if (!name.trim()) {
      alert('Please give this trigger a name.');
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        condition_type: conditionType,
        threshold_value: thresholdValue.trim(),
        escalation_target: escalationTarget,
      };
      const res = editingId != null
        ? await ruleEngineApi.updateTrigger(editingId, body)
        : await ruleEngineApi.createTrigger({ ...body, is_active: true });
      if (!res.success) throw new Error((res as any).message || 'failed');
      closeModal();
      fetchData();
    } catch (e: any) {
      alert(e?.message || `Failed to ${editingId != null ? 'save' : 'create'} trigger.`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (t: ApiTrigger) => {
    try {
      const res = await ruleEngineApi.updateTrigger(t.id, { is_active: !t.is_active });
      if (res.success) fetchData();
    } catch {
      alert('Failed to update trigger status');
    }
  };

  const handleDelete = async (t: ApiTrigger) => {
    if (!window.confirm(`Delete the trigger "${t.name}"? This cannot be undone.`)) return;
    try {
      const res = await ruleEngineApi.deleteTrigger(t.id);
      if (res.success) fetchData();
    } catch (e: any) {
      alert(e?.message || 'Failed to delete trigger.');
    }
  };

  const header = (title: string, subtitle: string, Icon: React.ElementType, right?: React.ReactNode, back?: boolean) => (
    <div className="flex items-center gap-4">
      {back && (
        <button onClick={() => setView('rules')} aria-label="Go back" className="p-2 -ml-2 text-gray-900 hover:bg-gray-100 rounded-lg">
          <ArrowLeft className="w-5 h-5" />
        </button>
      )}
      <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center">
        <Icon className="w-6 h-6 text-indigo-600" />
      </span>
      <div className="flex-1">
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">{subtitle}</p>
      </div>
      {right}
    </div>
  );

  if (view === 'logs') {
    const severityColor = (s?: string) => {
      switch ((s || '').toLowerCase()) {
        case 'critical': return '#EF4444';
        case 'high': return '#F97316';
        case 'medium': return '#F59E0B';
        default: return '#3B82F6';
      }
    };
    return (
      <div className="p-6 bg-gray-50 h-full overflow-y-auto">
        <div className="max-w-3xl space-y-4">
          {header('Trigger Logs', 'Fired Rules History', List, undefined, true)}
          {loading ? (
            <div className="flex justify-center py-10"><Loader2 className="h-8 w-8 animate-spin text-indigo-600" /></div>
          ) : logs.length === 0 ? (
            <p className="text-center text-sm text-gray-500 mt-10">No trigger logs yet. Triggers will fire when conditions are met.</p>
          ) : logs.map((log) => {
            const target = (log as any).escalation_target || log.trigger?.escalation_target;
            return (
              <div key={log.id} className="bg-white border border-gray-200 rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: severityColor((log as any).severity) }} />
                  <span className="flex-1 text-sm font-semibold text-gray-900">{log.trigger?.name || 'System Trigger'}</span>
                  <span className="text-[11px] text-gray-500">{log.created_at ? new Date(log.created_at).toLocaleString() : 'Recently'}</span>
                </div>
                <p className="text-[13px] text-gray-500 leading-[18px]">{log.details || 'No details available'}</p>
                {target && (
                  <span className="inline-flex items-center gap-1.5 mt-2.5 px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-600 text-xs font-semibold">
                    <ArrowUpCircle className="w-3.5 h-3.5" /> Escalated to {target}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const chip = (label: string, selected: boolean, onClick: () => void) => (
    <button key={label} type="button" onClick={onClick}
      className={`border rounded-full px-3.5 py-2 text-[13px] font-semibold ${selected ? 'text-white border-indigo-600' : 'text-gray-900 border-gray-200'}`}
      style={selected ? { backgroundColor: PRIMARY } : undefined}>
      {label}
    </button>
  );
  const fieldLabel = 'block text-xs font-bold uppercase tracking-wide text-gray-500 mt-3.5 mb-1.5';

  return (
    <div className="p-6 bg-gray-50 h-full overflow-y-auto">
      <div className="max-w-3xl space-y-4">
        {header('Rule Engine', 'Automated Triggers', Zap, (
          <button onClick={openCreate} aria-label="Add trigger" className="w-9 h-9 rounded-full text-white flex items-center justify-center" style={{ backgroundColor: PRIMARY }}>
            <Plus className="w-5 h-5" />
          </button>
        ))}

        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-8 w-8 animate-spin text-indigo-600" /></div>
        ) : triggers.length === 0 ? (
          <div className="text-center">
            <p className="text-sm text-gray-500 mt-10">No triggers configured. Add triggers to automate actions.</p>
            <button onClick={openCreate} className="inline-flex items-center gap-2 mt-4 px-5 py-3 rounded-xl text-white text-sm font-bold" style={{ backgroundColor: PRIMARY }}>
              <Plus className="w-[18px] h-[18px]" /> Add Trigger
            </button>
          </div>
        ) : triggers.map((t) => (
          <div key={t.id} onClick={() => setView('logs')}
            className="bg-white border border-gray-200 rounded-xl p-4 flex items-center gap-3 cursor-pointer hover:border-gray-300">
            <Zap className="w-6 h-6 flex-shrink-0" style={{ color: t.is_active ? PRIMARY : '#9CA3AF' }} />
            <div className="flex-1 min-w-0">
              <div className="text-base font-semibold text-gray-900">{t.name}</div>
              <div className="text-xs text-gray-500 mt-0.5">{(t as any).description || 'No description'}</div>
              {t.threshold_value != null && (
                <div className="text-[11px] italic text-gray-500 mt-1">
                  Threshold: {t.threshold_value} • Escalates to: {t.escalation_target || 'None'}
                </div>
              )}
            </div>
            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
              <button role="switch" aria-checked={t.is_active} aria-label={t.is_active ? 'Disable trigger' : 'Enable trigger'}
                onClick={() => handleToggle(t)}
                className="relative w-11 h-6 rounded-full transition-colors"
                style={{ backgroundColor: t.is_active ? `${PRIMARY}80` : '#E5E7EB' }}>
                <span className="absolute top-0.5 w-5 h-5 rounded-full transition-all"
                  style={{ left: t.is_active ? 22 : 2, backgroundColor: t.is_active ? PRIMARY : '#6B7280' }} />
              </button>
              <button onClick={() => openEdit(t)} aria-label={`Edit ${t.name}`} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100">
                <Pencil className="w-5 h-5" />
              </button>
              <button onClick={() => handleDelete(t)} aria-label={`Delete ${t.name}`} className="p-1.5 rounded-lg text-red-500 hover:bg-red-50">
                <Trash2 className="w-5 h-5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-md max-h-[85vh] overflow-y-auto">
            <h3 className="text-lg font-extrabold text-gray-900 mb-4">{editingId != null ? 'Edit Trigger' : 'New Trigger'}</h3>

            <label className={fieldLabel} style={{ marginTop: 0 }}>Name</label>
            <input type="text" placeholder="e.g. Repeated blacklist entry" value={name} onChange={(e) => setName(e.target.value)}
              className="w-full border border-gray-200 rounded-[10px] p-3 text-[15px] text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500" />

            <label className={fieldLabel}>Condition Type</label>
            <div className="flex flex-wrap gap-2">
              {CONDITION_TYPES.map((c) => chip(c.label, conditionType === c.value, () => setConditionType(c.value)))}
            </div>

            <label className={fieldLabel}>Threshold Value</label>
            <input type="number" placeholder="e.g. 5 (minutes) or 3 (occurrences)" value={thresholdValue} onChange={(e) => setThresholdValue(e.target.value)}
              className="w-full border border-gray-200 rounded-[10px] p-3 text-[15px] text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500" />

            <label className={fieldLabel}>Escalation Target</label>
            <div className="flex flex-wrap gap-2">
              {ESCALATION_TARGETS.map((tgt) => chip(tgt, escalationTarget === tgt, () => setEscalationTarget(tgt)))}
            </div>

            <div className="flex items-center justify-end gap-3 mt-6">
              <button onClick={closeModal} className="px-3.5 py-3 text-sm font-semibold text-gray-500">Cancel</button>
              <button onClick={handleSave} disabled={saving}
                className="px-5 py-3 rounded-[10px] text-white text-sm font-bold min-w-[130px] disabled:opacity-60" style={{ backgroundColor: PRIMARY }}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : editingId != null ? 'Save Changes' : 'Create Trigger'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Triggers;
