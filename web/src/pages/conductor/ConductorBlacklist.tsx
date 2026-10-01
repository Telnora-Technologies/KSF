import React, { useEffect, useState } from 'react';
import { UserX, Loader2 } from 'lucide-react';
import { blacklistApi, ApiBlacklistEntry } from '../../services/api';

// Read-only blacklist lookup for the conductor role - same record book used
// by Access Control / Performance Management, just without the add/remove
// actions (conductors don't manage the blacklist, only need to check it).
const ConductorBlacklist: React.FC = () => {
  const [blacklist, setBlacklist] = useState<ApiBlacklistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchBlacklist = async () => {
      try {
        setLoading(true);
        const res = await blacklistApi.getBlacklistedUsers();
        if (res.success && Array.isArray(res.data)) {
          setBlacklist(res.data);
        } else {
          throw new Error('Failed to fetch blacklist');
        }
      } catch (err) {
        console.error('Failed to fetch blacklist:', err);
        setError('Failed to load the blacklist. Please try again.');
      } finally {
        setLoading(false);
      }
    };
    fetchBlacklist();
  }, []);

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString();
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <UserX className="w-5 h-5 text-gray-900" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Blacklist</h1>
          <p className="text-sm text-gray-500">Outsiders barred from the organization (read-only)</p>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center items-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
        </div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
          <div className="min-w-[700px]">
          <div className="grid grid-cols-5 gap-4 px-6 py-4 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
            <div className="col-span-2">Name</div>
            <div>Tag/Identity</div>
            <div>Reason</div>
            <div>Date Added</div>
          </div>
          <div className="divide-y divide-gray-200">
            {blacklist.length === 0 ? (
              <p className="text-center text-gray-500 py-8">The blacklist is currently empty.</p>
            ) : (
              blacklist.map((entry) => (
                <div key={entry.id} className="grid grid-cols-5 gap-4 px-6 py-4 items-center">
                  <div className="col-span-2 flex items-center space-x-3">
                    <img
                      src={
                        entry.other_user?.photo ||
                        `https://ui-avatars.com/api/?name=${(entry.other_user?.name || 'Unknown').replace(' ', '+')}&background=e2e8f0&color=334155`
                      }
                      alt="avatar"
                      className="w-8 h-8 rounded-full"
                    />
                    <div>
                      <div className="text-sm font-medium text-gray-900">{entry.other_user?.name || 'Unknown'}</div>
                      <div className="text-xs text-gray-600">{entry.other_user?.contact || 'N/A'}</div>
                    </div>
                  </div>
                  <div>
                    <span
                      className={`inline-block px-2 py-0.5 text-xs rounded-full ${
                        entry.other_user?.tag === 'VIP' ? 'bg-yellow-100 text-yellow-800' : 'bg-gray-100 text-gray-800'
                      }`}
                    >
                      {entry.other_user?.tag || 'Unknown'}
                    </span>
                    <div className="text-xs text-gray-500 mt-1">{entry.other_user?.identity || 'N/A'}</div>
                  </div>
                  <div className="text-sm text-gray-700">{entry.reason}</div>
                  <div className="text-sm text-gray-700">{formatDate(entry.created_at)}</div>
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

export default ConductorBlacklist;
