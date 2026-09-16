import React, { useEffect, useMemo, useState } from 'react';
import { Ribbon, Loader2, X, Search } from 'lucide-react';
import Button from '../../components/ui/Button';
import { authApi, adminApi, ApiRole, ApiUser } from '../../services/api';

// Must match pkg/users/model/users.go's FunctionalRoles exactly — an
// exclude-list here previously let transport_dispatcher/coordinator/
// conductor through as headable cards even though the backend rejects them.
// Transport is a single unit with Transport Lead at its head; dispatcher,
// coordinator, and conductor are positions within that one unit, not
// separate headable functions of their own.
const FUNCTIONAL_ROLES = [
  'monitoring_evaluation',
  'surveillance',
  'access_control',
  'traffic_unit',
  'crowd_control',
  'quick_response',
  'transport_lead',
];

const displayName = (name: string) =>
  name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const RoleHeadManagement: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roles, setRoles] = useState<ApiRole[]>([]);
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [assigningRole, setAssigningRole] = useState<ApiRole | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [rolesRes, usersRes] = await Promise.all([
        authApi.getAllRoles(),
        adminApi.getAllUsers(),
      ]);
      if (rolesRes.success) setRoles(rolesRes.data);
      if (usersRes.success) setUsers(usersRes.data);
    } catch (err: any) {
      setError(err.message || 'Failed to load roles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const functionalRoles = useMemo(
    () => roles.filter((r) => FUNCTIONAL_ROLES.includes(r.name)),
    [roles]
  );

  const userHasRole = (u: ApiUser, roleName: string) => {
    const roles = Array.isArray(u.roles) ? u.roles : u.roles ? [u.roles] : [];
    return roles.some((r: any) => r.role?.name === roleName);
  };

  const eligibleUsers = useMemo(() => {
    if (!assigningRole) return [];
    let result = users.filter((u) => userHasRole(u, assigningRole.name));
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      result = result.filter((u) => `${u.firstname} ${u.lastname}`.toLowerCase().includes(q));
    }
    return result;
  }, [users, assigningRole, searchTerm]);

  const openAssignModal = (role: ApiRole) => {
    setAssigningRole(role);
    setSearchTerm('');
  };

  const closeModal = () => setAssigningRole(null);

  const handleAssign = async (userId: number) => {
    if (!assigningRole) return;
    setIsSubmitting(true);
    try {
      await authApi.assignRoleHead({ role_id: assigningRole.id, user_id: userId });
      closeModal();
      await fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to assign role head.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemove = async (role: ApiRole) => {
    if (!window.confirm(`Remove ${role.head?.firstname} as head of ${displayName(role.name)}?`)) return;
    try {
      await authApi.removeRoleHead(role.id);
      await fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to remove role head.');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
        <span className="ml-3 text-gray-600">Loading Role Heads...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-center text-red-600">
        <p>Error: {error}</p>
        <Button onClick={fetchData} className="mt-4">Try Again</Button>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 p-6">
      <div className="flex items-center space-x-3 mb-6">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <Ribbon className="w-5 h-5 text-gray-900" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Role Heads</h1>
          <p className="text-sm text-gray-500">Designate who leads each functional role — validated against who actually holds it.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {functionalRoles.map((role) => (
          <div key={role.id} className="bg-white rounded-lg border border-gray-200 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-gray-900">{displayName(role.name)}</h3>
            </div>

            <div className="bg-gray-50 rounded-lg p-3 mb-4 min-h-[60px] flex items-center">
              {role.head ? (
                <div className="flex items-center space-x-3">
                  {role.head.photo ? (
                    <img src={role.head.photo} alt="" className="w-9 h-9 rounded-full object-cover" />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-gray-300 flex items-center justify-center text-xs font-medium text-gray-700">
                      {role.head.firstname?.[0]}{role.head.lastname?.[0]}
                    </div>
                  )}
                  <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">Current Head</p>
                    <p className="text-sm font-medium text-gray-900">{role.head.firstname} {role.head.lastname}</p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-gray-400 italic">No head assigned</p>
              )}
            </div>

            <div className="flex gap-2">
              <Button
                size="sm"
                className="flex-1 bg-gray-900 hover:bg-gray-800 text-white"
                onClick={() => openAssignModal(role)}
              >
                {role.head ? 'Change' : 'Assign'}
              </Button>
              {role.head && (
                <Button
                  size="sm"
                  variant="outline"
                  className="text-red-600 border-red-200 hover:bg-red-50"
                  onClick={() => handleRemove(role)}
                >
                  Remove
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      {assigningRole && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={closeModal}>
          <div className="bg-white rounded-lg p-6 w-full max-w-md max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Select New Head</h3>
                <p className="text-sm text-gray-500">People holding {displayName(assigningRole.name)}</p>
              </div>
              <button onClick={closeModal}><X className="w-5 h-5 text-gray-500" /></button>
            </div>

            <div className="relative mb-4">
              <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search personnel..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 w-full focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="overflow-y-auto flex-1">
              {eligibleUsers.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-6 italic">
                  Nobody holds this role yet — assign the role to someone first.
                </p>
              ) : (
                eligibleUsers.map((u) => (
                  <button
                    key={u.id}
                    disabled={isSubmitting}
                    onClick={() => handleAssign(u.id)}
                    className="w-full flex items-center space-x-3 py-3 border-b border-gray-100 hover:bg-gray-50 text-left disabled:opacity-50"
                  >
                    {u.photo ? (
                      <img src={u.photo} alt="" className="w-9 h-9 rounded-full object-cover" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-gray-300 flex items-center justify-center text-xs font-medium text-gray-700">
                        {u.firstname?.[0]}{u.lastname?.[0]}
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-medium text-gray-900">{u.firstname} {u.lastname}</p>
                      <p className="text-xs text-gray-500">{u.user_name}</p>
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

export default RoleHeadManagement;
