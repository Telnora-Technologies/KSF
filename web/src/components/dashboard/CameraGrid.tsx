import React, { useState } from 'react';
import { Grid3X3, Eye, Maximize2, Play, Pause } from 'lucide-react';
import Button from '../ui/Button';
import { Camera } from '../../types';

const CameraGrid: React.FC = () => {
  const [viewMode, setViewMode] = useState<'grid' | 'priority'>('grid');
  
  // Mock camera data
  const cameras: Camera[] = [
    { id: '1', name: 'CAM-01', location: 'Main Entrance', status: 'online', lastUpdated: '1:21:17 AM' },
    { id: '2', name: 'CAM-02', location: 'Gate C', status: 'online', lastUpdated: '1:21:17 AM' },
    { id: '3', name: 'CAM-03', location: 'Parking Lot A', status: 'online', lastUpdated: '1:21:16 AM' },
    { id: '4', name: 'CAM-04', location: 'Elevator Bank', status: 'online', lastUpdated: '1:21:15 AM' },
    { id: '5', name: 'CAM-05', location: 'Corridor 1', status: 'online', lastUpdated: '1:21:14 AM' },
    { id: '6', name: 'CAM-06', location: 'Office Area', status: 'offline', lastUpdated: 'OFFLINE' },
    { id: '7', name: 'CAM-07', location: 'Stairwell A', status: 'online', lastUpdated: '1:21:13 AM' },
    { id: '8', name: 'CAM-08', location: 'Reception', status: 'online', lastUpdated: '1:21:12 AM' },
    { id: '9', name: 'CAM-09', location: 'Conference Room', status: 'online', lastUpdated: '1:21:11 AM' },
    { id: '10', name: 'CAM-10', location: 'Server Room', status: 'online', lastUpdated: '1:21:10 AM' },
    { id: '11', name: 'CAM-11', location: 'Roof Access', status: 'online', lastUpdated: '1:21:09 AM' },
    { id: '12', name: 'CAM-12', location: 'Emergency Exit', status: 'online', lastUpdated: '1:21:08 AM' },
  ];

  const activeCameras = cameras.filter(cam => cam.status === 'online');

  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-lg font-semibold text-white">Live Camera Grid</h2>
        <div className="flex items-center space-x-3">
          <Button
            variant={viewMode === 'grid' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setViewMode('grid')}
          >
            <Grid3X3 className="w-4 h-4 mr-2" />
            5x5 Grid
          </Button>
          <Button
            variant={viewMode === 'priority' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setViewMode('priority')}
          >
            <Eye className="w-4 h-4 mr-2" />
            Priority View
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {cameras.map((camera) => (
          <div key={camera.id} className="relative group">
            <div className={`aspect-video rounded-lg border-2 overflow-hidden ${
              camera.status === 'online' ? 'border-gray-600' : 'border-error-600'
            }`}>
              {/* Mock camera feed */}
              <div className={`w-full h-full flex items-center justify-center text-sm font-medium ${
                camera.status === 'online' 
                  ? 'bg-gradient-to-br from-gray-700 to-gray-800 text-gray-300' 
                  : 'bg-gray-900 text-error-400'
              }`}>
                {camera.status === 'online' ? (
                  <div className="text-center">
                    <div className="w-8 h-8 mx-auto mb-2 bg-gray-600 rounded flex items-center justify-center">
                      <Play className="w-4 h-4 text-white" />
                    </div>
                    <div className="text-xs">LIVE FEED</div>
                  </div>
                ) : (
                  <div className="text-center">
                    <div className="w-8 h-8 mx-auto mb-2 bg-error-600 rounded flex items-center justify-center">
                      <Pause className="w-4 h-4 text-white" />
                    </div>
                    <div className="text-xs">OFFLINE</div>
                  </div>
                )}
              </div>

              {/* Overlay controls */}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <Button size="sm" className="bg-white/20 hover:bg-white/30 backdrop-blur-sm">
                  <Maximize2 className="w-4 h-4" />
                </Button>
              </div>

              {/* Status indicator */}
              <div className={`absolute top-2 left-2 w-2 h-2 rounded-full ${
                camera.status === 'online' ? 'bg-success-500' : 'bg-error-500'
              }`}></div>

              {/* Timestamp */}
              <div className="absolute bottom-1 left-2 text-xs text-white bg-black/60 px-1 rounded">
                {camera.lastUpdated}
              </div>
            </div>

            {/* Camera info */}
            <div className="mt-2">
              <div className="text-sm font-medium text-white">{camera.name}</div>
              <div className="text-xs text-gray-400">{camera.location}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Grid status */}
      <div className="mt-4 flex items-center justify-between text-sm text-gray-400">
        <span>{activeCameras.length}/{cameras.length} cameras online</span>
        <span>Grid refreshing every 2 seconds</span>
      </div>
    </div>
  );
};

export default CameraGrid;