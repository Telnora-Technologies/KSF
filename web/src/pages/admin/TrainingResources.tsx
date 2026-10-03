import React, { useState, useEffect } from 'react';
import {
  GraduationCap,
  Upload,
  FileText,
  Video,
  File,
  Download,
  Play,
  X,
  Loader2,
  Headphones,
  Save,
  Eye,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { adminApi, ApiTrainingMaterial } from '../../services/api';

// --- Media Player Modal Component ---
const MediaPlayerModal = ({ material, onClose }: { material: ApiTrainingMaterial; onClose: () => void }) => {
  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-lg p-6 w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold text-gray-900">{material.title}</h3>
          <Button variant="ghost" size="sm" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        {material.type === 'text' && (
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{material.message}</p>
        )}
        {material.type === 'video' && (
          <video controls autoPlay src={material.message} className="w-full rounded bg-black">
            Your browser does not support the video tag.
          </video>
        )}
        {material.type === 'audio' && (
          <audio controls autoPlay src={material.message} className="w-full">
            Your browser does not support the audio element.
          </audio>
        )}
      </div>
    </div>
  );
};

// Mirrors frontend/src/features/admin/screens/TrainingCenterScreen.tsx's
// Admin view exactly: two tabs, Upload and All Content - not a sidebar split
// by material type, and no stats dashboard (the phone screen has none).
const TrainingResources: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'upload' | 'view'>('upload');
  const [trainingMaterials, setTrainingMaterials] = useState<ApiTrainingMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [mediaToPlay, setMediaToPlay] = useState<ApiTrainingMaterial | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newResourceTitle, setNewResourceTitle] = useState('');
  const [newResourceType, setNewResourceType] = useState<'text' | 'document' | 'audio' | 'video'>('text');
  const [newResourceFile, setNewResourceFile] = useState<File | null>(null);
  const [newResourceMessage, setNewResourceMessage] = useState('');

  const fetchTrainingData = async () => {
    try {
      setLoading(true);
      const response = await adminApi.getAdminTrainingMaterials();
      if (response.success && Array.isArray(response.data)) {
        setTrainingMaterials(response.data);
      } else {
        console.error('Received unexpected data format:', response);
        setTrainingMaterials([]);
      }
    } catch (error) {
      console.error('Failed to fetch training materials', error);
      setTrainingMaterials([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTrainingData();
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setNewResourceFile(e.target.files[0]);
    }
  };

  const resetUploadForm = () => {
    setNewResourceTitle('');
    setNewResourceType('text');
    setNewResourceMessage('');
    setNewResourceFile(null);
    setUploadError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setUploadSuccess(null);

    // Same wording and rules as the phone: no content check for text material,
    // a successful upload says "Material uploaded" and stays on this tab.
    if (!newResourceTitle.trim()) {
      setUploadError('Title required');
      return;
    }

    if (newResourceType === 'text') {
      setIsSubmitting(true);
      try {
        await adminApi.createTrainingMaterial({ title: newResourceTitle, type: newResourceType, message: newResourceMessage });
        resetUploadForm();
        setUploadSuccess('Material uploaded');
        fetchTrainingData();
      } catch {
        setUploadError('Upload failed');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!newResourceFile) {
      setUploadError('File required');
      return;
    }

    setIsSubmitting(true);
    const reader = new FileReader();
    reader.readAsDataURL(newResourceFile);
    reader.onload = async () => {
      const message = reader.result as string;
      try {
        await adminApi.createTrainingMaterial({ title: newResourceTitle, type: newResourceType, message });
        resetUploadForm();
        setUploadSuccess('Material uploaded');
        fetchTrainingData();
      } catch {
        setUploadError('Upload failed');
      } finally {
        setIsSubmitting(false);
      }
    };
    reader.onerror = () => {
      setUploadError('Upload failed');
      setIsSubmitting(false);
    };
  };

  const handleDownload = (material: ApiTrainingMaterial) => {
    if (material.type === 'text') return;
    if (!material.message) {
      setNotice('Still Uploading - This file is still being processed. Please try again shortly.');
      return;
    }
    const link = document.createElement('a');
    link.href = material.message;
    let extension = 'txt';
    if (material.type === 'video') extension = 'mp4';
    else if (material.type === 'audio') extension = 'mp3';
    else if (material.type === 'document') extension = 'pdf';
    link.download = `${material.title.replace(/ /g, '_')}.${extension}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getResourceIcon = (type: string) => {
    switch (type) {
      case 'document': return <FileText className="w-5 h-5 text-blue-500" />;
      case 'video': return <Video className="w-5 h-5 text-red-500" />;
      case 'audio': return <Headphones className="w-5 h-5 text-orange-500" />;
      default: return <File className="w-5 h-5 text-gray-500" />;
    }
  };

  const typeOptions: { label: string; value: 'text' | 'document' | 'audio' | 'video' }[] = [
    { label: 'Text', value: 'text' },
    { label: 'Document (PDF)', value: 'document' },
    { label: 'Audio (MP3)', value: 'audio' },
    { label: 'Video (MP4)', value: 'video' },
  ];

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center space-x-3 mb-6">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <GraduationCap className="w-5 h-5 text-gray-900" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Training Center</h1>
          <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Force Intelligence</p>
        </div>
      </div>

      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setActiveTab('upload')}
          className={`flex-1 py-2.5 rounded-lg text-sm font-bold border transition-colors ${activeTab === 'upload' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}
        >
          Upload
        </button>
        <button
          onClick={() => setActiveTab('view')}
          className={`flex-1 py-2.5 rounded-lg text-sm font-bold border transition-colors ${activeTab === 'view' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}
        >
          All Content
        </button>
      </div>

      {activeTab === 'upload' ? (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6">
          {uploadError && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{uploadError}</div>}
          {uploadSuccess && <div className="p-3 mb-4 text-green-800 bg-green-100 border border-green-300 rounded-md text-sm">{uploadSuccess}</div>}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="title" className="block text-sm font-medium text-gray-700 mb-1">Content Title</label>
              <input
                id="title"
                type="text"
                value={newResourceTitle}
                onChange={e => setNewResourceTitle(e.target.value)}
                placeholder="e.g. Standard Operating Procedures"
                className="w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="type" className="block text-sm font-medium text-gray-700 mb-1">Material Type</label>
              <select
                id="type"
                value={newResourceType}
                onChange={e => setNewResourceType(e.target.value as any)}
                className="w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {typeOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            {newResourceType === 'text' ? (
              <div>
                <textarea
                  id="message"
                  aria-label="Content"
                  value={newResourceMessage}
                  onChange={e => setNewResourceMessage(e.target.value)}
                  rows={6}
                  placeholder="Enter content..."
                  className="w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="file" className="block text-sm font-medium text-gray-700 mb-1">File</label>
                <input
                  type="file"
                  id="file"
                  onChange={handleFileChange}
                  accept={newResourceType === 'video' ? 'video/*' : newResourceType === 'audio' ? 'audio/*' : '.pdf,.doc,.docx,.txt'}
                  className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
                {newResourceFile && <span className="text-xs text-gray-500 mt-1 block">Selected: {newResourceFile.name}</span>}
              </div>
            )}
            <Button type="submit" className="w-full bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              PUBLISH MATERIAL
            </Button>
          </form>
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          {notice && (
            <div className="flex items-start justify-between gap-3 p-3 text-amber-900 bg-amber-50 border-b border-amber-200 text-sm">
              <span>{notice}</span>
              <button onClick={() => setNotice(null)} aria-label="Dismiss" className="text-amber-700"><X className="w-4 h-4" /></button>
            </div>
          )}
          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>
          ) : trainingMaterials.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <Upload className="w-12 h-12 mx-auto mb-4 text-gray-300" />
              <p>No training materials found.</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {trainingMaterials.map(material => (
                <div key={material.id} className="flex items-center justify-between p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 bg-gray-50 rounded flex items-center justify-center border border-gray-200 flex-shrink-0">
                      {getResourceIcon(material.type)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-gray-900 truncate">{material.title}</div>
                      <div className="text-xs text-gray-500">By {material.creator?.firstname || 'Unknown'} &middot; {new Date(material.created_at).toLocaleDateString()}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {(material.type === 'video' || material.type === 'audio') ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Play"
                        className="text-blue-600 hover:bg-blue-50"
                        onClick={() => {
                          if (!material.message) {
                            setNotice('Still Uploading - This file is still being processed. Please try again shortly.');
                            return;
                          }
                          setMediaToPlay(material);
                        }}
                      >
                        <Play className="w-4 h-4" />
                      </Button>
                    ) : material.type === 'text' ? (
                      <Button size="sm" variant="ghost" title={`View ${material.title}`} className="text-blue-600 hover:bg-blue-50" onClick={() => setMediaToPlay(material)}>
                        <Eye className="w-4 h-4" />
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" title="Download" className="text-blue-600 hover:bg-blue-50" onClick={() => handleDownload(material)}>
                        <Download className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {mediaToPlay && (
        <MediaPlayerModal material={mediaToPlay} onClose={() => setMediaToPlay(null)} />
      )}
    </div>
  );
};

export default TrainingResources;
