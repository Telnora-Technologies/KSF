import React, { useState } from 'react';
import { AlertTriangle, Paperclip, Send } from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { useAuth } from '../../hooks/useAuth';
import { crowdControlApi, incidentApi, broadcastApi, ApiBroadcastTarget } from '../../services/api';

const INCIDENT_TYPES = ['Stampede Risk', 'Aggression', 'Blocking Access', 'Congestion', 'Other'];
const SEVERITIES = ['minor', 'moderate', 'critical'] as const;

const fileToDataUri = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

// Mirrors frontend/src/features/crowd_control/screens/ReportIncidentScreen.tsx,
// which Quick Response also reaches. The atomic report+notify endpoint is
// Crowd Control's own (role-gated server-side), so QRF files the report first
// and sends the alert as a broadcast afterwards, exactly as the phone does.
const ReportIncident: React.FC<{ asQrf?: boolean }> = ({ asQrf = false }) => {
  const { user } = useAuth();
  const [type, setType] = useState('Stampede Risk');
  const [severity, setSeverity] = useState<typeof SEVERITIES[number]>('moderate');
  const [location, setLocation] = useState('');
  const [region, setRegion] = useState('');
  const [description, setDescription] = useState('');
  const [officerName, setOfficerName] = useState(
    (user && `${user.firstName || ''} ${user.lastName || ''}`.trim()) || ''
  );
  const [officerContact, setOfficerContact] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [notifyQRF, setNotifyQRF] = useState(false);
  const [notifyGideon, setNotifyGideon] = useState(false);
  const [notifyAdmin, setNotifyAdmin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const validate = (): string | null => {
    if (!description.trim()) return 'Provide description';
    if (!location.trim()) return 'Provide location';
    if (!officerName.trim()) return 'Provide reporting officer name';
    return null;
  };

  const submit = async (asEmergency: boolean) => {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setSuccess(null);
    try {
      setSubmitting(true);
      let mediaUrls: string[] = [];
      if (mediaFile) {
        const dataUri = await fileToDataUri(mediaFile);
        const uploadRes = await crowdControlApi.uploadMedia(dataUri);
        if (uploadRes.success) mediaUrls = [uploadRes.data.url];
      }

      const finalSeverity = asEmergency ? 'critical' : severity;
      if (asQrf) {
        await incidentApi.reportIncident({
          title: type,
          report_type: 'crowd_control',
          type,
          description: description.trim(),
          severity: finalSeverity,
          incident_location: { address: location.trim(), region: region.trim() || 'Field' },
          media_urls: mediaUrls.join(','),
          notes: `Reporting Officer: ${officerName.trim()}${officerContact.trim() ? ` | Contact: ${officerContact.trim()}` : ''}`,
        });
        const targets: ApiBroadcastTarget[] = [];
        if (notifyQRF) targets.push({ role_name: 'quick_response' });
        if (notifyGideon) targets.push({ role_name: 'gideon' });
        if (notifyAdmin) targets.push({ role_name: 'admin' });
        let alertFailed = false;
        if (targets.length > 0) {
          try {
            await broadcastApi.createBroadcast({
              title: `Crowd Control: ${type}`,
              type: asEmergency ? 'emergency' : 'text',
              message: `A crowd control report (${type}, ${finalSeverity} severity) was filed at ${location.trim()}: ${description.trim()}`,
              targets,
            });
          } catch {
            alertFailed = true;
          }
        }
        setSuccess(alertFailed
          ? 'Report saved ✓ - your report is saved, but the alert could not be sent. Check Incident History and resend it from there.'
          : 'Report saved ✓ - your report is saved and the alert was sent.');
      } else {
        const res = await crowdControlApi.reportIncident({
          type,
          description: description.trim(),
          severity: finalSeverity,
          location: location.trim(),
          region: region.trim() || 'Field',
          media_urls: mediaUrls,
          reporting_officer: officerName.trim(),
          officer_contact: officerContact.trim() || undefined,
          notify_qrf: notifyQRF,
          notify_gideon: notifyGideon,
          notify_admin: notifyAdmin,
          emergency: asEmergency,
        });

        if (res.metadata?.alert_not_sent) {
          setSuccess(`Report saved ✓ - your report is saved, but the alert was not sent: ${res.metadata.alert_not_sent}`);
        } else {
          setSuccess('Report saved ✓ - your report is saved and the alert was sent.');
        }
      }

      setType('Stampede Risk');
      setSeverity('moderate');
      setLocation('');
      setRegion('');
      setDescription('');
      setOfficerContact('');
      setMediaFile(null);
      setNotifyQRF(false);
      setNotifyGideon(false);
      setNotifyAdmin(false);
    } catch (err: any) {
      console.error('Error submitting report:', err);
      setError(err?.data?.message || 'Failed to transmit report');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Incident Report</h1>
        <p className="text-sm text-gray-500 mt-1">Crowd Intelligence</p>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm space-y-6">
        {/* Category */}
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-2">Incident Category</label>
          <div className="flex flex-wrap gap-2">
            {INCIDENT_TYPES.map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`px-4 py-2 rounded-full text-xs font-bold uppercase border transition-colors ${
                  type === t ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-300'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Severity */}
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-2">Severity Level</label>
          <div className="flex gap-2">
            {SEVERITIES.map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setSeverity(s)}
                className={`flex-1 py-2 rounded-lg border text-xs font-bold uppercase transition-colors ${
                  severity === s
                    ? s === 'critical' ? 'bg-red-600 text-white border-red-600'
                      : s === 'moderate' ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-green-600 text-white border-green-600'
                    : 'bg-white text-gray-600 border-gray-300'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <Input
              className="bg-white border-gray-300 text-gray-900" label="Force Location / Sector" placeholder="e.g. Near North Gate" value={location} onChange={(e) => setLocation(e.target.value)} />
        <Input
              className="bg-white border-gray-300 text-gray-900" label="Region / Zone" placeholder="e.g. Main Arena" value={region} onChange={(e) => setRegion(e.target.value)} />

        <div>
          <label className="text-sm font-medium text-gray-700 block mb-2">Incident Narrative</label>
          <textarea
            className="input w-full bg-white border-gray-300 text-gray-900"
            rows={4}
            placeholder="Describe the crowd dynamics..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div>
          <label className="text-sm font-medium text-gray-700 block mb-2">Attach Evidence</label>
          <label className="flex items-center gap-2 px-4 py-3 border border-dashed border-gray-300 rounded-lg cursor-pointer text-sm text-gray-600 hover:bg-gray-50 w-fit">
            <Paperclip className="w-4 h-4" />
            {mediaFile ? mediaFile.name : 'Choose photo or video'}
            <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => setMediaFile(e.target.files?.[0] || null)} />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
              className="bg-white border-gray-300 text-gray-900" label="Reporting Officer Name" placeholder="Officer name" value={officerName} onChange={(e) => setOfficerName(e.target.value)} />
          <Input
              className="bg-white border-gray-300 text-gray-900" type="tel" inputMode="tel" label="Contact Number (Optional)" placeholder="Phone number" value={officerContact} onChange={(e) => setOfficerContact(e.target.value)} />
        </div>

        <div>
          <label className="text-sm font-medium text-gray-700 block mb-2">Notify Teams</label>
          <div className="flex flex-wrap gap-3">
            {[
              { label: 'QRF', value: notifyQRF, set: setNotifyQRF },
              { label: 'Gideon', value: notifyGideon, set: setNotifyGideon },
              { label: 'Admin', value: notifyAdmin, set: setNotifyAdmin },
            ].map(opt => (
              <label key={opt.label} className="flex items-center gap-2 px-3 py-2 border border-gray-300 rounded-lg cursor-pointer text-sm">
                <input type="checkbox" checked={opt.value} onChange={() => opt.set(!opt.value)} />
                {opt.label}
              </label>
            ))}
          </div>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {success && <p className="text-sm text-green-600">{success}</p>}

        <div className="flex flex-col sm:flex-row gap-3">
          <Button
            type="button"
            isLoading={submitting}
            className="flex-1 bg-gray-900 hover:bg-gray-800 text-white"
            onClick={() => submit(false)}
          >
            <Send className="w-4 h-4 mr-2" /> Transmit Report
          </Button>
          <Button
            type="button"
            isLoading={submitting}
            className="flex-1 bg-red-600 hover:bg-red-700 text-white"
            onClick={() => submit(true)}
          >
            <AlertTriangle className="w-4 h-4 mr-2" /> SOS: Crowd Emergency
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ReportIncident;
