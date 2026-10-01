import React, { useEffect, useState, useMemo } from 'react';
import { UserX, Search, Loader2 } from 'lucide-react';
import { blacklistApi, ApiBlacklistEntry } from '../../services/api';

// Read-only record book of outsiders barred from the organization.
// Gideon's view of this is also read-only (project_blacklist_meaning /
// project_gideon_operation_only) - surveillance gets the same treatment:
// view only, no add/remove actions wired up here.
const Blacklist: React.FC = () => {
  const [entries, setEntries] = useState<ApiBlacklistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const fetchBlacklist = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await blacklistApi.getBlacklistedUsers();
        if (res.success && Array.isArray(res.data)) {
          setEntries(res.data);
        } else {
          setError('Failed to fetch the blacklist.');
        }
      } catch (err: any) {
        setError(err.message || 'Failed to fetch the blacklist.');
      } finally {
        setLoading(false);
      }
    };
    fetchBlacklist();
  }, []);

  const filtered = useMemo(() => {
    const lower = search.toLowerCase();
    return entries.filter(entry =>
      !lower ||
      entry.other_user?.name?.toLowerCase().includes(lower) ||
      entry.reason?.toLowerCase().includes(lower)
    );
  }, [entries, search]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
            <UserX className="w-5 h-5 text-gray-900" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Blacklist</h1>
            <p className="text-sm text-gray-600">Outsiders barred from the organization - read only</p>
          </div>
        </div>
      </div>

      <div className="relative sm:max-w-sm">
        <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          placeholder="Search by name or reason..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-9 pr-4 py-2 text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
          <div className="min-w-[600px]">
          <div className="grid grid-cols-4 gap-4 px-6 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
            <div className="col-span-2">Name / Contact</div>
            <div>Reason</div>
            <div>Date Added</div>
          </div>
          <div className="divide-y divide-gray-200">
            {filtered.length === 0 ? (
              <p className="text-center text-gray-500 py-8">The blacklist is currently empty.</p>
            ) : (
              filtered.map(entry => (
                <div key={entry.id} className="grid grid-cols-4 gap-4 px-6 py-4 items-center text-sm">
                  <div className="col-span-2 flex items-center space-x-3">
                    <img
                      src={entry.other_user?.photo || `https://ui-avatars.com/api/?name=${entry.other_user?.name || 'Unknown'}&background=e2e8f0&color=334155`}
                      alt="avatar"
                      className="w-8 h-8 rounded-full object-cover"
                    />
                    <div>
                      <div className="font-medium text-gray-900">{entry.other_user?.name || 'Unknown'}</div>
                      <div className="text-xs text-gray-500">{entry.other_user?.contact || 'N/A'}</div>
                    </div>
                  </div>
                  <div className="text-gray-700">{entry.reason}</div>
                  <div className="text-gray-500">{new Date(entry.created_at).toLocaleDateString()}</div>
                </div>
              ))
            )}
          </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Blacklist;
