import React, { useState, useEffect } from 'react';
import { Users, AlertTriangle, CheckCircle, LogOut, RefreshCw, MessageCircle, Bell as BellIcon, Settings as SettingsIcon, AlertCircle } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { transportApi } from '../../services/api';
import { CoordinatorMyRouteResponse } from '../../types';
import NotificationBell from '../../components/notifications/NotificationBell';
import UnitSwitcher from '../../components/units/UnitSwitcher';
import RoleSwitcher from '../../components/layout/RoleSwitcher';
import TeamChat from '../shared/TeamChat';
import NotificationsPage from '../shared/NotificationsPage';
import Settings from '../shared/Settings';
import EmergencyPush from '../shared/EmergencyPush';

// Coordinator has no sidebar layout on web (rendered standalone at
// /coordinator), but rolePermissions.ts's allowedScreens for
// transport_coordinator includes chat/notifications/settings/emergencyPush -
// previously unreachable here. Switches content by ?page= like every other
// role's layout, defaulting to the dashboard itself.
const CoordinatorDashboard: React.FC = () => {
  const { logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const currentPage = new URLSearchParams(location.search).get('page') || 'dashboard';
  const [assignedRoute, setAssignedRoute] = useState<CoordinatorMyRouteResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedCount, setConfirmedCount] = useState<number>(0);
  const [routeStatus, setRouteStatus] = useState<string>('planned');
  const [issueFlag, setIssueFlag] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');
  const [returnExpectedCount, setReturnExpectedCount] = useState<number>(0);
  const [extraRidersCount, setExtraRidersCount] = useState<number>(0);
  const [lastUpdate, setLastUpdate] = useState<string>('');

  // Same labels and button wording as the phone's Coordinator dashboard.
  const ROUTE_STATUS_LABELS: Record<string, string> = {
    planned: 'Planned', active: 'In Transit', loading: 'Loading', pickup_done: 'At Venue',
    return: 'Return Trip', completed: 'Completed', paused: 'Paused',
  };
  const MISSION: Record<string, { label: string; color: string }> = {
    planned: { label: 'Start Mission', color: '#3B82F6' },
    loading: { label: 'Confirm Departure', color: '#F59E0B' },
    active: { label: 'Arrive at Venue', color: '#10B981' },
    pickup_done: { label: 'Start Return Trip', color: '#8B5CF6' },
    return: { label: 'Complete Mission', color: '#111827' },
  };
  const mission = MISSION[assignedRoute?.route_status || ''] || { label: 'Update Status', color: '#3B82F6' };
  const missionLabel = mission.label;
  const missionColor = mission.color;

  useEffect(() => {
    fetchAssignedRoute();
  }, []);

  const fetchAssignedRoute = async () => {
    try {
      const response = await transportApi.getCoordinatorMyRoute();
      if (response.success && response.data) {
        const route = response.data;
        setAssignedRoute(route);
        setConfirmedCount(route.last_submitted_count || route.expected_attendance || 0);
        setReturnExpectedCount(route.expected_attendance || 0);
        setRouteStatus(route.route_status || 'planned');
        setLastUpdate(new Date().toLocaleString());
      }
    } catch (error) {
      console.error('Failed to fetch assigned route:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitUpdate = async () => {
    if (!assignedRoute) return;
    
    setSubmitting(true);
    try {
      await transportApi.submitCoordinatorRouteData(assignedRoute.route_id, {
        confirmed_live_count: confirmedCount,
        route_status: routeStatus,
        issue_flags: issueFlag ? 'issue_reported' : 'none',
        notes: notes,
      });
      
      setLastUpdate(new Date().toLocaleString());
      alert('Update submitted successfully!');
    } catch (error) {
      console.error('Failed to submit update:', error);
      alert('Failed to submit update. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnSubmit = async () => {
    if (!assignedRoute) return;
    
    setSubmitting(true);
    try {
      await transportApi.submitReturnData(assignedRoute.route_id, {
        return_expected_count: returnExpectedCount,
        extra_riders_count: extraRidersCount,
        notes: notes,
      });
      
      alert('Return data submitted successfully!');
    } catch (error) {
      console.error('Failed to submit return data:', error);
      alert('Failed to submit return data. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-100">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  if (!assignedRoute && currentPage === 'dashboard') {
    return (
      <div className="min-h-screen bg-gray-100">
        <header className="bg-white border-b border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between max-w-6xl mx-auto">
            <div className="flex items-center space-x-4">
              <div className="w-10 h-10 bg-primary-500 rounded-lg flex items-center justify-center">
                <Users className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-gray-800">Field Mission</h1>
                <p className="text-sm text-gray-500">Real-time route data entry</p>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <UnitSwitcher />
              <RoleSwitcher />
              <button onClick={() => navigate('/coordinator?page=emergency-push')} className="p-2 text-red-600 hover:bg-red-50 rounded-lg" title="Emergency Push">
                <AlertCircle className="w-5 h-5" />
              </button>
              <button onClick={() => navigate('/coordinator?page=chat')} className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg" title="Team Chat">
                <MessageCircle className="w-5 h-5" />
              </button>
              <button onClick={() => navigate('/coordinator?page=notifications')} className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg" title="Notifications">
                <BellIcon className="w-5 h-5" />
              </button>
              <button onClick={() => navigate('/coordinator?page=settings')} className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg" title="Settings">
                <SettingsIcon className="w-5 h-5" />
              </button>
              <NotificationBell />
              <button
                onClick={() => logout()}
                className="flex items-center space-x-2 px-3 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>
        <div className="max-w-4xl mx-auto p-6">
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8 text-center">
            <Users className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-gray-800 mb-2">No Assigned Route</h2>
            <p className="text-gray-600 mb-4">
              You don't have an assigned route at this time. Please contact your Transport Lead.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between max-w-6xl mx-auto">
          <div className="flex items-center space-x-4">
            <div className="w-10 h-10 bg-primary-500 rounded-lg flex items-center justify-center">
              <Users className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-gray-800">Field Mission</h1>
              <p className="text-sm text-gray-500">Real-time route data entry</p>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <span className="text-sm text-gray-500">
              Last updated: {lastUpdate || 'N/A'}
            </span>
            <UnitSwitcher />
            <RoleSwitcher />
            <button onClick={() => navigate('/coordinator?page=emergency-push')} className="p-2 text-red-600 hover:bg-red-50 rounded-lg" title="Emergency Push">
              <AlertCircle className="w-5 h-5" />
            </button>
            <button onClick={() => navigate('/coordinator?page=chat')} className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg" title="Team Chat">
              <MessageCircle className="w-5 h-5" />
            </button>
            <button onClick={() => navigate('/coordinator?page=notifications')} className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg" title="Notifications">
              <BellIcon className="w-5 h-5" />
            </button>
            <button onClick={() => navigate('/coordinator?page=settings')} className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg" title="Settings">
              <SettingsIcon className="w-5 h-5" />
            </button>
            <NotificationBell />
            <button
              onClick={() => logout()}
              className="flex items-center space-x-2 px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      {currentPage === 'chat' ? (
        <main className="max-w-6xl mx-auto"><TeamChat /></main>
      ) : currentPage === 'notifications' ? (
        <main className="max-w-6xl mx-auto"><NotificationsPage /></main>
      ) : currentPage === 'settings' ? (
        <main className="max-w-6xl mx-auto"><Settings /></main>
      ) : currentPage === 'emergency-push' ? (
        <main className="max-w-6xl mx-auto">
          <EmergencyPush reach="your team, your team lead, your operation's Gideon, plus Admin, QRF and M&E" />
        </main>
      ) : (
      <main className="p-6 max-w-6xl mx-auto">
        {/* Current Task + Route Overview - the phone's Field Mission layout */}
        {assignedRoute && (
          <div className="mb-6 space-y-2">
            <p className="text-sm font-semibold text-gray-500">Current Task</p>
            <button
              onClick={() => document.getElementById('live-count-update')?.scrollIntoView({ behavior: 'smooth' })}
              aria-label={missionLabel}
              className="w-full flex items-center justify-center gap-3 py-4 rounded-2xl text-white font-extrabold text-base hover:opacity-90"
              style={{ backgroundColor: missionColor }}
            >
              {missionLabel}
            </button>
          </div>
        )}

        <div className="mb-6 space-y-3">
          <h2 className="text-xl font-extrabold text-gray-900">Route Overview</h2>
          {assignedRoute ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-bold text-gray-900">{assignedRoute.route_name}</p>
                  <p className="text-xs text-gray-500">KSF-{String(assignedRoute.route_id).padStart(4, '0')} {assignedRoute.venue_name}</p>
                </div>
                <span className="text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">
                  {ROUTE_STATUS_LABELS[assignedRoute.route_status] || assignedRoute.route_status}
                </span>
              </div>
              <p className="text-sm text-gray-600">Pickup {assignedRoute.meeting_point_address} · Window {assignedRoute.pickup_time_window}</p>
              <div className="flex items-center gap-3 bg-gray-50 rounded-xl p-3">
                <span className="w-10 h-10 rounded-lg bg-indigo-100 text-indigo-700 font-extrabold flex items-center justify-center">{confirmedCount}</span>
                <div>
                  <p className="text-sm font-bold text-gray-900">{assignedRoute.program_name}</p>
                  <p className="text-xs text-gray-500">{confirmedCount} passengers · {assignedRoute.expected_attendance} expected</p>
                </div>
              </div>
              <button
                onClick={() => document.getElementById('live-count-update')?.scrollIntoView({ behavior: 'smooth' })}
                aria-label="Capacity Status"
                className="px-4 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-sm font-semibold text-indigo-600"
              >
                Capacity Status
              </button>
            </div>
          ) : (
            <p className="text-center text-sm italic text-gray-500">No route assigned</p>
          )}
        </div>
        {/* Live Count Update */}
        <div id="live-count-update" className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 mb-6">
          <h2 className="text-lg font-bold text-gray-800 mb-4">Live Count Update</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Expected Attendance (from publicity)
              </label>
              <div className="px-4 py-3 bg-gray-50 border border-gray-200 rounded-lg text-gray-600">
                {assignedRoute?.expected_attendance}
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Confirmed Live Count
              </label>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                value={confirmedCount}
                onChange={(e) => setConfirmedCount(parseInt(e.target.value) || 0)}
                className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">Route Status</label>
            <select
              value={routeStatus}
              onChange={(e) => setRouteStatus(e.target.value)}
              className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="planned">Planned</option>
              <option value="active">Active</option>
              <option value="pickup_done">Pickup Completed</option>
            </select>
          </div>

          <div className="mt-4 flex items-center space-x-3">
            <input
              type="checkbox"
              id="issueFlag"
              checked={issueFlag}
              onChange={(e) => setIssueFlag(e.target.checked)}
              className="w-5 h-5 text-primary-500 rounded"
            />
            <label htmlFor="issueFlag" className="text-sm font-medium text-gray-700">
              Report an Issue / Risk
            </label>
          </div>

          <div className="mt-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Add any observations or notes..."
              className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          <button
            onClick={handleSubmitUpdate}
            disabled={submitting}
            className="mt-4 flex items-center space-x-2 px-6 py-3 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-50"
          >
            {submitting ? (
              <RefreshCw className="w-5 h-5 animate-spin" />
            ) : (
              <CheckCircle className="w-5 h-5" />
            )}
            <span>Submit Update</span>
          </button>
        </div>

        {/* Return Data Section - Show when pickup is done */}
        {routeStatus === 'pickup_done' && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 mb-6">
            <h2 className="text-lg font-bold text-gray-800 mb-4">Return Transportation Data</h2>
            <p className="text-sm text-gray-600 mb-4">
              Enter return trip information once pickup is complete.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Expected Return Count
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={returnExpectedCount}
                  onChange={(e) => setReturnExpectedCount(parseInt(e.target.value) || 0)}
                  className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Extra Riders Count
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={extraRidersCount}
                  onChange={(e) => setExtraRidersCount(parseInt(e.target.value) || 0)}
                  className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">Return Notes</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Any notes for return trip..."
                className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>

            <button
              onClick={handleReturnSubmit}
              disabled={submitting}
              className="mt-4 flex items-center space-x-2 px-6 py-3 bg-orange-500 text-white rounded-lg hover:bg-orange-600 disabled:opacity-50"
            >
              {submitting ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : (
                <CheckCircle className="w-5 h-5" />
              )}
              <span>Submit Return Data</span>
            </button>
          </div>
        )}

        {/* Issue Reporting Card */}
        {issueFlag && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-6">
            <div className="flex items-start space-x-3">
              <AlertTriangle className="w-6 h-6 text-red-500 flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="font-semibold text-red-700">Issue Reported</h3>
                <p className="text-sm text-red-600 mt-1">
                  An issue has been flagged for this route. The Transport Lead has been notified.
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
      )}
    </div>
  );
};

export default CoordinatorDashboard;
