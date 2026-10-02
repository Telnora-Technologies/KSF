import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  Bell,
  Loader2,
  MapPin,
  ChevronRight,
  Users,
  FileText,
  Settings as SettingsIcon,
  Star,
  Map as MapIcon,
  History,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Button from '../../components/ui/Button';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
import { incidentApi, broadcastApi, ApiIncident, ApiBroadcast } from '../../services/api';

interface QRFDashboardProps {
  onOpenIncident: (incidentId: number) => void;
}

const formatDate = (dateString?: string) => {
  if (!dateString) return '';
  try {
    return new Date(dateString).toLocaleString();
  } catch {
    return dateString;
  }
};

const getSeverityClasses = (severity: string): string => {
  switch (severity?.toLowerCase()) {
    case 'critical': return 'text-red-700 bg-red-100 border-red-200';
    case 'moderate': return 'text-orange-700 bg-orange-100 border-orange-200';
    case 'minor': return 'text-green-700 bg-green-100 border-green-200';
    default: return 'text-gray-700 bg-gray-100 border-gray-200';
  }
};

const QRFDashboard: React.FC<QRFDashboardProps> = ({ onOpenIncident }) => {
  const navigate = useNavigate();
  const [assignedIncidents, setAssignedIncidents] = useState<ApiIncident[]>([]);
  const [escalationQueue, setEscalationQueue] = useState<ApiIncident[]>([]);
  const [closedTodayCount, setClosedTodayCount] = useState(0);
  const [broadcasts, setBroadcasts] = useState<ApiBroadcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [acceptingId, setAcceptingId] = useState<number | null>(null);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const results = await Promise.allSettled([
        incidentApi.getQRFAssignedIncidents(),
        incidentApi.getQRFEscalationQueue(),
        incidentApi.getClosedTodayIncidents(),
        broadcastApi.getUsersBroadcasts(),
      ]);

      if (results[0].status === 'fulfilled' && results[0].value.success) {
        setAssignedIncidents(results[0].value.data || []);
      }
      if (results[1].status === 'fulfilled' && results[1].value.success) {
        setEscalationQueue(results[1].value.data || []);
      }
      if (results[2].status === 'fulfilled' && results[2].value.success) {
        setClosedTodayCount((results[2].value.data || []).length);
      }
      if (results[3].status === 'fulfilled' && results[3].value.success) {
        setBroadcasts(results[3].value.data || []);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleAccept = async (incidentId: number) => {
    setAcceptingId(incidentId);
    try {
      await incidentApi.acceptIncident(incidentId);
      await fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to accept incident.');
    } finally {
      setAcceptingId(null);
    }
  };

  const stats = [
    { title: 'Active Tasks', value: assignedIncidents.length, icon: AlertTriangle, color: 'text-red-600' },
    { title: 'Escalation Queue', value: escalationQueue.length, icon: Clock, color: 'text-orange-600' },
    { title: 'Closed Today', value: closedTodayCount, icon: CheckCircle, color: 'text-green-600' },
    { title: 'Broadcasts', value: broadcasts.length, icon: Bell, color: 'text-blue-600' },
  ];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">QRF Operations Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">Rapid response center - assignments, queue, and broadcasts</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <button
          onClick={() => navigate('/quick-response?page=emergency-push')}
          className="flex items-center justify-center gap-2 py-4 rounded-lg bg-red-600 text-white font-extrabold hover:bg-red-700"
        >
          <AlertTriangle className="w-5 h-5" /> SOS
        </button>
        <button
          onClick={() => navigate('/quick-response?page=emergency-push')}
          className="flex items-center justify-center gap-2 py-4 rounded-lg bg-amber-500 text-white font-extrabold hover:bg-amber-600"
        >
          <Users className="w-5 h-5" /> BACKUP
        </button>
      </div>

      <ShiftCheckInCard />

      {error && (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
          <span className="ml-2 text-gray-500">Loading dashboard...</span>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {stats.map((stat, index) => (
              <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <stat.icon className={`w-6 h-6 ${stat.color}`} />
                </div>
                <div className="text-2xl font-bold text-gray-900 mb-1">{stat.value}</div>
                <div className="text-sm text-gray-600">{stat.title}</div>
              </div>
            ))}
          </div>

          {/* Escalation Queue */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Escalation Queue</h3>
            {escalationQueue.length === 0 ? (
              <p className="text-sm text-gray-500 italic py-4 text-center">No escalated incidents waiting.</p>
            ) : (
              <div className="divide-y divide-gray-200">
                {escalationQueue.map((inc) => (
                  <div key={inc.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-gray-900 truncate">{inc.type}</span>
                        <span className={`px-2 py-0.5 rounded text-xs font-medium border uppercase ${getSeverityClasses(inc.severity)}`}>
                          {inc.severity}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 truncate">{inc.description}</p>
                      <p className="text-xs text-gray-400 mt-1">{formatDate(inc.created_at)}</p>
                    </div>
                    <Button
                      size="sm"
                      className="bg-green-600 hover:bg-green-700 text-white"
                      disabled={acceptingId === inc.id}
                      onClick={() => handleAccept(inc.id)}
                    >
                      {acceptingId === inc.id ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Accept'}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Assigned Incidents */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Critical Assignments</h3>
            {assignedIncidents.length === 0 ? (
              <p className="text-sm text-gray-500 italic py-4 text-center">No assigned incidents.</p>
            ) : (
              <div className="divide-y divide-gray-200">
                {assignedIncidents.slice(0, 5).map((inc) => (
                  <button
                    key={inc.id}
                    onClick={() => onOpenIncident(inc.id)}
                    className="w-full py-3 flex items-center justify-between gap-4 text-left hover:bg-gray-50 transition-colors"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-gray-900 truncate">{inc.type}</span>
                        <span className={`px-2 py-0.5 rounded text-xs font-medium border uppercase ${getSeverityClasses(inc.severity)}`}>
                          {inc.severity}
                        </span>
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-700 border border-blue-200">
                          {inc.qrf_status || 'Pending'}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 truncate">{inc.description}</p>
                      <div className="flex items-center gap-4 mt-1">
                        <span className="text-xs text-gray-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {formatDate(inc.created_at)}
                        </span>
                        {inc.incident_location?.address && (
                          <span className="text-xs text-gray-400 flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3" /> {inc.incident_location.address}
                          </span>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-gray-400 flex-shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tactical Map */}
          <button
            onClick={() => navigate('/quick-response?page=map')}
            className="w-full bg-white rounded-lg border border-gray-200 p-6 shadow-sm flex items-center justify-between hover:bg-gray-50"
          >
            <div className="flex items-center gap-3">
              <MapIcon className="w-5 h-5 text-gray-700" />
              <h3 className="text-lg font-semibold text-gray-900">Tactical Map</h3>
            </div>
            <ChevronRight className="w-5 h-5 text-gray-400" />
          </button>

          {/* Quick Links - mirrors QRFDashboardScreen.tsx's Quick Links grid exactly */}
          <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6">
            <h3 className="text-sm font-semibold text-gray-900 mb-4">Quick Links</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { title: 'Report', subtitle: 'Field Entry', icon: FileText, color: 'text-green-600', bg: 'bg-green-50', page: 'report' },
                { title: 'Broadcasts', subtitle: 'Alerts Feed', icon: Bell, color: 'text-amber-600', bg: 'bg-amber-50', page: 'notifications' },
                { title: 'Config', subtitle: 'App settings', icon: SettingsIcon, color: 'text-gray-600', bg: 'bg-gray-100', page: 'settings' },
                { title: 'My Team', subtitle: 'Lead duties', icon: Star, color: 'text-amber-600', bg: 'bg-amber-50', page: 'my-leadership' },
                { title: 'Central Map', subtitle: 'Live operations map', icon: MapIcon, color: 'text-violet-600', bg: 'bg-violet-50', page: 'central-map' },
                { title: 'Incident History', subtitle: 'Past Incidents', icon: History, color: 'text-red-600', bg: 'bg-red-50', page: 'assigned-incidents' },
              ].map(tile => (
                <button
                  key={tile.page + tile.title}
                  onClick={() => navigate(`/quick-response?page=${tile.page}`)}
                  className="flex flex-col items-center gap-2 p-4 rounded-lg border border-gray-200 hover:bg-gray-50 text-center"
                >
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${tile.bg}`}>
                    <tile.icon className={`w-5 h-5 ${tile.color}`} />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-gray-900">{tile.title}</div>
                    <div className="text-xs text-gray-500">{tile.subtitle}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Broadcasts */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Recent Broadcasts</h3>
            {broadcasts.length === 0 ? (
              <p className="text-sm text-gray-500 italic py-4 text-center">No broadcasts.</p>
            ) : (
              <div className="divide-y divide-gray-200">
                {broadcasts.slice(0, 5).map((b) => (
                  <div key={b.id} className="py-3">
                    <div className="font-medium text-gray-900">{b.title}</div>
                    <p className="text-sm text-gray-600">{b.message}</p>
                    <p className="text-xs text-gray-400 mt-1">{formatDate(b.created_at)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default QRFDashboard;
