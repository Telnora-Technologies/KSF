import React, { useState, useEffect, useMemo } from 'react';
import { Loader2, RefreshCw, Search } from 'lucide-react';
import Button from '../../components/ui/Button';
import { adminApi, ApiUser } from '../../services/api';

// Same thresholds used by frontend/src/features/crowd_control/screens/CommandCenterScreen.tsx
// and web's Admin Operations Personnel Status view: Online within 5 minutes,
// Idle within 15, Offline otherwise or if there's no location on file.
const presenceStatusFor = (updatedAt?: string | null): { status: 'Online' | 'Idle' | 'Offline'; lastSeen: string } => {
  if (!updatedAt) return { status: 'Offline', lastSeen: 'No location on file' };
  const diffMinutes = (Date.now() - new Date(updatedAt).getTime()) / (1000 * 60);
  const lastSeen = new Date(updatedAt).toLocaleString();
  if (diffMinutes < 5) return { status: 'Online', lastSeen };
  if (diffMinutes < 15) return { status: 'Idle', lastSeen };
  return { status: 'Offline', lastSeen };
};

const getRoleNames = (user: ApiUser): string[] => {
  const roles = Array.isArray(user.roles) ? user.roles : user.roles ? [user.roles] : [];
  return roles.map(r => r.role?.name?.toLowerCase().replace(/\s+/g, '_')).filter(Boolean) as string[];
};

const TeamStatus: React.FC = () => {
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [usersLocations, setUsersLocations] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [usersRes, locationsRes] = await Promise.all([
        adminApi.getAllUsers(),
        adminApi.getUsersLocations(),
      ]);
      if (usersRes.success) setUsers(usersRes.data || []);
      if (locationsRes.success) setUsersLocations(locationsRes.data || []);
    } catch (err) {
      console.error('Error loading team status:', err);
      setError('Failed to load team status');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const team = useMemo(() => {
    return users
      .filter(u => getRoleNames(u).includes('crowd_control'))
      .map(u => {
        const locationUser = usersLocations.find(lu => lu.id === u.id);
        const presence = presenceStatusFor(locationUser?.current_location?.updated_at);
        return {
          id: u.id,
          name: `${u.firstname || ''} ${u.lastname || ''}`.trim() || u.user_name,
          rank: u.rank || 'Crowd Control',
          photo: u.photo,
          contact: u.contact,
          address: locationUser?.current_location?.address,
          ...presence,
        };
      })
      .filter(m => m.name.toLowerCase().includes(search.toLowerCase()));
  }, [users, usersLocations, search]);

  const counts = useMemo(() => ({
    online: team.filter(m => m.status === 'Online').length,
    idle: team.filter(m => m.status === 'Idle').length,
    offline: team.filter(m => m.status === 'Offline').length,
  }), [team]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Team Status</h1>
          <p className="text-sm text-gray-500 mt-1">Crowd control personnel &amp; lead duties</p>
        </div>
        <Button variant="outline" className="text-gray-600 border-gray-300 hover:bg-gray-100 self-start" onClick={fetchData}>
          <RefreshCw className="w-4 h-4 mr-2" /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-lg border border-gray-200 p-4 text-center shadow-sm">
          <div className="text-xl font-bold text-green-600">{counts.online}</div>
          <div className="text-xs text-gray-600 mt-1">Online</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 text-center shadow-sm">
          <div className="text-xl font-bold text-amber-500">{counts.idle}</div>
          <div className="text-xs text-gray-600 mt-1">Idle</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 text-center shadow-sm">
          <div className="text-xl font-bold text-gray-500">{counts.offline}</div>
          <div className="text-xs text-gray-600 mt-1">Offline</div>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
        <div className="p-4 border-b border-gray-200">
          <div className="relative max-w-xs">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search personnel..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center items-center h-32"><Loader2 className="h-6 w-6 animate-spin text-gray-500" /></div>
        ) : error ? (
          <p className="text-center text-red-600 py-6">{error}</p>
        ) : team.length === 0 ? (
          <p className="text-center text-gray-500 py-8">No crowd control personnel found.</p>
        ) : (
          <div className="divide-y divide-gray-200">
            {team.map(m => (
              <div key={m.id} className="flex items-center gap-4 px-6 py-4">
                <img
                  src={m.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(m.name)}&background=e2e8f0&color=334155`}
                  alt={m.name}
                  className="w-10 h-10 rounded-full"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-900">{m.name}</div>
                  <div className="text-xs text-gray-500">{m.rank} • {m.contact || 'No contact on file'}</div>
                  {m.address && <div className="text-xs text-gray-400 mt-0.5">{m.address}</div>}
                </div>
                <div className="text-right">
                  <span className={`text-xs font-medium px-2 py-1 rounded-full ${
                    m.status === 'Online' ? 'bg-green-100 text-green-700' :
                    m.status === 'Idle' ? 'bg-amber-100 text-amber-700' :
                    'bg-gray-100 text-gray-600'
                  }`}>
                    {m.status}
                  </span>
                  <div className="text-xs text-gray-400 mt-1">{m.lastSeen}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default TeamStatus;
