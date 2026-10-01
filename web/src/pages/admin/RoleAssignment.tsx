import React, { useEffect, useMemo, useState } from 'react';
import { UserCog, Loader2, UserMinus, Crown } from 'lucide-react';
import Button from '../../components/ui/Button';
import { adminApi, authApi, ApiRole, ApiUser } from '../../services/api';

const formatRoleName = (name: string) =>
  name
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

const getUserRoleArray = (user: ApiUser): { id: number; name: string }[] => {
  const roles = Array.isArray(user.roles) ? user.roles : user.roles ? [user.roles] : [];
  return roles.map((r) => ({ id: r.role.id, name: r.role.name }));
};

// Web equivalent of the admin/roles/assign-head and admin/roles/:roleId/head
// endpoints (pkg/users/api/users_router.go:38-39) - designates who heads a
// functional role (distinct from UserManagement.tsx's admin/M&E role
// grant/revoke editor, which is untouched). Had zero web caller anywhere
// before this, on either app.
const RoleAssignment: React.FC = () => {
  const [roles, setRoles] = useState<ApiRole[]>([]);
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyRoleId, setBusyRoleId] = useState<number | null>(null);
  const [pickerRoleId, setPickerRoleId] = useState<number | null>(null);
  const [pickedUserId, setPickedUserId] = useState<string>('');

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [rolesRes, usersRes] = await Promise.all([
        authApi.getAllRoles(),
        adminApi.getAllUsers(),
      ]);
      setRoles(rolesRes.success ? rolesRes.data : []);
      setUsers(usersRes.success ? usersRes.data : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load roles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Per role, which users currently hold it - the backend requires the
  // target user to already hold the role before it can be headed.
  const holdersByRole = useMemo(() => {
    const map = new Map<number, ApiUser[]>();
    for (const role of roles) map.set(role.id, []);
    for (const user of users) {
      for (const r of getUserRoleArray(user)) {
        if (map.has(r.id)) map.get(r.id)!.push(user);
      }
    }
    return map;
  }, [roles, users]);

  const handleOpenPicker = (roleId: number) => {
    setPickerRoleId(roleId);
    setPickedUserId('');
  };

  const handleAssignHead = async (roleId: number) => {
    if (!pickedUserId) return;
    setBusyRoleId(roleId);
    setError(null);
    try {
      await adminApi.assignRoleHead(roleId, Number(pickedUserId));
      setPickerRoleId(null);
      setPickedUserId('');
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Could not assign this role head.');
    } finally {
      setBusyRoleId(null);
    }
  };

  const handleRemoveHead = async (roleId: number, roleName: string) => {
    if (!window.confirm(`Remove the head of ${formatRoleName(roleName)}?`)) return;
    setBusyRoleId(roleId);
    setError(null);
    try {
      await adminApi.removeRoleHead(roleId);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Could not remove this role head.');
    } finally {
      setBusyRoleId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
        <span className="ml-3 text-gray-600">Loading roles...</span>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 p-6">
      <div className="flex items-center space-x-3 mb-6">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <UserCog className="w-5 h-5 text-gray-900" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Role Assignment</h1>
          <p className="text-sm text-gray-500">Designate who heads each functional role.</p>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>
      )}

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        <div className="divide-y divide-gray-100">
          {roles.length === 0 ? (
            <p className="p-6 text-sm text-gray-500 text-center">No roles found.</p>
          ) : (
            roles.map((role) => {
              const holders = holdersByRole.get(role.id) || [];
              const isBusy = busyRoleId === role.id;
              const isPicking = pickerRoleId === role.id;
              return (
                <div key={role.id} className="px-6 py-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-gray-900">{formatRoleName(role.name)}</div>
                      {role.head ? (
                        <div className="flex items-center gap-1 mt-1 text-xs text-emerald-700">
                          <Crown className="w-3.5 h-3.5" />
                          {role.head.firstname} {role.head.lastname}
                        </div>
                      ) : (
                        <div className="text-xs text-gray-400 mt-1">No head assigned</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {role.head ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600 border-red-300 hover:bg-red-50"
                          disabled={isBusy}
                          onClick={() => handleRemoveHead(role.id, role.name)}
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <UserMinus className="w-3.5 h-3.5 mr-1" />}
                          Remove Head
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          className="bg-gray-900 hover:bg-gray-800 text-white"
                          disabled={isBusy || holders.length === 0}
                          onClick={() => handleOpenPicker(role.id)}
                          title={holders.length === 0 ? 'No one holds this role yet' : undefined}
                        >
                          Assign Head
                        </Button>
                      )}
                    </div>
                  </div>

                  {isPicking && (
                    <div className="mt-3 flex items-center gap-2">
                      <select
                        value={pickedUserId}
                        onChange={(e) => setPickedUserId(e.target.value)}
                        className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select a person who holds this role...</option>
                        {holders.map((u) => (
                          <option key={u.id} value={u.id}>{u.firstname} {u.lastname} (@{u.user_name})</option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        className="bg-gray-900 hover:bg-gray-800 text-white"
                        disabled={!pickedUserId || isBusy}
                        onClick={() => handleAssignHead(role.id)}
                      >
                        {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Confirm'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-gray-600 border-gray-300"
                        disabled={isBusy}
                        onClick={() => setPickerRoleId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default RoleAssignment;
