import React, { useState } from 'react';
import { AlertCircle, Users, Briefcase, PersonStanding, Lock, Loader2, CheckCircle2, Camera, Video, Trash2 } from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { useAuth } from '../../hooks/useAuth';
import { incidentApi, broadcastApi, ApiBroadcastTarget } from '../../services/api';

const fileToDataUri = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

// Who actually gets notified at each level - same as the phone: Level 1
// Gideon, Level 2 Admin, Level 3 QRF and Admin.
const TARGETS_BY_LEVEL: Record<number, ApiBroadcastTarget[]> = {
  1: [{ role_name: 'gideon' }],
  2: [{ role_name: 'admin' }],
  3: [{ role_name: 'quick_response' }, { role_name: 'admin' }],
};
const ROLE_LABELS: Record<string, string> = { gideon: 'Gideon', admin: 'Admin', quick_response: 'QRF' };

// Web counterpart of the phone's TagIncidentScreen.tsx - report/tag an
// incident while watching the feeds. Submits through the same
// incidentApi.reportIncident the rest of the web app already uses
// (IncidentManagement.tsx), tagged report_type: 'surveillance' so it
// shows up in SurveillanceLog.tsx's filtered view.
const incidentTypes = [
  { type: 'Suspicious Behavior', icon: Users, color: 'text-red-600', bg: 'bg-red-50' },
  { type: 'Unattended Object', icon: Briefcase, color: 'text-amber-600', bg: 'bg-gray-50' },
  { type: 'Disturbance', icon: PersonStanding, color: 'text-amber-600', bg: 'bg-gray-50' },
  { type: 'Unauthorized Entry', icon: Lock, color: 'text-purple-600', bg: 'bg-gray-50' },
];

const escalationLevels = [
  { id: 1, title: 'Level 1 - Info Only', subtitle: 'Send to Gideon for monitoring', severity: 'minor' as const },
  { id: 2, title: 'Level 2 - Alert Admin', subtitle: 'Requires attention and response', severity: 'moderate' as const },
  { id: 3, title: 'Level 3 - Alert QRF & Admin', subtitle: 'Immediate response required', severity: 'critical' as const },
];

const TagIncident: React.FC = () => {
  const [selectedType, setSelectedType] = useState('Suspicious Behavior');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [escalationLevel, setEscalationLevel] = useState(3);
  const { user } = useAuth();
  const [officerName, setOfficerName] = useState(
    (user && `${user.firstName || ''} ${user.lastName || ''}`.trim()) || ''
  );
  const [officerContact, setOfficerContact] = useState('');
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!description.trim()) {
      setError('Please enter a description');
      return;
    }
    if (!location.trim()) {
      setError('Please enter the location of the incident');
      return;
    }
    if (!officerName.trim()) {
      setError('Please enter the reporting officer name');
      return;
    }

    const level = escalationLevels.find(l => l.id === escalationLevel) || escalationLevels[2];
    const targets = TARGETS_BY_LEVEL[escalationLevel] || [];
    setSubmitting(true);
    try {
      const mediaUrls: string[] = [];
      for (const file of mediaFiles) {
        const up: any = await incidentApi.uploadIncidentMedia({ media: await fileToDataUri(file) });
        const u = up?.data?.url ?? up?.url;
        if (u) mediaUrls.push(u);
      }
      await incidentApi.reportIncident({
        title: selectedType,
        report_type: 'surveillance',
        type: selectedType,
        description,
        severity: level.severity,
        incident_location: { address: location, region: 'External Observation' },
        media_urls: mediaUrls.join(','),
        notes: `Reporting Officer: ${officerName.trim()}${officerContact.trim() ? ` | Contact: ${officerContact.trim()}` : ''}`,
      });

      // The report is saved; the alert is sent after it, and a failed alert is
      // said out loud instead of hiding behind "reported successfully".
      let alertFailed = false;
      if (targets.length > 0) {
        try {
          await broadcastApi.createBroadcast({
            title: `Surveillance: ${selectedType}`,
            type: level.severity === 'critical' ? 'emergency' : 'text',
            message: `A surveillance report (${selectedType}, ${level.severity} severity) was logged at ${location}: ${description}`,
            targets,
          });
        } catch {
          alertFailed = true;
        }
      }
      setSuccess(alertFailed
        ? `Report saved ✓ - your report is saved, but the alert to ${targets.map(t => ROLE_LABELS[t.role_name || ''] || t.role_name).join(', ')} could not be sent. Check Incident History to confirm.`
        : `Report saved ✓ - ${level.subtitle}`);
      setLocation('');
      setDescription('');
      setOfficerContact('');
      setMediaFiles([]);
      setEscalationLevel(3);
    } catch (err: any) {
      setError(err.message || 'Failed to submit this report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-6 max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Report Incident</h1>
        <p className="text-sm text-gray-600 mt-1">Create field report</p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm space-y-6">
        <Input
          label="Incident Location *"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="e.g. Near Gate 1, Parking Lot B..."
          className="bg-white border-gray-300 text-gray-900"
        />

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Incident Type *</label>
          <div className="grid grid-cols-2 gap-3">
            {incidentTypes.map(({ type, icon: Icon, color, bg }) => (
              <button
                type="button"
                key={type}
                onClick={() => setSelectedType(type)}
                className={`flex flex-col items-center py-4 rounded-lg border-2 transition-colors ${bg} ${
                  selectedType === type ? 'border-blue-500' : 'border-gray-200'
                }`}
              >
                <Icon className={`w-6 h-6 mb-2 ${color}`} />
                <span className={`text-sm font-medium ${color}`}>{type}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Observation Details *</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what you observed through external monitors or field view..."
            rows={4}
            className="w-full px-3 py-3 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Attach Evidence</label>
          <div className="flex gap-3">
            <label className="flex-1 flex items-center justify-center gap-2 py-3 bg-white border border-gray-300 rounded-xl cursor-pointer text-sm font-semibold text-gray-800 hover:bg-gray-50">
              <Camera className="w-5 h-5 text-blue-600" /> Photo
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setMediaFiles(p => [...p, f]); e.target.value = ''; }} />
            </label>
            <label className="flex-1 flex items-center justify-center gap-2 py-3 bg-white border border-gray-300 rounded-xl cursor-pointer text-sm font-semibold text-gray-800 hover:bg-gray-50">
              <Video className="w-5 h-5 text-blue-600" /> Video
              <input type="file" accept="video/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setMediaFiles(p => [...p, f]); e.target.value = ''; }} />
            </label>
          </div>
          {mediaFiles.length > 0 && (
            <div className="mt-2 flex items-center gap-2 text-xs text-gray-500">
              {mediaFiles.length} file{mediaFiles.length > 1 ? 's' : ''} attached
              <button type="button" onClick={() => setMediaFiles([])} aria-label="Remove files"><Trash2 className="w-4 h-4 text-red-600" /></button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Reporting Officer *"
            value={officerName}
            onChange={(e) => setOfficerName(e.target.value)}
            placeholder="Officer name"
            className="bg-white border-gray-300 text-gray-900"
          />
          <Input
            type="tel"
            inputMode="tel"
            label="Contact (optional)"
            value={officerContact}
            onChange={(e) => setOfficerContact(e.target.value)}
            placeholder="Contact number"
            className="bg-white border-gray-300 text-gray-900"
          />
        </div>

        <div data-tour="surv.escalation">
          <label className="block text-sm font-medium text-gray-700 mb-2">Escalation Level</label>
          <div className="space-y-2">
            {escalationLevels.map(level => (
              <button
                type="button"
                key={level.id}
                onClick={() => setEscalationLevel(level.id)}
                className={`w-full flex items-center gap-3 p-4 rounded-lg border-2 text-left transition-colors ${
                  escalationLevel === level.id ? 'border-red-500 bg-red-50' : 'border-gray-200 bg-gray-50'
                }`}
              >
                <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                  escalationLevel === level.id ? 'border-red-500' : 'border-gray-300'
                }`}>
                  {escalationLevel === level.id && <span className="w-2.5 h-2.5 rounded-full bg-red-500" />}
                </span>
                <div>
                  <div className="text-sm font-semibold text-gray-900">{level.title}</div>
                  <div className="text-xs text-gray-500">{level.subtitle}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
            <AlertCircle className="w-4 h-4" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg p-3">
            <CheckCircle2 className="w-4 h-4" />
            <span>{success}</span>
          </div>
        )}

        <Button type="submit" disabled={submitting} data-tour="incident.report_button" className="w-full bg-red-600 hover:bg-red-700 text-white">
          {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <AlertCircle className="w-4 h-4 mr-2" />}
          Submit Report
        </Button>
      </form>
    </div>
  );
};

export default TagIncident;
