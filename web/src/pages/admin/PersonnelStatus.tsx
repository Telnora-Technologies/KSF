import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Search } from 'lucide-react';
import { adminApi, ApiUser } from '../../services/api';

// Mirrors frontend/src/features/admin/screens/PersonnelStatusScreen.tsx: a
// real "who's online right now" view, polled the same way the phone does.
// Online = location update within 5 min, Idle = within 15 min, Offline =
// nothing in the last 15 min or no location on file at all.
const ONLINE_MINUTES = 5;
const IDLE_MINUTES = 15;

type PresenceStatus = 'Online' | 'Idle' | 'Offline';

const statusFor = (updatedAt?: string): { status: PresenceStatus; lastSeen: string } => {
  if (!updatedAt) return { status: 'Offline', lastSeen: 'No location on file' };
  const diffMinutes = (Date.now() - new Date(updatedAt).getTime()) / 60000;
  const lastSeen = diffMinutes < 1 ? 'Just now' : diffMinutes < 60 ? `${Math.floor(diffMinutes)}m ago` : `${Math.floor(diffMinutes / 60)}h ago`;
  if (diffMinutes <= ONLINE_MINUTES) return { status: 'Online', lastSeen };
  if (diffMinutes <= IDLE_MINUTES) return { status: 'Idle', lastSeen };
  return { status: 'Offline', lastSeen };
};

const badgeClass = (status: PresenceStatus) => {
  if (status === 'Online') return 'bg-green-100 text-green-700';
  if (status === 'Idle') return 'bg-amber-100 text-amber-700';
  return 'bg-gray-100 text-gray-600';
};

const PersonnelStatus: React.FC = () => {
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const load = () => {
      adminApi.getUsersLocations()
        .then((res) => setUsers(res.success && Array.isArray(res.data) ? res.data : []))
        .catch(() => setUsers([]))
        .finally(() => setLoading(false));
    };
    load();
    const interval = setInterval(load, 10000);
    return () => clearInterval(interval);
  }, []);

  const personnel = useMemo(() => {
    const rows = users.map((u) => {
      const { status, lastSeen } = statusFor(u.current_location?.updated_at);
      return { ...u, presenceStatus: status, lastSeen };
    });
    const order: Record<PresenceStatus, number> = { Online: 0, Idle: 1, Offline: 2 };
    return rows
      .filter((u) => !search.trim() || `${u.firstname} ${u.lastname}`.toLowerCase().includes(search.trim().toLowerCase()))
      .sort((a, b) => order[a.presenceStatus] - order[b.presenceStatus] || a.firstname.localeCompare(b.firstname));
  }, [users, search]);

  const counts = useMemo(() => {
    const base = { Online: 0, Idle: 0, Offline: 0 };
    users.forEach((u) => { base[statusFor(u.current_location?.updated_at).status] += 1; });
    return base;
  }, [users]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center flex-shrink-0">
          <Activity className="w-5 h-5 text-gray-900" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Live Status</h1>
          <p className="text-sm text-gray-600">Who's online right now</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-lg border border-gray-200 p-4 text-center">
          <div className="text-xl font-bold text-green-600">{counts.Online}</div>
          <div className="text-xs text-gray-500 mt-1">Online</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 text-center">
          <div className="text-xl font-bold text-amber-600">{counts.Idle}</div>
          <div className="text-xs text-gray-500 mt-1">Idle</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 text-center">
          <div className="text-xl font-bold text-gray-600">{counts.Offline}</div>
          <div className="text-xs text-gray-500 mt-1">Offline</div>
        </div>
      </div>

      <div className="relative w-full sm:w-80">
        <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          placeholder="Search personnel..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-9 pr-4 py-2 bg-white border border-gray-300 text-gray-900 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
        <div className="px-4 py-3 border-b border-gray-200 text-sm font-medium text-gray-700">
          Personnel ({personnel.length} of {users.length})
        </div>
        <div className="divide-y divide-gray-200">
          {loading ? (
            <div className="text-sm text-gray-500 text-center py-8">Loading...</div>
          ) : personnel.length === 0 ? (
            <p className="text-center text-gray-500 py-8 text-sm">No personnel match this search.</p>
          ) : (
            personnel.map((p) => (
              <div key={p.id} className="flex items-center justify-between px-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-gray-900 truncate">{p.firstname} {p.lastname}</div>
                  <div className="text-xs text-gray-500 mt-0.5 capitalize">
                    {((Array.isArray(p.roles) ? p.roles[0]?.role?.name : p.roles?.role?.name) || 'No role').replace(/_/g, ' ')} • {p.lastSeen}
                  </div>
                </div>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${badgeClass(p.presenceStatus)}`}>
                  {p.presenceStatus}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default PersonnelStatus;
