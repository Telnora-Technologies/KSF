import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  Loader2,
  AlertCircle,
  Search,
  User,
  CheckCircle2,
  Ban,
  X,
} from 'lucide-react';
import { adminApi, blacklistApi, ApiUser } from '../../services/api';

// Mirrors frontend/src/features/admin/screens/VerificationLogsScreen.tsx
// (phone app) - deliberately named "Verify Personnel", not "Logs": this is a
// one-time, right-now blacklist check, not a persisted audit trail. There is
// no backend record of a check ever happening, so the "this session only"
// list below lives purely in this page's own memory, same as the phone
// version, and disappears on refresh/navigation.
type ScanResult = 'clear' | 'blacklisted' | null;

interface SessionCheck {
  id: string;
  user: ApiUser;
  result: ScanResult;
  timestamp: Date;
}

// Same label the phone shows under a person's name.
const roleLabel = (u: ApiUser): string => {
  const names = (Array.isArray(u.roles) ? u.roles.map((r) => r?.role?.name) : []).filter(Boolean) as string[];
  if (!names.length) return 'Personnel';
  if (names.includes('gideon')) return 'Gideon';
  if (names.includes('admin')) return 'Admin';
  return names[0];
};

const VerifyPersonnel: React.FC = () => {
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [showPicker, setShowPicker] = useState(false);
  const [selectedUser, setSelectedUser] = useState<ApiUser | null>(null);

  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<ScanResult>(null);
  const [sessionChecks, setSessionChecks] = useState<SessionCheck[]>([]);

  const fetchUsers = async () => {
    setLoadingUsers(true);
    setError(null);
    try {
      const res = await adminApi.getAllUsers();
      if (res.success) {
        setUsers(res.data);
      } else {
        throw new Error('Failed to load personnel');
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to fetch personnel');
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const filteredUsers = useMemo(() => {
    if (!search.trim()) return users;
    const q = search.toLowerCase();
    return users.filter(u =>
      `${u.firstname} ${u.lastname}`.toLowerCase().includes(q) ||
      roleLabel(u).toLowerCase().includes(q)
    );
  }, [users, search]);

  const handleSelectUser = (u: ApiUser) => {
    setSelectedUser(u);
    setResult(null);
    setShowPicker(false);
    setSearch('');
  };

  const handleCheck = async () => {
    if (!selectedUser) return;
    setChecking(true);
    setResult(null);
    try {
      const res = await blacklistApi.checkIfUserBlacklisted({ user_id: selectedUser.id });
      const outcome: ScanResult = res.data?.blacklisted ? 'blacklisted' : 'clear';
      setResult(outcome);
      setSessionChecks(prev => [{ id: `${Date.now()}`, user: selectedUser, result: outcome, timestamp: new Date() }, ...prev]);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to check blacklist status');
    } finally {
      setChecking(false);
    }
  };

  const handleClear = () => {
    setSelectedUser(null);
    setResult(null);
  };

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-full">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center">
          <ShieldCheck className="w-6 h-6 mr-3 text-blue-600" />
          Verify Personnel
        </h1>
        <p className="text-sm text-gray-600 mt-1">Check current blacklist status</p>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
          <p className="text-red-700 text-sm">{error}</p>
        </div>
      )}

      {/* Verification panel */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm max-w-xl">
        {result && (
          <div className={`flex items-center justify-center gap-3 py-5 rounded-t-xl ${result === 'clear' ? 'bg-green-50' : 'bg-red-50'}`}>
            {result === 'clear' ? <CheckCircle2 className="w-7 h-7 text-green-600" /> : <Ban className="w-7 h-7 text-red-600" />}
            <span className={`text-lg font-extrabold tracking-wide ${result === 'clear' ? 'text-green-700' : 'text-red-700'}`}>
              {result === 'clear' ? 'ACCESS CLEAR' : 'BLACKLISTED'}
            </span>
          </div>
        )}

        <div className="p-5 space-y-4">
          {selectedUser ? (
            <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
              <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold flex-shrink-0">
                {selectedUser.firstname[0]}{selectedUser.lastname[0]}
              </div>
              <div className="flex-1">
                <div className="font-semibold text-gray-900">{selectedUser.firstname} {selectedUser.lastname}</div>
                <div className="text-xs text-gray-500">{roleLabel(selectedUser)}</div>
              </div>
              <button onClick={handleClear} className="p-1 text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowPicker(true)}
              className="w-full flex items-center justify-center gap-2 py-3 border border-dashed border-gray-300 rounded-lg text-blue-600 hover:bg-blue-50 font-medium text-sm"
            >
              <User className="w-4 h-4" /> Select Personnel to Verify
            </button>
          )}

          <button
            onClick={handleCheck}
            disabled={!selectedUser || checking}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-blue-600 text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed hover:bg-blue-700 transition-colors"
          >
            {checking ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}
            {checking ? 'Checking...' : 'Check Status'}
          </button>
        </div>
      </div>

      {sessionChecks.length > 0 && (
        <div className="max-w-xl grid grid-cols-3 gap-2.5">
          {[
            { n: sessionChecks.length, label: 'Scanned', color: '#111827', border: '#E5E7EB' },
            { n: sessionChecks.filter((c) => c.result === 'clear').length, label: 'Clear', color: '#10B981', border: '#10B98166' },
            { n: sessionChecks.filter((c) => c.result === 'blacklisted').length, label: 'Flagged', color: '#EF4444', border: '#EF444466' },
          ].map((s) => (
            <div key={s.label} className="bg-white rounded-xl border text-center py-3" style={{ borderColor: s.border }}>
              <div className="text-[22px] font-extrabold" style={{ color: s.color }}>{s.n}</div>
              <div className="text-[11px] font-semibold uppercase mt-0.5" style={{ color: s.color === '#111827' ? '#6B7280' : s.color }}>{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* This session's checks - not a log, purely in-memory */}
      <div className="max-w-xl space-y-3">
        <h2 className="text-lg font-bold text-gray-900">This Session Only</h2>
        <p className="text-xs text-gray-500 -mt-2">Not saved anywhere - these checks disappear once you leave this screen.</p>
        {sessionChecks.length === 0 ? (
          <div className="bg-white border border-dashed border-gray-200 rounded-xl py-10 text-center">
            <Search className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-500 text-[15px] font-bold">No checks yet this session</p><p className="text-gray-500 text-[13px] mt-1">Select a person and run a check above</p>
          </div>
        ) : (
          sessionChecks.map(c => (
            <div key={c.id} className={`flex items-center gap-3 bg-white rounded-lg border p-3 border-l-4 ${c.result === 'clear' ? 'border-l-green-500' : 'border-l-red-500'} border-gray-200`}>
              {c.result === 'clear'
                ? <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0" />
                : <Ban className="w-5 h-5 text-red-600 flex-shrink-0" />}
              <div className="flex-1">
                <div className="text-sm font-semibold text-gray-900">{c.user.firstname} {c.user.lastname}</div>
              </div>
              <span className={`text-xs font-bold px-2 py-1 rounded ${c.result === 'clear' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {c.result === 'clear' ? 'CLEAR' : 'BLACKLISTED'}
              </span>
              <span className="text-xs text-gray-400">{c.timestamp.toLocaleTimeString()}</span>
            </div>
          ))
        )}
      </div>

      {/* Person picker modal */}
      {showPicker && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={() => setShowPicker(false)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
              <h3 className="font-bold text-gray-900">Select Personnel</h3>
              <button onClick={() => setShowPicker(false)} className="p-1 text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 border-b border-gray-200">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  autoFocus
                  type="text"
                  placeholder="Search by name or role..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              {loadingUsers ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                </div>
              ) : filteredUsers.length === 0 ? (
                <p className="text-center text-gray-500 text-sm py-10">No matching personnel.</p>
              ) : (
                filteredUsers.map(u => (
                  <button
                    key={u.id}
                    onClick={() => handleSelectUser(u)}
                    className="w-full flex items-center gap-3 px-5 py-3 hover:bg-gray-50 border-b border-gray-100 text-left"
                  >
                    <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 text-sm font-bold flex-shrink-0">
                      {u.firstname[0]}{u.lastname[0]}
                    </div>
                    <div>
                      <div className="text-sm font-medium text-gray-900">{u.firstname} {u.lastname}</div>
                      <div className="text-xs text-gray-500">{roleLabel(u)}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VerifyPersonnel;
