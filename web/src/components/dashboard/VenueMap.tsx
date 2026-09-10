import React from 'react';
import { MapPin, AlertTriangle, Users, Camera } from 'lucide-react';

const VenueMap: React.FC = () => {
  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
      <h3 className="text-lg font-semibold text-white mb-4">Venue Map</h3>
      
      {/* Mock venue map */}
      <div className="aspect-square bg-gradient-to-br from-gray-700 to-gray-800 rounded-lg relative overflow-hidden">
        {/* Building layout */}
        <div className="absolute inset-4 border-2 border-gray-500 rounded">
          {/* Rooms and areas */}
          <div className="absolute top-2 left-2 right-2 h-8 border border-gray-500 rounded flex items-center justify-center text-xs text-gray-300">
            Main Entrance
          </div>
          
          <div className="absolute top-12 left-2 w-20 h-12 border border-gray-500 rounded flex items-center justify-center text-xs text-gray-300">
            Reception
          </div>
          
          <div className="absolute top-12 right-2 w-20 h-12 border border-gray-500 rounded flex items-center justify-center text-xs text-gray-300">
            Gate C
          </div>
          
          <div className="absolute bottom-12 left-2 right-2 h-16 border border-gray-500 rounded flex items-center justify-center text-xs text-gray-300">
            Office Area
          </div>
          
          <div className="absolute bottom-2 left-2 right-2 h-8 border border-gray-500 rounded flex items-center justify-center text-xs text-gray-300">
            Emergency Exit
          </div>
        </div>

        {/* Alert markers */}
        <div className="absolute top-16 right-8">
          <div className="w-3 h-3 bg-error-500 rounded-full animate-pulse"></div>
          <div className="text-xs text-error-400 mt-1">Level 3</div>
        </div>

        <div className="absolute top-20 left-12">
          <div className="w-3 h-3 bg-warning-500 rounded-full animate-pulse"></div>
          <div className="text-xs text-warning-400 mt-1">Level 2</div>
        </div>

        {/* Camera positions */}
        <div className="absolute top-8 left-8">
          <Camera className="w-3 h-3 text-success-400" />
        </div>
        <div className="absolute top-8 right-8">
          <Camera className="w-3 h-3 text-success-400" />
        </div>
        <div className="absolute bottom-8 left-8">
          <Camera className="w-3 h-3 text-success-400" />
        </div>
        <div className="absolute bottom-8 right-8">
          <Camera className="w-3 h-3 text-success-400" />
        </div>

        {/* Personnel indicators */}
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">
          <Users className="w-4 h-4 text-primary-400" />
          <div className="text-xs text-primary-400 mt-1 text-center">QRF</div>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-4 space-y-2 text-xs">
        <div className="flex items-center space-x-2">
          <div className="w-2 h-2 bg-error-500 rounded-full"></div>
          <span className="text-gray-400">Active Alert</span>
        </div>
        <div className="flex items-center space-x-2">
          <Camera className="w-3 h-3 text-success-400" />
          <span className="text-gray-400">Camera Position</span>
        </div>
        <div className="flex items-center space-x-2">
          <Users className="w-3 h-3 text-primary-400" />
          <span className="text-gray-400">Personnel</span>
        </div>
      </div>
    </div>
  );
};

export default VenueMap;