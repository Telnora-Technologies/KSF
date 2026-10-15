import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Shield, X, Save, Loader2 } from 'lucide-react';
import Button from '../../components/ui/Button';
import { adminApi, authApi, ApiUser, ApiRole } from '../../services/api';

// Mirrors the mobile app's RoleAssigment.tsx screen exactly: Admin and
// Monitoring/M&E are the only two roles that are genuinely permanent and
// organization-wide, not tied to a specific operation, so they're the only
// ones grantable here. Every other operational role (access_control,
// surveillance, crowd_control, quick_response, traffic_unit, transport,
// gideon) is granted only through an operation's roster instead - see the
// Special Roles page.
const getRoleIdsFromUserRoles = (userRoles: ApiUser['roles']): number[] =>
  Array.isArray(userRoles) ? userRoles.map(r => r.role.id) : userRoles ? [userRoles.role.id] : [];

const formatRoleName = (name: string) => name.replace(/_/g, ' ');

// The roles the Admin can give here, in the order and plain words they are shown in.
const GRANTABLE_ROLES: { name: string; label: string }[] = [
  { name: 'admin', label: 'Admin' },
  { name: 'monitoring_evaluation', label: 'Monitoring and Evaluation (M&E)' },
  { name: 'finance', label: 'Finance (the Steward)' },
  { name: 'secretariat', label: 'Secretariat (the Secretary)' },
  { name: 'inventory', label: 'Inventory (the Guardian)' },
  { name: 'transport_lead', label: 'Transport lead' },
  { name: 'transport_dispatcher', label: 'Transport dispatcher' },
  { name: 'transport_coordinator', label: 'Transport coordinator' },
  { name: 'transport_conductor', label: 'Transport conductor' },
];
const grantableLabel = (name: string) => GRANTABLE_ROLES.find(g => g.name === name)?.label ?? formatRoleName(name);

const RoleAssignment: React.FC = () => {
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [roles, setRoles] = useState<ApiRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Admin, M&E and the four Transport roles are permanent account roles.
  const assignableRoles = GRANTABLE_ROLES
    .map(g => roles.find(r => r.name === g.name))
    .filter((r): r is ApiRole => r !== undefined);
  // False while the list of roles in the pop-up still has more below what is on screen.
  const [rolesAtEnd, setRolesAtEnd] = useState(false);
  const rolesBox = useRef<HTMLDivElement>(null);
  const checkRolesEnd = () => {
    const el = rolesBox.current;
    if (el) setRolesAtEnd(el.scrollTop + el.clientHeight >= el.scrollHeight - 8);
  };


  const [selectedUser, setSelectedUser] = useState<ApiUser | null>(null);
  // When the pop-up opens, work out at once whether every role fits (then no hint is needed).
  useLayoutEffect(() => { if (selectedUser) checkRolesEnd(); }, [selectedUser, roles]); // eslint-disable-line react-hooks/exhaustive-deps
  const [userRoleIds, setUserRoleIds] = useState<number[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, rolesRes] = await Promise.all([adminApi.getAllUsers(), authApi.getAllRoles()]);
      setUsers(usersRes.success && Array.isArray(usersRes.data) ? usersRes.data : []);
      setRoles(rolesRes.success && Array.isArray(rolesRes.data) ? rolesRes.data : []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load users or roles');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const openModal = (user: ApiUser) => {
    setSelectedUser(user);
    setUserRoleIds(getRoleIdsFromUserRoles(user.roles));
  };

  const closeModal = () => {
    setSelectedUser(null);
    setUserRoleIds([]);
  };

  const toggleRole = (roleId: number) => {
    setUserRoleIds(prev => prev.includes(roleId) ? prev.filter(id => id !== roleId) : [...prev, roleId]);
  };

  const doSave = async () => {
    if (!selectedUser) return;
    setIsSaving(true);
    try {
      const res = await adminApi.updateUserRoles(selectedUser.id, userRoleIds);
      if (!res.success) throw new Error(res.message || 'Failed to update roles');
      closeModal();
      await loadData();
    } catch (e: any) {
      alert(e?.message || 'Failed to update roles');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = () => {
    if (!selectedUser) return;
    const originalRoleIds = getRoleIdsFromUserRoles(selectedUser.roles);
    const adminRoleId = assignableRoles.find(r => r.name === 'admin')?.id ?? -1;
    const gainedAdmin = userRoleIds.includes(adminRoleId) && !originalRoleIds.includes(adminRoleId);
    const message = gainedAdmin
      ? `Give ${selectedUser.firstname} ${selectedUser.lastname} the Admin role? They will get full system access, including the ability to change other people's roles and status.`
      : `Save the role changes for ${selectedUser.firstname} ${selectedUser.lastname}?`;
    if (window.confirm(message)) doSave();
  };

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <Shield className="w-5 h-5 text-gray-900" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Role Assignment</h1>
      </div>

      {loading ? (
        <div className="flex justify-center p-16"><Loader2 className="animate-spin h-8 w-8 text-blue-600" /></div>
      ) : error ? (
        <div className="text-center text-red-600 py-10">{error}</div>
      ) : users.length === 0 ? (
        <p className="text-center text-gray-500 py-10">No users found</p>
      ) : (
        <div className="space-y-2">
          {users.map(u => (
            <button
              key={u.id}
              data-tour={users[0]?.id === u.id ? 'role.user_row' : undefined}
              onClick={() => openModal(u)}
              className="w-full text-left bg-white border border-gray-200 rounded-lg p-4 hover:bg-gray-50 flex items-center justify-between gap-3"
            >
              <div>
                <p className="font-medium text-gray-900">{u.firstname} {u.lastname}</p>
                <div className="flex flex-wrap gap-1 mt-1">
                  {(Array.isArray(u.roles) ? u.roles : u.roles ? [u.roles] : []).map((r, i) => (
                    <span key={i} className="text-xs bg-gray-900 text-white px-2 py-0.5 rounded-full capitalize">
                      {formatRoleName(r.role.name)}
                    </span>
                  ))}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {selectedUser && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-start mb-1">
              <h3 className="text-lg font-bold text-gray-900">Manage Roles for {selectedUser.firstname} {selectedUser.lastname}</h3>
              <button onClick={closeModal}><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <p className="text-xs text-gray-500 mb-4">
              Admin, Monitoring/M&amp;E, Finance, Secretariat, Inventory and the four Transport roles are granted here.
              Every other role comes from an operation&apos;s roster instead.
            </p>
            <div data-tour="role.list" ref={rolesBox} onScroll={checkRolesEnd} className="space-y-2 mb-2 overflow-y-auto min-h-0 pr-1">
              {assignableRoles.length > 0 ? assignableRoles.map(role => (
                <label key={role.id} className="flex items-center justify-between p-3 border border-gray-200 rounded-md cursor-pointer hover:bg-gray-50">
                  <span className="text-sm text-gray-900">{grantableLabel(role.name)}</span>
                  <input
                    type="checkbox"
                    checked={userRoleIds.includes(role.id)}
                    onChange={() => toggleRole(role.id)}
                    className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                  />
                </label>
              )) : <p className="text-sm text-gray-500">No roles available.</p>}
            </div>
            {assignableRoles.length > 4 && !rolesAtEnd && (
              <div className="text-center text-xs font-bold text-blue-700 pt-1 pb-2" role="status">▼ Scroll for more roles ({assignableRoles.length} in all)</div>
            )}
            <div className="mb-4" />
            <div className="flex gap-3">
              <Button data-tour="role.save" onClick={handleSave} disabled={isSaving} className="flex-1 bg-gray-900 hover:bg-gray-800 text-white">
                {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save
              </Button>
              <Button onClick={closeModal} variant="outline" className="flex-1 text-gray-700 border-gray-300">
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RoleAssignment;
