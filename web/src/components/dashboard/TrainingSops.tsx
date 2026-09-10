import React from 'react';
import { BookOpen, PlayCircle, Shield } from 'lucide-react';
import Button from '../ui/Button';

const TrainingSops: React.FC = () => {
  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
      <h3 className="text-lg font-semibold text-white mb-4">Training & SOPs</h3>
      
      <div className="space-y-3">
        <Button className="w-full justify-start bg-gray-700 hover:bg-gray-600">
          <BookOpen className="w-4 h-4 mr-2" />
          Surveillance SOPs
        </Button>
        
        <Button className="w-full justify-start bg-gray-700 hover:bg-gray-600">
          <PlayCircle className="w-4 h-4 mr-2" />
          Training Videos
        </Button>
        
        <Button className="w-full justify-start bg-gray-700 hover:bg-gray-600">
          <Shield className="w-4 h-4 mr-2" />
          Unit Creed
        </Button>
      </div>
    </div>
  );
};

export default TrainingSops;