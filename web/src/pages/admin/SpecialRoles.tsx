import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Eye, Car, Users as UsersIcon, Zap, Bus, Radio, Map, User as UserIcon, Loader2, Layers, ChevronRight } from 'lucide-react';
import {
  specialRolesApi,
  operationsApi,
  ApiOperation,
  ApiSpecialRoleAssignment,
} from '../../services/api';

// Roles Overview (read-only) - twin of the phone's SpecialRolesScreen. Who holds
// which role, across ALL operations, with a count per role. People are added to
// or removed from an operation on that operation's own Roster (tick many people
// at once, copy another operation's roster, set the team lead); this page used
// to offer a slower one-at-a-time Assign/Remove of its own, which is gone.
const SPECIAL_ROLES = [
  { id: 'surveillance', label: 'Surveillance', fullName: 'Surveillance', icon: Eye, color: '#06B6D4' },
  { id: 'access_control', label: 'Access Control', fullName: 'Access Control', icon: Shield, color: '#8B5CF6' },
  { id: 'traffic_unit', label: 'Traffic Unit', fullName: 'Traffic Unit', icon: Car, color: '#F59E0B' },
  { id: 'crowd_control', label: 'Crowd Control', fullName: 'Crowd Control', icon: UsersIcon, color: '#F97316' },
  { id: 'quick_response', label: 'Quick Response', fullName: 'Quick Response (QRF)', icon: Zap, color: '#EF4444' },
  { id: 'transport_lead', label: 'Transport Lead', fullName: 'Transport Lead', icon: Bus, color: '#3B82F6' },
  { id: 'transport_dispatcher', label: 'Transport Dispatcher', fullName: 'Transport Dispatcher', icon: Radio, color: '#0EA5E9' },
  { id: 'transport_coordinator', label: 'Transport Coordinator', fullName: 'Transport Coordinator', icon: Map, color: '#22C55E' },
  { id: 'transport_conductor', label: 'Transport Conductor', fullName: 'Transport Conductor', icon: UserIcon, color: '#84CC16' },
] as const;

const roleMeta = (roleId: string) =>
  SPECIAL_ROLES.find((r) => r.id === roleId) || {
    id: roleId,
    label: roleId.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
    fullName: roleId.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
    icon: Layers,
    color: '#6B7280',
  };

const userLabel = (u: { firstname?: string; lastname?: string; user_name?: string }) =>
  `${u.firstname ?? ''} ${u.lastname ?? ''}`.trim() || u.user_name || 'Unknown';

const SpecialRoles: React.FC = () => {
  const navigate = useNavigate();
  const [operations, setOperations] = useState<ApiOperation[]>([]);
  const [assignments, setAssignments] = useState<ApiSpecialRoleAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [opsRes, assignRes] = await Promise.all([
          operationsApi.getAllOperations(),
          // operation_id=0 asks the backend to list assignments across every
          // operation - the cross-operation view this page is for.
          specialRolesApi.getAssignments(0),
        ]);
        setOperations(opsRes.success && Array.isArray(opsRes.data) ? opsRes.data : []);
        setAssignments(assignRes.success && Array.isArray(assignRes.data) ? assignRes.data : []);
      } catch (e: any) {
        setError(e?.message || 'Failed to load roles data');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Only people on operations that are running right now: a role is held while its operation is active,
  // so assignments left over on finished, scheduled or cancelled operations are not counted or listed.
  const running = useMemo(() => {
    const runningIds = new Set(operations.filter((o) => String(o.status || '').toLowerCase() === 'active').map((o) => o.id));
    return assignments.filter((a) => runningIds.has(a.operation_id));
  }, [operations, assignments]);

  const roleStats = useMemo(() => {
    const counts: Record<string, number> = {};
    running.forEach((a) => { counts[a.role] = (counts[a.role] || 0) + 1; });
    return counts;
  }, [running]);

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Roles Overview</h1>
        <p className="text-sm text-gray-500 mt-1">Who holds which role on the operations running now</p>
      </div>

      <button
        onClick={() => navigate('/admin?page=operations')}
        className="w-full flex items-center gap-3 text-left bg-indigo-50 border border-indigo-100 rounded-xl p-4 mb-6 hover:bg-indigo-100/60"
      >
        <UsersIcon className="w-5 h-5 text-indigo-600 shrink-0" />
        <span className="flex-1">
          <span className="block text-sm font-bold text-gray-900">To add or remove people, open an operation&apos;s Roster</span>
          <span className="block text-xs text-gray-500">Tick many people at once, or copy another operation&apos;s roster.</span>
        </span>
        <ChevronRight className="w-4 h-4 text-gray-400" />
      </button>

      {loading ? (
        <div className="flex justify-center p-16"><Loader2 className="animate-spin h-8 w-8 text-blue-600" /></div>
      ) : error ? (
        <div className="text-center text-red-600 py-10">{error}</div>
      ) : (
        <>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">Role Overview</h2>
          <div className="flex flex-wrap gap-2 mb-8">
            {SPECIAL_ROLES.map((role) => {
              const Icon = role.icon;
              return (
                <div key={role.id} className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-white" style={{ borderColor: role.color }}>
                  <div className="w-6 h-6 rounded flex items-center justify-center" style={{ backgroundColor: `${role.color}20` }}>
                    <Icon className="w-3.5 h-3.5" style={{ color: role.color }} />
                  </div>
                  <span className="text-sm font-semibold text-gray-800">{role.label}</span>
                  <span className="text-base font-bold" style={{ color: role.color }}>{roleStats[role.id] || 0}</span>
                </div>
              );
            })}
          </div>

          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">Active Assignments · {running.length}</h2>
          {running.length === 0 ? (
            <div className="flex flex-col items-center text-center py-16 px-8 bg-white rounded-xl border border-gray-200 gap-2">
              <Shield className="w-9 h-9 text-gray-300" />
              <p className="font-semibold text-gray-700">Nobody is on a role in a running operation</p>
              <p className="text-sm text-gray-500 max-w-sm">Open an operation&apos;s Roster to put people in roles. They hold a role while the operation is active.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {running.map((a) => {
                const role = roleMeta(a.role);
                const Icon = role.icon;
                return (
                  <div key={a.id} className="flex items-center gap-3 p-3 rounded-lg bg-white border border-gray-200" style={{ borderLeftWidth: 3, borderLeftColor: role.color }}>
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${role.color}20` }}>
                      <Icon className="w-4 h-4" style={{ color: role.color }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-gray-500">{role.fullName}{a.is_lead ? ' · Team lead' : ''}</p>
                      <p className="text-sm font-bold text-gray-900 truncate">{a.user ? userLabel(a.user) : `User #${a.user_id}`}</p>
                      <p className="text-xs text-gray-500 truncate">↳ {operations.find((o) => o.id === a.operation_id)?.name || `Operation #${a.operation_id}`}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default SpecialRoles;
