import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, Megaphone, ArrowUpCircle, CheckCircle2 } from 'lucide-react';
import { broadcastApi, incidentApi, ApiBroadcast, ApiIncident } from '../../services/api';

type AlertType = 'all' | 'broadcasts' | 'escalations';

const formatTime = (dateString: string) => {
  const diffMs = Date.now() - new Date(dateString).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

// Same palette as the phone. The phone reads item.priority (never sent by the
// server); the real field is severity, so that is what the badge shows.
const severityHex = (severity?: string) => {
  switch (severity?.toLowerCase()) {
    case 'critical': return '#EF4444';
    case 'high': return '#F59E0B';
    case 'moderate':
    case 'medium': return '#3B82F6';
    case 'low': return '#22C55E';
    default: return '#6B7280';
  }
};

const broadcastHex = (type?: string) => {
  switch (type?.toLowerCase()) {
    case 'emergency': return '#EF4444';
    case 'audio': return '#8B5CF6';
    case 'text': return '#3B82F6';
    default: return '#6B7280';
  }
};

// Mirrors frontend/app/(app)/alerts.tsx: a combined feed of broadcasts and
// escalated incidents, All/Broadcasts/Escalations tabs, with the same two
// stat counters at the top.
const Alerts: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [broadcasts, setBroadcasts] = useState<ApiBroadcast[]>([]);
  const [escalations, setEscalations] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AlertType>('all');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [bRes, eRes] = await Promise.all([
          broadcastApi.getUsersBroadcasts(),
          incidentApi.getIncidentEscalations(),
        ]);
        setBroadcasts(bRes.success && Array.isArray(bRes.data) ? bRes.data : []);
        setEscalations(eRes.success && Array.isArray(eRes.data) ? eRes.data : []);
      } catch {
        setBroadcasts([]);
        setEscalations([]);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const items = useMemo(() => {
    const all = [
      ...broadcasts.map((b) => ({ kind: 'broadcast' as const, data: b })),
      ...escalations.map((e) => ({ kind: 'escalation' as const, data: e })),
    ].sort((a, b) => new Date(b.data.created_at).getTime() - new Date(a.data.created_at).getTime());
    if (activeTab === 'broadcasts') return all.filter((i) => i.kind === 'broadcast');
    if (activeTab === 'escalations') return all.filter((i) => i.kind === 'escalation');
    return all;
  }, [broadcasts, escalations, activeTab]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-900">Alerts Center</h1>
        <button onClick={() => navigate(`${location.pathname}?page=notifications`)} aria-label="Notifications" className="p-1 text-gray-900 hover:bg-gray-100 rounded-lg">
          <Bell className="w-6 h-6" />
        </button>
      </div>

      <div className="flex gap-2 bg-gray-100 p-1 rounded-lg w-full sm:w-96">
        {([
          { key: 'all', label: 'All' },
          { key: 'broadcasts', label: 'Broadcasts' },
          { key: 'escalations', label: 'Escalations' },
        ] as const).map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              activeTab === t.key ? 'bg-indigo-600 text-white' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex bg-white rounded-lg border border-gray-200 divide-x divide-gray-200">
        <div className="flex-1 p-4 text-center">
          <div className="text-xl font-bold text-gray-900">{broadcasts.length}</div>
          <div className="text-xs text-gray-500 mt-1">Broadcasts</div>
        </div>
        <div className="flex-1 p-4 text-center">
          <div className="text-xl font-bold text-gray-900">{escalations.length}</div>
          <div className="text-xs text-gray-500 mt-1">Escalations</div>
        </div>
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="text-sm text-gray-500 text-center py-8">Loading...</div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-lg border border-gray-200 p-10 text-center space-y-2">
            <CheckCircle2 className="w-[60px] h-[60px] text-green-500 mx-auto" />
            <h3 className="text-lg font-semibold text-gray-900 mt-4">All Clear</h3>
            <p className="text-sm text-gray-500">No alerts at this time</p>
          </div>
        ) : (
          items.map((item) => (
            <div
              key={`${item.kind}-${item.data.id}`}
              className="bg-white rounded-xl p-3.5 flex items-start gap-3"
            >
              {item.kind === 'broadcast' ? (
                <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${broadcastHex((item.data as ApiBroadcast).type)}20` }}>
                  <Megaphone className="w-5 h-5" style={{ color: broadcastHex((item.data as ApiBroadcast).type) }} />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${severityHex((item.data as ApiIncident).severity)}20` }}>
                  <ArrowUpCircle className="w-5 h-5" style={{ color: severityHex((item.data as ApiIncident).severity) }} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[15px] font-semibold text-gray-900 truncate">
                    {item.kind === 'broadcast' ? item.data.title : (item.data as ApiIncident).title || 'Escalation'}
                  </h4>
                  {item.kind === 'escalation' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-lg flex-shrink-0" style={{ color: severityHex((item.data as ApiIncident).severity), backgroundColor: `${severityHex((item.data as ApiIncident).severity)}20` }}>
                      {(item.data as ApiIncident).severity}
                    </span>
                  )}
                </div>
                <p className="text-[13px] text-gray-500 mt-1 line-clamp-2">
                  {item.kind === 'broadcast' ? item.data.message : (item.data as ApiIncident).description}
                </p>
                <p className="text-[11px] text-gray-500 mt-1.5">{formatTime(item.data.created_at)}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default Alerts;
