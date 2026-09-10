import React from 'react';
import { Camera, Video, Download } from 'lucide-react';
import Button from '../ui/Button';

const DataCapture: React.FC = () => {
  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
      <h3 className="text-lg font-semibold text-white mb-4">Data Capture</h3>
      
      <div className="space-y-3">
        <Button className="w-full justify-start bg-primary-600 hover:bg-primary-700">
          <Camera className="w-4 h-4 mr-2" />
          Screenshot
        </Button>
        
        <Button className="w-full justify-start bg-primary-600 hover:bg-primary-700">
          <Video className="w-4 h-4 mr-2" />
          Video Clip (2min)
        </Button>
        
        <Button className="w-full justify-start bg-success-600 hover:bg-success-700">
          <Download className="w-4 h-4 mr-2" />
          Export Logs
        </Button>
      </div>
    </div>
  );
};

export default DataCapture;