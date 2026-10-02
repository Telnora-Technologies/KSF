import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Route,
  Truck,
  Users,
  AlertTriangle,
  Clock,
  CheckCircle,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  Car,
} from 'lucide-react';
import { transportApi } from '../../services/api';
import { TransportDashboardOverview, TransportProgram, TransportAlert, VehicleRequest, TransportFleetVehicle } from '../../types';
import EmergencyAlertButton from '../shared/EmergencyAlertButton';

const TransportDashboard: React.FC = () => {
  const [stats, setStats] = useState<TransportDashboardOverview | null>(null);
  const [programs, setPrograms] = useState<TransportProgram[]>([]);
  const [alerts, setAlerts] = useState<TransportAlert[]>([]);
  const [pendingRequests, setPendingRequests] = useState<VehicleRequest[]>([]);
  const [activeVehicles, setActiveVehicles] = useState<TransportFleetVehicle[]>([]);
  const [fulfillingId, setFulfillingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  useEffect(() => {
    fetchDashboard();
  }, []);

  const fetchDashboard = async () => {
    try {
      const [statsRes, programsRes, pendingRes, vehiclesRes] = await Promise.all([
        transportApi.getTransportDashboardOverview(),
        transportApi.getAllTransportPrograms(),
        transportApi.getPendingVehicleRequests(),
        transportApi.getAllTransportVehicles(),
      ]);

      if (statsRes.success) {
        setStats(statsRes.data);
      }

      if (pendingRes.success) {
        setPendingRequests(pendingRes.data || []);
      }

      if (vehiclesRes.success) {
        setActiveVehicles((vehiclesRes.data || []).filter((v) => v.is_active));
      }

      if (programsRes.success && programsRes.data) {
        const activePrograms = programsRes.data.filter(
          (p) => p.status !== 'closed'
        );
        setPrograms(activePrograms);

        if (activePrograms.length > 0) {
          const firstProgramId = activePrograms[0].id;
          const alertsRes = await transportApi.getProgramAlerts(firstProgramId);
          if (alertsRes.success) {
            setAlerts(alertsRes.data || []);
          }
        }
      }
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
    } finally {
      setLoading(false);
      setLastUpdated(new Date().toLocaleTimeString());
    }
  };

  const handleFulfillRequest = async (request: VehicleRequest) => {
    const stillNeeded = request.requested_count - request.fulfilled_count;
    const vehicleIds = activeVehicles.slice(0, stillNeeded).map((v) => v.id);
    if (vehicleIds.length < stillNeeded) {
      alert(`This request needs ${stillNeeded} vehicle(s), but only ${vehicleIds.length} are currently active in the fleet.`);
      return;
    }
    setFulfillingId(request.id);
    try {
      await transportApi.fulfillVehicleRequest(request.id, vehicleIds);
      fetchDashboard();
    } catch (error) {
      console.error('Failed to fulfill vehicle request:', error);
      alert('Failed to fulfill this request. Please try again.');
    } finally {
      setFulfillingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  const statCards = [
    {
      title: 'Active Programs',
      value: stats?.active_programs || 0,
      icon: Calendar,
      color: 'bg-blue-500',
      change: programs.length > 0 ? `${programs.length} in progress` : 'No active programs',
      trend: programs.length > 0 ? 'up' : 'stable',
    },
    {
      title: 'Active Routes',
      value: stats?.active_routes || 0,
      icon: Route,
      color: 'bg-green-500',
      change: `${stats?.active_routes || 0} in progress`,
      trend: 'stable',
    },
    {
      title: 'Available Vehicles',
      value: `${stats?.available_vehicles || 0}/${stats?.total_vehicles || 0}`,
      icon: Truck,
      color: 'bg-purple-500',
      change: `${stats?.available_vehicles || 0} ready`,
      trend: 'stable',
    },
    {
      title: 'Active Alerts',
      value: stats?.active_alerts || 0,
      icon: AlertTriangle,
      color: (stats?.active_alerts || 0) > 0 ? 'bg-red-500' : 'bg-gray-500',
      change: (stats?.active_alerts || 0) > 0 ? 'Requires attention' : 'All clear',
      trend: (stats?.active_alerts || 0) > 0 ? 'down' : 'stable',
    },
    {
      title: 'Pickups Completed',
      value: stats?.total_pickup_completed?.toLocaleString() || '0',
      icon: CheckCircle,
      color: 'bg-teal-500',
      change: 'Today',
      trend: 'up',
    },
    {
      title: 'Return Completed',
      value: stats?.total_return_completed?.toLocaleString() || '0',
      icon: ArrowDownRight,
      color: 'bg-orange-500',
      change: 'Today',
      trend: 'up',
    },
    {
      title: 'Coordinators',
      value: stats?.total_coordinators || 0,
      icon: Users,
      color: 'bg-indigo-500',
      change: 'On duty',
      trend: 'stable',
    },
    {
      title: 'Upcoming Shifts',
      value: stats?.upcoming_shifts || 0,
      icon: Clock,
      color: 'bg-pink-500',
      change: 'Next 24 hours',
      trend: 'stable',
    },
  ];

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'planned': return 'bg-gray-100 text-gray-700';
      case 'pickup_active': return 'bg-green-100 text-green-700';
      case 'return_active': return 'bg-orange-100 text-orange-700';
      case 'closed': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  const getAlertSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return 'bg-red-50 border-red-200 text-red-700';
      case 'high': return 'bg-orange-50 border-orange-200 text-orange-700';
      case 'medium': return 'bg-yellow-50 border-yellow-200 text-yellow-700';
      case 'low': return 'bg-blue-50 border-blue-200 text-blue-700';
      default: return 'bg-gray-50 border-gray-200 text-gray-700';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Transport Dashboard</h1>
          <p className="text-gray-600">Real-time overview of transport operations</p>
        </div>
        <div className="flex items-center space-x-4">
          <span className="text-sm text-gray-500">
            Last updated: {lastUpdated}
          </span>
          <button
            onClick={fetchDashboard}
            className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <EmergencyAlertButton basePath="/transport" />

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {statCards.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <div 
              key={index}
              className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 hover:shadow-md transition-shadow"
            >
              <div className="flex items-center justify-between">
                <div className={`p-3 rounded-lg ${stat.color}`}>
                  <Icon className="w-6 h-6 text-white" />
                </div>
                {stat.trend === 'up' && (
                  <ArrowUpRight className="w-4 h-4 text-green-500" />
                )}
                {stat.trend === 'down' && (
                  <ArrowDownRight className="w-4 h-4 text-red-500" />
                )}
              </div>
              <div className="mt-4">
                <h3 className="text-3xl font-bold text-gray-800">{stat.value}</h3>
                <p className="text-sm font-medium text-gray-600 mt-1">{stat.title}</p>
                <p className="text-xs text-gray-400 mt-1">{stat.change}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pending Vehicle Requests */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Pending Vehicle Requests ({pendingRequests.length})</h3>
        {pendingRequests.length === 0 ? (
          <p className="text-gray-500 text-center py-8">No pending vehicle requests</p>
        ) : (
          <div className="space-y-3">
            {pendingRequests.map((request) => (
              <div key={request.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                <div className="flex items-start space-x-3">
                  <Car className="w-5 h-5 text-primary-500 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-gray-700">
                      {request.route?.name || `Route #${request.route_id}`} needs {request.requested_count - request.fulfilled_count} vehicle(s)
                    </p>
                    <p className="text-xs text-gray-500">
                      {request.notes || `Requested by ${request.coordinator ? `${request.coordinator.firstname} ${request.coordinator.lastname}` : 'coordinator'}`}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => handleFulfillRequest(request)}
                  disabled={fulfillingId === request.id}
                  className="px-3 py-1 bg-primary-500 text-white rounded-lg text-sm hover:bg-primary-600 disabled:opacity-60"
                >
                  {fulfillingId === request.id ? 'Fulfilling...' : 'Fulfill'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick Actions & Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Active Programs */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Active Programs</h3>
          {programs.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No active programs</p>
          ) : (
            <div className="space-y-4">
              {programs.slice(0, 5).map((program) => (
                <div key={program.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center space-x-3">
                    <div className={`w-2 h-2 rounded-full ${
                      program.status === 'pickup_active' ? 'bg-green-500' : 
                      program.status === 'return_active' ? 'bg-orange-500' : 'bg-yellow-500'
                    }`}></div>
                    <span className="font-medium text-gray-700">{program.name}</span>
                  </div>
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(program.status)}`}>
                    {program.status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Alerts */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Recent Alerts</h3>
          {alerts.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No active alerts</p>
          ) : (
            <div className="space-y-3">
              {alerts.slice(0, 4).map((alert) => (
                <div 
                  key={alert.id}
                  className={`p-3 rounded-lg flex items-start space-x-3 ${getAlertSeverityColor(alert.severity)}`}
                >
                  <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm font-medium">{alert.title}</p>
                    {alert.description && (
                      <p className="text-xs mt-1 opacity-75">{alert.description}</p>
                    )}
                    <p className="text-xs mt-1 opacity-50">
                      {new Date(alert.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Program Details */}
      {programs.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Program Venues</h3>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-left text-sm text-gray-500 border-b">
                  <th className="pb-3 font-medium">Program</th>
                  <th className="pb-3 font-medium">Venue</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium">Pickup Window</th>
                  <th className="pb-3 font-medium">Return Window</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {programs.map((program) => (
                  <tr key={program.id} className="text-sm">
                    <td className="py-3 font-medium text-gray-700">{program.name}</td>
                    <td className="py-3 text-gray-600">{program.venue_name}</td>
                    <td className="py-3">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(program.status)}`}>
                        {program.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 text-gray-600">{program.pickup_window}</td>
                    <td className="py-3 text-gray-600">{program.return_window}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default TransportDashboard;
