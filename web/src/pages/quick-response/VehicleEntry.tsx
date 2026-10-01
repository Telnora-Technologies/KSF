import React, { useEffect, useState } from 'react';
import { Car, Loader2, PlusCircle, LogOut as ExitIcon } from 'lucide-react';
import Button from '../../components/ui/Button';
import { parkingApi, ApiParkingRecord } from '../../services/api';

const SUB_ZONES = ['A', 'B', 'C', 'OVERFLOW', 'DROP_OFF'] as const;

const formatSubZone = (zone: string) => (zone === 'DROP_OFF' ? 'Drop-off' : zone);

// Web equivalent of frontend/src/features/qrf/screens/LiveVehicleEntryScreen.tsx
// - QRF's vehicle/parking entry logging had no web page at all. Covers
// viewing currently-parked vehicles, logging a new arrival, and marking a
// vehicle exited, using the same /parking endpoints the phone app uses
// (parkingApi already wraps these - createTrafficRecord/getCurrentParking/
// updateStatus - from the earlier Traffic Unit web build).
const VehicleEntry: React.FC = () => {
  const [parkedVehicles, setParkedVehicles] = useState<ApiParkingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showLogForm, setShowLogForm] = useState(false);
  const [logPlate, setLogPlate] = useState('');
  const [logSubZone, setLogSubZone] = useState<(typeof SUB_ZONES)[number]>('A');
  const [isRecording, setIsRecording] = useState(false);
  const [exitingId, setExitingId] = useState<number | null>(null);

  const loadParked = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await parkingApi.getCurrentParking('TRAFFIC');
      setParkedVehicles(res.success ? res.data?.data || [] : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load currently parked vehicles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadParked();
  }, []);

  const pending = parkedVehicles.filter((v) => v.status === 'ARRIVED').length;
  const parked = parkedVehicles.filter((v) => v.status === 'PARKED').length;

  const handleLogVehicle = async () => {
    setIsRecording(true);
    setError(null);
    try {
      await parkingApi.createTrafficRecord({
        sub_zone: logSubZone,
        plate_number: logPlate.trim(),
        handled_by: '',
      });
      setLogPlate('');
      setShowLogForm(false);
      loadParked();
    } catch (err: any) {
      setError(err.message || 'Could not log this vehicle.');
    } finally {
      setIsRecording(false);
    }
  };

  const handleMarkExited = async (id: number) => {
    setExitingId(id);
    setError(null);
    try {
      await parkingApi.updateStatus(id, { status: 'EXITED' });
      loadParked();
    } catch (err: any) {
      setError(err.message || 'Could not mark this vehicle as exited.');
    } finally {
      setExitingId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
            <Car className="w-5 h-5 text-gray-900" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Vehicle Entry</h1>
        </div>
        <Button
          className="bg-gray-900 hover:bg-gray-800 text-white"
          onClick={() => setShowLogForm((s) => !s)}
        >
          <PlusCircle className="w-4 h-4 mr-2" />
          {showLogForm ? 'Cancel' : 'Log Vehicle'}
        </Button>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="text-2xl font-bold text-gray-900 mb-1">{pending}</div>
          <div className="text-sm text-gray-600">Awaiting (Arrived)</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="text-2xl font-bold text-gray-900 mb-1">{parked}</div>
          <div className="text-sm text-gray-600">Parked</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="text-2xl font-bold text-gray-900 mb-1">{parkedVehicles.length}</div>
          <div className="text-sm text-gray-600">Total Currently Parked</div>
        </div>
      </div>

      {/* Log form */}
      {showLogForm && (
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm mb-6">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Log a Vehicle</h3>
          <div className="mb-4">
            <label className="block text-xs font-medium text-gray-600 mb-1">Plate number (optional)</label>
            <input
              type="text"
              value={logPlate}
              onChange={(e) => setLogPlate(e.target.value.toUpperCase())}
              placeholder="e.g. ABC-123XY"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="mb-4">
            <label className="block text-xs font-medium text-gray-600 mb-2">Sub-zone</label>
            <div className="flex flex-wrap gap-2">
              {SUB_ZONES.map((zone) => (
                <button
                  key={zone}
                  onClick={() => setLogSubZone(zone)}
                  className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                    logSubZone === zone
                      ? 'bg-gray-900 text-white border-gray-900'
                      : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  {formatSubZone(zone)}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              className="text-gray-700 border-gray-300"
              onClick={() => { setShowLogForm(false); setLogPlate(''); }}
              disabled={isRecording}
            >
              Cancel
            </Button>
            <Button
              className="bg-gray-900 hover:bg-gray-800 text-white"
              onClick={handleLogVehicle}
              disabled={isRecording}
            >
              {isRecording ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Log Arrival
            </Button>
          </div>
        </div>
      )}

      {/* Currently parked */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h3 className="text-sm font-semibold text-gray-900">Currently Parked</h3>
        </div>
        {loading ? (
          <div className="flex items-center justify-center p-8 text-gray-500">
            <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading...
          </div>
        ) : parkedVehicles.length === 0 ? (
          <p className="p-6 text-sm text-gray-500 text-center">No vehicles currently parked.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {parkedVehicles.map((p) => (
              <div key={p.id} className="flex items-center justify-between px-6 py-4">
                <div className="flex items-center space-x-4">
                  <div className="bg-gray-100 rounded-lg px-3 py-2 font-mono font-bold text-sm text-gray-900">
                    {p.plate_number || '—'}
                  </div>
                  <div>
                    <div className="text-sm font-medium text-gray-900">Zone {formatSubZone(p.sub_zone)}</div>
                    <div className="text-xs text-gray-500">
                      {p.handled_by ? `${p.handled_by} · ` : ''}{new Date(p.time_in).toLocaleTimeString()}
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${p.status === 'PARKED' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                    {p.status}
                  </span>
                </div>
                <Button
                  size="sm"
                  className="bg-red-600 hover:bg-red-700 text-white"
                  disabled={exitingId === p.id}
                  onClick={() => handleMarkExited(p.id)}
                >
                  {exitingId === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <ExitIcon className="w-3.5 h-3.5 mr-1" />}
                  Exit
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default VehicleEntry;
