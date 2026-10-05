import React, { useState } from 'react';
import { X, Save, Loader2, MapPin, AlertTriangle } from 'lucide-react';
import Button from '../ui/Button';
import { incidentApi } from '../../services/api';

interface ReportIncidentModalProps {
  onClose: () => void;
  prefilledType?: string;
}

const REPORT_TYPES: { value: '' | 'access_control' | 'surveillance' | 'crowd_control' | 'qrf' | 'traffic' | 'me' | 'gideon' | 'unit_head'; label: string }[] = [
  { value: '', label: 'Auto-detect from my role' },
  { value: 'access_control', label: 'Access Control' },
  { value: 'surveillance', label: 'Surveillance' },
  { value: 'crowd_control', label: 'Crowd Control' },
  { value: 'qrf', label: 'Quick Response Force' },
  { value: 'traffic', label: 'Traffic Unit' },
  { value: 'me', label: 'Monitoring & Evaluation' },
  { value: 'gideon', label: 'Gideon' },
  { value: 'unit_head', label: 'Unit Head' },
];

const ReportIncidentModal: React.FC<ReportIncidentModalProps> = ({ onClose, prefilledType = '' }) => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    report_type: '' as '' | 'access_control' | 'surveillance' | 'crowd_control' | 'qrf' | 'traffic' | 'me' | 'gideon' | 'unit_head',
    type: prefilledType,
    description: '',
    severity: 'moderate',
    address: '',
    region: 'Main Venue',
    media_urls: ''
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await incidentApi.reportIncident({
        title: formData.title || undefined,
        report_type: formData.report_type || undefined,
        type: formData.type,
        description: formData.description,
        severity: formData.severity as 'minor' | 'moderate' | 'critical',
        incident_location: {
          address: formData.address,
          region: formData.region
        },
        media_urls: formData.media_urls
      });
      alert('Report saved ✓\nYour report is saved.');
      onClose();
    } catch (error: any) {
      alert(`Failed to report: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50 shrink-0">
          <h3 className="text-lg font-bold text-gray-900 flex items-center">
            <AlertTriangle className="w-5 h-5 mr-2 text-red-600" />
            Report Incident
          </h3>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Report Title</label>
            <input
              type="text"
              value={formData.title}
              onChange={e => setFormData({...formData, title: e.target.value})}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Short summary title"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Report Category</label>
            <select
              value={formData.report_type}
              onChange={e => setFormData({...formData, report_type: e.target.value as typeof formData.report_type})}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {REPORT_TYPES.map(rt => (
                <option key={rt.value} value={rt.value}>{rt.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Incident Type</label>
            <input 
              type="text" 
              value={formData.type}
              onChange={e => setFormData({...formData, type: e.target.value})}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="e.g. Theft, Fire, Suspicious Person"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Severity</label>
            <select 
              value={formData.severity}
              onChange={e => setFormData({...formData, severity: e.target.value})}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="minor">Minor</option>
              <option value="moderate">Moderate</option>
              <option value="critical">Critical</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Location / Address</label>
            <div className="relative">
              <MapPin className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
              <input 
                type="text" 
                value={formData.address}
                onChange={e => setFormData({...formData, address: e.target.value})}
                className="w-full border border-gray-300 rounded-md pl-10 pr-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Specific location (e.g., Gate A)"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea 
              rows={3}
              value={formData.description}
              onChange={e => setFormData({...formData, description: e.target.value})}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Describe the situation..."
              required
            />
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={isSubmitting} className="bg-red-600 hover:bg-red-700 text-white w-full">
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
              Submit Report
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ReportIncidentModal;