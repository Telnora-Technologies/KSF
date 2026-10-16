import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Upload,
  Activity,
  ShieldCheck,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Users,
  Plus,
  Download,
  Search,
  Key,
  Trash2,
  User,
  Shield,
  Clock,
  Settings,
  UserPlus,
  UserCheck,
  UserX,
  Lock,
  Eye,
  ChevronDown,
  X,
  Save,
  Loader2,
  History
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import AuditLogs from './AuditLogs';
import CheckInPhoneSection from './CheckInPhoneSection';
import { exportToCsv } from '../../utils/exportCsv';
import { useAuth } from '../../hooks/useAuth';
import {
  adminApi,
  authApi,
  ApiUser,
  ApiRole,
} from '../../services/api';

// Same rule the server enforces (pkg/users/model CheckNewPassword, mirrored
// from frontend/src/utils/passwordRules.ts) - checked here too so the admin
// sees the reason before anything is sent, not after a failed request.
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;
const utf8Bytes = (text: string): number => {
  let bytes = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) as number;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
};
const passwordProblem = (password: string, username?: string): string | null => {
  if (password.trim() === '') return 'Password cannot be empty or only spaces.';
  if (Array.from(password).length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (utf8Bytes(password) > MAX_PASSWORD_BYTES) return `Password is too long: use at most ${MAX_PASSWORD_BYTES} characters.`;
  if (username && password.trim().toLowerCase() === username.trim().toLowerCase()) return 'Password cannot be the same as the username.';
  return null;
};

// Same wording as the phone's Users screen.
const formatLastSeen = (lastLogin?: string): string => {
  if (!lastLogin) return 'Unknown';
  const loginDate = new Date(lastLogin);
  if (isNaN(loginDate.getTime())) return 'Unknown';
  const diffMins = Math.floor((Date.now() - loginDate.getTime()) / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return loginDate.toLocaleDateString();
};

interface UserManagementProps {
  initialPage?: string;
}

const UserManagement: React.FC<UserManagementProps> = ({ initialPage = 'All Users' }) => {
  // State for active page, default to 'All Users'
  const { user: signedInUser } = useAuth();
  const navigate = useNavigate();
  const [activePage, setActivePage] = useState<string>(initialPage);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'suspended'>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [allUsers, setAllUsers] = useState<ApiUser[]>([]); // Store all fetched users (dashboard stats + the Audit Logs user picker need the full roster)
  // Server-side search+pagination for the actual browsable user table
  // (mirrors the phone app's useSearchUsersQuery) - pulling every user in
  // one shot and filtering client-side, as this page used to, doesn't scale
  // and never used the backend's real search endpoint (U-search).
  const USER_PAGE_SIZE = 20;
  const [pagedUsers, setPagedUsers] = useState<ApiUser[]>([]);
  const [pagedTotal, setPagedTotal] = useState(0);
  const [userPage, setUserPage] = useState(1);
  const [debouncedUserSearch, setDebouncedUserSearch] = useState('');
  const [roles, setRoles] = useState<ApiRole[]>([]); // Store available roles (used for the "User Roles" stat card)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // State for Add User form
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [userName, setUserName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [rank, setRank] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive' | 'suspended'>('active');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // State for Edit User
  const [userToEdit, setUserToEdit] = useState<ApiUser | null>(null); // Basic user info from table
  const [editingUser, setEditingUser] = useState<ApiUser | null>(null); // Full user info from API
  const [isFetchingEditUser, setIsFetchingEditUser] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [tempPassword, setTempPassword] = useState<string | null>(null);

  // Stats - dynamically update roles count
  const stats = [
    {
      title: 'Total Users',
      value: allUsers.length.toLocaleString(),
      change: '',
      trend: 'up',
      icon: Users
    },
    {
      title: 'Active Users',
      value: allUsers.filter(u => u.roles).length.toLocaleString(),
      change: '',
      trend: 'up',
      icon: UserCheck
    },
    {
      title: 'User Roles',
      value: roles.length.toLocaleString(),
      change: '',
      trend: 'up',
      icon: Shield
    },
  ];

  // Fetch initial data (users and roles)
  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersResponse, rolesResponse] = await Promise.all([
        adminApi.getAllUsers(),
        authApi.getAllRoles()
      ]);

      if (usersResponse.success && Array.isArray(usersResponse.data)) {
        setAllUsers(usersResponse.data);
      } else {
        console.error("Failed to fetch users or invalid format:", usersResponse);
        setError("Could not load users.");
        setAllUsers([]);
      }

      if (rolesResponse.success && Array.isArray(rolesResponse.data)) {
        setRoles(rolesResponse.data);
      } else {
        console.error("Failed to fetch roles or invalid format:", rolesResponse);
        setError(prev => prev ? prev + " Could not load roles." : "Could not load roles.");
        setRoles([]);
      }

    } catch (err) {
      console.error("Error fetching data:", err);
      setError("Failed to load user management data. Please try again later.");
      setAllUsers([]);
      setRoles([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Debounce the search box before hitting the real search endpoint.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedUserSearch(searchTerm.trim()), 350);
    return () => clearTimeout(t);
  }, [searchTerm]);

  useEffect(() => {
    setUserPage(1);
  }, [debouncedUserSearch, activePage]);

  const isUserListPage = activePage === 'All Users' || activePage === 'Active Users' || activePage === 'Inactive Users';

  const fetchPagedUsers = async () => {
    try {
      const res = await adminApi.searchUsers({ page: userPage, limit: USER_PAGE_SIZE, search: debouncedUserSearch || undefined });
      if (res.success) {
        setPagedUsers(res.data.users);
        setPagedTotal(res.data.total);
      }
    } catch {
      // Leave the previous page's results showing rather than clearing them.
    }
  };

  useEffect(() => {
    if (!isUserListPage) return;
    fetchPagedUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUserListPage, userPage, debouncedUserSearch]);

  // Fetch full user details when starting an edit
  useEffect(() => {
    const fetchUserForEdit = async () => {
        if (activePage === 'Edit User' && userToEdit) {
            setIsFetchingEditUser(true);
            setError(null);
            try {
                const response = await adminApi.getUserById(userToEdit.id);
                if (response.success) {
                    setEditingUser(response.data);
                    // Pre-fill form state
                    setFirstName(response.data.firstname);
                    setLastName(response.data.lastname);
                    setUserName(response.data.user_name);
                    setContact(response.data.contact || '');
                    setEmail(response.data.email || '');
                    setRank(response.data.rank || '');
                    setStatus((response.data.status as 'active' | 'inactive' | 'suspended') || 'active');
                    setPassword(''); // Don't pre-fill password
                } else {
                    throw new Error("Could not fetch user details.");
                }
            } catch (err: any) {
                setError(`Failed to fetch user details: ${err.message}`);
                setActivePage('All Users'); // Go back if fetch fails
            } finally {
                setIsFetchingEditUser(false);
            }
        }
    };
    fetchUserForEdit();
  }, [activePage, userToEdit]);
  
  // Fetch blocked users
  // Handle Add User form submission
  const handleAddUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password, userName);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and confirmation do not match.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const response = await adminApi.createUserAndAssignRole({
        firstname: firstName,
        lastname: lastName,
        user_name: userName,
        password: password,
        contact: contact,
        email: email || undefined,
        rank: rank || undefined,
        status: status,
        // A new account starts with no role at all — access_control,
        // surveillance, etc. only ever get granted by putting the person on
        // an operation's roster; Admin/M&E get granted afterward from the
        // Edit User screen.
        roles: [],
        // No photo: admin-created users no longer require one — the new
        // user uploads their own after their first login.
      });

      if (response.success) {
        setFirstName('');
        setLastName('');
        setUserName('');
        setPassword('');
        setConfirmPassword('');
        setContact('');
        setEmail('');
        setRank('');
        setStatus('active');
        setActivePage('All Users');
        fetchData();
        fetchPagedUsers();
         alert("User created successfully!");
      } else {
        throw new Error((response as any).message || "Failed to create user.");
      }
    } catch (err: any) {
      console.error("Error adding user:", err);
      setError(`Failed to add user: ${err.message || 'Unknown error'}`);
    } finally {
      setIsSubmitting(false);
    }
  };
  
  // Handle Edit User form submission
  const handleEditUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) {
        setError("No user selected for editing.");
        return;
    }
    setIsSubmitting(true);
    setError(null);

    try {
        const response = await adminApi.updateUser(editingUser.id, {
            firstname: firstName,
            lastname: lastName,
            contact: contact,
            email: email || undefined,
            rank: rank || undefined,
            status: status,
        });

        if (!response.success) {
            throw new Error((response as any).message || "Failed to update user.");
        }

        alert("User updated successfully!");
        setActivePage('All Users');
        setEditingUser(null);
        setUserToEdit(null);
        fetchData();
        fetchPagedUsers();
    } catch (err: any) {
      console.error("Error editing user:", err);
      setError(`Failed to edit user: ${err.message || 'Unknown error'}`);
    } finally {
      setIsSubmitting(false);
    }
  };
  
  // Mirrors UsersScreen.tsx's handleResetPassword - generates a one-time
  // temp password and signs the person out everywhere. Never existed on web
  // before this (U-reset).
  const handleResetPassword = async (user: ApiUser) => {
    if (!window.confirm(`Reset ${user.firstname} ${user.lastname}'s password? They will be signed out everywhere and given a new temporary password.`)) {
      return;
    }
    setResettingPassword(true);
    setTempPassword(null);
    setError(null);
    try {
      const res = await adminApi.resetUserPassword(user.id);
      if (!res.success) throw new Error((res as any).message || 'Failed to reset password.');
      setTempPassword(res.data.temp_password);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setResettingPassword(false);
    }
  };

  // Handle Delete User
  const handleDeleteUser = async (user: ApiUser) => {
    if (!window.confirm(`Are you sure you want to permanently delete ${user.firstname} ${user.lastname}? This cannot be undone.`)) {
        return;
    }
    setError(null);
    try {
        const response = await adminApi.deleteUser(user.id);
        if (response.success) {
            fetchData();
            fetchPagedUsers();
        } else {
            throw new Error((response as any).message || "Failed to delete user.");
        }
    } catch (err: any) {
        console.error("Error deleting user:", err);
        setError(`Failed to delete user: ${err.message || 'Unknown error'}`);
    }
  };

  // Prepare users based on activePage and searchTerm
  // Sourced from the server-side search+paginated result (pagedUsers), not
  // the full allUsers roster - the text search itself now happens on the
  // server (U-search); Active/Inactive and the status dropdown still apply
  // to whichever page is currently loaded, same as before.
  const filteredUsers = pagedUsers
    .filter(user => {
      if (activePage === 'Active Users') return user.roles;
      if (activePage === 'Inactive Users') return !user.roles;
      return true;
    })
    .filter(user => statusFilter === 'all' || (user.status || 'active') === statusFilter);
  const userPageCount = Math.max(1, Math.ceil(pagedTotal / USER_PAGE_SIZE));


  // Sidebar items definition
  const sidebarItems = [
    { title: 'All Users', icon: Users },
    { title: 'Add User', icon: UserPlus },
    { title: 'Active Users', icon: UserCheck },
    { title: 'Inactive Users', icon: UserX },
    { title: 'Audit Logs', icon: History },
  ];

  // Reads the real `status` field (active/inactive/suspended), same as the
  // Status filter dropdown and the Edit form already do - this used to judge
  // "active" purely from whether a role was assigned, so a Suspended user
  // who still held a role showed a green "Active" badge here regardless.
  const getStatusDisplay = (user: ApiUser): { text: string; color: string; icon: React.ReactNode } => {
    const status = user.status || 'active';
    if (status === 'suspended') return { text: 'Suspended', color: 'text-red-700 bg-red-100', icon: <Lock className="w-3 h-3 mr-1" /> };
    if (status === 'inactive') return { text: 'Inactive', color: 'text-gray-700 bg-gray-100', icon: <UserX className="w-3 h-3 mr-1" /> };
    return { text: 'Active', color: 'text-green-700 bg-green-100', icon: <UserCheck className="w-3 h-3 mr-1" /> };
  };

  // --- Main Content Rendering Logic ---
  const renderMainContent = () => {
    const currentPageInfo = sidebarItems.find((item) => item.title === activePage);
    const HeaderIcon = currentPageInfo?.icon || Users;
    const headerTitle = currentPageInfo?.title || 'User Management';

    if (loading && !['Add User', 'Edit User', 'Audit Logs'].includes(activePage)) {
         return <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>;
     }
     if (error && !['Add User', 'Edit User'].includes(activePage)) {
         return <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>;
     }

    switch (activePage) {
      case 'All Users':
      case 'Active Users':
      case 'Inactive Users': {
        // Mirrors frontend/src/features/admin/screens/UsersScreen.tsx (phone):
        // "User Management / Accounts & Permissions", search + add button, the
        // four Administrative Actions, the paged "Active Users" list (all users,
        // 20 per page) with Edit / Delete on each card, and Roles Overview.
        const userRoleNames = (u: ApiUser): string[] =>
          (Array.isArray(u.roles) ? u.roles.map((r) => r?.role?.name) : [(u.roles as any)?.role?.name]).filter(Boolean) as string[];
        const roleLabel = (u: ApiUser): string => {
          const names = userRoleNames(u);
          return names.length ? names[0].replace(/_/g, ' ') : 'No Role';
        };
        const roleCounts: Record<string, number> = {};
        for (const u of allUsers) for (const n of userRoleNames(u)) { const k = n.toLowerCase().replace(/\s+/g, '_'); roleCounts[k] = (roleCounts[k] || 0) + 1; }

        const tiles = [
          { Icon: UserPlus, color: '#3B82F6', title: 'Add User', subtitle: 'Single entry', onClick: () => setActivePage('Add User'), tour: 'users.add_button' },
          { Icon: Upload, color: '#8B5CF6', title: 'Bulk Import', subtitle: 'CSV upload', onClick: () => navigate('/admin?page=bulk-import') },
          { Icon: ShieldCheck, color: '#EF4444', title: 'Audit', subtitle: 'View logs', onClick: () => setActivePage('Audit Logs'), tour: 'users.audit_tile' },
          { Icon: Activity, color: '#10B981', title: 'Live Status', subtitle: "Who's online now", onClick: () => navigate('/admin?page=personnel-status'), tour: 'users.live_status' },
        ];

        const badge = (text: string, cls: string) => (
          <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full ${cls}`}>{text}</span>
        );

        return (
          <div className="max-w-3xl space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">User Management</h1>
              <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Accounts &amp; Permissions</p>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-5 h-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
                <input
                  type="text"
                  placeholder="Search users..." data-tour="users.search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 bg-white border border-gray-300 rounded-xl text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button
                onClick={() => setActivePage('Add User')}
                aria-label="Add user"
                className="w-12 h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center flex-shrink-0"
              >
                <Plus className="w-6 h-6" />
              </button>
            </div>

            <section className="space-y-3">
              <h2 className="text-xl font-extrabold text-gray-900">Administrative Actions</h2>
              <div className="grid grid-cols-2 gap-4">
                {tiles.map((t) => (
                  <button
                    key={t.title}
                    onClick={t.onClick}
                    data-tour={t.tour}
                    aria-label={`${t.title}, ${t.subtitle}`}
                    className="text-left bg-white rounded-2xl border border-gray-200 p-5 shadow-sm hover:shadow-md hover:border-gray-300 transition"
                  >
                    <span className="w-12 h-12 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: t.color }}>
                      <t.Icon className="w-6 h-6 text-white" />
                    </span>
                    <span className="block text-base font-bold text-gray-900">{t.title}</span>
                    <span className="block text-sm text-gray-500 mt-0.5">{t.subtitle}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="text-xl font-extrabold text-gray-900">Active Users</h2>
                <span className="text-sm font-bold text-indigo-600">{pagedTotal} total</span>
              </div>

              {filteredUsers.length === 0 ? (
                <p className="text-sm text-gray-500 p-3">
                  {debouncedUserSearch ? `No users match "${debouncedUserSearch}".` : 'No users yet.'}
                </p>
              ) : (
                filteredUsers.map((u) => {
                  const st = u.status || 'active';
                  const isSelf = String(u.id) === String(signedInUser?.id);
                  const name = `${u.firstname ?? ''} ${u.lastname ?? ''}`.trim() || u.user_name || `Unnamed user #${u.id}`;
                  return (
                    <div key={u.id} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
                      <div className="flex items-center gap-4 p-4">
                        {u.photo ? (
                          <img src={u.photo} alt="" className="w-14 h-14 rounded-full object-cover flex-shrink-0" />
                        ) : (
                          <span className="w-14 h-14 rounded-full bg-gray-200 text-gray-600 font-bold flex items-center justify-center flex-shrink-0">
                            {(u.firstname?.[0] ?? u.user_name?.[0] ?? '?').toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-base font-bold text-gray-900 truncate">{name}</div>
                          <div className="text-sm text-gray-500 truncate">{roleLabel(u)}</div>
                          <div className="flex flex-wrap gap-2 mt-2">
                            {st === 'active' && badge('Active', 'bg-green-100 text-green-800')}
                            {st === 'inactive' && badge('Inactive', 'bg-gray-100 text-gray-700')}
                            {st === 'suspended' && badge('Suspended', 'bg-red-100 text-red-800')}
                            {badge(roleLabel(u), 'bg-blue-100 text-blue-800')}
                          </div>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <div className="text-xs text-gray-500">Last seen</div>
                          <div className="text-sm font-bold text-gray-500">{formatLastSeen(u.last_login)}</div>
                        </div>
                      </div>
                      <div className="flex border-t border-gray-200">
                        <button
                          onClick={() => { setUserToEdit(u); setTempPassword(null); setActivePage('Edit User'); }}
                          aria-label={`Edit ${name}`}
                          className="flex-1 flex items-center justify-center gap-2 py-3 text-sm font-bold text-blue-600 hover:bg-blue-50"
                        >
                          <Pencil className="w-4 h-4" /> Edit
                        </button>
                        {!isSelf && (
                          <>
                            <span className="w-px bg-gray-200" />
                            <button
                              onClick={() => handleDeleteUser(u)}
                              aria-label={`Delete ${name}`}
                              className="flex-1 flex items-center justify-center gap-2 py-3 text-sm font-bold text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" /> Delete
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {pagedTotal > 0 && (
                <div className="flex items-center justify-between pt-2">
                  <button
                    onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                    disabled={userPage <= 1}
                    aria-label="Previous page"
                    className="flex items-center gap-1 p-2 text-[13px] font-bold text-indigo-600 disabled:opacity-50 disabled:text-gray-500"
                  >
                    <ChevronLeft className="w-4 h-4" /> Prev
                  </button>
                  <span className="text-xs text-gray-500">{loading ? 'Loading…' : `Page ${userPage} of ${userPageCount}`}</span>
                  <button
                    onClick={() => setUserPage((p) => Math.min(userPageCount, p + 1))}
                    disabled={userPage >= userPageCount}
                    aria-label="Next page"
                    className="flex items-center gap-1 p-2 text-[13px] font-bold text-indigo-600 disabled:opacity-50 disabled:text-gray-500"
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-extrabold text-gray-900">Roles Overview</h2>
              <div className="grid grid-cols-2 gap-3">
                {roles.filter((r) => r.name !== 'admin').map((r) => (
                  <div key={r.id} className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
                    <div className="text-sm font-bold text-gray-900 capitalize mb-2">{r.name.replace(/_/g, ' ')}</div>
                    {badge(`${roleCounts[r.name.toLowerCase().replace(/\s+/g, '_')] || 0} Users`, 'bg-blue-100 text-blue-800')}
                  </div>
                ))}
              </div>
            </section>
          </div>
        );
      }

     case 'Add User':
        return (
            <>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
                    <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                        <UserPlus className="w-5 h-5 text-gray-900" />
                        </div>
                        <h1 className="text-2xl font-bold text-gray-900">Add New User</h1>
                    </div>
                     <Button variant="outline" onClick={() => setActivePage('All Users')} className="text-gray-700 border-gray-300">
                        Back to User List
                     </Button>
                </div>
                 <div className="bg-white rounded-lg text-gray-900 border border-gray-200 p-6 shadow-sm max-w-2xl mx-auto">
                     <form onSubmit={handleAddUserSubmit} className="space-y-4 text-gray-900">
                         {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Input className='bg-gray-50 text-gray-900' label="First Name" id="firstName" value={firstName} onChange={e => setFirstName(e.target.value)} required />
                            <Input className='bg-gray-50 text-gray-900' label="Last Name" id="lastName" value={lastName} onChange={e => setLastName(e.target.value)} required />
                         </div>
                         <Input className='bg-gray-50 text-gray-900' label="Username" id="userName" value={userName} onChange={e => setUserName(e.target.value)} required />
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Input className='bg-gray-50 text-gray-900' label="Password" id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} required />
                            <Input className='bg-gray-50 text-gray-900' label="Confirm Password" id="confirmPassword" type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required />
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Input type="tel" inputMode="tel" className='bg-gray-50 text-gray-900' label="Contact (Optional)" id="contact" value={contact} onChange={e => setContact(e.target.value)} />
                            <Input className='bg-gray-50 text-gray-900' label="Email (Optional)" id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} />
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Input className='bg-gray-50 text-gray-900' label="Rank (Optional)" id="rank" value={rank} onChange={e => setRank(e.target.value)} />
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
                                <select
                                    value={status}
                                    onChange={e => setStatus(e.target.value as 'active' | 'inactive' | 'suspended')}
                                    className="w-full bg-gray-50 text-gray-900 border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value="active">Active</option>
                                    <option value="inactive">Inactive</option>
                                    <option value="suspended">Suspended</option>
                                </select>
                            </div>
                         </div>

                         <p className="text-xs text-gray-500">
                             No role is assigned here — this account starts bare. Personnel
                             roles (access control, surveillance, etc.) are granted by putting
                             this person on an operation's roster; Admin or M&amp;E standing can
                             be granted afterward from the Roles page.
                         </p>

                         <div className="flex justify-end pt-4">
                             <Button type="submit" disabled={isSubmitting} className="bg-gray-900 hover:bg-gray-800 text-white">
                                 {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                 Create User
                             </Button>
                         </div>
                     </form>
                 </div>
            </>
        );

    case 'Edit User':
        if (isFetchingEditUser || !editingUser) {
             return <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>;
        }
        return (
            <>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
                    <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                        <Settings className="w-5 h-5 text-gray-900" />
                        </div>
                        <h1 className="text-2xl font-bold text-gray-900">Edit User: {editingUser.user_name}</h1>
                    </div>
                     <Button variant="outline" onClick={() => { setActivePage('All Users'); setEditingUser(null); setUserToEdit(null); }} className="text-gray-700 border-gray-300 hover:bg-gray-50">
                        Back to User List
                     </Button>
                </div>
                 <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm max-w-2xl mx-auto">
                     <form onSubmit={handleEditUserSubmit} className="space-y-4">
                         {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                             <Input
              className="bg-white border-gray-300 text-gray-900" label="First Name" id="firstName" value={firstName} onChange={e => setFirstName(e.target.value)} required />
                             <Input
              className="bg-white border-gray-300 text-gray-900" label="Last Name" id="lastName" value={lastName} onChange={e => setLastName(e.target.value)} required />
                         </div>
                         <Input
              className="bg-white border-gray-300 text-gray-900" label="Username" id="userName" value={userName} onChange={e => setUserName(e.target.value)} required disabled />
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Input
              className="bg-white border-gray-300 text-gray-900" label="Contact (Optional)" id="contact" value={contact} onChange={e => setContact(e.target.value)} />
                            <Input
              className="bg-white border-gray-300 text-gray-900" label="Email (Optional)" id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} />
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Input
              className="bg-white border-gray-300 text-gray-900" label="Rank (Optional)" id="rank" value={rank} onChange={e => setRank(e.target.value)} />
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
                                <select
                                    value={status}
                                    onChange={e => setStatus(e.target.value as 'active' | 'inactive' | 'suspended')}
                                    className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value="active">Active</option>
                                    <option value="inactive">Inactive</option>
                                    <option value="suspended">Suspended</option>
                                </select>
                            </div>
                         </div>

                         <div className="flex justify-end pt-4">
                             <Button type="submit" disabled={isSubmitting} className="bg-gray-900 hover:bg-gray-800 text-white">
                                 {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                 Save Changes
                             </Button>
                         </div>
                     </form>

                     <div className="mt-6 pt-6 border-t border-gray-200">
                         <h3 className="text-sm font-semibold text-gray-900 mb-1">Password</h3>
                         <p className="text-xs text-gray-500 mb-3">
                             If this person is locked out or forgot their password, reset it here. They'll be signed out everywhere and given a one-time temporary password.
                         </p>
                         {tempPassword ? (
                             <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-md">
                                 <p className="text-sm text-emerald-800 mb-1">New temporary password (share this with them now — it won't be shown again):</p>
                                 <p className="text-lg font-mono font-semibold text-emerald-900">{tempPassword}</p>
                             </div>
                         ) : (
                             <Button type="button" variant="outline" disabled={resettingPassword} onClick={() => handleResetPassword(editingUser)} className="text-gray-700 border-gray-300 hover:bg-gray-50">
                                 {resettingPassword ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Key className="mr-2 h-4 w-4" />}
                                 Reset Password
                             </Button>
                         )}
                     </div>

                     <CheckInPhoneSection userId={editingUser.id} firstName={editingUser.firstname} />
                 </div>
            </>
        );

    case 'Audit Logs':
        return <AuditLogs onBack={() => setActivePage('All Users')} />;

      default:
        return (
             <div className="relative h-full flex flex-col">
                 <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6 flex-shrink-0">
                     <div className="flex items-center space-x-3">
                         <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                             <HeaderIcon className="w-5 h-5 text-gray-900" />
                         </div>
                         <h1 className="text-2xl font-bold text-gray-900">{headerTitle}</h1>
                     </div>
                 </div>
                 <div className="flex-grow flex items-center justify-center">
                     <h2 className="text-xl font-semibold text-gray-500">
                         {activePage} - Coming Soon...
                     </h2>
                 </div>
             </div>
        );
    }
  };

  return (
    <div className="p-6 bg-gray-50 h-full overflow-y-auto">
      {renderMainContent()}
    </div>
  );
};

export default UserManagement;