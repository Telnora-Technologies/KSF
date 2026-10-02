import React, { useState, useEffect, useMemo } from 'react';
import { Car, AlertTriangle, UserX, Loader2, Search } from 'lucide-react';
import {
  trafficControlApi,
  incidentApi,
  blacklistApi,
  ApiVehicleRegistration,
  ApiIncident,
  ApiBlacklistEntry
} from '../../services/api';

// Matches the phone's LiveTrackingScreen: vehicle registry, active incident
// count, and a blacklist cross-check indicator per vehicle's plate number -
// reuses the same trafficControlApi/incidentApi/blacklistApi calls already
// wired on web, no new backend endpoints needed.
const VehicleTracking: React.FC = () => {
  const [vehicles, setVehicles] = useState<ApiVehicleRegistration[]>([]);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [blacklist, setBlacklist] = useState<ApiBlacklistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      const results = await Promise.allSettled([
        trafficControlApi.getAllVehicles(),
        incidentApi.getIncidents(),
        blacklistApi.getBlacklistedUsers(),
      ]);
      if (results[0].status === 'fulfilled' && (results[0].value as any).success) {
        setVehicles((results[0].value as any).data || []);
      }
      if (results[1].status === 'fulfilled' && (results[1].value as any).success) {
        setIncidents((results[1].value as any).data || []);
      }
      if (results[2].status === 'fulfilled' && (results[2].value as any).success) {
        setBlacklist((results[2].value as any).data || []);
      }
      setLoading(false);
    };
    fetchData();
  }, []);

  const activeIncidentsCount = incidents.filter(inc => (inc.status || '').toLowerCase() === 'open').length;

  // entry.name is the real, always-populated field on every blacklist
  // entry (pkg/blacklist requires it); other_user is only present when the
  // entry is linked to an existing outsider record, so it's an extra name
  // to also match, never the primary source - an entry entered without a
  // linked record was previously never matching here at all.
  const blacklistedNames = useMemo(
    () => new Set(
      blacklist.flatMap(b => [b.name, b.other_user?.name])
        .filter((n): n is string => !!n)
        .map(n => n.toLowerCase())
    ),
    [blacklist]
  );

  const isVehicleFlagged = (vehicle: ApiVehicleRegistration) => {
    const ownerName = vehicle.owner?.name?.toLowerCase();
    return !!ownerName && blacklistedNames.has(ownerName);
  };

  const filteredVehicles = vehicles.filter(v =>
    v.plate_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
    v.make.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (v.owner?.name || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center flex-shrink-0">
            <Car className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Vehicle Entry/Tracking</h1>
            <p className="text-sm text-gray-600">Vehicle registry & status</p>
          </div>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            placeholder="Search plate, make, owner..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Live Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm text-gray-500 font-medium">Active Vehicles</p>
              <h3 className="text-2xl font-bold text-gray-900 mt-1">{vehicles.length}</h3>
            </div>
            <Car className="w-5 h-5 text-blue-600" />
          </div>
        </div>
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm text-gray-500 font-medium">Active Incidents</p>
              <h3 className="text-2xl font-bold text-gray-900 mt-1">{activeIncidentsCount}</h3>
            </div>
            <AlertTriangle className="w-5 h-5 text-orange-600" />
          </div>
        </div>
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm text-gray-500 font-medium">Blacklisted</p>
              <h3 className="text-2xl font-bold text-gray-900 mt-1">{blacklist.length}</h3>
            </div>
            <UserX className="w-5 h-5 text-red-600" />
          </div>
        </div>
      </div>

      {/* Vehicle List */}
      {loading ? (
        <div className="flex justify-center h-64 items-center"><Loader2 className="animate-spin w-8 h-8 text-gray-500" /></div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Plate</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Vehicle</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Owner / Driver</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Flag</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredVehicles.length > 0 ? filteredVehicles.map(vehicle => {
                const flagged = isVehicleFlagged(vehicle);
                return (
                  <tr key={vehicle.id} className={flagged ? 'bg-red-50' : 'hover:bg-gray-50'}>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-mono font-medium text-gray-900">{vehicle.plate_number}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{vehicle.color} {vehicle.make} {vehicle.model}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{vehicle.owner?.name || 'Unknown Driver'}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {flagged ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                          <UserX className="w-3 h-3 mr-1" /> Blacklist Match
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                          Clear
                        </span>
                      )}
                    </td>
                  </tr>
                );
              }) : (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-gray-500">No active vehicles found.</td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default VehicleTracking;
