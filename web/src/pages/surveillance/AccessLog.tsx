import React, { useEffect, useState } from 'react';
import { DoorOpen, CarFront, Search as SearchIcon, Megaphone, Loader2, ChevronRight } from 'lucide-react';
import { accessControlApi, trafficControlApi, lostAndFoundApi, broadcastApi, ApiBadge, ApiVehicleRegistration, ApiLostAndFoundItem, ApiBroadcast } from '../../services/api';

// Surveillance's view into Access Control activity - read only. Matches
// the phone's surveillance AccessControlScreen.tsx: badges, vehicles,
// lost & found, and broadcasts, all summarized in one place. The old
// version of this page called a mock/dead endpoint
// (/access-control/entries, no backend route); this instead reuses the
// same real endpoints Access Control's and Traffic Unit's own pages call
// (access_control/badges, traffic_control/vehicles, lost_and_found,
// broadcast) - surveillance can watch what's happening but never
// create/edit/delete anything here.
const AccessLog: React.FC = () => {
  const [badges, setBadges] = useState<ApiBadge[]>([]);
  const [vehicles, setVehicles] = useState<ApiVehicleRegistration[]>([]);
  const [lostFound, setLostFound] = useState<ApiLostAndFoundItem[]>([]);
  const [lostFoundTotal, setLostFoundTotal] = useState(0);
  const [broadcasts, setBroadcasts] = useState<ApiBroadcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const fetchAll = async () => {
      setLoading(true);
      setError(null);
      try {
        const [badgesRes, vehiclesRes, lostFoundRes, broadcastsRes] = await Promise.all([
          accessControlApi.getAllBadges(),
          trafficControlApi.getAllVehicles(),
          lostAndFoundApi.getLostAndFoundItems(),
          broadcastApi.getUsersBroadcasts(),
        ]);
        if (badgesRes.success) setBadges(badgesRes.data || []);
        if (vehiclesRes.success) setVehicles(vehiclesRes.data || []);
        if (lostFoundRes.success) {
          const data: any = lostFoundRes.data;
          if (Array.isArray(data)) {
            setLostFound(data);
            setLostFoundTotal(data.length);
          } else {
            setLostFound(data?.items || []);
            setLostFoundTotal(data?.total ?? (data?.items?.length || 0));
          }
        }
        if (broadcastsRes.success) setBroadcasts(broadcastsRes.data || []);
      } catch (err: any) {
        setError(err.message || 'Failed to fetch access control activity.');
      } finally {
        setLoading(false);
      }
    };
    fetchAll();
  }, []);

  const filteredVehicles = vehicles.filter(v => {
    const q = search.toLowerCase();
    if (!q) return true;
    return v.plate_number.toLowerCase().includes(q) || (v.owner?.name || '').toLowerCase().includes(q);
  });

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Access Log</h1>
          <p className="text-sm text-gray-600 mt-1">Read-only view of Access Control activity — badges, vehicles, lost &amp; found, broadcasts</p>
        </div>
      </div>

      {error && (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-lg border border-gray-200 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 font-medium">Entries (Badges)</p>
                <h3 className="text-2xl font-bold text-gray-900 mt-1">{badges.length}</h3>
              </div>
              <DoorOpen className="w-8 h-8 text-blue-500" />
            </div>
            <div className="bg-white p-5 rounded-lg border border-gray-200 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 font-medium">Vehicles</p>
                <h3 className="text-2xl font-bold text-gray-900 mt-1">{vehicles.length}</h3>
              </div>
              <CarFront className="w-8 h-8 text-green-500" />
            </div>
            <div className="bg-white p-5 rounded-lg border border-gray-200 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 font-medium">Lost &amp; Found</p>
                <h3 className="text-2xl font-bold text-gray-900 mt-1">{lostFoundTotal}</h3>
              </div>
              <SearchIcon className="w-8 h-8 text-amber-500" />
            </div>
          </div>

          {/* Badges */}
          <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
            <div className="px-6 py-3 bg-gray-50 rounded-t-lg border-b border-gray-200">
              <h3 className="text-sm font-semibold text-gray-700">Recent Badge Entries</h3>
            </div>
            <div className="divide-y divide-gray-200 overflow-x-auto">
              {badges.length === 0 ? (
                <p className="text-center text-gray-500 py-8">No badges found.</p>
              ) : (
                badges.slice(0, 10).map(badge => (
                  <div key={badge.id} className="grid grid-cols-4 gap-4 px-6 py-3 items-center text-sm min-w-[500px]">
                    <div>
                      <div className="text-gray-900 font-medium">{badge.first_name} {badge.last_name}</div>
                      <div className="text-xs text-gray-500">{badge.badge_number}</div>
                    </div>
                    <div className="text-gray-700 capitalize">{badge.access_type}</div>
                    <div className="text-gray-500">{new Date(badge.created_at).toLocaleString()}</div>
                    <div>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                        badge.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                      }`}>{badge.status}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Vehicles */}
          <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
            <div className="px-6 py-3 bg-gray-50 rounded-t-lg border-b border-gray-200 flex items-center justify-between gap-4">
              <h3 className="text-sm font-semibold text-gray-700">Vehicle Fleet Tracking</h3>
              <div className="relative w-56">
                <SearchIcon className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search plate or owner..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-gray-900 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="divide-y divide-gray-200">
              {filteredVehicles.length === 0 ? (
                <p className="text-center text-gray-500 py-8">No vehicles found.</p>
              ) : (
                filteredVehicles.slice(0, 10).map(v => (
                  <div key={v.id} className="flex items-center justify-between px-6 py-3 text-sm">
                    <div>
                      <div className="text-gray-900 font-medium">{v.plate_number}</div>
                      <div className="text-xs text-gray-500">{v.owner?.name || 'Unassigned'} • {v.make} {v.model}</div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Lost & Found */}
          <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
            <div className="px-6 py-3 bg-gray-50 rounded-t-lg border-b border-gray-200">
              <h3 className="text-sm font-semibold text-gray-700">Lost &amp; Found</h3>
            </div>
            <div className="divide-y divide-gray-200">
              {lostFound.length === 0 ? (
                <p className="text-center text-gray-500 py-8">No lost &amp; found items reported.</p>
              ) : (
                lostFound.slice(0, 10).map(item => (
                  <div key={item.id} className="px-6 py-3 text-sm">
                    <div className="text-gray-900 font-medium capitalize">{item.type}</div>
                    <div className="text-xs text-gray-500">{item.description}</div>
                    <div className="text-xs text-gray-400 mt-1">{item.address?.name} · {new Date(item.created_at).toLocaleString()}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Broadcasts */}
          <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
            <div className="px-6 py-3 bg-gray-50 rounded-t-lg border-b border-gray-200 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-gray-500" />
              <h3 className="text-sm font-semibold text-gray-700">Recent Broadcasts</h3>
            </div>
            <div className="divide-y divide-gray-200">
              {broadcasts.length === 0 ? (
                <p className="text-center text-gray-500 py-8">No broadcasts.</p>
              ) : (
                broadcasts.slice(0, 10).map(b => (
                  <div key={b.id} className="px-6 py-3 text-sm">
                    <div className="text-gray-900 font-medium">{b.title}</div>
                    <div className="text-xs text-gray-500">{b.message}</div>
                    <div className="text-xs text-gray-400 mt-1">{new Date(b.created_at).toLocaleString()}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default AccessLog;
