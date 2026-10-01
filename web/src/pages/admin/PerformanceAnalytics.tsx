import React, { useState, useEffect } from 'react';
import {
  UserX,
  Plus,
  Search,
  X,
  User,
  Trash2,
  Loader2,
  Save,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import {
  adminApi,
  blacklistApi,
  ApiUser,
  ApiOtherUser,
  ApiBlacklistEntry,
} from '../../services/api';
import Input from '../../components/ui/Input';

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

// Combined user type for dropdowns
type CombinedUser = {
  id: string; // "user-1" or "other-3"
  name: string;
};

const BlacklistManagement: React.FC = () => {
  const [activePage, setActivePage] = useState<string>('Blacklist'); // Default to Blacklist page
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Data state
  const [blacklist, setBlacklist] = useState<ApiBlacklistEntry[]>([]);
  const [allUsers, setAllUsers] = useState<CombinedUser[]>([]);
  
  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedUserToAdd, setSelectedUserToAdd] = useState<string>('');
  // The real backend requires these on every entry (BL-add) - previously
  // never collected on web at all.
  const [blacklistName, setBlacklistName] = useState('');
  const [blacklistReason, setBlacklistReason] = useState('');
  const [blacklistType, setBlacklistType] = useState<'person' | 'vehicle' | 'company'>('person');
  const [blacklistThreatLevel, setBlacklistThreatLevel] = useState<'Low' | 'Medium' | 'High' | 'Critical'>('Low');
  
  // Check status state
  const [selectedUserToCheck, setSelectedUserToCheck] = useState<string>('');
  const [checkResult, setCheckResult] = useState<{ message: string; isBlacklisted: boolean } | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  // Sidebar items definition
  const sidebarItems = [
    { title: 'Blacklist', icon: UserX },
    { title: 'Check Status', icon: Search },
  ];

  // Fetch all necessary data
  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [blacklistRes, usersRes, otherUsersRes] = await Promise.all([
        blacklistApi.getBlacklistedUsers(),
        adminApi.getAllUsers(),
        adminApi.getAllSpecialUsers(),
      ]);

      if (blacklistRes.success && Array.isArray(blacklistRes.data)) {
        setBlacklist(blacklistRes.data);
      } else {
        throw new Error(blacklistRes.message || 'Failed to fetch blacklist');
      }

      // Combine workforce and other users for dropdowns
      const combined: CombinedUser[] = [];
      
      if (usersRes.success && Array.isArray(usersRes.data)) {
        usersRes.data.forEach((user: ApiUser) => {
          combined.push({
            id: `user-${user.id}`,
            name: `${user.firstname} ${user.lastname} (Workforce)`,
          });
        });
      }
      
      if (otherUsersRes.success && Array.isArray(otherUsersRes.data)) {
        otherUsersRes.data.forEach((user: ApiOtherUser) => {
          combined.push({
            id: `other-${user.id}`,
            name: `${user.name} (${user.tag})`,
          });
        });
      }
      setAllUsers(combined);

    } catch (err: any) {
      setError(err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // --- API Handlers ---

  const handleRemoveFromBlacklist = async (id: number) => {
    if (!window.confirm('Are you sure you want to remove this user from the blacklist?')) {
      return;
    }
    
    try {
      const response = await blacklistApi.removeUserFromBlacklist(id);
      if (response.success) {
        setBlacklist(prev => prev.filter(entry => entry.id !== id));
      } else {
        throw new Error(response.message || 'Failed to remove user');
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    }
  };
  
  const handleAddToBlacklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserToAdd) {
      alert('Please select a user.');
      return;
    }
    if (!blacklistName.trim() || !blacklistReason.trim()) {
      setError('Name and reason are required.');
      return;
    }
    setIsSubmitting(true);
    setError(null);

    const [type, id] = selectedUserToAdd.split('-');
    const blacklistData: {
      name: string; reason: string; blacklist_type: 'person' | 'vehicle' | 'company';
      threat_level: 'Low' | 'Medium' | 'High' | 'Critical';
      user_id?: number; other_user_id?: number;
    } = {
      name: blacklistName.trim(),
      reason: blacklistReason.trim(),
      blacklist_type: blacklistType,
      threat_level: blacklistThreatLevel,
    };

    if (type === 'user') {
      blacklistData.user_id = Number(id);
    } else {
      blacklistData.other_user_id = Number(id);
    }

    try {
      const response = await blacklistApi.addUserToBlacklist(blacklistData);
      if (response.success) {
        setIsModalOpen(false);
        setSelectedUserToAdd('');
        setBlacklistName('');
        setBlacklistReason('');
        setBlacklistType('person');
        setBlacklistThreatLevel('Low');
        fetchData(); // Refresh the list
      } else {
        throw new Error(response.message || 'Failed to add user to blacklist');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };
  
  const handleCheckStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserToCheck) {
      alert('Please select a user to check.');
      return;
    }
    setIsChecking(true);
    setCheckResult(null);
    
    const [type, id] = selectedUserToCheck.split('-');
    const params: { user_id?: number; other_user_id?: number } = {};
    
    if (type === 'user') {
      params.user_id = Number(id);
    } else {
      params.other_user_id = Number(id);
    }
    
    try {
      const response = await blacklistApi.checkIfUserBlacklisted(params);
      if (response.success) {
        setCheckResult({
          message: response.data.blacklisted ? 'User IS on the blacklist.' : 'User is NOT on the blacklist.',
          isBlacklisted: response.data.blacklisted,
        });
      } else {
        throw new Error(response.message || 'Failed to check status');
      }
    } catch (err: any) {
      setCheckResult({ message: `Error: ${err.message}`, isBlacklisted: false });
    } finally {
      setIsChecking(false);
    }
  };
  
  // --- Helper for rendering user info ---
  const getBlacklistedUserDetails = (entry: ApiBlacklistEntry) => {
    if (entry.user) {
      // It's a workforce user
      return {
        name: `${entry.user.firstname} ${entry.user.lastname}`,
        contact: entry.user.contact,
        photo: entry.user.photo,
        tag: "Workforce",
        identity: entry.user.roles?.[0]?.role?.name || "User",
      };
    }
    if (entry.other_user) {
      // It's a special/other user
      return {
        name: entry.other_user.name,
        contact: entry.other_user.contact,
        photo: entry.other_user.photo,
        tag: entry.other_user.tag,
        identity: entry.other_user.identity,
      };
    }
    // Fallback
    return { name: "Unknown User", contact: "N/A", photo: "", tag: "Unknown", identity: "N/A" };
  };

  // --- Render Functions for Pages ---

  const renderBlacklist = () => (
    <>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
            <UserX className="w-5 h-5 text-gray-900" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Blacklist Management</h1>
        </div>
        <div className="flex items-center space-x-3">
          <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => setIsModalOpen(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Add User to Blacklist
          </Button>
        </div>
      </div>
      
      {loading ? (
          <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>
       ) : error ? (
          <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
       ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
          <div className="min-w-[700px]">
          <div className="grid grid-cols-6 gap-4 px-6 py-4 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
            <div className="col-span-2">Name</div>
            <div>Tag/Identity</div>
            <div>Added By</div>
            <div>Date Added</div>
            <div className="text-right">Actions</div>
          </div>
          <div className="divide-y divide-gray-200">
            {blacklist.length === 0 ? (
                <p className="text-center text-gray-500 py-8">The blacklist is currently empty.</p>
            ) : (
                blacklist.map(entry => {
                  const userDetails = getBlacklistedUserDetails(entry);
                  return (
                    <div key={entry.id} className="grid grid-cols-6 gap-4 px-6 py-4 items-center">
                        <div className="col-span-2 flex items-center space-x-3">
                        <img src={userDetails.photo || `https://ui-avatars.com/api/?name=${userDetails.name.replace(' ', '+')}&background=e2e8f0&color=334155`} alt="avatar" className="w-8 h-8 rounded-full" />
                        <div>
                            <div className="text-sm font-medium text-gray-900">{userDetails.name}</div>
                            <div className="text-xs text-gray-600">{userDetails.contact}</div>
                        </div>
                        </div>
                        <div>
                        <span className={`inline-block px-2 py-0.5 text-xs rounded-full ${userDetails.tag === 'VIP' ? 'bg-yellow-100 text-yellow-800' : 'bg-gray-100 text-gray-800'}`}>
                            {userDetails.tag}
                        </span>
                        <div className="text-xs text-gray-500 mt-1">{userDetails.identity}</div>
                        </div>
                        <div className="text-sm text-gray-700">{entry.creator?.user_name || 'N/A'}</div>
                        <div className="text-sm text-gray-700">{formatDate(entry.created_at)}</div>
                        <div className="text-right">
                        <Button title="Remove from Blacklist" size="sm" variant="ghost" className="text-red-600 hover:text-red-700 hover:bg-red-50" onClick={() => handleRemoveFromBlacklist(entry.id)}>
                            <Trash2 className="w-4 h-4" />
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

  const renderCheckStatus = () => (
    <>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
            <Search className="w-5 h-5 text-gray-900" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Check User Status</h1>
        </div>
      </div>
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm max-w-lg mx-auto">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Check User Blacklist Status</h3>
        <form onSubmit={handleCheckStatus} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Select User</label>
            <select
              value={selectedUserToCheck}
              onChange={(e) => setSelectedUserToCheck(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="" disabled>Select a user to check...</option>
              {allUsers.map(user => (
                <option key={user.id} value={user.id}>{user.name}</option>
              ))}
            </select>
          </div>
          <div className="text-right">
            <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isChecking}>
              {isChecking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
              Check Status
            </Button>
          </div>
        </form>
        
        {checkResult && (
          <div className={`mt-6 p-4 rounded-lg flex items-center ${checkResult.isBlacklisted ? 'bg-red-50 border-red-200' : 'bg-green-50 border-green-200'}`}>
            {checkResult.isBlacklisted ? (
              <AlertCircle className="w-5 h-5 text-red-600 mr-3" />
            ) : (
              <CheckCircle className="w-5 h-5 text-green-600 mr-3" />
            )}
            <span className={`text-sm font-medium ${checkResult.isBlacklisted ? 'text-red-800' : 'text-green-800'}`}>
              {checkResult.message}
            </span>
          </div>
        )}
      </div>
    </>
  );
  
  const renderAddModal = () => (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900">Add User to Blacklist</h3>
          <Button variant="ghost" size="sm" onClick={() => { setIsModalOpen(false); setError(null); }}><X className="w-4 h-4" /></Button>
        </div>
        {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
        <form onSubmit={handleAddToBlacklist} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Select User</label>
            <select
              value={selectedUserToAdd}
              onChange={(e) => {
                setSelectedUserToAdd(e.target.value);
                const picked = allUsers.find(u => String(u.id) === e.target.value);
                if (picked && !blacklistName) setBlacklistName(picked.name);
              }}
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="" disabled>Select a user to blacklist...</option>
              {allUsers.map(user => (
                <option key={user.id} value={user.id}>{user.name}</option>
              ))}
            </select>
          </div>
          <Input label="Name" value={blacklistName} onChange={(e) => setBlacklistName(e.target.value)} required />
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Reason</label>
            <textarea
              value={blacklistReason}
              onChange={(e) => setBlacklistReason(e.target.value)}
              rows={2}
              required
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
              <select value={blacklistType} onChange={(e) => setBlacklistType(e.target.value as any)} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm">
                <option value="person">Person</option>
                <option value="vehicle">Vehicle</option>
                <option value="company">Company</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Threat Level</label>
              <select value={blacklistThreatLevel} onChange={(e) => setBlacklistThreatLevel(e.target.value as any)} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm">
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
          </div>
          <div className="mt-6 flex justify-end space-x-3">
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
            <Button type="submit" className="bg-red-600 hover:bg-red-700 text-white" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserX className="mr-2 h-4 w-4" />}
              Add to Blacklist
            </Button>
          </div>
        </form>
      </div>
    </div>
  );

  const renderComingSoon = () => {
    const IconComponent = sidebarItems.find(item => item.title === activePage)?.icon || BarChart3;
    return (
         <div className="relative h-full flex flex-col">
             <div className="flex items-center justify-between mb-6 flex-shrink-0">
                 <div className="flex items-center space-x-3">
                     <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                         <IconComponent className="w-5 h-5 text-gray-900" />
                     </div>
                     <h1 className="text-2xl font-bold text-gray-900">{activePage}</h1>
                 </div>
             </div>
             <div className="flex-grow flex items-center justify-center">
                 <h2 className="text-xl font-semibold text-gray-500">
                     {activePage} - Coming Soon...
                 </h2>
             </div>
         </div>
    );
  };

  const renderMainContent = () => {
    switch (activePage) {
      case 'Blacklist':
        return renderBlacklist();
      case 'Check Status':
        return renderCheckStatus();
      default:
        return renderComingSoon();
    }
  };

  return (
    <div className="flex h-full overflow-hidden">
      {/* Sidebar */}
      <div className="w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0 overflow-y-auto">
        {/* Blacklist Section */}
        <div className="mb-6">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">Blacklist</div>
          <div className="space-y-1">
            {sidebarItems.slice(0, 2).map((item) => (
              <button
                key={item.title}
                onClick={() => setActivePage(item.title)}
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
        
        {/* Other Sections (Placeholder) - REMOVED AS REQUESTED */}
        
      </div>

      {/* Main Content Area */}
       <div className="flex-1 p-6 bg-gray-50 overflow-y-auto">
         {renderMainContent()}
       </div>

      {isModalOpen && renderAddModal()}
    </div>
  );
};

export default BlacklistManagement;