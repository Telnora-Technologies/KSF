import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import BlacklistCards from '../../components/blacklist/BlacklistCards';
import Button from '../../components/ui/Button';
import { blacklistApi, ApiBlacklistEntry } from '../../services/api';

const formatDate = (dateString: string) => {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'Invalid Date';
    return date.toLocaleString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return dateString;
  }
};

const threatBadge = (level: string) => {
  const map: Record<string, string> = {
    Low: 'bg-gray-100 text-gray-700',
    Medium: 'bg-amber-100 text-amber-800',
    High: 'bg-orange-100 text-orange-800',
    Critical: 'bg-red-100 text-red-800',
  };
  return <span className={`inline-block px-2 py-0.5 text-xs rounded-full font-medium ${map[level] || map.Low}`}>{level}</span>;
};

interface BlacklistReadOnlyProps {
  /** Shown under the page title, e.g. "Outsiders barred from the organization (read-only)". */
  subtitle?: string;
}

// Read-only counterpart to the phone's shared BlacklistScreen.tsx, used by
// every role that can only VIEW the blacklist (conductor, crowd_control,
// traffic_unit, quick_response, surveillance - only Admin and Monitoring &
// Evaluation can add/edit/remove/bulk-import, see admin/PerformanceAnalytics.tsx).
// Search, status filter, stats row, threat/status badges and the details
// view all mirror what every role sees on phone; there is no add/edit/
// remove/bulk UI here at all, matching the backend's write-gate
// (AuthMiddlewareAdminOrMonitoring on pkg/blacklist's write routes).
// subtitle is accepted for compatibility with the old callers; the phone shows the same header for everyone.
const BlacklistReadOnly: React.FC<BlacklistReadOnlyProps> = () => {
  const [blacklist, setBlacklist] = useState<ApiBlacklistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeEntry, setActiveEntry] = useState<ApiBlacklistEntry | null>(null);

  useEffect(() => {
    const fetchBlacklist = async () => {
      try {
        setLoading(true);
        setError(null);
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

  return (
    <div className="h-full">
      <BlacklistCards entries={blacklist} loading={loading} error={error} onOpen={setActiveEntry} />
      {activeEntry && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-lg mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Blacklist Entry Details</h3>
              <Button variant="ghost" size="sm" onClick={() => setActiveEntry(null)}><X className="w-4 h-4" /></Button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex items-center space-x-3">
                <img src={activeEntry.other_user?.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(activeEntry.name)}&background=e2e8f0&color=334155`} alt="avatar" className="w-12 h-12 rounded-full" />
                <div>
                  <div className="font-semibold text-gray-900">{activeEntry.name}</div>
                  <div className="flex items-center space-x-2 mt-1">
                    {threatBadge(activeEntry.threat_level)}
                    <span className={`inline-block px-2 py-0.5 text-xs rounded-full font-medium ${activeEntry.is_active ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-600'}`}>
                      {activeEntry.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><span className="text-gray-500">Type</span><div className="font-medium capitalize">{activeEntry.blacklist_type}</div></div>
                <div><span className="text-gray-500">Identification</span><div className="font-medium">{activeEntry.identification || 'N/A'}</div></div>
                <div><span className="text-gray-500">Contact</span><div className="font-medium">{activeEntry.contact || activeEntry.other_user?.contact || 'N/A'}</div></div>
                <div><span className="text-gray-500">Incident Date</span><div className="font-medium">{activeEntry.incident_date || 'N/A'}</div></div>
                <div><span className="text-gray-500">Incident Location</span><div className="font-medium">{activeEntry.incident_location || 'N/A'}</div></div>
                <div><span className="text-gray-500">Date Added</span><div className="font-medium">{formatDate(activeEntry.created_at)}</div></div>
              </div>
              <div>
                <span className="text-gray-500">Reason</span>
                <div className="font-medium whitespace-pre-wrap">{activeEntry.reason}</div>
              </div>
              {activeEntry.notes && (
                <div>
                  <span className="text-gray-500">Notes</span>
                  <div className="font-medium whitespace-pre-wrap">{activeEntry.notes}</div>
                </div>
              )}
            </div>
            <div className="mt-6 flex justify-end">
              <Button variant="outline" onClick={() => setActiveEntry(null)} className="text-gray-700 border-gray-300 hover:bg-gray-50">Close</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BlacklistReadOnly;
