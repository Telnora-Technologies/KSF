import React, { useState } from 'react';
import { X, MapPin, Clock, Save, Loader2, AlertTriangle, Send, MessageSquarePlus, CheckCircle2, ArrowUpCircle } from 'lucide-react';
import Button from '../ui/Button';
import { ApiIncident, incidentApi } from '../../services/api';

interface IncidentDetailModalProps {
  incident: ApiIncident;
  onClose: () => void;
  onUpdate: () => void; // Callback to refresh parent list
}

const REASSIGN_ROLES: { value: 'qrf' | 'access_control' | 'crowd_control' | 'surveillance' | 'traffic'; label: string }[] = [
  { value: 'qrf', label: 'QRF' },
  { value: 'access_control', label: 'Access Control' },
  { value: 'crowd_control', label: 'Crowd Control' },
  { value: 'surveillance', label: 'Surveillance' },
  { value: 'traffic', label: 'Traffic Unit' },
];

// Mirrors the phone app's Admin incident-report detail: status, note,
// reassign-to-a-team-queue, escalate, and the real close-with-resolution
// flow. The previous version of this modal had a "Status" dropdown that the
// backend silently ignores and an "Assign To" user picker that was never
// real (its own comments admitted it was a stub) - both replaced here with
// the actual endpoints the backend supports (I-status, I-reassign, I-close,
// I-note).
const IncidentDetailModal: React.FC<IncidentDetailModalProps> = ({ incident, onClose, onUpdate }) => {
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

  const [showClose, setShowClose] = useState(false);
  const [resolutionType, setResolutionType] = useState<'Resolved' | 'Transferred' | 'False Alarm'>('Resolved');
  const [closeNotes, setCloseNotes] = useState('');
  const [closing, setClosing] = useState(false);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      // Status and the action-taken/outcome notes are two separate real
      // endpoints on the backend - saved together here since they're both
      // on this one form, but each hits its own actual route.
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

  const handleClose = async () => {
    setClosing(true);
    setError(null);
    try {
      await incidentApi.closeIncidentReport(incident.id, {
        resolution_type: resolutionType,
        notes: closeNotes,
        action_taken: actionTaken,
        outcome,
      });
      onUpdate();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to close incident.');
    } finally {
      setClosing(false);
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity.toLowerCase()) {
      case 'critical': return 'text-red-600 bg-red-50 border-red-200';
      case 'moderate': return 'text-orange-600 bg-orange-50 border-orange-200';
      case 'minor': return 'text-green-600 bg-green-50 border-green-200';
      default: return 'text-gray-600 bg-gray-50 border-gray-200';
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${getSeverityColor(incident.severity)}`}>
               <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
               <h3 className="text-lg font-bold text-gray-900">{incident.type}</h3>
               <p className="text-xs text-gray-500 font-mono">{incident.incident_code}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
           {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{error}</div>}

           {/* Info Grid */}
           <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                 <div className="text-xs text-gray-500 mb-1 flex items-center"><Clock className="w-3 h-3 mr-1"/> Reported Time</div>
                 <div className="text-sm font-medium text-gray-900">{new Date(incident.created_at).toLocaleString()}</div>
              </div>
              <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                 <div className="text-xs text-gray-500 mb-1 flex items-center"><MapPin className="w-3 h-3 mr-1"/> Location</div>
                 <div className="text-sm font-medium text-gray-900">{incident.incident_location?.address}, {incident.incident_location?.region}</div>
              </div>
              <div className="col-span-1 md:col-span-2 p-3 bg-gray-50 rounded-lg border border-gray-100">
                 <div className="text-xs text-gray-500 mb-1">Description</div>
                 <div className="text-sm text-gray-800">{incident.description}</div>
              </div>
           </div>

           {/* Reassign + Escalate */}
           <div className="pt-4 border-t border-gray-100 space-y-3">
              <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Send To / Escalate</h4>
              <div className="flex flex-wrap items-center gap-2">
                 <select
                    value={reassignRole}
                    onChange={(e) => setReassignRole(e.target.value as any)}
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                 >
                    <option value="">Send to team…</option>
                    {REASSIGN_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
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

           {/* Add Note */}
           <div className="space-y-2">
              <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Add Note</h4>
              <div className="flex items-start gap-2">
                 <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Add a note to this incident's record…"
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                 />
                 <Button type="button" size="sm" disabled={!note.trim() || addingNote} onClick={handleAddNote} className="bg-gray-900 hover:bg-gray-800 text-white">
                    {addingNote ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquarePlus className="w-4 h-4" />}
                 </Button>
              </div>
           </div>

           {/* Status / Action / Outcome */}
           <form onSubmit={handleSaveDetails} className="space-y-4 pt-4 border-t border-gray-100">
              <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Status & Notes</h4>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
                <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                >
                    <option value="Open">Open</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Closed">Closed</option>
                </select>
              </div>

              <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Action Taken</label>
                  <textarea
                      rows={2}
                      value={actionTaken}
                      onChange={(e) => setActionTaken(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                      placeholder="Describe actions taken..."
                  />
              </div>

              <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Outcome</label>
                  <textarea
                      rows={2}
                      value={outcome}
                      onChange={(e) => setOutcome(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                      placeholder="Final outcome..."
                  />
              </div>

              <div className="flex justify-end pt-2">
                 <Button type="submit" disabled={isSubmitting} className="bg-blue-600 hover:bg-blue-700 text-white">
                    {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2"/> : <Save className="w-4 h-4 mr-2" />}
                    Save
                 </Button>
              </div>
           </form>

           {/* Real close-with-resolution flow */}
           <div className="pt-4 border-t border-gray-100 space-y-3">
              <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Close Report</h4>
              {!showClose ? (
                <Button type="button" variant="outline" onClick={() => setShowClose(true)} className="text-gray-700 border-gray-300">
                  <CheckCircle2 className="w-4 h-4 mr-2" /> Close This Report
                </Button>
              ) : (
                <div className="space-y-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Resolution</label>
                    <select
                      value={resolutionType}
                      onChange={(e) => setResolutionType(e.target.value as any)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                    >
                      <option value="Resolved">Resolved</option>
                      <option value="Transferred">Transferred</option>
                      <option value="False Alarm">False Alarm</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                    placeholder="Closing notes…"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setShowClose(false)} className="text-gray-700 border-gray-300">Cancel</Button>
                    <Button type="button" disabled={closing} onClick={handleClose} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                      {closing ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <CheckCircle2 className="w-4 h-4 mr-2" />} Confirm Close
                    </Button>
                  </div>
                </div>
              )}
           </div>
        </div>
      </div>
    </div>
  );
};

export default IncidentDetailModal;
