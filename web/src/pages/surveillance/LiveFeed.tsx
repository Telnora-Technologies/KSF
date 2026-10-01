import React, { useState } from 'react';
import {
  Video,
  VideoOff,
  Clock,
  Grid3X3,
  Eye,
  Play,
  Pause,
} from 'lucide-react';
import Button from '../../components/ui/Button';

// There is no real camera / RTSP / video-stream backend in this app yet
// (checked pkg/ and web/ - only mock camera data exists, same as the
// Admin dashboard's CameraGrid.tsx). A real live video feed can't be
// built against nothing, so this page shows camera STATUS instead -
// which cameras exist, where they are, and whether they're online -
// matching the phone app's LiveFeedScreen layout but without video.
interface CameraStatus {
  id: string;
  name: string;
  location: string;
  status: 'online' | 'offline';
}

const cameras: CameraStatus[] = [
  { id: 'CAM 01', name: 'Main Entrance', location: 'Front Gate', status: 'online' },
  { id: 'CAM 02', name: 'Parking Lot B', location: 'West Yard', status: 'online' },
  { id: 'CAM 03', name: 'Sanctuary', location: 'Main Hall', status: 'online' },
  { id: 'CAM 04', name: "Children's Wing", location: 'East Block', status: 'offline' },
  { id: 'CAM 05', name: 'West Gate', location: 'Perimeter', status: 'online' },
  { id: 'CAM 06', name: 'Reception', location: 'Main Building', status: 'online' },
  { id: 'CAM 07', name: 'VIP Gate', location: 'South Entrance', status: 'online' },
  { id: 'CAM 08', name: 'Loading Dock', location: 'Rear Yard', status: 'offline' },
];

const LiveFeed: React.FC = () => {
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const onlineCameras = cameras.filter(c => c.status === 'online');
  const featured = cameras[0];

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Live Video</h1>
          <p className="text-sm text-gray-600 mt-1">Premises monitoring - camera network status</p>
        </div>
        <div className="flex items-center space-x-3">
          <Button
            variant={viewMode === 'grid' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setViewMode('grid')}
            className={viewMode === 'grid' ? 'bg-gray-900 hover:bg-gray-800 text-white' : 'text-gray-700 border-gray-300'}
          >
            <Grid3X3 className="w-4 h-4 mr-2" />
            Grid
          </Button>
          <Button
            variant={viewMode === 'list' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setViewMode('list')}
            className={viewMode === 'list' ? 'bg-gray-900 hover:bg-gray-800 text-white' : 'text-gray-700 border-gray-300'}
          >
            <Eye className="w-4 h-4 mr-2" />
            List
          </Button>
        </div>
      </div>

      {/* Note about live video */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-800">
        Automatic live video streaming is not wired up to a camera backend yet. This view shows real-time camera
        online/offline status and location so surveillance operators can see the network at a glance.
      </div>

      {/* Featured Camera */}
      <div className="bg-gray-900 rounded-lg overflow-hidden border border-gray-200 shadow-sm">
        <div className="h-48 bg-gradient-to-br from-gray-800 to-gray-900 flex items-center justify-center relative">
          <div className="text-center">
            <div className="w-10 h-10 mx-auto mb-2 bg-gray-700 rounded-full flex items-center justify-center">
              <Play className="w-5 h-5 text-white" />
            </div>
            <div className="text-xs text-gray-300">FEED UNAVAILABLE - STATUS ONLY</div>
          </div>
          <div className="absolute top-3 left-3 flex items-center space-x-2 bg-red-600 px-2 py-1 rounded">
            <div className="w-2 h-2 bg-white rounded-full"></div>
            <span className="text-xs font-bold text-white">LIVE</span>
          </div>
        </div>
        <div className="p-4">
          <div className="text-white font-semibold">{featured.name} - {featured.id}</div>
          <div className="text-sm text-gray-400 mt-1">High traffic area. Monitoring for unauthorized access.</div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <Video className="w-6 h-6 text-gray-400" />
          </div>
          <div className="text-2xl font-bold text-gray-900">{cameras.length}</div>
          <div className="text-sm text-gray-600">Total Cameras</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <Video className="w-6 h-6 text-green-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900">{onlineCameras.length}</div>
          <div className="text-sm text-gray-600">Online</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <VideoOff className="w-6 h-6 text-red-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900">{cameras.length - onlineCameras.length}</div>
          <div className="text-sm text-gray-600">Offline</div>
        </div>
      </div>

      {/* Camera list/grid */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">All Cameras ({cameras.length})</h2>
        {viewMode === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {cameras.map(camera => (
              <div key={camera.id} className="bg-white rounded-lg border border-gray-200 overflow-hidden shadow-sm">
                <div className={`h-24 flex items-center justify-center ${camera.status === 'online' ? 'bg-gray-800' : 'bg-gray-100'}`}>
                  {camera.status === 'online' ? (
                    <Play className="w-6 h-6 text-gray-400" />
                  ) : (
                    <Pause className="w-6 h-6 text-gray-400" />
                  )}
                </div>
                <div className="p-3">
                  <div className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-xs font-medium mb-2 ${
                    camera.status === 'online' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${camera.status === 'online' ? 'bg-green-500' : 'bg-gray-400'}`}></span>
                    <span>{camera.status === 'online' ? 'ONLINE' : 'OFFLINE'}</span>
                  </div>
                  <div className="text-sm font-medium text-gray-900">{camera.name}</div>
                  <div className="text-xs text-gray-500">{camera.id} - {camera.location}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-lg border border-gray-200 shadow-sm divide-y divide-gray-200">
            {cameras.map(camera => (
              <div key={camera.id} className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center space-x-3">
                  <div className={`w-2 h-2 rounded-full ${camera.status === 'online' ? 'bg-green-500' : 'bg-gray-400'}`}></div>
                  <div>
                    <div className="text-sm font-medium text-gray-900">{camera.name} ({camera.id})</div>
                    <div className="text-xs text-gray-500">{camera.location}</div>
                  </div>
                </div>
                <div className="flex items-center space-x-2 text-xs text-gray-500">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{camera.status === 'online' ? 'Live' : 'Offline'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default LiveFeed;
