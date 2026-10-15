import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Plus,
  Clock,
  CheckCircle,
  Loader2,
  Save,
  X,
  Send,
  ArrowUpCircle,
  MessageSquarePlus,
  ClipboardList,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  incidentApi,
  ApiIncident,
} from '../../services/api';

const formatDate = (dateString: string) => {
  try {
    return new Date(dateString).toLocaleString();
  } catch {
    return dateString;
  }
};

const getSeverityClasses = (severity: string): string => {
  switch (severity.toLowerCase()) {
    case 'critical': return 'text-red-700 bg-red-100 border-red-200';
    case 'moderate': return 'text-orange-700 bg-orange-100 border-orange-200';
    case 'minor': return 'text-green-700 bg-green-100 border-green-200';
    default: return 'text-gray-700 bg-gray-100 border-gray-200';
  }
};

const REASSIGN_ROLES: { value: 'qrf' | 'access_control' | 'crowd_control' | 'surveillance' | 'traffic'; label: string }[] = [
  { value: 'qrf', label: 'QRF' },
  { value: 'access_control', label: 'Access Control' },
  { value: 'crowd_control', label: 'Crowd Control' },
  { value: 'surveillance', label: 'Surveillance' },
  { value: 'traffic', label: 'Traffic Unit' },
];

// Incident detail view scoped to Gideon. Gideon commands one operation and -
// per the live-audited owner rule - can no longer close incidents, so unlike
// admin/IncidentManagement's IncidentDetailModal this view offers status
// updates, notes, reassignment and escalation only; there is intentionally
// no "Close Report" action here.
const GideonIncidentDetail: React.FC<{ incident: ApiIncident; onClose: () => void; onUpdate: () => void }> = ({ incident, onClose, onUpdate }) => {
  const [status, setStatus] = useState<string>(incident.status);
  const [actionTaken, setActionTaken] = useState<string>(incident.action_taken || '');
  const [outcome, setOutcome] = useState<string>(incident.outcome || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [note, setNote] = useState('');
  const [addingNote, setAddingNote] = useState(false);

  const [reassignRole, setReassignRole] = useState<typeof REASSIGN_ROLES[number]['value'] | ''>('');
  const [reassigning, setReassigning] = useState(false);
  const [escalating, setEscalating] = useState<'admin' | 'qrf' | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      if (status !== incident.status) {
        await incidentApi.updateIncidentStatus(incident.id, { status: status as any });
      }
      await incidentApi.updateIncidentDetails(incident.id, { status, action_taken: actionTaken, outcome });
      onUpdate();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to update incident.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddNote = async () => {
    if (!note.trim()) return;
    setAddingNote(true);
    setError(null);
    try {
      await incidentApi.addIncidentNote(incident.id, note.trim());
      setNote('');
      onUpdate();
    } catch (err: any) {
      setError(err.message || 'Failed to add note.');
    } finally {
      setAddingNote(false);
    }
  };

  const handleReassign = async () => {
    if (!reassignRole) return;
    setReassigning(true);
    setError(null);
    try {
      await incidentApi.reassignIncident(incident.id, reassignRole);
      setReassignRole('');
      onUpdate();
    } catch (err: any) {
      setError(err.message || 'Failed to reassign incident.');
    } finally {
      setReassigning(false);
    }
  };

  const handleEscalate = async (to: 'admin' | 'qrf') => {
    setEscalating(to);
    setError(null);
    try {
      if (to === 'admin') await incidentApi.escalateIncidentToAdmin(incident.id);
      else await incidentApi.escalateIncidentToQRF(incident.id);
      onUpdate();
    } catch (err: any) {
      setError(err.message || 'Failed to escalate incident.');
    } finally {
      setEscalating(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${getSeverityClasses(incident.severity)}`}><AlertTriangle className="w-5 h-5" /></div>
            <div>
              <h3 className="text-lg font-bold text-gray-900">{incident.type}</h3>
              <p className="text-xs text-gray-500 font-mono">{incident.incident_code}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-6 space-y-6">
          {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{error}</div>}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
              <div className="text-xs text-gray-500 mb-1 flex items-center"><Clock className="w-3 h-3 mr-1" /> Reported</div>
              <div className="text-sm font-medium text-gray-900">{formatDate(incident.created_at)}</div>
            </div>
            <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
              <div className="text-xs text-gray-500 mb-1">Location</div>
              <div className="text-sm font-medium text-gray-900">{incident.incident_location?.address}, {incident.incident_location?.region}</div>
            </div>
            <div className="col-span-1 md:col-span-2 p-3 bg-gray-50 rounded-lg border border-gray-100">
              <div className="text-xs text-gray-500 mb-1">Description</div>
              <div className="text-sm text-gray-800">{incident.description}</div>
            </div>
          </div>

          <div className="pt-4 border-t border-gray-100 space-y-3">
            <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Send To / Escalate</h4>
            <div className="flex flex-wrap items-center gap-2">
              <select value={reassignRole} onChange={(e) => setReassignRole(e.target.value as any)} className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white">
                <option value="">Send to team…</option>
                {REASSIGN_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              <Button type="button" size="sm" variant="outline" disabled={!reassignRole || reassigning} onClick={handleReassign} className="text-gray-700 border-gray-300">
                {reassigning ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Send className="w-4 h-4 mr-1" />} Send
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={escalating !== null} onClick={() => handleEscalate('admin')} className="text-gray-700 border-gray-300">
                {escalating === 'admin' ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <ArrowUpCircle className="w-4 h-4 mr-1" />} Escalate to Admin
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={escalating !== null} onClick={() => handleEscalate('qrf')} className="text-gray-700 border-gray-300">
                {escalating === 'qrf' ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <ArrowUpCircle className="w-4 h-4 mr-1" />} Escalate to QRF
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Add Note</h4>
            <div className="flex items-start gap-2">
              <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note…" className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none" />
              <Button type="button" size="sm" disabled={!note.trim() || addingNote} onClick={handleAddNote} className="bg-gray-900 hover:bg-gray-800 text-white">
                {addingNote ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquarePlus className="w-4 h-4" />}
              </Button>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-4 pt-4 border-t border-gray-100">
            <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Status & Notes</h4>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full px-4 py-2 border border-gray-300 rounded-lg text-sm bg-white outline-none">
                <option value="Open">Open</option>
                <option value="In Progress">In Progress</option>
                <option value="Resolved">Resolved</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Action Taken</label>
              <textarea rows={2} value={actionTaken} onChange={(e) => setActionTaken(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Outcome</label>
              <textarea rows={2} value={outcome} onChange={(e) => setOutcome(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none" />
            </div>
            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={isSubmitting} className="bg-blue-600 hover:bg-blue-700 text-white">
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />} Save
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

const GideonIncidents: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [priority, setPriority] = useState<'All' | 'Critical' | 'Medium' | 'Low'>('All');
  const [selected, setSelected] = useState<ApiIncident | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newIncident, setNewIncident] = useState({ description: '', severity: 'moderate', type: '', address: '', region: '', media_urls: '' });

  const load = async () => {
    setError(null);
    try {
      const res = await incidentApi.getIncidents();
      setIncidents(res.success && Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load incidents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await incidentApi.reportIncident({
        description: newIncident.description,
        severity: newIncident.severity as 'critical' | 'moderate' | 'minor',
        type: newIncident.type,
        incident_location: { address: newIncident.address, region: newIncident.region },
        media_urls: newIncident.media_urls,
      });
      if (res.success) {
        setIsModalOpen(false);
        setNewIncident({ description: '', severity: 'moderate', type: '', address: '', region: '', media_urls: '' });
        load();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to report incident.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Mirrors frontend/src/features/gideon/screens/IncidentScreen.tsx (phone):
  // "Incident Oversight / Force Crisis Review".
  const filtered = incidents.filter((i) => priority === 'All' || i.severity.toLowerCase() === priority.toLowerCase());
  const open = filtered.filter((i) => i.status === 'Open');
  const closed = filtered.filter((i) => i.status === 'Closed');

  if (loading) {
    return <div className="p-6 flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>;
  }

  const statBox = (value: number, label: string, color: string) => (
    <div className="rounded-xl text-white p-5 text-center shadow-sm" style={{ backgroundColor: color }}>
      <div className="text-4xl font-extrabold">{value}</div>
      <div className="text-sm font-bold mt-1">{label}</div>
    </div>
  );

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <div className="flex items-center gap-4">
        <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center"><AlertTriangle className="w-6 h-6 text-indigo-600" /></span>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">Incident Oversight</h1>
          <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Force Crisis Review</p>
        </div>
        <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => setIsModalOpen(true)}>
          <Plus className="w-4 h-4 mr-2" /> Report Incident
        </Button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-4">{error}</div>}

      <div data-tour="gideon.priority_filters" className="flex gap-2.5 overflow-x-auto pb-1">
        {(['All', 'Critical', 'Medium', 'Low'] as const).map((p) => (
          <button key={p} onClick={() => setPriority(p)} aria-label={`Filter by ${p}`}
            className={`flex-shrink-0 px-4 py-2 rounded-full border text-[11px] font-extrabold ${priority === p ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-500 border-gray-200'}`}>
            {p.toUpperCase()}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-3">
        {statBox(open.length, 'Active', '#9B2C2C')}
        {statBox(closed.length, 'Resolved', '#0C7A52')}
        {statBox(filtered.length, 'Total', '#2563EB')}
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-extrabold text-gray-900">Real-time Feed</h2>
        {open.map((inc) => (
          <div key={inc.id} onClick={() => setSelected(inc)} role="button" className="bg-white rounded-2xl border border-gray-200 p-4 cursor-pointer hover:border-gray-300">
            <div className="flex items-start justify-between mb-3">
              <div className="flex-1 mr-3 min-w-0">
                <div className="text-base font-extrabold text-gray-900">{inc.type}</div>
                <div className="text-xs text-gray-500 mt-0.5">{inc.incident_location?.address || 'Unknown location'}</div>
              </div>
              <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full ${inc.severity === 'critical' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>{inc.severity}</span>
            </div>
            <p className="text-sm text-gray-500 leading-5 line-clamp-2">{inc.description}</p>
            <div className="mt-4 pt-3 border-t border-gray-200 text-[11px] font-semibold text-gray-500">
              By {inc.creator?.firstname || 'System'} • {new Date(inc.created_at).toLocaleTimeString()}
            </div>
          </div>
        ))}
        {open.length === 0 && <p className="text-center text-gray-500 p-5">No active incidents matching filters</p>}
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-extrabold text-gray-900">Recently Resolved</h2>
        {closed.slice(0, 3).map((inc) => (
          <div key={inc.id} onClick={() => setSelected(inc)} role="button" className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 p-3 cursor-pointer hover:border-gray-300">
            <CheckCircle className="w-5 h-5 text-green-500" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-gray-900">{inc.type}</div>
              <div className="text-[11px] text-gray-500 mt-0.5">Resolved by {inc.name_of_responder || 'Field Unit'}</div>
            </div>
            <span className="text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">CLOSED</span>
          </div>
        ))}
      </section>
      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-lg mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900 flex items-center"><ClipboardList className="w-5 h-5 mr-2" /> Report New Incident</h3>
              <Button variant="ghost" size="sm" onClick={() => setIsModalOpen(false)}><X className="w-4 h-4" /></Button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
              className="bg-white border-gray-300 text-gray-900" label="Type (e.g., Fire, Theft)" value={newIncident.type} onChange={(e) => setNewIncident({ ...newIncident, type: e.target.value })} required />
              <div className="grid grid-cols-2 gap-4">
                <Input
              className="bg-white border-gray-300 text-gray-900" label="Location Address" value={newIncident.address} onChange={(e) => setNewIncident({ ...newIncident, address: e.target.value })} required />
                <Input
              className="bg-white border-gray-300 text-gray-900" label="Region" value={newIncident.region} onChange={(e) => setNewIncident({ ...newIncident, region: e.target.value })} required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Severity</label>
                <select value={newIncident.severity} onChange={(e) => setNewIncident({ ...newIncident, severity: e.target.value })} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md outline-none">
                  <option value="minor">Minor</option>
                  <option value="moderate">Moderate</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                <textarea rows={3} value={newIncident.description} onChange={(e) => setNewIncident({ ...newIncident, description: e.target.value })} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md outline-none" required />
              </div>
              <div className="flex justify-end space-x-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} className="text-gray-700 border-gray-300">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Report Incident
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selected && (
        <GideonIncidentDetail incident={selected} onClose={() => setSelected(null)} onUpdate={load} />
      )}
    </div>
  );
};

export default GideonIncidents;
