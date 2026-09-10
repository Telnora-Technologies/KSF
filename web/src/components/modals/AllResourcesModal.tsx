import React from 'react';
import { X, FileText, Video, Mic, Image as ImageIcon, Download } from 'lucide-react';
import Button from '../ui/Button';
import { ApiTrainingMaterial } from '../../services/api';

interface AllResourcesModalProps {
  resources: ApiTrainingMaterial[];
  onClose: () => void;
}

const AllResourcesModal: React.FC<AllResourcesModalProps> = ({ resources, onClose }) => {
  const getIcon = (type: string) => {
    switch(type) {
      case 'video': return <Video className="w-5 h-5 text-red-500" />;
      case 'audio': return <Mic className="w-5 h-5 text-yellow-500" />;
      case 'image': return <ImageIcon className="w-5 h-5 text-purple-500" />;
      default: return <FileText className="w-5 h-5 text-blue-500" />;
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg w-full max-w-2xl max-h-[80vh] flex flex-col">
        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
          <h3 className="text-lg font-bold text-gray-900">Training Resources & SOPs</h3>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <div className="p-6 overflow-y-auto flex-1 space-y-3">
          {resources.length === 0 ? (
            <p className="text-center text-gray-500">No resources found.</p>
          ) : (
            resources.map((res) => (
              <div key={res.id} className="flex items-center justify-between p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
                <div className="flex items-center space-x-3">
                  <div className="p-2 bg-gray-100 rounded-lg">
                    {getIcon(res.type)}
                  </div>
                  <div>
                    <h4 className="font-medium text-gray-900">{res.title}</h4>
                    <p className="text-xs text-gray-500 capitalize">{res.type} • Added {new Date(res.created_at).toLocaleDateString()}</p>
                  </div>
                </div>
                {res.message && res.type !== 'text' && (
                  <a 
                    href={res.message} 
                    download={`resource-${res.title}`}
                    className="p-2 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-full transition-colors"
                  >
                    <Download className="w-4 h-4" />
                  </a>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default AllResourcesModal;