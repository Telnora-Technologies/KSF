import React, { useEffect, useState } from 'react';
import {
  AlertCircle, Eye, Briefcase, PersonStanding, Lock, Users, HeartPulse,
  Loader2, CheckCircle2, Shield, BarChart3, Star, Camera, Paperclip, Trash2, Send,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { incidentApi, broadcastApi } from '../../services/api';

// Web counterpart of the phone's IncidentTaggingScreen.tsx - report an
// access-control incident with a priority level and escalation targets.
// The report is saved once (incidentApi.reportIncident, report_type:
// 'access_control'), then each selected target gets its own scoped
// broadcast via role_name, exactly like the phone screen - one alert
// failing does not block or hide the others.
const incidentTypes = [
  { title: 'Suspicious Behavior', icon: Eye },
  { title: 'Unattended Object', icon: Briefcase },
  { title: 'Disturbance', icon: PersonStanding },
  { title: 'Unauthorized Entry', icon: Lock },
  { title: 'Crowd Issue', icon: Users },
  { title: 'Medical', icon: HeartPulse },
];

const priorityLevels: Array<{ level: 'L1' | 'L2' | 'L3'; title: string; subtitle: string; severity: 'minor' | 'moderate' | 'critical' }> = [
  { level: 'L1', title: 'Info Only', subtitle: 'Log for review', severity: 'minor' },
  { level: 'L2', title: 'Alert M&E', subtitle: 'Monitor & Evaluate', severity: 'moderate' },
  { level: 'L3', title: 'Alert QRF & Admin', subtitle: 'Immediate response', severity: 'critical' },
];

const escalationTargets: Array<{ key: 'qrf' | 'admin' | 'me' | 'gideon'; label: string; subtitle: string; icon: React.ReactNode; roleName: string }> = [
  { key: 'qrf', label: 'QRF Unit', subtitle: 'Quick Response', icon: <Users className="w-5 h-5 text-blue-600" />, roleName: 'quick_response' },
  { key: 'admin', label: 'Admin Control', subtitle: 'Command Center', icon: <Shield className="w-5 h-5 text-green-600" />, roleName: 'admin' },
  { key: 'me', label: 'M&E Team', subtitle: 'Monitor & Evaluate', icon: <BarChart3 className="w-5 h-5 text-amber-600" />, roleName: 'monitoring_evaluation' },
  { key: 'gideon', label: 'Gideon', subtitle: 'Direct supervisor', icon: <Star className="w-5 h-5 text-purple-600" />, roleName: 'gideon' },
];

const DRAFT_KEY = 'incident_tagging_draft';

const fileToDataUri = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

const IncidentTagging: React.FC = () => {
  const [selectedType, setSelectedType] = useState('Suspicious Behavior');
  const [selectedPriority, setSelectedPriority] = useState<'L1' | 'L2' | 'L3'>('L2');
  const [location, setLocation] = useState('');
  const [region, setRegion] = useState('');
  const [notes, setNotes] = useState('');
  const [targets, setTargets] = useState({ qrf: true, admin: false, me: true, gideon: false });
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Same as the phone: offer back an unsaved draft on open, and let the
  // officer save one (kept in this browser).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw);
      if (window.confirm('You have an unsaved incident draft. Restore it?')) {
        if (draft.selectedType) setSelectedType(draft.selectedType);
        if (draft.selectedPriority) setSelectedPriority(draft.selectedPriority);
        if (draft.notes) setNotes(draft.notes);
        if (draft.targets) setTargets(draft.targets);
      } else {
        localStorage.removeItem(DRAFT_KEY);
      }
    } catch { /* ignore a corrupt draft */ }
  }, []);

  const handleSaveDraft = () => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ selectedType, selectedPriority, notes, targets, savedAt: new Date().toISOString() }));
      alert('Your incident report has been saved in this browser. It will be offered back to you next time you open this screen.');
    } catch {
      alert('Could not save the draft. Please try again.');
    }
  };

  const toggleTarget = (key: keyof typeof targets) => {
    setTargets((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!notes.trim() || !location.trim()) {
      setError(!notes.trim() ? 'Please provide incident details.' : 'Location is required.');
      return;
    }

    const level = priorityLevels.find((l) => l.level === selectedPriority) || priorityLevels[1];
    setSubmitting(true);
    try {
      let mediaUrl = '';
      if (photo) {
        const up: any = await incidentApi.uploadIncidentMedia({ media: await fileToDataUri(photo) });
        mediaUrl = up?.data?.url ?? up?.url ?? '';
      }
      await incidentApi.reportIncident({
        title: selectedType,
        report_type: 'access_control',
        type: selectedType.toLowerCase().replace(/\s+/g, '_'),
        description: notes.trim(),
        incident_location: { address: location.trim(), region: region.trim() || 'Access Control Zone' },
        severity: level.severity,
        media_urls: mediaUrl,
      });

      const locationInfo = `Location: ${location.trim()} (${region.trim() || 'Access Control Zone'})`;
      const zone = region.trim() || 'Access Control Zone';
      // Per-target wording matches the phone's alert for each team.
      const messageFor = (key: string) => {
        switch (key) {
          case 'admin': return `Admin notification - ${selectedType} at ${zone}: ${notes.trim()}`;
          case 'me': return `M&E Team - Monitor: ${selectedType} at ${zone}: ${notes.trim()}`;
          case 'gideon': return `Supervisor notification - ${selectedType} at ${zone}: ${notes.trim()}`;
          default: return `PRIORITY ${level.level}: ${selectedType} incident reported. ${locationInfo}. ${notes.trim()}`;
        }
      };
      const titleFor = (key: string) => {
        switch (key) {
          case 'admin': return `Admin Alert: ${selectedType}`;
          case 'me': return `M&E Alert: ${selectedType}`;
          case 'gideon': return `Gideon Alert: ${selectedType}`;
          default: return `${level.level} Alert: ${selectedType}`;
        }
      };
      const sent: string[] = [];
      const failed: string[] = [];
      for (const t of escalationTargets) {
        if (!targets[t.key]) continue;
        try {
          await broadcastApi.createBroadcast({
            title: titleFor(t.key),
            type: 'text',
            message: messageFor(t.key),
            targets: [{ role_name: t.roleName }],
          });
          sent.push(t.label);
        } catch {
          failed.push(t.label);
        }
      }

      setSuccess(
        sent.length > 0
          ? `Report saved ✓ - your report is saved. Alerts sent: ${sent.join(', ')}.${failed.length ? ` Failed to alert: ${failed.join(', ')}.` : ''}`
          : 'Report saved ✓ - your report is saved.'
      );
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* stale draft is harmless */ }
      setPhoto(null);
      setNotes('');
      setLocation('');
      setRegion('');
    } catch (err: any) {
      setError(err.message || 'Failed to submit this report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-6 max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Incident Tagging</h1>
        <p className="text-sm text-gray-600 mt-1">Report an access-control incident and escalate it to the right teams</p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
              className="bg-white border-gray-300 text-gray-900" label="Incident Location *" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Main Gate, Lobby..." />
          <Input
              className="bg-white border-gray-300 text-gray-900" label="Region / Zone" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="e.g. Access Control Zone" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Incident Type</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {incidentTypes.map(({ title, icon: Icon }) => (
              <button
                type="button"
                key={title}
                onClick={() => setSelectedType(title)}
                className={`flex flex-col items-center py-4 rounded-lg border-2 transition-colors ${
                  selectedType === title ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-gray-50'
                }`}
              >
                <Icon className={`w-6 h-6 mb-2 ${selectedType === title ? 'text-blue-600' : 'text-gray-500'}`} />
                <span className={`text-sm font-medium ${selectedType === title ? 'text-blue-700' : 'text-gray-600'}`}>{title}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Attach Media</label>
          <div className="flex items-center gap-3 flex-wrap">
            <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer text-sm font-semibold">
              <Camera className="w-5 h-5" />
              {photo ? 'Retake Photo' : 'Capture Snapshot'}
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => setPhoto(e.target.files?.[0] || null)} />
            </label>
            {photo && (
              <span className="inline-flex items-center gap-2 text-sm text-gray-700">
                <Paperclip className="w-5 h-5 text-blue-600" /> {photo.name}
                <button type="button" onClick={() => setPhoto(null)} aria-label="Remove photo"><Trash2 className="w-5 h-5 text-red-600" /></button>
              </span>
            )}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Custom Notes *</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Describe the incident details, location specifics, people involved, etc."
            rows={4}
            maxLength={500}
            className="w-full px-3 py-3 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <div className="text-xs text-gray-400 text-right mt-1">{notes.length}/500</div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Priority Level</label>
          <div className="space-y-2">
            {priorityLevels.map((level) => (
              <button
                type="button"
                key={level.level}
                onClick={() => setSelectedPriority(level.level)}
                className={`w-full flex items-center gap-3 p-4 rounded-lg border-2 text-left transition-colors ${
                  selectedPriority === level.level ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-gray-50'
                }`}
              >
                <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                  selectedPriority === level.level ? 'border-blue-500' : 'border-gray-300'
                }`}>
                  {selectedPriority === level.level && <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />}
                </span>
                <div>
                  <div className="text-sm font-semibold text-gray-900">{level.level} - {level.title}</div>
                  <div className="text-xs text-gray-500">{level.subtitle}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Escalation Targets</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {escalationTargets.map((t) => (
              <button
                type="button"
                key={t.key}
                onClick={() => toggleTarget(t.key)}
                className={`flex items-center gap-3 p-3 rounded-lg border-2 text-left transition-colors ${
                  targets[t.key] ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-gray-50'
                }`}
              >
                <span className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                  targets[t.key] ? 'border-blue-500 bg-blue-500' : 'border-gray-300'
                }`}>
                  {targets[t.key] && <CheckCircle2 className="w-4 h-4 text-white" />}
                </span>
                {t.icon}
                <div>
                  <div className="text-sm font-semibold text-gray-900">{t.label}</div>
                  <div className="text-xs text-gray-500">{t.subtitle}</div>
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

        <Button type="submit" disabled={submitting} className="w-full bg-gray-900 hover:bg-gray-800 text-white">
          {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Send className="w-4 h-4 mr-2" />}
          Submit Incident Report
        </Button>
        <Button type="button" variant="outline" disabled={submitting} onClick={handleSaveDraft} className="w-full border-gray-300 text-gray-700">
          Save as Draft
        </Button>
      </form>
    </div>
  );
};

export default IncidentTagging;
