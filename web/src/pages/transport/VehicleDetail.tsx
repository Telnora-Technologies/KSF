import React, { useEffect, useState, useCallback } from 'react';
import { ArrowLeft, Truck, Flag, Clock } from 'lucide-react';
import { transportApi } from '../../services/api';
import { TransportFleetVehicle, VehicleHistoryView } from '../../types';

interface VehicleDetailProps {
  vehicleId: number;
  onBack: () => void;
}

const VehicleDetail: React.FC<VehicleDetailProps> = ({ vehicleId, onBack }) => {
  const [vehicle, setVehicle] = useState<TransportFleetVehicle | null>(null);
  const [history, setHistory] = useState<VehicleHistoryView | null>(null);
  const [loading, setLoading] = useState(true);
  const [flagging, setFlagging] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      const [vehicleRes, historyRes] = await Promise.all([
        transportApi.getTransportVehicleById(vehicleId),
        transportApi.getTransportVehicleHistory(vehicleId),
      ]);
      if (vehicleRes.success) setVehicle(vehicleRes.data);
      if (historyRes.success) setHistory(historyRes.data);
    } catch (error) {
      console.error('Failed to load vehicle detail:', error);
    } finally {
      setLoading(false);
    }
  }, [vehicleId]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleFlagForReview = async () => {
    if (!vehicle) return;
    if (!window.confirm('Flag this vehicle for maintenance/fleet review?')) return;
    setFlagging(true);
    try {
      const flagNote = `[FLAGGED FOR REVIEW ${new Date().toLocaleDateString()}]`;
      const existingNotes = vehicle.notes || '';
      await transportApi.updateTransportVehicle(vehicleId, {
        notes: existingNotes ? `${existingNotes}\n${flagNote}` : flagNote,
      });
      await fetchAll();
    } catch (error) {
      console.error('Failed to flag vehicle:', error);
      alert('Failed to flag vehicle. Please try again.');
    } finally {
      setFlagging(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  if (!vehicle) {
    return (
      <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
        <p className="text-gray-500">Vehicle not found.</p>
        <button onClick={onBack} className="mt-4 px-4 py-2 bg-primary-500 text-white rounded-lg">Back to Fleet</button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3">
          <button onClick={onBack} className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">{vehicle.plate_number}</h1>
            <p className="text-gray-600">{vehicle.make} {vehicle.model} &middot; {vehicle.vehicle_type}</p>
          </div>
        </div>
        <button
          onClick={handleFlagForReview}
          disabled={flagging}
          className="flex items-center space-x-2 px-4 py-2 bg-amber-500 text-white rounded-lg hover:bg-amber-600 disabled:opacity-60"
        >
          <Flag className="w-4 h-4" />
          <span>{flagging ? 'Flagging...' : 'Flag for Review'}</span>
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Vehicle Details</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div>
            <p className="text-gray-500">Year</p>
            <p className="font-medium text-gray-700">{vehicle.year || '-'}</p>
          </div>
          <div>
            <p className="text-gray-500">Color</p>
            <p className="font-medium text-gray-700">{vehicle.color || '-'}</p>
          </div>
          <div>
            <p className="text-gray-500">Capacity</p>
            <p className="font-medium text-gray-700">{vehicle.capacity} seats</p>
          </div>
          <div>
            <p className="text-gray-500">Driver</p>
            <p className="font-medium text-gray-700">{vehicle.driver_name || 'Not assigned'}</p>
          </div>
        </div>
        {vehicle.notes && (
          <div className="mt-4 p-3 bg-gray-50 rounded-lg">
            <p className="text-xs text-gray-500 mb-1">Notes</p>
            <p className="text-sm text-gray-700 whitespace-pre-wrap">{vehicle.notes}</p>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Assignment History</h3>
        {history?.assignments.length ? (
          <div className="space-y-2">
            {history.assignments.map((item) => (
              <div key={item.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                <div className="flex items-center space-x-3">
                  <Truck className="w-4 h-4 text-gray-400" />
                  <div>
                    <p className="text-sm font-medium text-gray-700">{item.route_name} &middot; {item.program_name}</p>
                    <p className="text-xs text-gray-500 flex items-center space-x-1">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(item.assigned_at).toLocaleString()}</span>
                    </p>
                  </div>
                </div>
                <span className={`text-xs px-2 py-1 rounded-full ${item.completed_at ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}`}>
                  {item.completed_at ? 'Completed' : item.status.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-gray-500">No assignment history for this vehicle yet.</p>
        )}
      </div>
    </div>
  );
};

export default VehicleDetail;
