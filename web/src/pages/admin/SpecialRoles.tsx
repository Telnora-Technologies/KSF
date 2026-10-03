import React, { useEffect, useMemo, useState } from 'react';
import { Shield, Eye, Car, Users as UsersIcon, Zap, Bus, Radio, Map, User as UserIcon, X, Loader2, Plus, CheckCircle, Layers } from 'lucide-react';
import Button from '../../components/ui/Button';
import {
  specialRolesApi,
  adminApi,
  operationsApi,
  ApiUser,
  ApiOperation,
  ApiSpecialRoleAssignment,
} from '../../services/api';

// Mirrors the mobile app's SpecialRolesScreen SPECIAL_ROLES list exactly -
// the roles Admin can put someone in for an operation. While that operation
// is active, the person holds this role in the app; it ends with the
// operation. (The old specialist tags - QRF, Medical, K9, ... - are retired
// and not offered here; they only ever show up on existing roster rows
// elsewhere so Admin can remove them.)
const SPECIAL_ROLES = [
  { id: 'surveillance', label: 'Surveillance', fullName: 'Surveillance', icon: Eye, color: '#06B6D4', description: 'Camera monitoring and surveillance logging' },
  { id: 'access_control', label: 'Access Control', fullName: 'Access Control', icon: Shield, color: '#8B5CF6', description: 'Gates, badges, VIP passes and visitor entry' },
  { id: 'traffic_unit', label: 'Traffic Unit', fullName: 'Traffic Unit', icon: Car, color: '#F59E0B', description: 'Vehicle entry, parking and traffic control' },
  { id: 'crowd_control', label: 'Crowd Control', fullName: 'Crowd Control', icon: UsersIcon, color: '#F97316', description: 'Crowd management and barrier control' },
  { id: 'quick_response', label: 'Quick Response', fullName: 'Quick Response (QRF)', icon: Zap, color: '#EF4444', description: 'Rapid response to critical incidents' },
  { id: 'transport_lead', label: 'Transport Lead', fullName: 'Transport Lead', icon: Bus, color: '#3B82F6', description: 'Runs the transport programme' },
  { id: 'transport_dispatcher', label: 'Transport Dispatcher', fullName: 'Transport Dispatcher', icon: Radio, color: '#0EA5E9', description: 'Dispatches vehicles and routes' },
  { id: 'transport_coordinator', label: 'Transport Coordinator', fullName: 'Transport Coordinator', icon: Map, color: '#22C55E', description: 'Coordinates routes and schedules' },
  { id: 'transport_conductor', label: 'Transport Conductor', fullName: 'Transport Conductor', icon: UserIcon, color: '#84CC16', description: 'On the vehicle, reports its status' },
] as const;

type SpecialRoleId = typeof SPECIAL_ROLES[number]['id'];

const roleMeta = (roleId: string) =>
  SPECIAL_ROLES.find((r) => r.id === roleId) || {
    id: roleId,
    label: roleId.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
    fullName: roleId.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
    icon: Layers,
    color: '#6B7280',
    description: '',
  };

const userLabel = (u: { firstname?: string; lastname?: string; user_name?: string }) =>
  `${u.firstname ?? ''} ${u.lastname ?? ''}`.trim() || u.user_name || 'Unknown';

const ENDED_STATUSES = ['completed', 'archived', 'cancelled'];

const SpecialRoles: React.FC = () => {
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [operations, setOperations] = useState<ApiOperation[]>([]);
  const [assignments, setAssignments] = useState<ApiSpecialRoleAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showAssignModal, setShowAssignModal] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selRole, setSelRole] = useState<SpecialRoleId | null>(null);
  const [selUser, setSelUser] = useState<ApiUser | null>(null);
  const [selOp, setSelOp] = useState<ApiOperation | null>(null);
  const [search, setSearch] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, opsRes, assignRes] = await Promise.all([
        adminApi.getAllUsers(),
        operationsApi.getAllOperations(),
        // operation_id=0 (passed as a plain 0) asks the backend to list
        // assignments across every operation - the same cross-operation view
        // the mobile app's SpecialRolesScreen shows, rather than one
        // operation at a time.
        specialRolesApi.getAssignments(0),
      ]);
      setUsers(usersRes.success && Array.isArray(usersRes.data) ? usersRes.data : []);
      setOperations(opsRes.success && Array.isArray(opsRes.data) ? opsRes.data : []);
      setAssignments(assignRes.success && Array.isArray(assignRes.data) ? assignRes.data : []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load special roles data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filteredUsers = useMemo(() => {
    // The phone lists active accounts only.
    const active = users.filter((u) => (u.status || 'active') === 'active');
    if (!search.trim()) return active;
    const q = search.toLowerCase();
    return active.filter((u) => userLabel(u).toLowerCase().includes(q) || u.user_name.toLowerCase().includes(q));
  }, [users, search]);

  // An operation that has already ended is left off this picker entirely -
  // adding someone to an ended operation's roster is refused by the backend.
  const assignableOperations = useMemo(
    () => operations.filter((op) => !ENDED_STATUSES.includes((op.status || '').toLowerCase())),
    [operations]
  );

  const roleStats = useMemo(() => {
    const counts: Record<string, number> = {};
    assignments.forEach((a) => { counts[a.role] = (counts[a.role] || 0) + 1; });
    return counts;
  }, [assignments]);

  const resetModal = () => {
    setSelRole(null);
    setSelUser(null);
    setSelOp(null);
    setStep(1);
    setSearch('');
  };

  const handleConfirmAssign = async () => {
    if (!selRole || !selUser || !selOp) return;
    setIsCreating(true);
    try {
      await specialRolesApi.createAssignment({
        role: selRole,
        user_id: selUser.id,
        operation_id: selOp.id,
      });
      setShowAssignModal(false);
      resetModal();
      await loadAll();
    } catch (e: any) {
      alert(e?.message || 'Failed to save the assignment. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleRemove = async (a: ApiSpecialRoleAssignment) => {
    const role = roleMeta(a.role);
    if (!window.confirm(`Remove this ${role.fullName} assignment?`)) return;
    setRemovingId(a.id);
    try {
      await specialRolesApi.deleteAssignment(a.id);
      await loadAll();
    } catch (e: any) {
      alert(e?.message || 'Failed to remove the assignment.');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      <div className="flex items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Special Roles</h1>
          <p className="text-sm text-gray-500 mt-1">Put people in a role for an operation</p>
        </div>
        <Button
          onClick={() => { resetModal(); setShowAssignModal(true); }}
          className="bg-gray-900 hover:bg-gray-800 text-white flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> Assign
        </Button>
      </div>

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
                <div
                  key={role.id}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-white"
                  style={{ borderColor: role.color }}
                >
                  <div className="w-6 h-6 rounded flex items-center justify-center" style={{ backgroundColor: `${role.color}20` }}>
                    <Icon className="w-3.5 h-3.5" style={{ color: role.color }} />
                  </div>
                  <span className="text-sm font-semibold text-gray-800">{role.label}</span>
                  <span className="text-base font-bold" style={{ color: role.color }}>{roleStats[role.id] || 0}</span>
                </div>
              );
            })}
          </div>

          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">
            Active Assignments · {assignments.length}
          </h2>
          {assignments.length === 0 ? (
            <div className="flex flex-col items-center text-center py-16 px-8 bg-white rounded-xl border border-gray-200 gap-2">
              <Shield className="w-9 h-9 text-gray-300" />
              <p className="font-semibold text-gray-700">No special role assignments yet</p>
              <p className="text-sm text-gray-500 max-w-sm">Click "Assign" to put someone in a role for an operation. They hold that role while the operation is active.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {assignments.map((a) => {
                const role = roleMeta(a.role);
                const Icon = role.icon;
                return (
                  <div
                    key={a.id}
                    className="flex items-center gap-3 p-3 rounded-lg bg-white border border-gray-200"
                    style={{ borderLeftWidth: 3, borderLeftColor: role.color }}
                  >
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${role.color}20` }}>
                      <Icon className="w-4 h-4" style={{ color: role.color }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-gray-500">{role.fullName}</p>
                      <p className="text-sm font-bold text-gray-900 truncate">{a.user ? userLabel(a.user) : `User #${a.user_id}`}</p>
                      <p className="text-xs text-gray-500 truncate">↳ {operations.find((o) => o.id === a.operation_id)?.name || `Operation #${a.operation_id}`}</p>
                    </div>
                    <button
                      title="Remove assignment"
                      onClick={() => handleRemove(a)}
                      disabled={removingId === a.id}
                      className="p-2 rounded hover:bg-red-50 flex-shrink-0"
                    >
                      {removingId === a.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-red-500" />
                      ) : (
                        <X className="w-4 h-4 text-red-500" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {showAssignModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-1 border-b pb-3">
              <div>
                <h3 className="text-lg font-bold">
                  {step === 1 ? 'Select Role' : step === 2 ? 'Select Personnel' : 'Select Operation'}
                </h3>
                <p className="text-xs text-gray-500">Step {step} of 3</p>
              </div>
              <button onClick={() => { setShowAssignModal(false); resetModal(); }}><X className="text-gray-500" /></button>
            </div>

            {step === 1 && (
              <div className="mt-4 space-y-2">
                {SPECIAL_ROLES.map((role) => {
                  const Icon = role.icon;
                  return (
                    <button
                      key={role.id}
                      onClick={() => { setSelRole(role.id); setStep(2); }}
                      className="w-full flex items-center gap-3 p-3 rounded-lg border border-gray-200 hover:bg-gray-50 text-left"
                    >
                      <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${role.color}20` }}>
                        <Icon className="w-4 h-4" style={{ color: role.color }} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-gray-900">{role.fullName}</p>
                        <p className="text-xs text-gray-500">{role.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {step === 2 && (
              <div className="mt-4">
                <input
                  type="text"
                  placeholder="Search personnel…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full px-3 py-2 mb-3 bg-white border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
                <div className="space-y-1 max-h-80 overflow-y-auto">
                  {filteredUsers.length === 0 ? (
                    <p className="text-center text-gray-500 py-8 text-sm">No personnel found</p>
                  ) : filteredUsers.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => { setSelUser(u); setStep(3); }}
                      className="w-full flex items-center gap-3 p-3 rounded-lg border border-gray-200 hover:bg-gray-50 text-left"
                    >
                      <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center flex-shrink-0">
                        <UserIcon className="w-4 h-4 text-blue-600" />
                      </div>
                      <div className="min-w-0"><p className="text-sm font-semibold text-gray-900 truncate">{userLabel(u)}</p><p className="text-xs text-gray-500">{(Array.isArray(u.roles) ? u.roles[0]?.role?.name?.replace(/_/g, ' ') : '') || 'Personnel'}</p></div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="mt-4">
                <div className="flex gap-4 p-3 mb-3 bg-blue-50 border border-blue-100 rounded-lg">
                  <span className="text-sm font-semibold text-gray-800">{roleMeta(selRole || '').fullName}</span>
                  <span className="text-sm font-semibold text-gray-800">{selUser ? userLabel(selUser) : ''}</span>
                </div>
                <div className="space-y-1 max-h-72 overflow-y-auto mb-4">
                  {assignableOperations.length === 0 ? (
                    <p className="text-center text-gray-500 py-8 text-sm">No active or upcoming operations to assign to</p>
                  ) : assignableOperations.map((op) => (
                    <button
                      key={op.id}
                      onClick={() => setSelOp(op)}
                      className={`w-full flex items-center gap-3 p-3 rounded-lg border text-left ${selOp?.id === op.id ? 'border-blue-400 bg-blue-50' : 'border-gray-200 hover:bg-gray-50'}`}
                    >
                      <div className="w-8 h-8 rounded-lg bg-green-50 flex items-center justify-center flex-shrink-0">
                        <Layers className="w-4 h-4 text-green-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-gray-900 truncate">{op.name}</p>
                        <p className="text-xs text-gray-500">OP-{op.id} · {op.status}</p>
                      </div>
                      {selOp?.id === op.id && <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />}
                    </button>
                  ))}
                </div>
                {selOp && (
                  <Button
                    onClick={handleConfirmAssign}
                    disabled={isCreating}
                    className="w-full bg-gray-900 hover:bg-gray-800 text-white flex items-center justify-center gap-2"
                  >
                    {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CheckCircle className="w-4 h-4" /> Confirm Assignment</>}
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SpecialRoles;
