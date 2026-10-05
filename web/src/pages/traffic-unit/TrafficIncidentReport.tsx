import React, { useState } from 'react';
import { Camera, Send, Loader2, Video, Mic, MapPin, X, Image as ImageIcon } from 'lucide-react';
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
    if (!description.trim()) {
      setError('Provide description');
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
          const u = (res as any).data?.url ?? res.url;
          if (res.success && u) mediaUrls.push(u);
        }
        setIsUploading(false);
      }

      const res = await incidentApi.reportIncident({
        title: incidentType,
        report_type: 'traffic',
        type: incidentType,
        description,
        severity,
        incident_location: { address: address.trim() || 'Location unavailable', region: region.trim() || 'Unknown Zone' },
        media_urls: mediaUrls.join(','),
      });

      if (res.success) {
        setSuccess(true);
        setIncidentType('Traffic');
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

  const pickBtn = (label: string, Icon: React.ElementType, color: string, accept: string, capture?: string) => (
    <label className="flex-1 flex flex-col items-center gap-2 bg-white rounded-2xl border border-gray-200 p-4 cursor-pointer hover:bg-gray-50">
      <Icon className="w-6 h-6" style={{ color }} />
      <span className="text-[11px] font-bold text-gray-500">{label}</span>
      <input type="file" accept={accept} capture={capture as any} multiple className="hidden" onChange={handleFileSelect} />
    </label>
  );

  const sectionTitle = 'text-lg font-bold text-gray-900 mb-3';
  const fieldLabel = 'block text-[11px] font-extrabold uppercase text-gray-500 mb-2';
  const inputCls = 'w-full px-3 py-3 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500';

  return (
    <div className="p-6 max-w-3xl space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
          <Camera className="w-5 h-5 text-blue-700" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Incident Capture</h1>
          <p className="text-sm text-gray-600">Evidence & Reporting</p>
        </div>
      </div>

      {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{error}</div>}
      {success && <div className="p-3 text-green-700 bg-green-100 border border-green-300 rounded-md text-sm">Report saved ✓ - your report is saved.</div>}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <h2 className={sectionTitle}>Incident Type</h2>
          <div className="flex flex-wrap gap-2.5">
            {INCIDENT_TYPES.map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setIncidentType(t)}
                className={`px-4 py-2 text-[11px] font-extrabold uppercase rounded-full border ${
                  incidentType === t ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-gray-300 text-gray-500'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h2 className={sectionTitle}>Evidence Capture</h2>
          <div className="flex gap-3">
            {pickBtn('Photo', Camera, '#3B82F6', 'image/*', 'environment')}
            {pickBtn('Video', Video, '#8B5CF6', 'video/*', 'environment')}
            {pickBtn('Audio', Mic, '#10B981', 'audio/*')}
          </div>
          {mediaFiles.length > 0 && (
            <>
              <p className="text-xs text-gray-500 mt-2">{mediaFiles.length} file{mediaFiles.length > 1 ? 's' : ''} attached</p>
              <div className="mt-2 space-y-2">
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
            </>
          )}
        </div>

        <div>
          <h2 className={sectionTitle}>Report Details</h2>

          <label className={fieldLabel}>Location</label>
          <div className="flex items-center gap-2 mb-2 bg-white rounded-xl border border-gray-200 p-3">
            <MapPin className="w-4 h-4 text-blue-600 flex-shrink-0" />
            <input className="flex-1 text-sm text-gray-900 outline-none bg-transparent" placeholder="Street / landmark" value={address} onChange={e => setAddress(e.target.value)} />
          </div>
          <input className={`${inputCls} mb-5`} placeholder="Region / sector (e.g. Traffic Sector)" value={region} onChange={e => setRegion(e.target.value)} />

          <label className={fieldLabel}>Severity Level</label>
          <div className="flex gap-2 mb-5">
            {SEVERITIES.map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setSeverity(s)}
                className={`flex-1 py-2.5 text-[10px] font-extrabold uppercase rounded-xl border ${
                  severity === s
                    ? s === 'critical' ? 'bg-red-600 border-red-600 text-white'
                      : s === 'moderate' ? 'bg-amber-500 border-amber-500 text-white'
                      : 'bg-green-600 border-green-600 text-white'
                    : 'bg-white border-gray-300 text-gray-500'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <label className={fieldLabel}>Detailed Description</label>
          <textarea
            rows={5}
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Describe the incident precisely..."
            className="w-full px-4 py-4 bg-white border border-gray-300 rounded-2xl text-[15px] text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full flex items-center justify-center gap-2.5 bg-gray-900 hover:bg-gray-800 disabled:opacity-60 text-white font-black text-[15px] tracking-wider rounded-2xl p-4"
        >
          {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
          {isUploading ? 'UPLOADING EVIDENCE...' : 'PROCEED TO COMMAND'}
        </button>
      </form>
    </div>
  );
};

export default TrafficIncidentReport;
