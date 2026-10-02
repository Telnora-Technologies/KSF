import React, { useState, useEffect, useMemo } from 'react';
import { Search, User, LogIn, LogOut, Flag, Loader2 } from 'lucide-react';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { vipMemberApi, ApiVipMember } from '../../services/api';

// Web counterpart of the phone's ScannerScreen.tsx - a quick VIP lookup by
// name with a one-tap check-in/check-out, backed by the same VIP directory
// as VIP Management (vip-members). Full registry management (register/edit/
// flag/visit history) lives on the VIP Management page; this is the fast
// entry-point checkpoint version.
const VipLookup: React.FC = () => {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [results, setResults] = useState<ApiVipMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!debouncedSearch) {
      setResults([]);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    vipMemberApi.searchVipMembers({ page: 1, limit: 20, search: debouncedSearch })
      .then((res) => {
        if (cancelled) return;
        if (res.success) setResults(res.data.vip_members || []);
        else setError('Failed to search the VIP directory.');
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message || 'Failed to search the VIP directory.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [debouncedSearch]);

  const sortedResults = useMemo(() => {
    return [...results].sort((a, b) => {
      if (a.present !== b.present) return a.present ? -1 : 1;
      return a.first_name.localeCompare(b.first_name);
    });
  }, [results]);

  const handleCheckIn = async (member: ApiVipMember) => {
    setActingId(member.id);
    try {
      await vipMemberApi.checkInVipMember(member.id);
      setResults((prev) => prev.map((m) => (m.id === member.id ? { ...m, present: true } : m)));
    } catch (err: any) {
      alert(err.message || 'Failed to check in.');
    } finally {
      setActingId(null);
    }
  };

  const handleCheckOut = async (member: ApiVipMember) => {
    setActingId(member.id);
    try {
      await vipMemberApi.checkOutVipMember(member.id);
      setResults((prev) => prev.map((m) => (m.id === member.id ? { ...m, present: false } : m)));
    } catch (err: any) {
      alert(err.message || 'Failed to check out.');
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="p-6 max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">VIP Lookup</h1>
        <p className="text-sm text-gray-600 mt-1">Search the VIP directory and check guests in or out at the gate</p>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <Input
          label="Search VIP by name"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Type a name..."
          icon={<Search className="w-4 h-4" />}
          className="bg-white border-gray-300 text-gray-900"
        />
      </div>

      {error && (
        <div className="p-4 bg-red-50 text-red-700 rounded-md border border-red-200 text-center">{error}</div>
      )}

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : !debouncedSearch ? (
        <div className="flex flex-col items-center py-16 text-gray-400">
          <User className="w-12 h-12 mb-3" />
          <p className="text-sm font-semibold uppercase tracking-wide">Type a name to search the VIP directory</p>
        </div>
      ) : sortedResults.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-gray-400">
          <User className="w-12 h-12 mb-3" />
          <p className="text-sm font-semibold uppercase tracking-wide">No VIP matches "{debouncedSearch}"</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {sortedResults.map((member) => (
            <div key={member.id} className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <img
                  src={member.photo || `https://ui-avatars.com/api/?name=${member.first_name}+${member.last_name}&background=random`}
                  alt=""
                  className="w-12 h-12 rounded-full object-cover border border-gray-200"
                />
                <div className="flex-1">
                  <div className="font-semibold text-gray-900">{member.first_name} {member.last_name}</div>
                  {member.title && <div className="text-xs text-gray-500">{member.title}</div>}
                  <span className={`inline-flex mt-1 px-2 py-0.5 rounded-full text-xs font-bold ${
                    member.present ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'
                  }`}>
                    {member.present ? 'PRESENT' : 'AWAY'}
                  </span>
                </div>
              </div>
              {member.flagged && (
                <div className="flex items-center gap-1 mt-3 text-xs text-amber-700 bg-amber-50 rounded px-2 py-1">
                  <Flag className="w-3 h-3" /> {member.flag_reason || 'Flagged for attention'}
                </div>
              )}
              {member.present ? (
                <Button
                  className="w-full mt-3 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50"
                  disabled={actingId === member.id}
                  onClick={() => handleCheckOut(member)}
                >
                  {actingId === member.id ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <LogOut className="w-4 h-4 mr-2" />}
                  Check Out
                </Button>
              ) : (
                <Button
                  className="w-full mt-3 bg-green-600 hover:bg-green-700 text-white"
                  disabled={actingId === member.id}
                  onClick={() => handleCheckIn(member)}
                >
                  {actingId === member.id ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <LogIn className="w-4 h-4 mr-2" />}
                  Check In
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default VipLookup;
