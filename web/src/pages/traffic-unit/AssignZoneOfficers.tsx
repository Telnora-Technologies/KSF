import React, { useEffect, useState } from 'react';
import { Users, Loader2, UserPlus, UserMinus } from 'lucide-react';
import Button from '../../components/ui/Button';
import {
  trafficControlApi,
  ApiParkingZone,
  ApiUser,
  ApiZoneOfficerAssignment,
} from '../../services/api';

// Web equivalent of frontend/src/features/traffic_unit/screens/
// AssignZoneOfficersScreen.tsx - lets the Traffic Team Lead assign or
// remove officers from a parking zone's roster. The sidebar used to point
// this shortcut at ParkingManagement.tsx's Config tab, which has no
// officer-related code at all (dead link) - this is the real feature.
const AssignZoneOfficers: React.FC = () => {
  const [zones, setZones] = useState<ApiParkingZone[]>([]);
  const [loadingZones, setLoadingZones] = useState(true);
  const [selectedZoneId, setSelectedZoneId] = useState<number | null>(null);

  const [eligibleOfficers, setEligibleOfficers] = useState<Partial<ApiUser>[]>([]);
  const [zoneOfficers, setZoneOfficers] = useState<ApiZoneOfficerAssignment[]>([]);
  const [loadingOfficers, setLoadingOfficers] = useState(false);
  const [busyOfficerId, setBusyOfficerId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadZones = async () => {
      setLoadingZones(true);
      try {
        const [zonesRes, eligibleRes] = await Promise.all([
          trafficControlApi.getAllParkingZones(),
          trafficControlApi.getEligibleZoneOfficers(),
        ]);
        setZones(zonesRes.success ? zonesRes.data : []);
        setEligibleOfficers(eligibleRes.success ? eligibleRes.data : []);
      } catch (err: any) {
        setError(err.message || 'Failed to load parking zones.');
      } finally {
        setLoadingZones(false);
      }
    };
    loadZones();
  }, []);

  const loadZoneOfficers = async (zoneId: number) => {
    setLoadingOfficers(true);
    try {
      const res = await trafficControlApi.getZoneOfficers(zoneId);
      setZoneOfficers(res.success ? res.data : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load this zone\'s officer roster.');
    } finally {
      setLoadingOfficers(false);
    }
  };

  const handleSelectZone = (zoneId: number) => {
    setSelectedZoneId(zoneId);
    loadZoneOfficers(zoneId);
  };

  const assignedOfficerIds = new Set(zoneOfficers.map((zo) => zo.officer_id));

  const handleAssign = async (officerId: number) => {
    if (!selectedZoneId) return;
    setBusyOfficerId(officerId);
    setError(null);
    try {
      await trafficControlApi.assignZoneOfficer(selectedZoneId, officerId);
      await loadZoneOfficers(selectedZoneId);
    } catch (err: any) {
      setError(err.message || 'Could not assign this officer. Please try again.');
    } finally {
      setBusyOfficerId(null);
    }
  };

  const handleRemove = async (officerId: number) => {
    if (!selectedZoneId) return;
    setBusyOfficerId(officerId);
    setError(null);
    try {
      await trafficControlApi.removeZoneOfficer(selectedZoneId, officerId);
      await loadZoneOfficers(selectedZoneId);
    } catch (err: any) {
      setError(err.message || 'Could not remove this officer. Please try again.');
    } finally {
      setBusyOfficerId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 p-6">
      <div className="flex items-center space-x-3 mb-6">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <Users className="w-5 h-5 text-gray-900" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Assign Team to Zones</h1>
          <p className="text-sm text-gray-600">Traffic Team</p>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>
      )}

      {/* Zone picker */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm mb-6">
        <h3 className="text-sm font-semibold text-gray-900 mb-3">Choose a Zone</h3>
        {loadingZones ? (
          <div className="flex items-center text-gray-500 text-sm">
            <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading zones...
          </div>
        ) : zones.length === 0 ? (
          <p className="text-sm text-gray-500">No parking zones exist yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {zones.map((z) => (
              <button
                key={z.id}
                onClick={() => handleSelectZone(z.id)}
                className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                  selectedZoneId === z.id
                    ? 'bg-gray-900 text-white border-gray-900'
                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                }`}
              >
                {z.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Team for selected zone */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-900 mb-3">Team</h3>
        {!selectedZoneId ? (
          <p className="text-sm text-gray-500">Pick a zone above to manage its team.</p>
        ) : loadingOfficers ? (
          <div className="flex items-center text-gray-500 text-sm">
            <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading team...
          </div>
        ) : eligibleOfficers.length === 0 ? (
          <p className="text-sm text-gray-500">No one holds the Traffic Unit role yet.</p>
        ) : (
          <div className="space-y-2">
            {eligibleOfficers.map((officer) => {
              const officerId = Number(officer.id);
              const isAssignedHere = assignedOfficerIds.has(officerId);
              const isBusy = busyOfficerId === officerId;
              return (
                <div
                  key={officerId}
                  className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-200"
                >
                  <div>
                    <div className="text-sm font-semibold text-gray-900">
                      {officer.firstname} {officer.lastname}
                    </div>
                    {isAssignedHere && (
                      <div className="text-xs text-emerald-600 mt-0.5">Assigned to this zone</div>
                    )}
                  </div>
                  {isAssignedHere ? (
                    <Button
                      size="sm"
                      disabled={isBusy}
                      className="bg-red-600 hover:bg-red-700 text-white"
                      onClick={() => handleRemove(officerId)}
                    >
                      {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <UserMinus className="w-3.5 h-3.5 mr-1" />}
                      Remove
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      disabled={isBusy}
                      className="bg-gray-900 hover:bg-gray-800 text-white"
                      onClick={() => handleAssign(officerId)}
                    >
                      {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <UserPlus className="w-3.5 h-3.5 mr-1" />}
                      Assign
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default AssignZoneOfficers;
