import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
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
  ShieldCheck,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
import AttendanceCard from '../../components/shared/AttendanceCard';
import { incidentApi, broadcastApi, ApiIncident, ApiBroadcast } from '../../services/api';

interface QRFDashboardProps {
  onOpenIncident: (incidentId: number) => void;
}

const QRFDashboard: React.FC<QRFDashboardProps> = ({ onOpenIncident }) => {
  const navigate = useNavigate();
  const [assignedIncidents, setAssignedIncidents] = useState<ApiIncident[]>([]);
  const [escalationQueue, setEscalationQueue] = useState<ApiIncident[]>([]);
  const [closedTodayCount, setClosedTodayCount] = useState(0);
  const [, setBroadcasts] = useState<ApiBroadcast[]>([]);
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

  const REPORT_TYPE_LABELS: Record<string, string> = {
    access_control: 'Access Control',
    surveillance: 'Surveillance',
    crowd_control: 'Crowd Control',
    traffic: 'Traffic',
    qrf: 'Quick Response',
  };
  const sevHex = (s?: string) => {
    switch (s?.toLowerCase()) {
      case 'critical': return '#EF4444';
      case 'moderate': return '#F59E0B';
      case 'minor': return '#10B981';
      default: return '#6B7280';
    }
  };
  const when = (d?: string) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const assigned = assignedIncidents.slice(0, 5);
  const SECTION_TOUR: Record<string, string> = { 'QRF Escalation Queue': 'qrf.queue', 'Critical Assignments': 'qrf.assignments' };
  const section = (title: string, body: React.ReactNode, action?: React.ReactNode) => (
    <section data-tour={SECTION_TOUR[title]} className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xl font-extrabold text-gray-900">{title}</h2>
        {action}
      </div>
      {body}
    </section>
  );
  const statBox = (value: string | number, label: string, color: string) => (
    <div className="rounded-xl text-white p-5 text-center shadow-sm" style={{ backgroundColor: color }}>
      <div className="text-4xl font-extrabold">{value}</div>
      <div className="text-sm font-bold mt-1">{label}</div>
    </div>
  );
  const links = [
    { title: 'Report', subtitle: 'Field Entry', Icon: FileText, color: '#10B981', page: 'report', tour: 'incident.report_button' },
    { title: 'Broadcasts', subtitle: 'Alerts Feed', Icon: Bell, color: '#F59E0B', page: 'notifications' },
    { title: 'Config', subtitle: 'App settings', Icon: SettingsIcon, color: '#6B7280', page: 'settings' },
    { title: 'My Team', subtitle: 'Lead duties', Icon: Star, color: '#F59E0B', page: 'my-leadership', tour: 'team.my_team' },
    { title: 'Central Map', subtitle: 'Live operations map', Icon: MapIcon, color: '#8B5CF6', page: 'central-map', tour: 'qrf.map_tile' },
    { title: 'Incident History', subtitle: 'Past Incidents', Icon: History, color: '#EF4444', page: 'assigned-incidents', tour: 'qrf.history_tile' },
  ];

  // Mirrors frontend/src/features/qrf/screens/DashboardScreen.tsx (phone).
  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <div className="flex items-center gap-4">
        <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center"><ShieldCheck className="w-6 h-6 text-indigo-600" /></span>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">QRF Operations</h1>
          <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Rapid Response Center</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {statBox(assigned.length, 'Active Tasks', '#9B2C2C')}
        {statBox(closedTodayCount, 'Closed Today', '#0C7A52')}
        {statBox('A', 'Rating', '#2563EB')}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => navigate('/quick-response?page=emergency-push')} aria-label="SOS, send emergency alert"
          className="flex items-center justify-center gap-2 py-4 rounded-xl bg-red-500 text-white font-extrabold hover:bg-red-600">
          <AlertTriangle className="w-6 h-6" /> SOS
        </button>
        <button onClick={() => navigate('/quick-response?page=emergency-push')} aria-label="Request backup"
          className="flex items-center justify-center gap-2 py-4 rounded-xl bg-amber-500 text-white font-extrabold hover:bg-amber-600">
          <Users className="w-6 h-6" /> BACKUP
        </button>
      </div>

      <AttendanceCard />

      <ShiftCheckInCard />

      {error && <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>}

      {section('QRF Escalation Queue', loading ? (
        <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>
      ) : escalationQueue.length > 0 ? (
        <div className="space-y-3">
          {escalationQueue.map((inc) => (
            <div key={inc.id} className="flex items-center bg-white rounded-xl border border-gray-200 p-4">
              <span className="w-1 self-stretch rounded-sm mr-3" style={{ backgroundColor: sevHex(inc.severity) }} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-bold text-gray-900 truncate">{inc.type}</span>
                  <span className="text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 flex-shrink-0">
                    {REPORT_TYPE_LABELS[(inc as any).report_type || ''] || 'Unknown Unit'}
                  </span>
                </div>
                <p className="text-[13px] text-gray-500 truncate mt-0.5">{inc.description}</p>
                <div className="flex items-center gap-1 text-xs text-gray-500 mt-1"><Clock className="w-3 h-3" /> {when(inc.created_at)}</div>
              </div>
              <button onClick={() => handleAccept(inc.id)} disabled={acceptingId === inc.id} aria-label={`Accept incident ${inc.type}`}
                className="ml-3 px-4 py-2 rounded-lg bg-green-600 text-white text-xs font-extrabold hover:bg-green-700 disabled:opacity-60">
                {acceptingId === inc.id ? <Loader2 className="w-4 h-4 animate-spin" /> : 'ACCEPT'}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-center text-sm italic text-gray-500 py-4">No escalated incidents waiting</p>
      ))}

      {section('Critical Assignments', loading ? (
        <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>
      ) : assigned.length > 0 ? (
        <div className="space-y-3">
          {assigned.map((inc) => (
            <button key={inc.id} onClick={() => onOpenIncident(inc.id)} aria-label={`View incident ${inc.type}, ${inc.status}`}
              className="w-full flex items-center text-left bg-white rounded-xl border border-gray-200 p-4 hover:border-gray-300">
              <span className="w-1 self-stretch rounded-sm mr-3" style={{ backgroundColor: sevHex(inc.severity) }} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-bold text-gray-900 truncate">{inc.type}</span>
                  <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full flex-shrink-0 ${inc.severity === 'critical' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
                    {String(inc.status || '').toUpperCase()}
                  </span>
                </div>
                <p className="text-[13px] text-gray-500 truncate mt-0.5">{inc.description}</p>
                <div className="flex items-center gap-3 text-xs text-gray-500 mt-1">
                  <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {when(inc.created_at)}</span>
                  {inc.incident_location?.address && <span className="flex items-center gap-1 truncate"><MapPin className="w-3 h-3" /> {inc.incident_location.address}</span>}
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-gray-400 flex-shrink-0" />
            </button>
          ))}
        </div>
      ) : (
        <p className="text-center text-sm italic text-gray-500 py-4">No assigned incidents</p>
      ), <button onClick={() => navigate('/quick-response?page=incident-history')} className="text-sm font-bold text-indigo-600">View All</button>)}

      {section('Tactical Map', (
        <button onClick={() => navigate('/quick-response?page=map')} aria-label="Open the tactical map"
          className="w-full bg-white rounded-2xl border border-gray-200 p-5 flex items-center justify-between hover:border-gray-300">
          <span className="flex items-center gap-2"><MapIcon className="w-5 h-5 text-indigo-600" /><span className="text-sm font-bold text-gray-900">{assigned.length} assigned on the map</span></span>
          <span className="text-xs font-bold text-indigo-600">OPEN MAP</span>
        </button>
      ))}

      {section('Quick Links', (
        <div className="grid grid-cols-2 gap-4">
          {links.map(({ title, subtitle, Icon, color, page, tour }) => (
            <button key={title} data-tour={tour} onClick={() => navigate(`/quick-response?page=${page}`)} aria-label={`${title} - ${subtitle}`}
              className="text-left bg-white rounded-2xl border border-gray-200 p-5 shadow-sm hover:shadow-md hover:border-gray-300 transition">
              <span className="w-12 h-12 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: color }}><Icon className="w-6 h-6 text-white" /></span>
              <span className="block text-base font-bold text-gray-900">{title}</span>
              <span className="block text-sm text-gray-500 mt-0.5">{subtitle}</span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
};

export default QRFDashboard;