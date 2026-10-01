import React, { useState, useEffect } from 'react';
import { Loader2, UserX } from 'lucide-react';
import { blacklistApi, ApiBlacklistEntry } from '../../services/api';

const formatDate = (dateString: string) => {
  try {
    return new Date(dateString).toLocaleString();
  } catch {
    return dateString;
  }
};

// Record book of outsiders barred from the organisation, not app users.
// Crowd Control has no write access - read-only, mirrors the Admin
// Blacklist Management list view.
const Blacklist: React.FC = () => {
  const [blacklist, setBlacklist] = useState<ApiBlacklistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchBlacklist = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await blacklistApi.getBlacklistedUsers();
        if (res.success) {
          setBlacklist(res.data || []);
        } else {
          setError('Failed to load the blacklist');
        }
      } catch (err) {
        console.error('Error loading blacklist:', err);
        setError('Failed to load the blacklist');
      } finally {
        setLoading(false);
      }
    };
    fetchBlacklist();
  }, []);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <UserX className="w-5 h-5 text-gray-900" />
        </div>
        <h1 className="text-2xl font-bold text-white">Blacklist</h1>
      </div>
      <p className="text-sm text-gray-400 -mt-4">Outsiders barred from the organisation. Read-only.</p>

      {loading ? (
        <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-300" /></div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
          <div className="min-w-[700px]">
          <div className="grid grid-cols-5 gap-4 px-6 py-4 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
            <div className="col-span-2">Name</div>
            <div>Contact</div>
            <div>Reason</div>
            <div>Date Added</div>
          </div>
          <div className="divide-y divide-gray-200">
            {blacklist.length === 0 ? (
              <p className="text-center text-gray-500 py-8">The blacklist is currently empty.</p>
            ) : (
              blacklist.map(entry => (
                <div key={entry.id} className="grid grid-cols-5 gap-4 px-6 py-4 items-center">
                  <div className="col-span-2 flex items-center space-x-3">
                    <img
                      src={entry.other_user?.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(entry.other_user?.name || 'Unknown')}&background=e2e8f0&color=334155`}
                      alt="avatar"
                      className="w-8 h-8 rounded-full"
                    />
                    <div>
                      <div className="text-sm font-medium text-gray-900">{entry.other_user?.name || 'Unknown'}</div>
                      <div className="text-xs text-gray-600">{entry.other_user?.identity}</div>
                    </div>
                  </div>
                  <div className="text-sm text-gray-700">{entry.other_user?.contact || 'N/A'}</div>
                  <div className="text-sm text-gray-700 truncate" title={entry.reason}>{entry.reason}</div>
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

export default Blacklist;
