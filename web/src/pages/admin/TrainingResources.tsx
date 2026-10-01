import React, { useState, useEffect } from 'react';
import {
  GraduationCap,
  Plus,
  Upload,
  FileText,
  Video,
  File,
  Target,
  Shield,
  Heart,
  Wrench,
  Calendar,
  Award,
  TrendingUp,
  Users,
  Download,
  Play,
  ExternalLink,
  X,
  Loader2,
  Headphones,
  Save,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { adminApi, ApiTrainingMaterial } from '../../services/api';

// --- Media Player Modal Component ---
const MediaPlayerModal = ({ material, onClose }: { material: ApiTrainingMaterial; onClose: () => void }) => {
  return (
    // FIX 1: Added onClick={onClose} to the overlay div
    <div
      className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-lg p-6 w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()} // Prevents modal from closing when clicking *inside* it
      >
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold text-gray-900">{material.title}</h3>
          <Button variant="ghost" size="sm" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        {/* This will now play correctly because material.message is a base64 data URL */}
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


const TrainingResources: React.FC = () => {
  const [activePage, setActivePage] = useState<string>('Training Center');
  const [stats, setStats] = useState([
    { title: 'Total Resources', value: '0', change: 'Loading...', trend: 'up', icon: FileText },
    { title: 'Active Learners', value: 'N/A', change: 'No endpoint', trend: 'up', icon: Users },
    { title: 'Completion Rate', value: 'N/A', change: 'No endpoint', trend: 'up', icon: TrendingUp },
    { title: 'Certificates Issued', value: 'N/A', change: 'No endpoint', trend: 'up', icon: Award },
  ]);

  const [trainingMaterials, setTrainingMaterials] = useState<ApiTrainingMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  
  const [mediaToPlay, setMediaToPlay] = useState<ApiTrainingMaterial | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newResourceTitle, setNewResourceTitle] = useState('');
  const [newResourceType, setNewResourceType] = useState< 'document' | 'audio' | 'image' | 'video' | 'text'>('text');
  const [newResourceFile, setNewResourceFile] = useState<File | null>(null);
  const [newResourceMessage, setNewResourceMessage] = useState('');

  const fetchTrainingData = async () => {
    try {
      setLoading(true);
      const response = await adminApi.getAdminTrainingMaterials();
      if (response.success && Array.isArray(response.data)) {
        setTrainingMaterials(response.data);
        setStats((prevStats) => [
          {
            ...prevStats[0],
            value: response.data.length.toLocaleString(),
            change: 'Fetched from API',
          },
          ...prevStats.slice(1),
        ]);
      } else {
        console.error("Received unexpected data format:", response);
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
  
  const closeAndResetModal = () => {
      setIsModalOpen(false);
      setNewResourceTitle('');
      setNewResourceType('text');
      setNewResourceMessage('');
      setNewResourceFile(null);
      setModalError(null);
      setIsSubmitting(false);
  };

  // --- *** FIX 2: Corrected handleSubmit with real base64 upload *** ---
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setIsSubmitting(true);

    if (!newResourceTitle) {
      setModalError('Title is required.');
      setIsSubmitting(false);
      return;
    }

    // --- Text Resource Path ---
    if (newResourceType === 'text') {
      if (!newResourceMessage) {
        setModalError('Message is required for text resources.');
        setIsSubmitting(false);
        return;
      }
      try {
        await adminApi.createTrainingMaterial({
          title: newResourceTitle,
          type: newResourceType,
          message: newResourceMessage,
        });
        closeAndResetModal();
        fetchTrainingData();
      } catch (err: any) {
        setModalError(err.message || 'Failed to create resource.');
      } finally {
        setIsSubmitting(false);
      }
    } 
    // --- File Resource Path (Video, Audio, Doc, etc.) ---
    else { 
      if (!newResourceFile) {
        setModalError('File is required for this resource type.');
        setIsSubmitting(false);
        return;
      }

      // Convert file to base64
      const reader = new FileReader();
      reader.readAsDataURL(newResourceFile);

      // FileReader is asynchronous, so logic must be inside callbacks
      reader.onload = async () => {
        const message = reader.result as string; // The base64 data URL
        try {
          // Send the base64 string to the API
          await adminApi.createTrainingMaterial({
            title: newResourceTitle,
            type: newResourceType,
            message: message,
          });
          
          closeAndResetModal();
          fetchTrainingData(); // Refresh data
        } catch (apiError: any) {
          console.error('Failed to create training material:', apiError);
          setModalError(`Failed to create resource: ${apiError.message || 'Unknown error'}`);
          setIsSubmitting(false); // Make sure to stop loading on error
        }
      };

      reader.onerror = (error) => {
        console.error("Error converting file to base64:", error);
        setModalError("Failed to read file.");
        setIsSubmitting(false);
      };
      
      // Note: We don't call setIsSubmitting(false) here, 
      // it's handled inside reader.onload or reader.onerror
    }
  };

  const handleDownload = (material: ApiTrainingMaterial) => {
    if (!material.message || material.type === 'text') return;

    const link = document.createElement('a');
    link.href = material.message; 

    let extension = 'txt';
    if (material.type === 'video') extension = 'mp4';
    else if (material.type === 'audio') extension = 'mp3';
    else if (material.type === 'document') extension = 'pdf';
    else if (material.type === 'image') extension = 'png';

    link.download = `${material.title.replace(/ /g, '_')}.${extension}`;
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // const trainingPrograms = [
  //   {
  //     title: 'Security Training',
  //     icon: Shield,
  //     resources: trainingMaterials.filter(m => m.title.toLowerCase().includes('security') || m.type === 'document' || m.type === 'video'),
  //   },
  //   {
  //     title: 'Emergency Response',
  //     icon: Heart,
  //     resources: trainingMaterials.filter(m => m.title.toLowerCase().includes('emergency') || m.type === 'audio'),
  //   },
  //   {
  //     title: 'Equipment Training',
  //     icon: Wrench,
  //     resources: trainingMaterials.filter(m => m.title.toLowerCase().includes('equipment') || m.type === 'image' || m.type === 'text'),
  //   }
  // ];

  const sidebarItems = [
    { title: 'Training Center', icon: FileText },
    { title: 'Video Tutorials', icon: Video },
    { title: 'Audio Logs', icon: Headphones },
    { title: 'Documents', icon: File },
  ];

  const getResourceIcon = (type: string) => {
    switch (type) {
      case 'document': return <FileText className="w-4 h-4 text-blue-500" />;
      case 'video': return <Video className="w-4 h-4 text-red-500" />;
      case 'text': return <File className="w-4 h-4 text-gray-500" />;
      case 'image': return <FileText className="w-4 h-4 text-purple-500" />;
      case 'audio': return <Headphones className="w-4 h-4 text-orange-500" />;
      default: return <FileText className="w-4 h-4 text-gray-400" />;
    }
  };

  const renderMediaButtons = (material: ApiTrainingMaterial) => {
    return (
      <div className="flex items-center space-x-1 flex-shrink-0">
        {(material.type === 'video' || material.type === 'audio') && (
          <Button 
            size="sm" 
            className="w-6 h-6 p-0 bg-gray-100 hover:bg-gray-200 text-gray-900"
            title="Play"
            onClick={() => setMediaToPlay(material)}
          >
            <Play className="w-3 h-3" />
          </Button>
        )}
        {material.type !== 'text' && (
          <Button 
            size="sm" 
            className="w-6 h-6 p-0 bg-gray-100 hover:bg-gray-200 text-gray-900"
            title="Download"
            onClick={() => handleDownload(material)}
          >
            <Download className="w-3 h-3" />
          </Button>
        )}
      </div>
    );
  };

  const renderMaterialList = (materialType: ApiTrainingMaterial['type'], emptyMessage: string) => {
    const filteredMaterials = trainingMaterials.filter(m => m.type === materialType);

    if (loading) return <p>Loading...</p>;
    if (filteredMaterials.length === 0) {
      return (
        <div className="text-center py-12 text-gray-600">
           {materialType === 'video' ? <Video className="w-12 h-12 mx-auto mb-4 text-gray-400" /> : 
            materialType === 'audio' ? <Headphones className="w-12 h-12 mx-auto mb-4 text-gray-400" /> : 
            <File className="w-12 h-12 mx-auto mb-4 text-gray-400" />}
          <p>{emptyMessage}</p>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {filteredMaterials.map(material => (
          <div key={material.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-200">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 bg-white rounded flex items-center justify-center border border-gray-200">
                {getResourceIcon(material.type)}
              </div>
              <div>
                <div className="text-sm font-medium text-gray-900">{material.title}</div>
                <div className="text-xs text-gray-600">
                  {`Uploaded ${new Date(material.created_at).toLocaleDateString()}`}
                </div>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              {renderMediaButtons(material)}
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderMainContent = () => {
     const currentPageInfo = sidebarItems.find(item => item.title === activePage);
     const HeaderIcon = currentPageInfo?.icon || GraduationCap;
     const headerTitle = currentPageInfo?.title || "Training";

    switch (activePage) {
      case 'Training Center':
        return (
          <>
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                  <HeaderIcon className="w-5 h-5 text-gray-900" />
                </div>
                <h1 className="text-2xl font-bold text-gray-900">{headerTitle}</h1>
              </div>
              <div className="flex items-center space-x-3">
                <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => setIsModalOpen(true)}>
                  <Plus className="w-4 h-4 mr-2" />
                  Add Resource
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
              {stats.map((stat, index) => (
                 <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                   <div className="flex items-center justify-between mb-4">
                     <div className="text-sm text-gray-600">{stat.title}</div>
                     <stat.icon className="w-5 h-5 text-blue-600" />
                   </div>
                   <div className="text-2xl font-bold text-gray-900 mb-2">{stat.value}</div>
                   <div className="flex items-center text-sm text-green-600">
                     <TrendingUp className="w-4 h-4 mr-1 text-green-600" />
                     <span>{stat.change}</span>
                   </div>
                 </div>
              ))}
            </div>

            {/* <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
              {trainingPrograms.map((program, index) => (
                <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                  <div className="flex items-center space-x-3 mb-6">
                    <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                      <program.icon className="w-5 h-5 text-gray-900" />
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900">{program.title}</h3>
                  </div>
                  <div className="space-y-3">
                    {loading ? <p>Loading resources...</p> :
                     program.resources.length > 0 ? program.resources.slice(0, 3).map((resource, resourceIndex) => (
                      <div key={resourceIndex} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                        <div className="flex items-center space-x-3 min-w-0">
                          <div className="w-8 h-8 bg-white rounded flex items-center justify-center border border-gray-200 flex-shrink-0">
                            {getResourceIcon(resource.type)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-gray-900 truncate" title={resource.title}>{resource.title}</div>
                            <div className="text-xs text-gray-600">
                              {`Updated ${new Date(resource.updated_at).toLocaleDateString()}`}
                            </div>
                          </div>
                        </div>
                        {renderMediaButtons(resource)}
                      </div>
                    )) : <p className="text-sm text-gray-500 text-center py-4">No resources in this program yet.</p>}
                  </div>
                   <div className="mt-4 pt-4 border-t border-gray-200">
                     <Button variant="ghost" size="sm" className="text-gray-600 hover:text-gray-900 hover:bg-gray-50">
                       View All {program.title} Resources
                     </Button>
                   </div>
                </div>
              ))}
            </div> */}

            <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                 <div className="flex items-center justify-between mb-6">
                   <h3 className="text-lg font-semibold text-gray-900">Recent Uploads</h3>
                 </div>
                 {loading ? (
                   <p>Loading...</p>
                 ) : trainingMaterials.length > 0 ? (
                   <div className="space-y-3">
                     {trainingMaterials
                        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                        .slice(0, 5)
                        .map(material => (
                       <div key={material.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                           <div className="flex items-center space-x-3 min-w-0">
                             <div className="w-8 h-8 bg-white rounded flex items-center justify-center border border-gray-200 flex-shrink-0">
                               {getResourceIcon(material.type)}
                             </div>
                             <div className="min-w-0">
                               <div className="text-sm font-medium text-gray-900 truncate" title={material.title}>{material.title}</div>
                               <div className="text-xs text-gray-600">
                                 {`Uploaded on ${new Date(material.created_at).toLocaleDateString()}`}
                               </div>
                             </div>
                           </div>
                           {renderMediaButtons(material)}
                         </div>
                     ))}
                   </div>
                 ) : (
                   <div className="text-center py-8 text-gray-600">
                     <Upload className="w-12 h-12 mx-auto mb-4 text-gray-400" />
                     <p className="text-gray-600">No recent uploads to display</p>
                   </div>
                 )}
               </div>
          </>
        );

      case 'Video Tutorials':
        return (
           <div className="p-6">
                <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                            <Video className="w-5 h-5 text-gray-900" />
                        </div>
                        <h1 className="text-2xl font-bold text-gray-900">{headerTitle}</h1>
                    </div>
                    <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => setIsModalOpen(true)}>
                        <Plus className="w-4 h-4 mr-2" />
                        Add Video
                    </Button>
                </div>
                {renderMaterialList('video', 'No video tutorials found.')}
           </div>
        );
        
      case 'Audio Logs':
        return (
           <div className="p-6">
                <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                            <Headphones className="w-5 h-5 text-gray-900" />
                        </div>
                        <h1 className="text-2xl font-bold text-gray-900">{headerTitle}</h1>
                    </div>
                    <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => setIsModalOpen(true)}>
                        <Plus className="w-4 h-4 mr-2" />
                        Add Audio
                    </Button>
                </div>
                {renderMaterialList('audio', 'No audio logs found.')}
           </div>
        );

      case 'Documents':
         return (
           <div className="p-6">
               <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                            <File className="w-5 h-5 text-gray-900" />
                        </div>
                        <h1 className="text-2xl font-bold text-gray-900">{headerTitle}</h1>
                    </div>
                     <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => setIsModalOpen(true)}>
                        <Plus className="w-4 h-4 mr-2" />
                        Add Document
                    </Button>
                </div>
                {renderMaterialList('document', 'No documents found.')}
           </div>
        );

      default:
        return (
          <div className="relative h-full">
             <div className="flex items-center justify-between mb-6">
              <div className="flex items-center space-x-3">
                 <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                   <HeaderIcon className="w-5 h-5 text-gray-900" />
                 </div>
                <h1 className="text-2xl font-bold text-gray-900">{headerTitle}</h1>
              </div>
            </div>
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-center">
                <h2 className="text-xl font-semibold text-gray-500">
                    {activePage} - Coming Soon...
                </h2>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="flex flex-col lg:flex-row h-full overflow-hidden">
      {/* Mobile tab bar - the vertical sidebar below doesn't fit a phone width */}
      <div className="lg:hidden flex-shrink-0 border-b border-gray-200 bg-white overflow-x-auto">
        <div className="flex gap-1 p-2 min-w-max">
          {sidebarItems.slice(0, 5).map((item, index) => (
            <button
              key={index}
              onClick={() => setActivePage(item.title)}
              className={`flex items-center space-x-2 px-3 py-2 rounded-lg text-left transition-colors whitespace-nowrap ${
                activePage === item.title
                  ? 'bg-gray-100 text-gray-900'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              <item.icon className="w-4 h-4" />
              <span className="text-sm">{item.title}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Sidebar */}
      <div className="hidden lg:block w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0 overflow-y-auto">
        {/* Content Section */}
        <div className="mb-6">
          <div className="text-xs font-medium text-gray-600 uppercase tracking-wider mb-3">CONTENT</div>
          <div className="space-y-1">
            {sidebarItems.slice(0, 5).map((item, index) => (
              <button
                key={index}
                onClick={() => setActivePage(item.title)}
                className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title
                    ? 'bg-gray-100 text-gray-900'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <item.icon className="w-4 h-4" />
                <span className="text-sm">{item.title}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 p-6 bg-white overflow-y-auto">
        {renderMainContent()}
      </div>

      {/* Add Resource Modal */}
      {isModalOpen && (
         <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
           <div className="bg-white rounded-lg p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto">
             <div className="flex justify-between items-center mb-4">
               <h2 className="text-lg font-semibold text-gray-900">Add New Training Resource</h2>
               <Button variant="ghost" size="sm" onClick={closeAndResetModal}><X className="w-4 h-4" /></Button>
             </div>
             {modalError && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{modalError}</div>}
             <form onSubmit={handleSubmit}>
               <div className="space-y-4">
                 <div>
                   <label htmlFor="title" className="block text-sm font-medium text-gray-700">Title</label>
                   <input type="text" id="title" value={newResourceTitle} onChange={e => setNewResourceTitle(e.target.value)} required className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500" />
                 </div>
                 <div>
                   <label htmlFor="type" className="block text-sm font-medium text-gray-700">Type</label>
                   <select id="type" value={newResourceType} onChange={e => setNewResourceType(e.target.value as any)} className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500">
                     <option value="text">Text</option>
                     <option value="document">Document</option>
                     <option value="audio">Audio</option>
                     <option value="video">Video</option>
                   </select>
                 </div>
                 {newResourceType === 'text' ? (
                   <div>
                     <label htmlFor="message" className="block text-sm font-medium text-gray-700">Message</label>
                     <textarea id="message" value={newResourceMessage} onChange={e => setNewResourceMessage(e.target.value)} rows={4} required className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500"></textarea>
                   </div>
                 ) : (
                   <div>
                     <label htmlFor="file" className="block text-sm font-medium text-gray-700">File</label>
                     <input 
                        type="file" 
                        id="file" 
                        onChange={handleFileChange}
                        accept={
                            newResourceType === 'video' ? 'video/*' :
                            newResourceType === 'audio' ? 'audio/*' :
                            newResourceType === 'image' ? 'image/*' :
                            newResourceType === 'document' ? '.pdf,.doc,.docx,.txt' :
                            '*'
                        }
                        className="mt-1 block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                    />
                      {newResourceFile && <span className="text-xs text-gray-500 mt-1 block">Selected: {newResourceFile.name}</span>}
                   </div>
                 )}
               </div>
               <div className="mt-6 flex justify-end space-x-3">
                 <Button type="button" variant="outline" onClick={closeAndResetModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                 <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                   {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                   Add Resource
                 </Button>
               </div>
             </form>
           </div>
         </div>
      )}

      {/* Media Player Modal */}
      {mediaToPlay && (
        <MediaPlayerModal 
          material={mediaToPlay} 
          onClose={() => setMediaToPlay(null)} 
        />
      )}
    </div>
  );
};

export default TrainingResources;