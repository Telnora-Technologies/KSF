import React, { useState, useEffect } from 'react';
import {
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
  AlertCircle,
  ChevronDown,
  X,
  Save,
  Loader2,
  Upload,  // Added
  History  // Added
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { exportToCsv } from '../../utils/exportCsv';
import { useAuth } from '../../hooks/useAuth';
import {
  adminApi,
  authApi,
  blacklistApi, // Added
  ApiUser, 
  ApiRole, 
  ApiAuditLog,
  ApiBlacklistEntry // Added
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

// Helper to format date
const formatDate = (dateString: string) => {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return "Invalid Date";
    return date.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (e) {
    return dateString;
  }
};

interface UserManagementProps {
  initialPage?: string;
}

const UserManagement: React.FC<UserManagementProps> = ({ initialPage = 'All Users' }) => {
  // State for active page, default to 'All Users'
  const { user: signedInUser } = useAuth();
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
  const [roles, setRoles] = useState<ApiRole[]>([]); // Store available roles
  // Admin and Monitoring/M&E are the only two roles that are genuinely
  // permanent and organization-wide, not tied to a specific operation, so
  // they're the only ones grantable from this generic role editor. Every
  // other operational role (access_control, surveillance, crowd_control,
  // quick_response, traffic_unit, transport, gideon, unit_head) is now
  // granted only through an operation's roster / its own dedicated
  // assignment screen, not by checking a box here.
  const assignableRoles = roles.filter(r => r.name === 'admin' || r.name === 'monitoring_evaluation');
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
  const [selectedRoles, setSelectedRoles] = useState<number[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // State for Edit User
  const [userToEdit, setUserToEdit] = useState<ApiUser | null>(null); // Basic user info from table
  const [editingUser, setEditingUser] = useState<ApiUser | null>(null); // Full user info from API
  const [isFetchingEditUser, setIsFetchingEditUser] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [tempPassword, setTempPassword] = useState<string | null>(null);

  // State for Upload Users
  const [csvFile, setCsvFile] = useState<File | null>(null);
  
  // State for Audit Logs
  const [auditLogs, setAuditLogs] = useState<ApiAuditLog[]>([]);
  // '' (empty) = All Activity (system-wide feed), matching the phone app's
  // "null selectedUserId means All Activity" convention - previously web
  // could only ever look up one user's history (U-audit).
  const [selectedUserForLogs, setSelectedUserForLogs] = useState<string>('');
  const AUDIT_PAGE_SIZE = 25;
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditFailedTotal, setAuditFailedTotal] = useState(0);
  
  // State for Blocked Users
  const [blockedUsers, setBlockedUsers] = useState<ApiBlacklistEntry[]>([]);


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
    {
      title: 'Blocked Users',
      value: blockedUsers.length.toLocaleString(), // Updated
      change: '',
      trend: 'down',
      icon: AlertCircle // Changed
    }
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

  // Fetch data for specific pages when activePage changes
  useEffect(() => {
    const fetchPageData = () => {
        if (activePage === 'Blocked Users') {
            fetchBlockedUsers();
        }
        // Defaults to the All Activity feed, same as the phone app.
        if (activePage === 'Audit Logs') {
            fetchAllAuditLogs(1);
        } else {
            setAuditLogs([]);
            setSelectedUserForLogs('');
        }
    };
    fetchPageData();
  }, [activePage]);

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
                    // Pre-fill roles
                    const userRoleIds = Array.isArray(response.data.roles)
                        ? response.data.roles.map(r => r.role.id)
                        : response.data.roles ? [response.data.roles.role.id] : [];
                    setSelectedRoles(userRoleIds);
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
  
  // Fetch audit logs when user is selected
  const handleFetchAuditLogs = async (userId: string) => {
    if (!userId) {
        fetchAllAuditLogs(1);
        return;
    }
    setLoading(true);
    setError(null);
    try {
        const response = await adminApi.getAuditLogs(Number(userId));
        if (response.success && Array.isArray(response.data)) {
            setAuditLogs(response.data);
            setAuditTotal(response.data.length);
            setAuditFailedTotal(0);
        } else {
            throw new Error((response as any).message || "Failed to fetch audit logs.");
        }
    } catch (err: any) {
        setError(err.message);
    } finally {
        setLoading(false);
    }
  };

  const fetchAllAuditLogs = async (page: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getAllAuditLogs({ page, limit: AUDIT_PAGE_SIZE });
      if (!res.success) throw new Error((res as any).message || 'Failed to fetch audit logs.');
      setAuditLogs(res.data.audits);
      setAuditTotal(res.data.total);
      setAuditFailedTotal(res.data.failed_total);
      setAuditPage(page);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Fetch blocked users
  const fetchBlockedUsers = async () => {
    setLoading(true);
    setError(null);
    try {
        const response = await blacklistApi.getBlacklistedUsers();
        if (response.success && Array.isArray(response.data)) {
            setBlockedUsers(response.data);
        } else {
            throw new Error((response as any).message || "Failed to fetch blocked users.");
        }
    } catch (err: any) {
        setError(err.message);
    } finally {
        setLoading(false);
    }
  };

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
        setSelectedRoles([]);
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

        // Roles are a separate endpoint — only call it if the selection actually changed.
        const currentRoleIds = Array.isArray(editingUser.roles)
            ? editingUser.roles.map(r => r.role.id)
            : editingUser.roles ? [editingUser.roles.role.id] : [];
        const rolesChanged = currentRoleIds.length !== selectedRoles.length ||
            !currentRoleIds.every(id => selectedRoles.includes(id));
        if (rolesChanged) {
            const roleResponse = await adminApi.updateUserRoles(editingUser.id, selectedRoles);
            if (!roleResponse.success) {
                throw new Error(roleResponse.message || "User details saved, but role update failed.");
            }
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
  
  // Handle CSV Upload
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) {
        alert("Please select a CSV file to upload.");
        return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
        const response = await adminApi.uploadCsvForUsers(csvFile);
        if (response.success) {
            alert("Users uploaded successfully!");
            setCsvFile(null);
            (e.target as HTMLFormElement).reset();
            fetchData(); 
        } else {
             throw new Error((response as any).message || "Failed to upload CSV.");
        }
    } catch (err: any) {
        console.error("Error uploading CSV:", err);
        setError(`Failed to upload CSV: ${err.message || 'Unknown error'}`);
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

  // Handle Unblock User
  const handleUnblockUser = async (blacklistEntryId: number) => {
    if (!window.confirm("Are you sure you want to unblock this user?")) {
        return;
    }
    setError(null);
    try {
        const response = await blacklistApi.removeUserFromBlacklist(blacklistEntryId);
        if (response.success) {
            alert("User unblocked successfully.");
            fetchBlockedUsers(); // Refresh the list
        } else {
            throw new Error((response as any).message || "Failed to unblock user.");
        }
    } catch (err: any) {
        setError(err.message);
    }
  };

  const handleRoleCheckboxChange = (roleId: number) => {
    setSelectedRoles(prev =>
        prev.includes(roleId) ? prev.filter(id => id !== roleId) : [...prev, roleId]
    );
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
    { title: 'Upload VIPs/Regulars', icon: Upload },
    { title: 'Audit Logs', icon: History },
    { title: 'Blocked Users', icon: AlertCircle },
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

  // Helper to get details from a blacklist entry. entry.name/blacklist_type/
  // identification are the real, always-populated fields on every entry
  // (pkg/blacklist CreateBlacklistRequest requires name - see
  // ApiBlacklistEntry in services/api.ts); entry.user/other_user are
  // optional linked records, only present when the entry was tied to an
  // existing workforce member or outsider record, so they're used only to
  // enrich the tag/identity shown, never as the name source (an entry with
  // no linked record was previously showing as "Unknown User" here).
  const getBlacklistedUserDetails = (entry: ApiBlacklistEntry) => {
    if (entry.user) {
      return {
        name: entry.name || `${entry.user.firstname} ${entry.user.lastname}`,
        tag: "Workforce",
        identity: entry.user.roles?.[0]?.role?.name || "User",
      };
    }
    if (entry.other_user) {
      return {
        name: entry.name || entry.other_user.name,
        tag: entry.other_user.tag,
        identity: entry.identification || entry.other_user.identity,
      };
    }
    const type = entry.blacklist_type || 'person';
    return {
      name: entry.name || "Unknown User",
      tag: type.charAt(0).toUpperCase() + type.slice(1),
      identity: entry.identification || "N/A",
    };
  };


  // --- Main Content Rendering Logic ---
  const renderMainContent = () => {
    const currentPageInfo = sidebarItems.find((item) => item.title === activePage);
    const HeaderIcon = currentPageInfo?.icon || Users;
    const headerTitle = currentPageInfo?.title || 'User Management';

    if (loading && !['Add User', 'Edit User', 'Upload VIPs/Regulars', 'Audit Logs', 'Blocked Users'].includes(activePage)) {
         return <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>;
     }
     if (error && !['Add User', 'Edit User', 'Upload VIPs/Regulars'].includes(activePage)) {
         return <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>;
     }

    switch (activePage) {
      case 'All Users':
      case 'Active Users':
      case 'Inactive Users':
        return (
          <>
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                  <HeaderIcon className="w-5 h-5 text-gray-900" />
                </div>
                <h1 className="text-2xl font-bold text-gray-900">{headerTitle}</h1>
              </div>
              <div className="flex items-center space-x-3">
                 {activePage === 'All Users' && (
                     <Button
                        className="bg-gray-900 hover:bg-gray-800 text-white"
                        onClick={() => setActivePage('Add User')}
                     >
                       <Plus className="w-4 h-4 mr-2" />
                       Add New User
                     </Button>
                 )}
                <Button
                  variant="outline"
                  className="text-gray-700 border-gray-300 "
                  onClick={() => exportToCsv('users', filteredUsers.map(u => ({
                    id: u.id, first_name: u.firstname, last_name: u.lastname, username: u.user_name,
                    email: u.email || '', rank: u.rank || '', status: u.status || 'active', contact: u.contact,
                    roles: Array.isArray(u.roles) ? u.roles.map(r => r.role.name).join('; ') : (u.roles as any)?.role?.name || '',
                  })))}
                >
                   <Download className="w-4 h-4 mr-2" />
                  Export Users
                </Button>
              </div>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
              {stats.map((stat, index) => (
                 <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                   <div className="flex items-center justify-between mb-4">
                     <div className="text-sm text-gray-600">{stat.title}</div>
                     <stat.icon className="w-5 h-5 text-gray-600" />
                   </div>
                   <div className="text-2xl font-bold text-gray-900 mb-2">{stat.value}</div>
                   <div className="flex items-center text-sm text-green-600">
                     <span>{stat.change}</span>
                   </div>
                 </div>
              ))}
            </div>

            {/* User Directory */}
            <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
                <h3 className="text-lg font-semibold text-gray-900">User Directory ({pagedTotal})</h3>
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Search users..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full sm:w-80 pl-10 pr-4 py-2 bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                   <div className="relative">
                     <Button size="sm" variant="outline" className="text-gray-700 border-gray-300 " onClick={() => setFiltersOpen(v => !v)}>
                         Filters {statusFilter !== 'all' && `(${statusFilter})`} <ChevronDown className="w-4 h-4 ml-1" />
                     </Button>
                     {filtersOpen && (
                       <div className="absolute right-0 mt-2 w-44 bg-white rounded-lg border border-gray-200 shadow-lg z-50 overflow-hidden">
                         {(['all', 'active', 'inactive', 'suspended'] as const).map(s => (
                           <button
                             key={s}
                             className={`w-full text-left px-4 py-2 text-sm capitalize hover:bg-gray-50 ${statusFilter === s ? 'text-gray-900 font-semibold' : 'text-gray-600'}`}
                             onClick={() => { setStatusFilter(s); setFiltersOpen(false); }}
                           >
                             {s === 'all' ? 'All Statuses' : s}
                           </button>
                         ))}
                       </div>
                     )}
                   </div>
                </div>
              </div>

               <div className="overflow-x-auto">
               <div className="min-w-[700px]">
               {/* Table Header */}
               <div className="grid grid-cols-6 gap-4 px-4 py-3 bg-gray-50 rounded-lg mb-4 text-sm font-medium text-gray-700">
                    <div className="col-span-2">User</div>
                    <div>Role(s)</div>
                    <div>Status</div>
                    <div>Last Update</div>
                    <div className="text-right">Actions</div>
               </div>

              {/* User Rows */}
              <div className="space-y-0 divide-y divide-gray-200">
                 {filteredUsers.length > 0 ? filteredUsers.map((user) => {
                    const statusInfo = getStatusDisplay(user);
                    return (
                        <div key={user.id} className="grid grid-cols-6 gap-4 px-4 py-3 hover:bg-gray-50 transition-colors items-center">
                            <div className="flex items-center space-x-3 col-span-2">
                            <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center flex-shrink-0">
                                <User className="w-4 h-4 text-gray-600" />
                            </div>
                            <div>
                                <div className="text-sm font-medium text-gray-900 truncate">{user.firstname} {user.lastname}</div>
                                <div className="text-xs text-gray-500 truncate">{user.user_name}</div>
                            </div>
                            </div>
                            <div className="flex items-center text-xs text-gray-600 truncate">
                             {Array.isArray(user.roles)
                                ? user.roles.map(r => r.role.name).join(', ')
                                : (user.roles as any)?.role?.name || 'N/A'}
                            </div>
                            <div className="flex items-center">
                             <span className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full ${statusInfo.color}`}>
                                {statusInfo.icon}
                                {statusInfo.text}
                             </span>
                            </div>
                            <div className="flex items-center">
                            <span className="text-xs text-gray-500">{new Date(user.updated_at).toLocaleDateString()}</span>
                            </div>
                             <div className="flex items-center justify-end space-x-1">
                                <Button title="Edit User" size="sm" variant="ghost" className="w-8 h-8 p-0 text-gray-500 hover:text-blue-600" onClick={() => { setUserToEdit(user); setTempPassword(null); setActivePage('Edit User'); }}>
                                    <Settings className="w-4 h-4" />
                                </Button>
                                {user.id !== signedInUser?.id && (
                                  <Button title="Delete User" size="sm" variant="ghost" className="w-8 h-8 p-0 text-gray-500 hover:text-red-600" onClick={() => handleDeleteUser(user)}>
                                      <Trash2 className="w-4 h-4" />
                                  </Button>
                                )}
                            </div>
                        </div>
                    );
                 }) : (
                    <div className="text-center py-8 text-gray-500">No users found matching your criteria.</div>
                 )}
              </div>
              </div>
              </div>
              {pagedTotal > 0 && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-200">
                  <button
                    onClick={() => setUserPage(p => Math.max(1, p - 1))}
                    disabled={userPage <= 1}
                    className="px-3 py-1.5 text-sm rounded-md border border-gray-300 disabled:opacity-50"
                  >
                    Prev
                  </button>
                  <span className="text-sm text-gray-600">Page {userPage} of {userPageCount}</span>
                  <button
                    onClick={() => setUserPage(p => Math.min(userPageCount, p + 1))}
                    disabled={userPage >= userPageCount}
                    className="px-3 py-1.5 text-sm rounded-md border border-gray-300 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          </>
        );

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
                             be granted afterward from Edit User.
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

                         <div>
                             <label className="block text-sm font-medium text-gray-700 mb-1">System Role</label>
                             <p className="text-xs text-gray-500 mb-2">
                                 Only Admin and Monitoring/M&amp;E are granted here — every other
                                 role comes from an operation's roster instead.
                             </p>
                             <div className="space-y-2 p-3 border border-gray-200 rounded-md">
                                 {assignableRoles.length > 0 ? assignableRoles.map(role => (
                                     <label key={role.id} className="flex items-center">
                                         <input
                                             type="checkbox"
                                             value={role.id}
                                             checked={selectedRoles.includes(role.id)}
                                             onChange={() => handleRoleCheckboxChange(role.id)}
                                             className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                                         />
                                         <span className="ml-2 text-sm text-gray-700">{role.name}</span>
                                     </label>
                                 )) : <p className="text-sm text-gray-500">No roles available.</p>}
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
                 </div>
            </>
        );

    case 'Upload VIPs/Regulars':
        return (
            <>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
                    <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                        <Upload className="w-5 h-5 text-gray-900" />
                        </div>
                        <h1 className="text-2xl font-bold text-gray-900">Upload VIPs/Regulars via CSV</h1>
                    </div>
                     <Button variant="outline" onClick={() => setActivePage('All Users')} className="text-gray-700 border-gray-300 ">
                        Back to User List
                     </Button>
                </div>
                 <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm max-w-lg mx-auto">
                    <p className="text-sm text-gray-600 mb-4">Upload a CSV file to bulk-create non-workforce users (VIPs, Regulars). The CSV should have columns: `identity`, `name`, `contact`, `tag` (VIP or regular), `photo` (base64 or URL).</p>
                     <form onSubmit={handleUploadSubmit} className="space-y-4">
                         {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
                        <div>
                            <label htmlFor="csvFile" className="block text-sm font-medium text-gray-700 mb-1">CSV File</label>
                            <input
                                type="file"
                                id="csvFile"
                                accept=".csv"
                                onChange={(e) => setCsvFile(e.target.files ? e.target.files[0] : null)}
                                className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-gray-100 file:text-gray-700 hover:file:bg-gray-200"
                                required
                            />
                        </div>
                         <div className="flex justify-end pt-4">
                             <Button type="submit" disabled={isSubmitting} className="bg-gray-900 hover:bg-gray-800 text-white">
                                 {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                                 Upload File
                             </Button>
                         </div>
                     </form>
                 </div>
            </>
        );
        
    case 'Audit Logs':
        return (
            <>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
                    <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                        <History className="w-5 h-5 text-gray-900" />
                        </div>
                        <h1 className="text-2xl font-bold text-gray-900">Audit Logs</h1>
                    </div>
                     <Button variant="outline" onClick={() => setActivePage('All Users')} className="text-gray-700 border-gray-300">
                        Back to User List
                     </Button>
                </div>
                 <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                    <div className="flex items-center space-x-4 mb-4">
                         <label htmlFor="userSelect" className="block text-sm font-medium text-gray-700">Showing:</label>
                        <select
                            id="userSelect"
                            value={selectedUserForLogs}
                            onChange={(e) => {
                                setSelectedUserForLogs(e.target.value);
                                handleFetchAuditLogs(e.target.value);
                            }}
                            className="w-full md:w-1/2 px-3 py-2 text-gray-900 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                        >
                            <option value="">All Activity (everyone)</option>
                            {allUsers.map(user => (
                                <option key={user.id} value={user.id}>{user.firstname} {user.lastname} ({user.user_name})</option>
                            ))}
                        </select>
                    </div>

                    {!selectedUserForLogs && (
                        <div className="flex items-center gap-6 mb-4 text-sm">
                            <span className="text-gray-700">Total actions: <span className="font-semibold">{auditTotal}</span></span>
                            {auditFailedTotal > 0 && <span className="text-red-700">Failures: <span className="font-semibold">{auditFailedTotal}</span></span>}
                        </div>
                    )}

                    {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md mb-4">{error}</div>}

                    <div className="border rounded-lg overflow-x-auto">
                        <div className="min-w-[500px]">
                        <div className="grid grid-cols-3 gap-4 px-4 py-3 bg-gray-50 text-sm font-medium text-gray-700">
                            <div>Timestamp</div>
                            <div>Action</div>
                            <div>Details</div>
                        </div>
                        <div className="divide-y divide-gray-200 max-h-96 overflow-y-auto">
                            {loading && <div className="flex justify-center items-center h-24"><Loader2 className="h-6 w-6 animate-spin text-gray-500" /></div>}
                            {!loading && auditLogs.length === 0 && (
                                <p className="text-center text-gray-500 py-8">No audit logs found.</p>
                            )}
                            {!loading && auditLogs.map(log => (
                                <div key={log.id} className="grid grid-cols-3 gap-4 px-4 py-3 text-sm">
                                    <div className="text-gray-600">{new Date(log.created_at).toLocaleString()}</div>
                                    <div className="font-medium text-gray-900">{log.action}</div>
                                    <div className="text-gray-700 truncate" title={log.details}>{log.details}</div>
                                </div>
                            ))}
                        </div>
                        </div>
                    </div>
                    {!selectedUserForLogs && auditTotal > 0 && (
                      <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-200">
                        <button
                          onClick={() => fetchAllAuditLogs(Math.max(1, auditPage - 1))}
                          disabled={auditPage <= 1}
                          className="px-3 py-1.5 text-sm rounded-md border border-gray-300 disabled:opacity-50"
                        >
                          Prev
                        </button>
                        <span className="text-sm text-gray-600">Page {auditPage} of {Math.max(1, Math.ceil(auditTotal / AUDIT_PAGE_SIZE))}</span>
                        <button
                          onClick={() => fetchAllAuditLogs(auditPage + 1)}
                          disabled={auditPage >= Math.ceil(auditTotal / AUDIT_PAGE_SIZE)}
                          className="px-3 py-1.5 text-sm rounded-md border border-gray-300 disabled:opacity-50"
                        >
                          Next
                        </button>
                      </div>
                    )}
                 </div>
            </>
        );

    case 'Blocked Users':
        return (
            <>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
                    <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                        <AlertCircle className="w-5 h-5 text-gray-900" />
                        </div>
                        <h1 className="text-2xl font-bold text-gray-900">Blocked Users (Blacklist)</h1>
                    </div>
                </div>
                
                {loading && <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>}
                {error && <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>}
                
                {!loading && !error && (
                    <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
                        <div className="min-w-[600px]">
                        <div className="grid grid-cols-5 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
                            <div className="col-span-2">Name</div>
                            <div>Tag/Identity</div>
                            <div>Date Added</div>
                            <div className="text-right">Actions</div>
                        </div>
                        <div className="divide-y divide-gray-200">
                            {blockedUsers.length === 0 ? (
                                <p className="text-center text-gray-500 py-8">The blacklist is currently empty.</p>
                            ) : (
                                blockedUsers.map(entry => {
                                const userDetails = getBlacklistedUserDetails(entry);
                                return (
                                    <div key={entry.id} className="grid grid-cols-5 gap-4 px-4 py-3 items-center">
                                        <div className="col-span-2 flex items-center space-x-3">
                                            <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center flex-shrink-0">
                                                <User className="w-4 h-4 text-gray-600" />
                                            </div>
                                            <div>
                                                <div className="text-sm font-medium text-gray-900">{userDetails.name}</div>
                                            </div>
                                        </div>
                                        <div>
                                            <span className={`inline-block px-2 py-0.5 text-xs rounded-full ${userDetails.tag === 'VIP' ? 'bg-yellow-100 text-yellow-800' : 'bg-gray-100 text-gray-800'}`}>
                                                {userDetails.tag}
                                            </span>
                                            <div className="text-xs text-gray-500 mt-1">{userDetails.identity}</div>
                                        </div>
                                        <div className="text-sm text-gray-700">{formatDate(entry.created_at)}</div>
                                        <div className="text-right">
                                            <Button title="Unblock User" size="sm" variant="ghost" className="text-red-600 hover:text-red-700 hover:bg-red-50" onClick={() => handleUnblockUser(entry.id)}>
                                                <UserX className="w-4 h-4 mr-1" /> Unblock
                                            </Button>
                                        </div>
                                    </div>
                                );
                                })
                            )}
                        </div>
                        </div>
                    </div>
                )}
            </>
        );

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

  const handleSidebarClick = (title: string) => {
    setActivePage(title);
    // Reset forms and errors when switching pages
    setFirstName('');
    setLastName('');
    setUserName('');
    setPassword('');
    setContact('');
    setSelectedRoles([]);
    setUserToEdit(null);
    setEditingUser(null);
    setError(null);
    setCsvFile(null);
    setSelectedUserForLogs('');
    setAuditLogs([]);
  };

  return (
    <div className="flex flex-col lg:flex-row h-full overflow-hidden">
      {/* Mobile tab bar - the vertical sidebar below doesn't fit a phone width */}
      <div className="lg:hidden flex-shrink-0 border-b border-gray-200 bg-white overflow-x-auto">
        <div className="flex gap-1 p-2 min-w-max">
          {sidebarItems.map((item, index) => (
            <button
              key={index}
              onClick={() => handleSidebarClick(item.title)}
              className={`flex items-center space-x-2 px-3 py-2 rounded-lg text-left transition-colors whitespace-nowrap ${
                activePage === item.title
                  ? 'bg-gray-100 text-gray-900 font-medium'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              <item.icon className="w-4 h-4" />
              <span className="text-sm">{item.title}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Sidebar */}
      <div className="hidden lg:block w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0 overflow-y-auto">
        {/* Users Section */}
        <div className="mb-6">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">USERS</div>
          <div className="space-y-1">
            {sidebarItems.slice(0, 4).map((item, index) => ( // All Users, Add, Active, Inactive
              <button
                key={index}
                onClick={() => handleSidebarClick(item.title)}
                className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title
                    ? 'bg-gray-100 text-gray-900 font-medium'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <item.icon className="w-4 h-4" />
                <span className="text-sm">{item.title}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Security & Admin Section */}
        <div>
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">SECURITY & ADMIN</div>
          <div className="space-y-1">
            {sidebarItems.slice(4).map((item, index) => ( // Upload, Audit, Blocked
               <button
                key={index}
                onClick={() => handleSidebarClick(item.title)}
                 className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title
                    ? 'bg-gray-100 text-gray-900 font-medium'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <item.icon className="w-4 h-4" />
                <span className="text-sm">{item.title}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
       <div className="flex-1 p-6 bg-gray-50 overflow-y-auto">
         {renderMainContent()}
       </div>
    </div>
  );
};

export default UserManagement;