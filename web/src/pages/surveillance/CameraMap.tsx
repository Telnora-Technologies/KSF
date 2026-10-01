import React, { useState } from 'react';
import { Video, RefreshCcw, AlertTriangle, Radio } from 'lucide-react';
import Button from '../../components/ui/Button';

// Same backend gap as LiveFeed.tsx: no camera location/coordinate data
// exists anywhere in pkg/ (the phone's CameraMapScreen.tsx itself renders
// an empty `cameras: []` array onto a Google map with a "TODO: Replace
// with real camera API" comment). Reusing GPSTracking.tsx's Google Maps
// plumbing here would mean plotting fabricated coordinates, which is
// worse than being honest about the gap - this is the full camera grid
// (the phone's FullCameraGridScreen) with a status legend instead of a map.
type CameraState = 'online' | 'motion' | 'alert' | 'offline';

interface GridCamera {
  id: string;
  name: string;
  state: CameraState;
  time: string;
}

const cameras: GridCamera[] = [
  { id: 'CAM 01', name: 'Entrance A', state: 'alert', time: '14:23:45' },
  { id: 'CAM 02', name: 'Auditorium', state: 'online', time: '03:46:32' },
  { id: 'CAM 03', name: 'Parking B', state: 'motion', time: '14:23:45' },
  { id: 'CAM 04', name: 'VIP Gate', state: 'online', time: '03:46:32' },
  { id: 'CAM 05', name: 'Entrance B', state: 'alert', time: '03:46:48' },
  { id: 'CAM 06', name: 'Backstage', state: 'online', time: '03:46:32' },
  { id: 'CAM 07', name: 'Parking A', state: 'online', time: '03:46:48' },
  { id: 'CAM 08', name: 'Loading Dock', state: 'offline', time: '03:46:32' },
];

const stateMeta: Record<CameraState, { label: string; dot: string; badge: string }> = {
  online: { label: 'Online', dot: 'bg-blue-500', badge: 'bg-blue-100 text-blue-700' },
  motion: { label: 'Motion', dot: 'bg-amber-500', badge: 'bg-amber-100 text-amber-700' },
  alert: { label: 'Alert', dot: 'bg-red-500', badge: 'bg-red-100 text-red-700' },
  offline: { label: 'Offline', dot: 'bg-gray-400', badge: 'bg-gray-100 text-gray-500' },
};

const CameraMap: React.FC = () => {
  const [lastRefreshed, setLastRefreshed] = useState(new Date());

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Camera Grid</h1>
          <p className="text-sm text-gray-600 mt-1">Interactive surveillance layout - {cameras.length}/{cameras.length} nodes registered</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="text-gray-700 border-gray-300 self-start"
          onClick={() => setLastRefreshed(new Date())}
        >
          <RefreshCcw className="w-4 h-4 mr-2" />
          Refresh
        </Button>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-800 flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 flex-shrink-0" />
        No camera GPS/location data is recorded in the backend yet, so this is shown as a status grid rather than a map pin layout.
      </div>

      {/* Status legend */}
      <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-gray-900">Camera Status</h3>
          <span className="text-xs text-gray-500">Last refreshed: {lastRefreshed.toLocaleTimeString()}</span>
        </div>
        <div className="flex flex-wrap gap-4">
          {(Object.keys(stateMeta) as CameraState[]).map(key => (
            <div key={key} className="flex items-center space-x-2 text-sm text-gray-700">
              <span className={`w-2.5 h-2.5 rounded-full ${stateMeta[key].dot}`}></span>
              <span>{stateMeta[key].label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {cameras.map(camera => (
          <div key={camera.id} className="bg-gray-900 rounded-lg overflow-hidden border border-gray-700 shadow-sm">
            <div className="h-28 bg-gradient-to-br from-gray-800 to-gray-900 flex items-center justify-center relative">
              <Video className="w-6 h-6 text-gray-500" />
              <div className="absolute top-2 left-2 text-xs text-white bg-black/50 px-1.5 py-0.5 rounded">{camera.name}</div>
              <div className="absolute top-2 right-2 text-xs text-white bg-black/50 px-1.5 py-0.5 rounded">{camera.time}</div>
              <div className={`absolute bottom-2 right-2 inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${stateMeta[camera.state].badge}`}>
                {camera.state === 'online' && <Radio className="w-3 h-3" />}
                <span>{stateMeta[camera.state].label}</span>
              </div>
            </div>
            <div className="p-2 text-xs text-gray-400">{camera.id}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default CameraMap;
