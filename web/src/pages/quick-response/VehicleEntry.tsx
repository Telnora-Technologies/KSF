import React, { useEffect, useState } from 'react';
import { Car, Loader2, PlusCircle, LogOut as ExitIcon, Search } from 'lucide-react';
import { parkingApi, trafficControlApi, ApiParkingRecord, ApiVehicleRegistration } from '../../services/api';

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
  const [vehicles, setVehicles] = useState<ApiVehicleRegistration[]>([]);
  const [searchPlate, setSearchPlate] = useState('');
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

  const loadVehicles = () => {
    trafficControlApi.getAllVehicles()
      .then((res) => setVehicles(res.success ? res.data || [] : []))
      .catch(() => setVehicles([]));
  };

  useEffect(() => {
    loadParked();
    loadVehicles();
  }, []);

  // The phone reads status/owner_name off each vehicle record; the server's
  // vehicle record carries neither today, so Awaiting is every vehicle and
  // Cleared is 0 - same numbers the phone shows.
  const statusOf = (v: any): string => v.status || 'pending';
  const pending = vehicles.filter((v) => statusOf(v) === 'pending').length;
  const approved = vehicles.filter((v) => statusOf(v) === 'cleared').length;
  const filteredVehicles = vehicles.filter((v) => !searchPlate.trim() || v.plate_number?.toLowerCase().includes(searchPlate.trim().toLowerCase()));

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

  const statBox = (count: number, label: string, color: string) => (
    <div className="flex-1 bg-white rounded-xl border border-gray-200 p-4 text-center shadow-sm">
      <div className="text-2xl font-extrabold" style={{ color }}>{count}</div>
      <div className="text-xs text-gray-500 mt-1">{label}</div>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 p-6">
      <div className="flex items-center space-x-3 mb-6">
        <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
          <Car className="w-5 h-5 text-blue-700" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Vehicle Entry</h1>
          <p className="text-sm text-gray-600">Force Access Log</p>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>
      )}

      <div className="flex gap-3 mb-6">
        {statBox(pending, 'Awaiting', '#F59E0B')}
        {statBox(approved, 'Cleared', '#10B981')}
        {statBox(vehicles.length, 'Total Logs', '#3B82F6')}
      </div>

      <h2 className="text-lg font-bold text-gray-900 mb-3">Parking Check-In / Out</h2>
      <div className="mb-8">
        {!showLogForm ? (
          <button
            onClick={() => setShowLogForm(true)}
            className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl py-3 mb-4"
          >
            <PlusCircle className="w-4 h-4" /> Log Vehicle
          </button>
        ) : (
          <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
            <input
              type="text"
              value={logPlate}
              onChange={(e) => setLogPlate(e.target.value.toUpperCase())}
              placeholder="Plate number (optional)"
              className="w-full px-3 py-2.5 mb-3 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="flex flex-wrap gap-2 mb-4">
              {SUB_ZONES.map((zone) => (
                <button
                  key={zone}
                  onClick={() => setLogSubZone(zone)}
                  className={`px-3 py-2 rounded-full text-xs font-semibold border ${
                    logSubZone === zone
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  {formatSubZone(zone)}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => { setShowLogForm(false); setLogPlate(''); }}
                disabled={isRecording}
                className="flex-1 border border-gray-300 bg-white text-gray-800 font-semibold text-sm rounded-lg py-3"
              >
                Cancel
              </button>
              <button
                onClick={handleLogVehicle}
                disabled={isRecording}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-lg py-3 disabled:opacity-70 flex items-center justify-center"
              >
                {isRecording ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Log Arrival'}
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center p-4"><Loader2 className="w-5 h-5 animate-spin text-gray-500" /></div>
        ) : parkedVehicles.length === 0 ? (
          <p className="text-center text-gray-500 p-5">No vehicles currently parked</p>
        ) : (
          <div className="space-y-2.5">
            {parkedVehicles.map((p) => (
              <div key={p.id} className="flex items-center bg-white rounded-2xl border border-gray-200 p-3">
                <div className="bg-gray-200 rounded-lg px-3 py-2 mr-3 font-extrabold text-sm text-gray-900">
                  {p.plate_number || 'â€”'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] font-bold text-gray-900">Zone {formatSubZone(p.sub_zone)}</div>
                  <div className="text-[11px] text-gray-500 mt-0.5">{p.handled_by} â€¢ {new Date(p.time_in).toLocaleTimeString()}</div>
                </div>
                <button
                  onClick={() => handleMarkExited(p.id)}
                  disabled={exitingId === p.id}
                  className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-lg px-3.5 py-2 flex items-center gap-1 disabled:opacity-70"
                >
                  {exitingId === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ExitIcon className="w-3.5 h-3.5" />}
                  Exit
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <h2 className="text-lg font-bold text-gray-900 mb-3">Real-time Entry Feed</h2>
      <div className="relative mb-4">
        <Search className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          type="text"
          placeholder="Filter by plate..."
          value={searchPlate}
          onChange={(e) => setSearchPlate(e.target.value)}
          className="w-full pl-12 pr-4 h-12 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>
      {filteredVehicles.length === 0 ? (
        <p className="text-center text-gray-500 p-5">No vehicles match "{searchPlate}"</p>
      ) : (
        <div className="space-y-2.5">
          {filteredVehicles.slice(0, 10).map((v) => {
            const status = statusOf(v);
            const badge = status === 'cleared' ? 'bg-green-100 text-green-700' : status === 'blocked' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700';
            return (
              <div key={v.id} className="flex items-center bg-white rounded-2xl border border-gray-200 p-3">
                <div className="bg-gray-200 rounded-lg px-3 py-2 mr-3 font-extrabold text-sm text-gray-900">{v.plate_number}</div>
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] font-bold text-gray-900">{(v as any).owner_name || v.owner?.name}</div>
                  <div className="text-[11px] text-gray-500 mt-0.5">{v.make} â€¢ {new Date(v.created_at).toLocaleTimeString()}</div>
                </div>
                <span className={`px-2 py-0.5 rounded text-xs font-medium uppercase ${badge}`}>{status}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default VehicleEntry;
