import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { MapPin, Bus, CheckCircle, RefreshCw, Users as UsersIcon } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import ForYouCard from '../../components/shared/ForYouCard';
import { GuideCard } from '../../components/shared/AttendanceCard';
import { transportApi } from '../../services/api';
import { ConductorRoute, ConductorVehicleAssignment, VehicleAssignmentStatus } from '../../types';

// Mirrors frontend/src/features/transport/screens/ConductorDashboardScreen.tsx:
// a single conductor dashboard covering my route/vehicle assignments, the
// vehicles running my route, a self check-in action, and an end-of-trip
// status + headcount report.

const STATUS_FLOW: VehicleAssignmentStatus[] = [
  'assigned',
  'dispatched',
  'arrived_pickup',
  'loading',
  'departed_pickup',
  'arrived_venue',
  'return_loading',
  'return_departed',
  'return_completed',
];

const STATUS_LABELS: Record<VehicleAssignmentStatus, string> = {
  assigned: 'Assigned',
  dispatched: 'Dispatched',
  arrived_pickup: 'Arrived at Pickup',
  loading: 'Loading Passengers',
  departed_pickup: 'Departed Pickup',
  arrived_venue: 'Arrived at Venue',
  return_loading: 'Loading for Return',
  return_departed: 'Departed for Return',
  return_completed: 'Return Completed',
};

const getNextStatus = (status: VehicleAssignmentStatus): VehicleAssignmentStatus | null => {
  const idx = STATUS_FLOW.indexOf(status);
  if (idx === -1 || idx === STATUS_FLOW.length - 1) return null;
  return STATUS_FLOW[idx + 1];
};

const ConductorDashboard: React.FC = () => {
  const { user } = useAuth();

  const [myRoutes, setMyRoutes] = useState<ConductorRoute[]>([]);
  const [assignments, setAssignments] = useState<ConductorVehicleAssignment[]>([]);
  const [routeVehicles, setRouteVehicles] = useState<ConductorVehicleAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingInId, setCheckingInId] = useState<number | null>(null);
  const [submittingId, setSubmittingId] = useState<number | null>(null);
  const [headcountDrafts, setHeadcountDrafts] = useState<Record<number, string>>({});
  const [notesDrafts, setNotesDrafts] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);

  const myRoute = myRoutes[0];

  const fetchAll = useCallback(async () => {
    try {
      setError(null);
      const [routesRes, assignmentsRes] = await Promise.all([
        transportApi.getMyConductorRoutes(),
        transportApi.getMyConductorAssignments(),
      ]);

      const routes = routesRes.success ? routesRes.data || [] : [];
      setMyRoutes(routes);
      setAssignments(assignmentsRes.success ? assignmentsRes.data || [] : []);

      const firstRouteId = routes[0]?.route_id;
      if (firstRouteId) {
        const vehiclesRes = await transportApi.getConductorRouteVehicles(firstRouteId);
        setRouteVehicles(vehiclesRes.success ? vehiclesRes.data || [] : []);
      } else {
        setRouteVehicles([]);
      }
    } catch (err) {
      console.error('Failed to load conductor dashboard:', err);
      setError('Failed to load your assignments. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const activeAssignments = useMemo(
    () => assignments.filter((a) => a.status !== 'return_completed'),
    [assignments]
  );

  const handleCheckIn = async (assignmentId: number) => {
    setCheckingInId(assignmentId);
    try {
      await transportApi.checkInConductor(assignmentId);
      await fetchAll();
    } catch (err) {
      console.error('Check-in failed:', err);
      alert('Could not check in. Please try again.');
    } finally {
      setCheckingInId(null);
    }
  };

  const handleAdvanceStatus = async (assignment: ConductorVehicleAssignment) => {
    const nextStatus = getNextStatus(assignment.status);
    if (!nextStatus || nextStatus === 'assigned') return;

    const headcountStr = headcountDrafts[assignment.id];
    const headcount = headcountStr !== undefined && headcountStr !== '' ? parseInt(headcountStr, 10) : undefined;
    const notes = notesDrafts[assignment.id];

    setSubmittingId(assignment.id);
    try {
      await transportApi.submitConductorReport(assignment.id, { status: nextStatus, headcount, notes });
      await fetchAll();
    } catch (err) {
      console.error('Report submission failed:', err);
      alert('Could not submit your report. Please try again.');
    } finally {
      setSubmittingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="w-8 h-8 animate-spin text-primary-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">My Vehicle</h1>
        <p className="text-sm text-gray-500 mt-1">Your route, vehicle assignments, and trip reporting.</p>
      </div>

      <GuideCard />

      <ForYouCard />

      {error && (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      )}

      {/* My Route */}
      <div data-tour="trn.my_route" className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h2 className="text-lg font-bold text-gray-800 mb-4">My Route</h2>
        {!myRoute ? (
          <p className="text-center text-gray-500 py-6">Not rostered onto a route right now.</p>
        ) : (
          <>
            <div className="flex items-start space-x-3 mb-4">
              <div className="p-2 bg-blue-100 rounded-lg">
                <MapPin className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-sm text-gray-500">Route Name</p>
                <p className="font-semibold text-gray-800">{myRoute.route?.name || `Route #${myRoute.route_id}`}</p>
              </div>
            </div>

            {routeVehicles.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No vehicles assigned to this route yet.</p>
            ) : (
              <div className="space-y-3">
                {routeVehicles.map((v) => {
                  const isMe = v.conductor_id != null && String(v.conductor_id) === String(user?.id);
                  return (
                    <div key={v.id} className="border border-gray-200 rounded-lg p-4 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-gray-800">
                          {v.vehicle?.make} {v.vehicle?.model}
                        </p>
                        <p className="text-sm text-gray-500">{v.vehicle?.plate_number}</p>
                        {v.vehicle?.driver_name && (
                          <p className="text-sm text-gray-500">
                            Driver: {v.vehicle.driver_name}
                            {v.vehicle.driver_phone ? ` · ${v.vehicle.driver_phone}` : ''}
                          </p>
                        )}
                      </div>
                      {isMe ? (
                        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-800">
                          YOU'RE HERE
                        </span>
                      ) : (
                        <button
                          onClick={() => handleCheckIn(v.id)}
                          data-tour="trn.board_vehicle"
                          disabled={checkingInId === v.id}
                          className="flex items-center space-x-2 px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-50"
                        >
                          {checkingInId === v.id ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <CheckCircle className="w-4 h-4" />
                          )}
                          <span>I&apos;m on this vehicle</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Assigned Vehicles / End-of-Trip Report */}
      <div data-tour="trn.assigned_vehicles" className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h2 className="text-lg font-bold text-gray-800 mb-4">Assigned Vehicles</h2>
        {activeAssignments.length === 0 ? (
          <p className="text-center text-gray-500 py-6">No active vehicle assignment.</p>
        ) : (
          <div className="space-y-4">
            {activeAssignments.map((assignment) => {
              const nextStatus = getNextStatus(assignment.status);
              const isReportStage = nextStatus === 'return_completed';
              return (
                <div key={assignment.id} className="border border-gray-200 rounded-lg p-4">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center space-x-2">
                      <Bus className="w-5 h-5 text-gray-400" />
                      <div>
                        <p className="font-semibold text-gray-800">
                          {assignment.vehicle?.make} {assignment.vehicle?.model}
                        </p>
                        <p className="text-xs text-gray-500">{assignment.vehicle?.plate_number}</p>
                      </div>
                    </div>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                      {STATUS_LABELS[assignment.status]}
                    </span>
                  </div>

                  <p className="text-sm text-gray-500 mb-3">
                    {assignment.route?.name || `Route #${assignment.route_id}`}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-3">
                    <div data-tour="trn.headcount">
                      <label className="flex items-center text-sm font-medium text-gray-700 mb-1">
                        <UsersIcon className="w-4 h-4 mr-1" /> Current Headcount
                      </label>
                      <input
                        type="number"
                        min="0"
                        inputMode="numeric"
                        placeholder={assignment.headcount != null ? String(assignment.headcount) : '0'}
                        value={headcountDrafts[assignment.id] ?? ''}
                        onChange={(e) =>
                          setHeadcountDrafts((prev) => ({ ...prev, [assignment.id]: e.target.value.replace(/[^0-9]/g, '') }))
                        }
                        className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                  </div>

                  {isReportStage && (
                    <div className="mb-3">
                      <label className="block text-sm font-medium text-gray-700 mb-1">End-of-Trip Notes</label>
                      <textarea
                        rows={2}
                        placeholder="Any notes for this trip..."
                        value={notesDrafts[assignment.id] ?? ''}
                        onChange={(e) => setNotesDrafts((prev) => ({ ...prev, [assignment.id]: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                  )}

                  {nextStatus && nextStatus !== 'assigned' ? (
                    <button
                      onClick={() => handleAdvanceStatus(assignment)}
                      data-tour="trn.advance_status"
                      disabled={submittingId === assignment.id}
                      className={`flex items-center justify-center space-x-2 w-full px-4 py-2 rounded-lg text-white disabled:opacity-50 ${
                        isReportStage ? 'bg-orange-500 hover:bg-orange-600' : 'bg-green-600 hover:bg-green-700'
                      }`}
                    >
                      {submittingId === assignment.id ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle className="w-4 h-4" />
                      )}
                      <span>{isReportStage ? 'Submit End-of-Trip Report' : `Mark as ${STATUS_LABELS[nextStatus]}`}</span>
                    </button>
                  ) : (
                    <p className="text-center text-sm font-medium text-gray-500 py-2">Trip completed</p>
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

export default ConductorDashboard;
