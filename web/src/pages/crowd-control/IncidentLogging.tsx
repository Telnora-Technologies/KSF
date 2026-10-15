import React, { useState, useEffect, useMemo } from 'react';
import {
  CheckCircle,
  Loader2,
  Paperclip,
  Plus,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { incidentApi, crowdControlApi, ApiIncident } from '../../services/api';

const INCIDENT_TYPES = [
  'Stampede Risk',
  'Aggression',
  'Blocking Access',
  'Congestion',
  'Medical Emergency',
  'Suspicious Activity',
  'Other',
];

const fileToDataUri = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

const IncidentLogging: React.FC = () => {
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Quick report form state
  const [type, setType] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Per-incident action state
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [resolveDrafts, setResolveDrafts] = useState<Record<number, string>>({});
  const [openNoteFor, setOpenNoteFor] = useState<number | null>(null);
  const [openResolveFor, setOpenResolveFor] = useState<number | null>(null);
  const [actionLoading, setActionLoading] = useState<Record<string, boolean>>({});

  const fetchIncidents = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await incidentApi.getIncidents();
      if (res.success) {
        setIncidents((res.data || []).filter(i => i.report_type === 'crowd_control'));
      } else {
        setError('Failed to load incidents');
      }
    } catch (err) {
      console.error('Error loading incidents:', err);
      setError('Failed to load incidents');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIncidents();
  }, []);

  const activeIncidents = useMemo(() => incidents.filter(i => i.status !== 'Closed'), [incidents]);
  const pendingIncidents = useMemo(() => activeIncidents.filter(i => i.status === 'Open'), [activeIncidents]);
  const resolvedToday = useMemo(() => {
    const today = new Date().toDateString();
    return incidents.filter(i => i.status === 'Closed' && new Date(i.updated_at || i.created_at).toDateString() === today);
  }, [incidents]);
  const recentResolved = useMemo(
    () => incidents
      .filter(i => i.status === 'Closed')
      .sort((a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime())
      .slice(0, 5),
    [incidents]
  );

  const severityMap: Record<string, 'minor' | 'moderate' | 'critical'> = {
    Low: 'minor',
    Medium: 'moderate',
    High: 'critical',
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!type) return setFormError('Please select an incident type');
    if (!description.trim()) return setFormError('Please provide a description');
    if (!location.trim()) return setFormError('Please enter where the incident occurred');

    try {
      setSubmitting(true);
      let mediaUrl = '';
      if (mediaFile) {
        const dataUri = await fileToDataUri(mediaFile);
        const uploadRes = await crowdControlApi.uploadMedia(dataUri);
        if (uploadRes.success) mediaUrl = uploadRes.data.url;
      }

      await incidentApi.reportIncident({
        type,
        report_type: 'crowd_control',
        description: description.trim(),
        severity: severityMap[priority],
        incident_location: {
          address: location.trim(),
          region: location.trim(),
        },
        media_urls: mediaUrl,
      });

      setType('');
      setDescription('');
      setLocation('');
      setPriority('Medium');
      setMediaFile(null);
      await fetchIncidents();
    } catch (err: any) {
      console.error('Error reporting incident:', err);
      setFormError(err?.data?.message || 'Failed to log incident');
    } finally {
      setSubmitting(false);
    }
  };

  const setLoadingFlag = (key: string, value: boolean) =>
    setActionLoading(prev => ({ ...prev, [key]: value }));

  const handleAddNote = async (incidentId: number) => {
    const note = (noteDrafts[incidentId] || '').trim();
    if (!note) return;
    try {
      setLoadingFlag(`note-${incidentId}`, true);
      await crowdControlApi.addNote(incidentId, note);
      setNoteDrafts(prev => ({ ...prev, [incidentId]: '' }));
      setOpenNoteFor(null);
      await fetchIncidents();
    } catch (err) {
      console.error('Error adding note:', err);
    } finally {
      setLoadingFlag(`note-${incidentId}`, false);
    }
  };

  const handleEscalateSeverity = async (incident: ApiIncident) => {
    if (incident.severity === 'critical') return;
    const newSeverity = incident.severity === 'minor' ? 'moderate' : 'critical';
    try {
      setLoadingFlag(`escalate-${incident.id}`, true);
      await crowdControlApi.escalateSeverity(incident.id, newSeverity);
      await fetchIncidents();
    } catch (err) {
      console.error('Error escalating severity:', err);
    } finally {
      setLoadingFlag(`escalate-${incident.id}`, false);
    }
  };

  const handleEscalateToQRF = async (incidentId: number) => {
    try {
      setLoadingFlag(`qrf-${incidentId}`, true);
      await incidentApi.escalateIncidentToQRF(incidentId);
      await fetchIncidents();
    } catch (err) {
      console.error('Error escalating to QRF:', err);
    } finally {
      setLoadingFlag(`qrf-${incidentId}`, false);
    }
  };

  const handleResolve = async (incidentId: number) => {
    const note = (resolveDrafts[incidentId] || '').trim();
    if (!note) return;
    try {
      setLoadingFlag(`resolve-${incidentId}`, true);
      await incidentApi.updateIncidentStatus(incidentId, { status: 'Closed' });
      await crowdControlApi.addNote(incidentId, `[RESOLUTION] ${note}`);
      setResolveDrafts(prev => ({ ...prev, [incidentId]: '' }));
      setOpenResolveFor(null);
      await fetchIncidents();
    } catch (err) {
      console.error('Error resolving incident:', err);
    } finally {
      setLoadingFlag(`resolve-${incidentId}`, false);
    }
  };

  const severityColor = (severity: string) =>
    severity === 'critical' ? 'border-red-500 text-red-600' :
    severity === 'moderate' ? 'border-amber-500 text-amber-600' :
    'border-blue-500 text-blue-600';

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Incident Logging</h1>
        <p className="text-sm text-gray-500 mt-1">File, track, and resolve crowd control incidents</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="text-2xl font-bold text-gray-900">{activeIncidents.length}</div>
          <div className="text-sm text-gray-600 mt-1">Active Incidents</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="text-2xl font-bold text-gray-900">{pendingIncidents.length}</div>
          <div className="text-sm text-gray-600 mt-1">Pending</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="text-2xl font-bold text-gray-900">{resolvedToday.length}</div>
          <div className="text-sm text-gray-600 mt-1">Resolved Today</div>
        </div>
      </div>

      {/* Quick Report Form */}
      <div data-tour="cc.quick_report" className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Quick Incident Report</h3>
        <form onSubmit={handleSubmitReport} className="space-y-4">
          <div>
            <label className="text-sm font-medium text-gray-700 block mb-2">Incident Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm"
            >
              <option value="">Select incident type...</option>
              {INCIDENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <Input
              className="bg-white border-gray-300 text-gray-900"
            label="Incident Location"
            placeholder="e.g. Main Gate, Wuse Market, Stadium Road"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
          <div>
            <label className="text-sm font-medium text-gray-700 block mb-2">Description</label>
            <textarea
              className="input w-full bg-white border-gray-300 text-gray-900"
              rows={3}
              placeholder="Describe the incident..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div>
            <label className="text-sm font-medium text-gray-700 block mb-2">Attach Evidence</label>
            <label className="flex items-center gap-2 px-4 py-3 border border-dashed border-gray-300 rounded-lg cursor-pointer text-sm text-gray-600 hover:bg-gray-50 w-fit">
              <Paperclip className="w-4 h-4" />
              {mediaFile ? mediaFile.name : 'Choose photo or video'}
              <input
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>
          <div>
            <label className="text-sm font-medium text-gray-700 block mb-2">Priority Level</label>
            <div className="flex gap-2">
              {(['Low', 'Medium', 'High'] as const).map(p => (
                <button
                  type="button"
                  key={p}
                  onClick={() => setPriority(p)}
                  className={`flex-1 py-2 rounded-full border text-sm font-medium transition-colors ${
                    priority === p
                      ? p === 'High' ? 'bg-red-600 text-white border-red-600'
                        : p === 'Medium' ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-green-600 text-white border-green-600'
                      : 'bg-white text-gray-600 border-gray-300'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          {formError && <p className="text-sm text-red-600">{formError}</p>}
          <Button type="submit" isLoading={submitting} className="bg-gray-900 hover:bg-gray-800 text-white">
            <Plus className="w-4 h-4 mr-2" /> Log Incident
          </Button>
        </form>
      </div>

      {/* Active Incidents */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900">Active Incidents</h3>
          <Button variant="ghost" size="sm" onClick={fetchIncidents}>
            <RefreshCw className="w-4 h-4" />
          </Button>
        </div>

        {loading ? (
          <div className="flex justify-center items-center h-32"><Loader2 className="h-6 w-6 animate-spin text-gray-500" /></div>
        ) : error ? (
          <p className="text-center text-red-600 py-6">{error}</p>
        ) : activeIncidents.length === 0 ? (
          <p className="text-center text-gray-500 py-6">No active incidents</p>
        ) : (
          <div className="space-y-4">
            {activeIncidents.map(inc => (
              <div key={inc.id} className={`border-l-4 rounded-lg p-4 bg-gray-50 ${severityColor(inc.severity)}`}>
                <div className="flex items-center justify-between mb-2">
                  <span className={`text-xs font-bold uppercase ${severityColor(inc.severity).split(' ')[1]}`}>
                    {inc.severity === 'critical' ? 'HIGH' : inc.severity === 'moderate' ? 'MEDIUM' : 'LOW'}
                  </span>
                  <span className="text-xs text-gray-500">#{inc.incident_code || inc.id}</span>
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-200 text-gray-700">{inc.status}</span>
                </div>
                <h4 className="text-base font-semibold text-gray-900">{inc.type || 'Incident'}</h4>
                <p className="text-sm text-gray-600 mt-1">
                  Reported: {new Date(inc.created_at).toLocaleTimeString()} • {inc.incident_location?.address || 'Unknown location'}
                </p>
                <p className="text-sm text-gray-700 mt-2">{inc.description}</p>

                {openNoteFor === inc.id && (
                  <div className="mt-3 pt-3 border-t border-gray-200">
                    <textarea
                      className="input w-full bg-white border-gray-300 text-gray-900"
                      rows={2}
                      placeholder="Enter follow-up note..."
                      value={noteDrafts[inc.id] || ''}
                      onChange={(e) => setNoteDrafts(prev => ({ ...prev, [inc.id]: e.target.value }))}
                    />
                    <div className="flex justify-end gap-2 mt-2">
                      <Button size="sm" variant="ghost" onClick={() => setOpenNoteFor(null)}>Cancel</Button>
                      <Button size="sm" isLoading={actionLoading[`note-${inc.id}`]} onClick={() => handleAddNote(inc.id)}>Add Note</Button>
                    </div>
                  </div>
                )}

                {openResolveFor === inc.id && (
                  <div className="mt-3 pt-3 border-t border-gray-200">
                    <textarea
                      className="input w-full bg-white border-gray-300 text-gray-900"
                      rows={2}
                      placeholder="Resolution note (required)..."
                      value={resolveDrafts[inc.id] || ''}
                      onChange={(e) => setResolveDrafts(prev => ({ ...prev, [inc.id]: e.target.value }))}
                    />
                    <div className="flex justify-end gap-2 mt-2">
                      <Button size="sm" variant="ghost" onClick={() => setOpenResolveFor(null)}>Cancel</Button>
                      <Button
                        size="sm"
                        className="bg-green-600 hover:bg-green-700 text-white"
                        isLoading={actionLoading[`resolve-${inc.id}`]}
                        disabled={!resolveDrafts[inc.id]?.trim()}
                        onClick={() => handleResolve(inc.id)}
                      >
                        Close Incident
                      </Button>
                    </div>
                  </div>
                )}

                {openNoteFor !== inc.id && openResolveFor !== inc.id && (
                  <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-gray-200">
                    <Button size="sm" variant="outline" className="text-blue-700 border-blue-200 bg-blue-50 hover:bg-blue-100" onClick={() => setOpenNoteFor(inc.id)}>
                      Add Note
                    </Button>
                    {inc.severity !== 'critical' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-amber-700 border-amber-200 bg-amber-50 hover:bg-amber-100"
                        isLoading={actionLoading[`escalate-${inc.id}`]}
                        onClick={() => handleEscalateSeverity(inc)}
                      >
                        <TrendingUp className="w-3.5 h-3.5 mr-1" /> Escalate
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-red-700 border-red-200 bg-red-50 hover:bg-red-100"
                      isLoading={actionLoading[`qrf-${inc.id}`]}
                      onClick={() => handleEscalateToQRF(inc.id)}
                    >
                      <ShieldAlert className="w-3.5 h-3.5 mr-1" /> To QRF
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-green-700 border-green-200 bg-green-50 hover:bg-green-100"
                      onClick={() => setOpenResolveFor(inc.id)}
                    >
                      <CheckCircle className="w-3.5 h-3.5 mr-1" /> Resolve
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Resolved Log */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Recent Incident Logs</h3>
        {recentResolved.length === 0 ? (
          <p className="text-center text-gray-500 py-6">No resolved incidents today</p>
        ) : (
          <div className="divide-y divide-gray-200">
            {recentResolved.map(inc => (
              <div key={inc.id} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <div className="w-1 h-8 bg-green-500 rounded"></div>
                  <div>
                    <div className="text-sm font-medium text-gray-900">{inc.description || inc.type || 'Incident'}</div>
                    <div className="text-xs text-gray-500">
                      Resolved • {new Date(inc.updated_at || inc.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-medium px-2 py-1 rounded-full bg-green-100 text-green-700">Resolved</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default IncidentLogging;
