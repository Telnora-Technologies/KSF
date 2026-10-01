import React, { useState, useEffect } from 'react';
import { UserX, Search, Loader2 } from 'lucide-react';
import { blacklistApi, ApiBlacklistEntry } from '../../services/api';

const formatDate = (dateString: string) => {
  try {
    return new Date(dateString).toLocaleString();
  } catch {
    return dateString;
  }
};

// Read-only view of the org's blacklist (outsiders barred from the
// organisation, not app users) - reuses the same blacklistApi already wired
// for PerformanceAnalytics.tsx / UserManagement.tsx, just without any of the
// add/remove actions those admin pages expose. Mirrors how Gideon's
// blacklist view is also read-only.
const Blacklist: React.FC = () => {
  const [entries, setEntries] = useState<ApiBlacklistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    blacklistApi.getBlacklistedUsers()
      .then(res => {
        if (res.success) setEntries(res.data);
        else setError('Failed to load blacklist.');
      })
      .catch(err => setError(err.message || 'Failed to load blacklist.'))
      .finally(() => setLoading(false));
  }, []);

  const filteredEntries = entries.filter(e =>
    (e.other_user?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (e.reason || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-red-50 rounded-lg flex items-center justify-center">
            <UserX className="w-5 h-5 text-red-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Blacklist</h1>
            <p className="text-sm text-gray-600">Outsiders barred from the organisation (read-only)</p>
          </div>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            placeholder="Search blacklist..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center h-64 items-center"><Loader2 className="animate-spin w-8 h-8 text-gray-500" /></div>
      ) : error ? (
        <div className="p-4 bg-red-50 text-red-700 rounded-md border border-red-200">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Name</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Identity / Plate</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Reason</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Added</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredEntries.length > 0 ? filteredEntries.map(entry => (
                <tr key={entry.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{entry.other_user?.name || 'Unknown'}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 font-mono">
                    {entry.other_user?.identity || entry.other_user?.plate_number || '-'}
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">{entry.reason}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-500">{formatDate(entry.created_at)}</td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-gray-500">No blacklist entries found.</td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default Blacklist;
