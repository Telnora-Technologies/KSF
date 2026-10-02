import React, { useState } from 'react';
import {
  AlertTriangle,
  Save,
  Loader2,
  Upload,
  X,
  Image as ImageIcon
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { incidentApi } from '../../services/api';

const INCIDENT_TYPES = ['Traffic', 'Medical', 'Security', 'Accident', 'Fire'];
const SEVERITIES: Array<'minor' | 'moderate' | 'critical'> = ['minor', 'moderate', 'critical'];

// Matches the phone's TrafficIncidentScreen: a traffic-specific incident
// report form with media upload. Reuses the same incident-report API
// (incidentApi.reportIncident) that IncidentManagement.tsx already uses on
// web, plus the new uploadIncidentMedia wrapper so files actually make it to
// real storage instead of being pasted in as base64 text.
const TrafficIncidentReport: React.FC = () => {
  const [incidentType, setIncidentType] = useState('Traffic');
  const [severity, setSeverity] = useState<'minor' | 'moderate' | 'critical'>('moderate');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [region, setRegion] = useState('');
  const [mediaFiles, setMediaFiles] = useState<{ name: string; dataUrl: string }[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        setMediaFiles(prev => [...prev, { name: file.name, dataUrl: reader.result as string }]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const removeFile = (index: number) => {
    setMediaFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !address.trim() || !region.trim()) {
      setError('Description, address, and region are required.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    setSuccess(false);

    try {
      let mediaUrls: string[] = [];
      if (mediaFiles.length > 0) {
        setIsUploading(true);
        for (const file of mediaFiles) {
          const res = await incidentApi.uploadIncidentMedia({ media: file.dataUrl });
          if (res.success && res.url) mediaUrls.push(res.url);
        }
        setIsUploading(false);
      }

      const res = await incidentApi.reportIncident({
        title: incidentType,
        report_type: 'traffic',
        type: incidentType,
        description,
        severity,
        incident_location: { address, region },
        media_urls: mediaUrls.join(','),
      });

      if (res.success) {
        setSuccess(true);
        setDescription('');
        setAddress('');
        setRegion('');
        setMediaFiles([]);
      } else {
        throw new Error('Failed to report incident.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to submit incident report.');
    } finally {
      setIsSubmitting(false);
      setIsUploading(false);
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 bg-red-50 rounded-lg flex items-center justify-center">
          <AlertTriangle className="w-5 h-5 text-red-600" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Report Traffic Incident</h1>
          <p className="text-sm text-gray-600">Evidence & reporting for traffic control</p>
        </div>
      </div>

      {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{error}</div>}
      {success && <div className="p-3 text-green-700 bg-green-100 border border-green-300 rounded-md text-sm">Incident report filed successfully.</div>}

      <form onSubmit={handleSubmit} className="bg-white rounded-lg border border-gray-200 shadow-sm p-6 space-y-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Incident Type</label>
          <div className="flex flex-wrap gap-2">
            {INCIDENT_TYPES.map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setIncidentType(t)}
                className={`px-4 py-2 text-sm font-medium rounded-full border transition-colors ${
                  incidentType === t
                    ? 'bg-gray-900 border-gray-900 text-white'
                    : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input
              className="bg-white border-gray-300 text-gray-900" label="Location Address" value={address} onChange={e => setAddress(e.target.value)} placeholder="Street / landmark" required />
          <Input
              className="bg-white border-gray-300 text-gray-900" label="Region / Sector" value={region} onChange={e => setRegion(e.target.value)} placeholder="e.g. Traffic Sector" required />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Severity Level</label>
          <div className="grid grid-cols-3 gap-3">
            {SEVERITIES.map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setSeverity(s)}
                className={`py-2 px-3 text-sm font-semibold rounded-md border uppercase transition-colors ${
                  severity === s
                    ? s === 'critical' ? 'bg-red-600 border-red-600 text-white'
                      : s === 'moderate' ? 'bg-orange-500 border-orange-500 text-white'
                      : 'bg-green-600 border-green-600 text-white'
                    : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Detailed Description</label>
          <textarea
            rows={4}
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Describe the incident precisely..."
            className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm outline-none focus:ring-2 focus:ring-blue-500"
            required
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Evidence Capture</label>
          <label className="flex items-center justify-center space-x-2 border-2 border-dashed border-gray-300 rounded-lg py-6 cursor-pointer hover:border-gray-400 transition-colors">
            <Upload className="w-5 h-5 text-gray-400" />
            <span className="text-sm text-gray-500">Upload photo, video, or audio evidence</span>
            <input type="file" accept="image/*,video/*,audio/*" multiple className="hidden" onChange={handleFileSelect} />
          </label>
          {mediaFiles.length > 0 && (
            <div className="mt-3 space-y-2">
              {mediaFiles.map((f, i) => (
                <div key={i} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg text-sm">
                  <div className="flex items-center space-x-2 text-gray-700">
                    <ImageIcon className="w-4 h-4 text-gray-400" />
                    <span className="truncate max-w-xs">{f.name}</span>
                  </div>
                  <button type="button" onClick={() => removeFile(i)} className="text-gray-400 hover:text-red-600">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={isSubmitting} className="bg-gray-900 hover:bg-gray-800 text-white">
            {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
            {isUploading ? 'Uploading evidence...' : 'Submit Report'}
          </Button>
        </div>
      </form>
    </div>
  );
};

export default TrafficIncidentReport;
