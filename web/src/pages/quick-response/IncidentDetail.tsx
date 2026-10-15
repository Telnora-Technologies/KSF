import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Loader2,
  Clock,
  User as UserIcon,
  Code,
  CarFront,
  MapPin,
  CheckCircle2,
  CheckCircle,
  X,
  Camera,
  Video,
  Save,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { incidentApi, ApiIncident } from '../../services/api';

interface IncidentDetailProps {
  incidentId: number;
  onBack: () => void;
}

type ResolutionType = 'Resolved' | 'Transferred' | 'False Alarm' | '';

const formatDateTime = (dateString?: string) => {
  if (!dateString) return 'N/A';
  try {
    return new Date(dateString).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return dateString;
  }
};

const getSeverityClasses = (severity?: string): string => {
  switch (severity?.toLowerCase()) {
    case 'critical': return 'bg-red-600';
    case 'moderate': return 'bg-orange-500';
    case 'minor': return 'bg-green-600';
    default: return 'bg-gray-500';
  }
};

const getQRFStatusClasses = (status?: string): string => {
  switch (status) {
    case 'Pending': return 'bg-gray-500';
    case 'Accepted': return 'bg-blue-600';
    case 'EnRoute': return 'bg-orange-500';
    case 'OnScene': return 'bg-red-600';
    case 'Completed': return 'bg-green-600';
    default: return 'bg-gray-500';
  }
};

const fileToBase64 = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

const IncidentDetail: React.FC<IncidentDetailProps> = ({ incidentId, onBack }) => {
  const [incident, setIncident] = useState<ApiIncident | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [resolutionType, setResolutionType] = useState<ResolutionType>('');
  const [actionTaken, setActionTaken] = useState('');
  const [outcome, setOutcome] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  const fetchIncident = async () => {
    setLoading(true);
    setError(null);
    try {
      const [assignedRes, closedRes] = await Promise.all([
        incidentApi.getQRFAssignedIncidents(),
        incidentApi.getClosedTodayIncidents(),
      ]);
      const assigned = assignedRes.success ? assignedRes.data : [];
      const found = assigned.find(i => i.id === incidentId)
        ?? (closedRes.success ? closedRes.data : []).find(c => c.incident.id === incidentId)?.incident;
      if (found) {
        setIncident(found);
      } else {
        setError('Incident not found, or not assigned to you.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load incident.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIncident();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incidentId]);

  const runAction = async (key: string, fn: () => Promise<any>, successMsg?: string) => {
    setActionLoading(key);
    try {
      await fn();
      await fetchIncident();
      if (successMsg) alert(successMsg);
    } catch (err: any) {
      alert(err.message || 'Action failed.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleAccept = () => runAction('accept', () => incidentApi.acceptIncident(incidentId), 'Incident accepted');

  const handleRelease = () => {
    if (!window.confirm('Send this incident back to the queue so someone else can pick it up?')) return;
    runAction('release', async () => {
      await incidentApi.releaseIncident(incidentId);
      onBack();
    });
  };

  const handleEnRoute = () => runAction('enroute', () => incidentApi.markEnRoute(incidentId), 'Marked as En Route');
  const handleOnScene = () => runAction('onscene', () => incidentApi.markOnScene(incidentId), 'Marked as On Scene');

  const handleAddNote = () => {
    if (!noteText.trim()) {
      alert('Please enter a note');
      return;
    }
    runAction('note', async () => {
      await incidentApi.addIncidentNote(incidentId, noteText);
      setNoteText('');
    }, 'Note added');
  };

  const handleClose = () => {
    if (!resolutionType) {
      alert('Please select a resolution type');
      return;
    }
    runAction('close', async () => {
      await incidentApi.closeIncidentReport(incidentId, {
        resolution_type: resolutionType,
        notes: closeNotes,
        action_taken: actionTaken,
        outcome,
      });
      setShowCloseModal(false);
      onBack();
    });
  };

  const handleAttachMedia = async (e: React.ChangeEvent<HTMLInputElement>, mediaType: 'image' | 'video') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const base64 = await fileToBase64(file);
      await runAction('media', () => incidentApi.attachIncidentMedia(incidentId, base64, mediaType), 'Evidence attached');
    } catch {
      alert('Failed to read file.');
    }
  };

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
        <span className="ml-2 text-gray-500">Loading incident...</span>
      </div>
    );
  }

  if (error || !incident) {
    return (
      <div className="p-6">
        <button onClick={onBack} className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error || 'Incident not found.'}</div>
      </div>
    );
  }

  const canAccept = incident.qrf_status === 'Pending' || !incident.qrf_status;
  const canEnRoute = incident.qrf_status === 'Accepted';
  const canOnScene = incident.qrf_status === 'EnRoute';
  const canClose = incident.qrf_status === 'OnScene' || incident.qrf_status === 'Accepted' || incident.qrf_status === 'EnRoute';
  const canRelease = canClose;
  const isClosed = incident.status === 'Closed';

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      <button onClick={onBack} className="flex items-center gap-2 text-gray-600 hover:text-gray-900">
        <ArrowLeft className="w-4 h-4" /> Back
      </button>
      <h1 className="text-lg font-bold text-gray-900">Incident Details</h1>

      <div className={`rounded-lg p-4 text-center text-white font-bold uppercase tracking-wide ${getSeverityClasses(incident.severity)}`}>
        {incident.severity} Severity
      </div>

      <div className="flex items-center gap-6">
        <div>
          <div className="text-xs text-gray-500 mb-1">Status</div>
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-gray-200 text-gray-800">{incident.status}</span>
        </div>
        <div>
          <div className="text-xs text-gray-500 mb-1">QRF Status</div>
          <span className={`px-3 py-1 rounded-full text-xs font-semibold text-white ${getQRFStatusClasses(incident.qrf_status)}`}>
            {incident.qrf_status || 'Pending'}
          </span>
        </div>
      </div>

      <div>
        <h2 className="text-xl font-bold text-gray-900">{incident.type}</h2>
        <p className="text-gray-600 mt-1">{incident.description}</p>
      </div>

      <div className="bg-gray-50 rounded-lg p-4 space-y-2">
        <h3 className="text-sm font-semibold text-gray-900 mb-2">Details</h3>
        <div className="flex items-center gap-2 text-sm text-gray-700"><Code className="w-4 h-4 text-gray-400" /> Code: {incident.incident_code}</div>
        <div className="flex items-center gap-2 text-sm text-gray-700"><Clock className="w-4 h-4 text-gray-400" /> Created: {formatDateTime(incident.created_at)}</div>
        <div className="flex items-center gap-2 text-sm text-gray-700"><UserIcon className="w-4 h-4 text-gray-400" /> Created By: {incident.creator?.firstname} {incident.creator?.lastname}</div>
        {incident.time_accepted && <div className="flex items-center gap-2 text-sm text-gray-700"><CheckCircle2 className="w-4 h-4 text-gray-400" /> Accepted: {formatDateTime(incident.time_accepted)}</div>}
        {incident.time_en_route && <div className="flex items-center gap-2 text-sm text-gray-700"><CarFront className="w-4 h-4 text-gray-400" /> En Route: {formatDateTime(incident.time_en_route)}</div>}
        {incident.time_on_scene && <div className="flex items-center gap-2 text-sm text-gray-700"><MapPin className="w-4 h-4 text-gray-400" /> On Scene: {formatDateTime(incident.time_on_scene)}</div>}
        {incident.time_resolved && <div className="flex items-center gap-2 text-sm text-gray-700"><CheckCircle className="w-4 h-4 text-gray-400" /> Resolved: {formatDateTime(incident.time_resolved)}</div>}
      </div>

      {incident.incident_location && (
        <div>
          <h3 className="text-sm font-semibold text-gray-900 mb-2">Location</h3>
          {incident.incident_location.latitude && incident.incident_location.longitude ? (
            <iframe
              title="Incident location"
              className="w-full h-40 rounded-xl border border-gray-200 mb-2"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${incident.incident_location.longitude - 0.005}%2C${incident.incident_location.latitude - 0.005}%2C${incident.incident_location.longitude + 0.005}%2C${incident.incident_location.latitude + 0.005}&layer=mapnik&marker=${incident.incident_location.latitude}%2C${incident.incident_location.longitude}`}
            />
          ) : null}
          <p className="text-sm text-gray-600">{incident.incident_location.address}</p>
          {incident.incident_location.region && (
            <p className="text-xs text-gray-400">{incident.incident_location.region}</p>
          )}
        </div>
      )}

      {incident.notes && (
        <div>
          <h3 className="text-sm font-semibold text-gray-900 mb-2">Notes</h3>
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{incident.notes}</p>
        </div>
      )}

      {incident.resolution_type && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 space-y-1">
          <h3 className="text-sm font-semibold text-gray-900">Resolution</h3>
          <div className="text-sm text-gray-700">Type: {incident.resolution_type}</div>
          {incident.action_taken && <div className="text-sm text-gray-700">Action Taken: {incident.action_taken}</div>}
          {incident.outcome && <div className="text-sm text-gray-700">Outcome: {incident.outcome}</div>}
        </div>
      )}

      {incident.media_urls && (
        <div>
          <h3 className="text-sm font-semibold text-gray-900 mb-2">Evidence</h3>
          <p className="text-sm text-gray-600">{incident.media_urls.split(',').length} file(s) attached</p>
        </div>
      )}

      {!isClosed && (
        <>
          {canClose && (
            <div>
              <h3 className="text-sm font-semibold text-gray-900 mb-2">Attach Evidence</h3>
              <div className="flex gap-3">
                <label className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer text-sm font-medium">
                  {actionLoading === 'media' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                  Photo
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleAttachMedia(e, 'image')} disabled={actionLoading === 'media'} />
                </label>
                <label className="flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg cursor-pointer text-sm font-medium">
                  {actionLoading === 'media' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Video className="w-4 h-4" />}
                  Video
                  <input type="file" accept="video/*" className="hidden" onChange={(e) => handleAttachMedia(e, 'video')} disabled={actionLoading === 'media'} />
                </label>
              </div>
            </div>
          )}

          <div data-tour="qrf.workflow">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Workflow Actions</h3>
            <div className="flex flex-wrap gap-3">
              {canAccept && (
                <Button className="bg-blue-600 hover:bg-blue-700 text-white" onClick={handleAccept} disabled={actionLoading === 'accept'}>
                  {actionLoading === 'accept' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null} Accept
                </Button>
              )}
              {canEnRoute && (
                <Button className="bg-orange-500 hover:bg-orange-600 text-white" onClick={handleEnRoute} disabled={actionLoading === 'enroute'}>
                  {actionLoading === 'enroute' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null} En Route
                </Button>
              )}
              {canOnScene && (
                <Button className="bg-red-600 hover:bg-red-700 text-white" onClick={handleOnScene} disabled={actionLoading === 'onscene'}>
                  {actionLoading === 'onscene' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null} On Scene
                </Button>
              )}
              {canClose && (
                <Button className="bg-green-600 hover:bg-green-700 text-white" onClick={() => setShowCloseModal(true)}>
                  Close
                </Button>
              )}
              {canRelease && (
                <Button variant="outline" className="text-gray-700 border-gray-300" onClick={handleRelease} disabled={actionLoading === 'release'}>
                  {actionLoading === 'release' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null} Release
                </Button>
              )}
            </div>
          </div>

          {canClose && (
            <div>
              <h3 className="text-sm font-semibold text-gray-900 mb-2">Add Note</h3>
              <textarea
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Enter note..."
                className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm outline-none"
              />
              <Button className="mt-2 bg-gray-900 hover:bg-gray-800 text-white" onClick={handleAddNote} disabled={actionLoading === 'note'}>
                {actionLoading === 'note' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null} Add Note
              </Button>
            </div>
          )}
        </>
      )}

      {isClosed && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 flex items-center gap-3">
          <CheckCircle className="w-6 h-6 text-green-600" />
          <span className="text-green-800 font-medium">This incident has been closed</span>
        </div>
      )}

      {showCloseModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-lg mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Close Incident</h3>
              <Button variant="ghost" size="sm" onClick={() => setShowCloseModal(false)}>
                <X className="w-4 h-4" />
              </Button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Resolution Type *</label>
                <div className="flex gap-2">
                  {(['Resolved', 'Transferred', 'False Alarm'] as ResolutionType[]).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setResolutionType(type)}
                      className={`flex-1 px-3 py-2 rounded-md border text-sm font-medium ${resolutionType === type ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Action Taken</label>
                <input
                  type="text"
                  value={actionTaken}
                  onChange={(e) => setActionTaken(e.target.value)}
                  placeholder="Describe actions taken..."
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Outcome</label>
                <input
                  type="text"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  placeholder="Describe outcome..."
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                <textarea
                  rows={3}
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  placeholder="Additional notes..."
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm outline-none"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end space-x-3">
              <Button type="button" variant="outline" onClick={() => setShowCloseModal(false)} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
              <Button type="button" className="bg-green-600 hover:bg-green-700 text-white" onClick={handleClose} disabled={actionLoading === 'close'}>
                {actionLoading === 'close' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Close Incident
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default IncidentDetail;
