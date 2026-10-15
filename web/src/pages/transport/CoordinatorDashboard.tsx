import React, { useState, useEffect } from 'react';
import { Users, AlertTriangle, CheckCircle, LogOut, RefreshCw, MessageCircle, Bell as BellIcon, Settings as SettingsIcon, AlertCircle, Paperclip, Send, Image as ImageIcon, XCircle } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import ForYouCard from '../../components/shared/ForYouCard';
import { GuideCard } from '../../components/shared/AttendanceCard';
import { useAuth } from '../../hooks/useAuth';
import { transportApi } from '../../services/api';
import { CoordinatorMyRouteResponse, TransportAlert } from '../../types';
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
  // Update Report form - same fields as the phone's Update Report screen.
  const [countInput, setCountInput] = useState<string>('');
  const [updateDetails, setUpdateDetails] = useState<string>('');
  const [sendToDispatcher, setSendToDispatcher] = useState<boolean>(true);
  const [attachPhoto, setAttachPhoto] = useState<boolean>(false);
  const [selectedTag, setSelectedTag] = useState<'info' | 'urgent'>('info');
  const [attachedFile, setAttachedFile] = useState<{ dataUrl: string; fileName: string; size: number } | null>(null);
  const issueFlag = selectedTag === 'urgent';
  const [notes, setNotes] = useState<string>('');
  const [returnExpectedCount, setReturnExpectedCount] = useState<number>(0);
  const [extraRidersCount, setExtraRidersCount] = useState<number>(0);
  const [lastUpdate, setLastUpdate] = useState<string>('');
  // Alerts section (phone: Coordinator dashboard). The server answers only for the program this route belongs to.
  const [alerts, setAlerts] = useState<TransportAlert[]>([]);
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const criticalAlerts = alerts.filter((a) => a.severity === 'critical' || a.severity === 'high');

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
  const STATUS_OPTIONS: { label: string; value: string }[] = [
    { label: 'Standby', value: 'planned' },
    { label: 'Loading', value: 'loading' },
    { label: 'In Transit', value: 'active' },
    { label: 'At Venue', value: 'pickup_done' },
    { label: 'Return Trip', value: 'return' },
    { label: 'Completed', value: 'completed' },
  ];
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
        setRouteStatus(route.route_status && route.route_status !== 'paused' ? route.route_status : 'active');
        setLastUpdate(new Date().toLocaleString());
        // Open alerts of this route's program: look up the program from the route itself.
        try {
          const detail = await transportApi.getTransportRouteById(route.route_id);
          const programId = detail.success ? detail.data?.route?.program_id : undefined;
          if (programId) {
            const al = await transportApi.getProgramAlerts(programId, false);
            setAlerts(al.success && Array.isArray(al.data) ? al.data.filter((a) => !a.is_resolved) : []);
          }
        } catch (alertError) {
          console.error('Failed to fetch route alerts:', alertError);
        }
      }
    } catch (error) {
      console.error('Failed to fetch assigned route:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitUpdate = async () => {
    if (!assignedRoute) return;

    if (!updateDetails.trim() && !countInput.trim()) {
      alert('Please enter update details or confirmed count');
      return;
    }

    const confirmedLiveCount = parseInt(countInput, 10) || 0;
    setSubmitting(true);
    try {
      if (countInput.trim() || routeStatus !== assignedRoute.route_status) {
        await transportApi.submitCoordinatorRouteData(assignedRoute.route_id, {
          confirmed_live_count: confirmedLiveCount,
          route_status: routeStatus,
          issue_flags: issueFlag ? 'Urgent issue reported' : 'None',
          notes: updateDetails.trim() || undefined,
          photo_base64: attachPhoto && attachedFile ? attachedFile.dataUrl : undefined,
        });
      }

      if (sendToDispatcher && updateDetails.trim()) {
        await transportApi.submitTransportMessage({
          route_id: assignedRoute.route_id,
          type: selectedTag,
          content: updateDetails.trim(),
        });
      }

      setLastUpdate(new Date().toLocaleString());
      if (countInput.trim()) setConfirmedCount(confirmedLiveCount);
      setCountInput('');
      setUpdateDetails('');
      setAttachedFile(null);
      alert('Report sent successfully');
    } catch (error) {
      console.error('Failed to send report:', error);
      alert('Failed to send report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAttachFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size / (1024 * 1024) > 1) {
      alert('Please select an image smaller than 1MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachedFile({ dataUrl: String(reader.result), fileName: file.name, size: file.size });
      setAttachPhoto(true);
    };
    reader.onerror = () => alert('Failed to pick image');
    reader.readAsDataURL(file);
  };

  const handleCancelReport = () => {
    setCountInput('');
    setUpdateDetails('');
    setAttachedFile(null);
    setAttachPhoto(false);
    setSelectedTag('info');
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
                data-tour="header.logout"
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
              data-tour="header.logout"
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
        <div className="mb-6 max-w-3xl space-y-4"><GuideCard /><ForYouCard /></div>
        {/* Current Task + Route Overview - the phone's Field Mission layout */}
        {assignedRoute && (
          <div className="mb-6 space-y-2">
            <p className="text-sm font-semibold text-gray-500">Current Task</p>
            <button
              onClick={() => document.getElementById('live-count-update')?.scrollIntoView({ behavior: 'smooth' })}
              aria-label={missionLabel}
              data-tour="trn.current_task"
              className="w-full flex items-center justify-center gap-3 py-4 rounded-2xl text-white font-extrabold text-base hover:opacity-90"
              style={{ backgroundColor: missionColor }}
            >
              {missionLabel}
            </button>
          </div>
        )}

        <div data-tour="trn.route_overview" className="mb-6 space-y-3">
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
        <div data-tour="trn.alerts_section" className="mb-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-extrabold text-gray-900">Alerts - {criticalAlerts.length} Critical / {alerts.length - criticalAlerts.length} Pending</h2>
            <button onClick={() => setShowAllAlerts((v) => !v)} aria-label="View all alerts" className="text-sm font-bold text-indigo-600 hover:underline">
              {showAllAlerts ? 'Hide' : 'View All'}
            </button>
          </div>
          {criticalAlerts.length > 0 ? (
            <div className="bg-white rounded-2xl border border-red-200 p-5 space-y-3">
              <div className="flex items-center gap-2 text-red-600 font-extrabold text-sm">
                <AlertTriangle className="w-[18px] h-[18px]" /> Urgent Priority
              </div>
              <div className="flex items-start gap-3">
                <span className="w-11 h-11 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0"><AlertTriangle className="w-6 h-6 text-red-600" /></span>
                <div className="min-w-0">
                  <p className="text-base font-bold text-gray-900">{criticalAlerts[0].title}</p>
                  <p className="text-sm text-gray-600">{criticalAlerts[0].description}</p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-gray-500">{new Date(criticalAlerts[0].created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} Warned. Awaiting Reassignment</p>
                <button onClick={() => setShowAllAlerts(true)} aria-label="Check Issue" className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-bold hover:bg-red-700">Check Issue</button>
              </div>
            </div>
          ) : (
            <p className="text-center text-sm italic text-gray-500">No critical alerts</p>
          )}
          {showAllAlerts && (
            <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
              {alerts.length === 0 ? (
                <p className="p-4 text-sm text-gray-500">No open alerts for this route's program.</p>
              ) : alerts.map((a) => (
                <div key={a.id} className="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-bold text-gray-900">{a.title}</p>
                    <span className={'text-[11px] font-extrabold uppercase px-2 py-0.5 rounded-full ' + (a.severity === 'critical' || a.severity === 'high' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800')}>{a.severity}</span>
                  </div>
                  {a.description && <p className="text-xs text-gray-600 mt-1">{a.description}</p>}
                  <p className="text-[11px] text-gray-400 mt-1">{a.route_name ? a.route_name + ' · ' : ''}{new Date(a.created_at).toLocaleString()}</p>
                </div>
              ))}
            </div>
          )}
        </div>
        {/* Live Count Update */}
        <div id="live-count-update" className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 mb-6">
          <h2 className="text-lg font-bold text-gray-800 mb-1">Update Report</h2>
          <p className="text-xs font-semibold text-gray-500 mb-5">
            KSF-{String(assignedRoute?.route_id || 0).padStart(4, '0')} · {assignedRoute?.route_name || 'Unknown Route'}
          </p>

          <h3 className="text-base font-semibold text-gray-800 mb-3">Current Mission Stage</h3>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRouteStatus(opt.value)}
                aria-label={`Set mission stage to ${opt.label}`}
                className={`min-w-[120px] px-4 py-3 rounded-xl border text-sm whitespace-nowrap ${
                  routeStatus === opt.value
                    ? 'border-primary-500 bg-primary-50 text-primary-600 font-bold'
                    : 'border-gray-200 bg-white text-gray-500'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <h3 className="text-base font-semibold text-gray-800 mt-5 mb-3">Confirmed Count</h3>
          <div data-tour="trn.confirmed_count" className="flex items-center border border-gray-200 rounded-xl px-4 py-3">
            <input
              type="number"
              inputMode="numeric"
              min="0"
              value={countInput}
              onChange={(e) => setCountInput(e.target.value)}
              placeholder="Enter confirmed passenger count..."
              className="flex-1 focus:outline-none"
            />
            <span className="text-sm text-gray-500 ml-2">passengers</span>
          </div>
          <p className="text-xs text-gray-500 mt-1">Expected attendance (from publicity): {assignedRoute?.expected_attendance}</p>

          <h3 className="text-base font-semibold text-gray-800 mt-5 mb-3">Update Details</h3>
          <div className="relative border border-gray-200 rounded-xl">
            <textarea
              value={updateDetails}
              onChange={(e) => setUpdateDetails(e.target.value)}
              rows={6}
              placeholder="E.g. Extra riders, delay, issue at pickup point..."
              className="w-full p-4 pr-12 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <label className="absolute top-3 right-3 p-1 cursor-pointer text-gray-500 hover:text-gray-700" title="Attach photo">
              <Paperclip className="w-5 h-5" />
              <input type="file" accept="image/*" className="hidden" onChange={handleAttachFile} />
            </label>
          </div>

          <div className="mt-5 border border-gray-200 rounded-xl divide-y divide-gray-200">
            <label className="flex items-center justify-between px-4 py-3.5 cursor-pointer">
              <span className={`flex items-center gap-3 text-sm font-medium ${sendToDispatcher ? 'text-gray-800' : 'text-gray-800'}`}>
                <CheckCircle className={`w-5 h-5 ${sendToDispatcher ? 'text-green-600' : 'text-gray-400'}`} />
                Send to Dispatcher
              </span>
              <input type="checkbox" checked={sendToDispatcher} onChange={(e) => setSendToDispatcher(e.target.checked)} className="w-5 h-5 rounded" />
            </label>
            <label className="flex items-center justify-between px-4 py-3.5 cursor-pointer">
              <span className="flex items-center gap-3 text-sm font-medium text-gray-800">
                <CheckCircle className={`w-5 h-5 ${attachPhoto ? 'text-green-600' : 'text-gray-400'}`} />
                Attach Photo
              </span>
              <input type="checkbox" checked={attachPhoto} onChange={(e) => setAttachPhoto(e.target.checked)} className="w-5 h-5 rounded" />
            </label>
          </div>

          <div className="mt-5 flex items-center gap-4 border border-gray-200 rounded-xl p-4">
            <span className="text-sm font-medium text-gray-800">Tag as:</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSelectedTag('info')}
                aria-label="INFO"
                className={`px-5 py-2.5 rounded-full text-sm font-semibold ${selectedTag === 'info' ? 'bg-blue-500 text-white' : 'bg-blue-100 text-blue-600'}`}
              >
                INFO
              </button>
              <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
              <button
                type="button"
                onClick={() => setSelectedTag('urgent')}
                aria-label="URGENT"
                className={`px-5 py-2.5 rounded-full text-sm font-semibold ${selectedTag === 'urgent' ? 'bg-red-500 text-white' : 'bg-red-100 text-red-600'}`}
              >
                URGENT
              </button>
            </div>
          </div>

          {attachedFile && (
            <div className="mt-4 flex items-center justify-between border border-gray-200 rounded-xl p-3">
              <div className="flex items-center gap-3">
                <ImageIcon className="w-5 h-5 text-green-600" />
                <div>
                  <p className="text-sm font-semibold text-gray-800">{attachedFile.fileName}</p>
                  <p className="text-xs text-gray-500">{(attachedFile.size / 1024).toFixed(0)} KB</p>
                </div>
              </div>
              <button type="button" onClick={() => setAttachedFile(null)} aria-label={`Remove attached file ${attachedFile.fileName}`} className="p-2 text-red-500">
                <XCircle className="w-6 h-6" />
              </button>
            </div>
          )}

          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={handleCancelReport}
              disabled={submitting}
              aria-label="Cancel"
              className="flex-1 py-3.5 rounded-xl border border-gray-200 bg-white font-semibold text-gray-800 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmitUpdate}
              disabled={submitting}
              data-tour="trn.send_report"
              aria-label="Send Report"
              className="flex-[2] flex items-center justify-center gap-2 py-3.5 rounded-xl bg-violet-500 text-white font-semibold hover:bg-violet-600 disabled:opacity-70"
            >
              {submitting ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <Send className="w-[18px] h-[18px]" />
                  <span>Send Report</span>
                </>
              )}
            </button>
          </div>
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
