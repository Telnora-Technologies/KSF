import React, { useEffect, useMemo, useState } from 'react';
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

const severityColor = (severity: string) => {
  switch (severity?.toLowerCase()) {
    case 'critical': return 'text-red-600 bg-red-50';
    case 'moderate': return 'text-amber-600 bg-amber-50';
    default: return 'text-green-600 bg-green-50';
  }
};

// Mirrors frontend/app/(app)/alerts.tsx: a combined feed of broadcasts and
// escalated incidents, All/Broadcasts/Escalations tabs, with the same two
// stat counters at the top.
const Alerts: React.FC = () => {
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
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center flex-shrink-0">
          <Bell className="w-5 h-5 text-gray-900" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Alerts Center</h1>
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
              activeTab === t.key ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'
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
            <CheckCircle2 className="w-10 h-10 text-green-500 mx-auto" />
            <h3 className="text-base font-semibold text-gray-900">All Clear</h3>
            <p className="text-sm text-gray-500">No alerts at this time</p>
          </div>
        ) : (
          items.map((item) => (
            <div
              key={`${item.kind}-${item.data.id}`}
              className="bg-white border border-gray-200 rounded-lg p-4 flex items-start gap-3"
            >
              {item.kind === 'broadcast' ? (
                <div className="w-9 h-9 rounded-full bg-purple-50 flex items-center justify-center flex-shrink-0">
                  <Megaphone className="w-4 h-4 text-purple-600" />
                </div>
              ) : (
                <div className="w-9 h-9 rounded-full bg-amber-50 flex items-center justify-center flex-shrink-0">
                  <ArrowUpCircle className="w-4 h-4 text-amber-600" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-gray-900 truncate">
                    {item.kind === 'broadcast' ? item.data.title : (item.data as ApiIncident).title || 'Escalation'}
                  </h4>
                  {item.kind === 'escalation' && (
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${severityColor((item.data as ApiIncident).severity)}`}>
                      {(item.data as ApiIncident).severity}
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 mt-1 line-clamp-2">
                  {item.kind === 'broadcast' ? item.data.message : (item.data as ApiIncident).description}
                </p>
                <p className="text-xs text-gray-400 mt-1.5">{formatTime(item.data.created_at)}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default Alerts;
