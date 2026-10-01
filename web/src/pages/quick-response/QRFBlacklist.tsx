import React, { useEffect, useState } from 'react';
import { UserX, Loader2, Search } from 'lucide-react';
import { blacklistApi, ApiBlacklistEntry } from '../../services/api';

// Read-only view for QRF - this is the organisation's record book of
// outsiders barred from the premises, not a list of app users. QRF can
// check it but never add/remove entries from here (that stays Admin-only,
// see web/src/pages/admin/PerformanceAnalytics.tsx BlacklistManagement).
const QRFBlacklist: React.FC = () => {
  const [entries, setEntries] = useState<ApiBlacklistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    setLoading(true);
    blacklistApi.getBlacklistedUsers()
      .then(res => {
        if (res.success) {
          setEntries(res.data || []);
        } else {
          setError('Failed to fetch blacklist.');
        }
      })
      .catch(err => setError(err.message || 'Failed to fetch blacklist.'))
      .finally(() => setLoading(false));
  }, []);

  const filtered = entries.filter(entry => {
    const q = searchTerm.toLowerCase();
    if (!q) return true;
    const name = entry.other_user?.name || '';
    return name.toLowerCase().includes(q) || entry.reason?.toLowerCase().includes(q);
  });

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-red-100 rounded-lg flex items-center justify-center">
            <UserX className="w-5 h-5 text-red-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Blacklist</h1>
        </div>
        <div className="relative w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search blacklist..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      <p className="text-sm text-gray-500">Read-only: record of outsiders barred from the organisation. Contact Admin to add or remove entries.</p>

      {error && (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
          <span className="ml-2 text-gray-500">Loading blacklist...</span>
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm divide-y divide-gray-200">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-gray-500">The blacklist is currently empty.</p>
          ) : (
            filtered.map((entry) => (
              <div key={entry.id} className="p-4 flex items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-gray-900">{entry.other_user?.name || 'Unknown'}</div>
                  <div className="text-sm text-gray-600">{entry.reason}</div>
                  {(entry.other_user?.identity || entry.other_user?.contact) && (
                    <div className="text-xs text-gray-400 mt-1">
                      {entry.other_user?.identity && <span>ID: {entry.other_user.identity} </span>}
                      {entry.other_user?.contact && <span>Contact: {entry.other_user.contact}</span>}
                    </div>
                  )}
                </div>
                {entry.other_user?.tag && (
                  <span className="px-2 py-0.5 rounded text-xs font-medium border uppercase flex-shrink-0 text-gray-700 bg-gray-100 border-gray-200">
                    {entry.other_user.tag}
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default QRFBlacklist;
