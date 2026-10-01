import React, { useEffect, useState, useMemo } from 'react';
import { DoorOpen, Search, Loader2, CheckCircle2, XCircle, Clock3 } from 'lucide-react';
import { accessControlApi, ApiAccessEntry } from '../../services/api';

// Surveillance's view into Access Control activity - read only, reusing
// the same /access-control/entries endpoint Access Control's own
// EntryManagement.tsx already calls. Surveillance can watch what's
// happening at the gate but never create/edit/delete entries here.
const AccessLog: React.FC = () => {
  const [entries, setEntries] = useState<ApiAccessEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'granted' | 'denied' | 'pending'>('all');

  useEffect(() => {
    const fetchEntries = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await accessControlApi.getAccessEntries();
        if (res.success && Array.isArray(res.data)) {
          setEntries(res.data);
        } else {
          setError('Failed to fetch access log.');
        }
      } catch (err: any) {
        setError(err.message || 'Failed to fetch access log.');
      } finally {
        setLoading(false);
      }
    };
    fetchEntries();
  }, []);

  const filteredEntries = useMemo(() => {
    return entries.filter(entry => {
      const matchesStatus = statusFilter === 'all' || entry.status === statusFilter;
      const lowerSearch = search.toLowerCase();
      const matchesSearch =
        !lowerSearch ||
        entry.personName?.toLowerCase().includes(lowerSearch) ||
        entry.badgeId?.toLowerCase().includes(lowerSearch) ||
        entry.entryPoint?.toLowerCase().includes(lowerSearch);
      return matchesStatus && matchesSearch;
    });
  }, [entries, search, statusFilter]);

  const statusBadge = (status: ApiAccessEntry['status']) => {
    switch (status) {
      case 'granted':
        return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700"><CheckCircle2 className="w-3 h-3" />Granted</span>;
      case 'denied':
        return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700"><XCircle className="w-3 h-3" />Denied</span>;
      default:
        return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700"><Clock3 className="w-3 h-3" />Pending</span>;
    }
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Access Log</h1>
          <p className="text-sm text-gray-600 mt-1">Read-only view of Access Control entry activity</p>
        </div>
        <div className="flex items-center space-x-2 text-sm text-gray-500">
          <DoorOpen className="w-4 h-4" />
          <span>{filteredEntries.length} entries</span>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name, badge, or entry point..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="all">All statuses</option>
          <option value="granted">Granted</option>
          <option value="denied">Denied</option>
          <option value="pending">Pending</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          <div className="grid grid-cols-5 gap-4 px-6 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
            <div>Person</div>
            <div>Badge</div>
            <div>Entry Point</div>
            <div>Time</div>
            <div>Status</div>
          </div>
          <div className="divide-y divide-gray-200">
            {filteredEntries.length === 0 ? (
              <p className="text-center text-gray-500 py-8">No access entries found.</p>
            ) : (
              filteredEntries.map(entry => (
                <div key={entry.id} className="grid grid-cols-5 gap-4 px-6 py-3 items-center text-sm">
                  <div>
                    <div className="text-gray-900 font-medium">{entry.personName}</div>
                    <div className="text-xs text-gray-500">{entry.personEmail}</div>
                  </div>
                  <div className="text-gray-700">{entry.badgeId}</div>
                  <div className="text-gray-700">{entry.entryPoint}</div>
                  <div className="text-gray-500">{new Date(entry.timestamp).toLocaleString()}</div>
                  <div>{statusBadge(entry.status)}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AccessLog;
