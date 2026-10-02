import React, { useState, useEffect } from 'react';
import {
  Rss, // Icon for Broadcasts
  Send,
  Plus,
  X,
  User,
  Clock,
  MessageSquare,
  Mic,
  Video,
  FileText,
  Loader2,
  Save,
  PlayCircle, // for media
  Image as ImageIcon,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  broadcastApi,
  adminApi,
  ApiBroadcast,
  ApiUser,
  ApiOperation,
  ApiBroadcastTarget,
  ApiBroadcastReceipt,
} from '../../services/api';
import { roleDetails } from '../../constants/roleDetails';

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

const CommunicationCenter: React.FC = () => {
  const [activePage, setActivePage] = useState<string>('Recent Broadcasts');
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Data State
  const [broadcasts, setBroadcasts] = useState<ApiBroadcast[]>([]);
  const [newBroadcast, setNewBroadcast] = useState({
    title: '',
    type: 'text', // 'text', 'audio', 'video', 'document', 'image'
    message: '', // Will hold text or base64 data URL
  });

  // Targeting state - mirrors the phone app's real recipient modes
  // (everyone/team-leads/role/operation/people); "units" and "unit heads
  // only" were removed (C-targets) since the backend has no such concept any
  // more and silently dropped them, sending the broadcast to nobody while
  // reporting success.
  const [targetMode, setTargetMode] = useState<'everyone' | 'team_leads' | 'role' | 'operation' | 'users'>('everyone');
  const [allUsers, setAllUsers] = useState<ApiUser[]>([]);
  const [operations, setOperations] = useState<ApiOperation[]>([]);
  const [selectedRole, setSelectedRole] = useState<string>('');
  const [selectedOperationId, setSelectedOperationId] = useState<string>('');
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);

  // Recall / receipts
  const [receiptsFor, setReceiptsFor] = useState<ApiBroadcast | null>(null);
  const [receipts, setReceipts] = useState<ApiBroadcastReceipt[]>([]);
  const [loadingReceipts, setLoadingReceipts] = useState(false);
  const [recallingId, setRecallingId] = useState<number | null>(null);

  const sidebarItems = [
    { title: 'Recent Broadcasts', icon: Rss },
    { title: 'Send Broadcast', icon: Send },
  ];
  
  // Fetch data when activePage changes
  useEffect(() => {
    const fetchBroadcasts = async () => {
      if (activePage === 'Recent Broadcasts') {
        setLoading(true);
        setError(null);
        try {
          const response = await broadcastApi.getUsersBroadcasts();
          if (response.success && Array.isArray(response.data)) {
            setBroadcasts(response.data.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));
          } else {
            throw new Error(response.message || 'Failed to fetch broadcasts');
          }
        } catch (err: any) {
          setError(err.message || 'An error occurred.');
        } finally {
          setLoading(false);
        }
      }
    };

    fetchBroadcasts();
  }, [activePage]);

  // Load users/operations once, for the targeting picker on the Send Broadcast page
  useEffect(() => {
    const fetchTargetingData = async () => {
      if (activePage === 'Send Broadcast' && allUsers.length === 0) {
        try {
          const [opsRes, usersRes] = await Promise.all([
            adminApi.getAllOperations(),
            adminApi.getAllUsers(),
          ]);
          if (opsRes.success && Array.isArray(opsRes.data)) setOperations(opsRes.data);
          if (usersRes.success && Array.isArray(usersRes.data)) setAllUsers(usersRes.data);
        } catch (err) {
          console.error('Failed to load targeting data:', err);
        }
      }
    };
    fetchTargetingData();
  }, [activePage, allUsers.length]);

  const toggleUserSelection = (userId: number) => {
    setSelectedUserIds(prev => prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]);
  };

  // --- Form Handlers ---
  
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setNewBroadcast(prev => ({ ...prev, [name]: value }));
    
    // Clear message if type changes to a file-based type
    if (name === 'type' && value === 'audio') {
        setNewBroadcast(prev => ({ ...prev, message: '' }));
    }
  };
  
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (loadEvent) => {
        const base64String = loadEvent.target?.result as string;
        setNewBroadcast(prev => ({ ...prev, message: base64String }));
      };
      reader.onerror = () => {
        setError("Failed to read file.");
      };
      reader.readAsDataURL(file);
    }
  };
  
  const handleSubmitBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBroadcast.title || !newBroadcast.message) {
        setError("Title and Message (or file) are required.");
        return;
    }
    if (targetMode === 'role' && !selectedRole) {
        setError("Choose a role to target.");
        return;
    }
    if (targetMode === 'operation' && !selectedOperationId) {
        setError("Choose an operation to target.");
        return;
    }
    if (targetMode === 'users' && selectedUserIds.length === 0) {
        setError("Select at least one user to target.");
        return;
    }

    // Real backend target shape (pkg/Broadcast/model) - role_name/
    // operation_id/team_leads_only, no units concept at all (C-targets).
    let targets: ApiBroadcastTarget[] | undefined;
    if (targetMode === 'team_leads') {
        targets = [{ team_leads_only: true }];
    } else if (targetMode === 'role') {
        targets = [{ role_name: selectedRole }];
    } else if (targetMode === 'operation') {
        targets = [{ operation_id: Number(selectedOperationId) }];
    } else if (targetMode === 'users') {
        targets = selectedUserIds.map(user_id => ({ user_id }));
    }

    setIsSubmitting(true);
    setError(null);

    try {
        const response = await broadcastApi.createBroadcast({
            title: newBroadcast.title,
            type: newBroadcast.type,
            message: newBroadcast.message,
            targets,
        });

        if (response.success) {
            setNewBroadcast({ title: '', type: 'text', message: '' }); // Reset form
            setTargetMode('everyone');
            setSelectedRole('');
            setSelectedOperationId('');
            setSelectedUserIds([]);
            setActivePage('Recent Broadcasts'); // Switch to recent broadcasts
        } else {
            throw new Error((response as any).message || 'Failed to send broadcast.');
        }
    } catch (err: any) {
        setError(err.message);
    } finally {
        setIsSubmitting(false);
    }
  };
  
  const handleRecall = async (broadcast: ApiBroadcast) => {
    if (!window.confirm(`Recall "${broadcast.title}"? This pulls it back for anyone who hasn't read it yet.`)) return;
    setRecallingId(broadcast.id);
    try {
      const res = await broadcastApi.recallBroadcast(broadcast.id);
      if (!res.success) throw new Error((res as any).message || 'Failed to recall broadcast.');
      setBroadcasts(prev => prev.filter(b => b.id !== broadcast.id));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRecallingId(null);
    }
  };

  const handleViewReceipts = async (broadcast: ApiBroadcast) => {
    setReceiptsFor(broadcast);
    setLoadingReceipts(true);
    try {
      const res = await broadcastApi.getBroadcastReceipts(broadcast.id);
      if (res.success) setReceipts(res.data);
    } catch {
      setReceipts([]);
    } finally {
      setLoadingReceipts(false);
    }
  };

  // Helper to render broadcast content
  const renderBroadcastContent = (broadcast: ApiBroadcast) => {
    const { type, message } = broadcast;
    
    if (!message) return <p className="text-gray-500 italic">No content</p>;

    switch (type) {
      case 'text':
        return <p className="text-gray-700 whitespace-pre-wrap">{message}</p>;
      case 'emergency':
        return <p className="text-red-700 font-semibold whitespace-pre-wrap">{message}</p>;
      case 'audio':
        return <audio controls src={message} className="w-full"><a href={message} download>Download audio</a></audio>;
      default:
        return <p className="text-gray-500 italic">Unsupported content type: {type}</p>;
    }
  };

  // --- Main Content Rendering Logic ---
  const renderMainContent = () => {
    switch (activePage) {
      case 'Recent Broadcasts':
        return (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><Rss className="w-5 h-5 text-gray-900" /></div>
                <h1 className="text-2xl font-bold text-gray-900">Recent Broadcasts</h1>
              </div>
              <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => setActivePage('Send Broadcast')}>
                <Plus className="w-4 h-4 mr-2" /> New Broadcast
              </Button>
            </div>
            
            {loading ? (
                <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>
            ) : error ? (
                <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
            ) : (
                <div className="space-y-6">
                    {broadcasts.length === 0 ? (
                        <p className="text-center text-gray-500 py-12">No broadcasts found.</p>
                    ) : (
                        broadcasts.map(broadcast => (
                            <div key={broadcast.id} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                                <div className="flex justify-between items-start">
                                    <h3 className="text-lg font-semibold text-gray-900">{broadcast.title}</h3>
                                    <span className="text-xs text-gray-500 flex-shrink-0 ml-4">{formatDate(broadcast.created_at)}</span>
                                </div>
                                <div className="flex items-center space-x-2 text-sm text-gray-600 mt-1 mb-4">
                                    <User className="w-4 h-4" />
                                    <span>by {broadcast.creator?.user_name || 'System'}</span>
                                    <span className="text-gray-300">|</span>
                                    <span>Type: {broadcast.type}</span>
                                </div>
                                <div className="mt-4">
                                    {renderBroadcastContent(broadcast)}
                                </div>
                                <div className="mt-4 pt-4 border-t border-gray-100 flex items-center gap-2">
                                    <Button size="sm" variant="outline" className="text-gray-700 border-gray-300" onClick={() => handleViewReceipts(broadcast)}>
                                        Who's Read It?
                                    </Button>
                                    <Button size="sm" variant="outline" className="text-red-600 border-red-200 hover:bg-red-50" disabled={recallingId === broadcast.id} onClick={() => handleRecall(broadcast)}>
                                        {recallingId === broadcast.id ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null} Recall
                                    </Button>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            )}

            {receiptsFor && (
              <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setReceiptsFor(null)}>
                <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                  <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center">
                    <h3 className="text-lg font-bold text-gray-900">Who's Read "{receiptsFor.title}"</h3>
                    <button onClick={() => setReceiptsFor(null)} className="p-1 hover:bg-gray-100 rounded-full"><X className="w-5 h-5 text-gray-400" /></button>
                  </div>
                  <div className="p-4">
                    {loadingReceipts ? (
                      <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>
                    ) : receipts.length === 0 ? (
                      <p className="text-sm text-gray-500 text-center py-8">No recipients found.</p>
                    ) : (
                      <div className="divide-y divide-gray-100">
                        {receipts.map(r => (
                          <div key={r.user_id} className="flex items-center justify-between py-2 text-sm">
                            <span className="text-gray-900">{r.name}</span>
                            <span className={r.is_read ? 'text-emerald-600 font-medium' : 'text-gray-400'}>{r.is_read ? 'Read' : 'Unread'}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        );

      case 'Send Broadcast':
        return (
          <>
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><Send className="w-5 h-5 text-gray-900" /></div>
                <h1 className="text-2xl font-bold text-gray-900">Send New Broadcast</h1>
              </div>
            </div>
            
            <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm max-w-2xl mx-auto">
              <form onSubmit={handleSubmitBroadcast} className="space-y-4">
                {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}

                <Input
              className="bg-white border-gray-300 text-gray-900"
                  label="Title"
                  name="title"
                  value={newBroadcast.title}
                  onChange={handleInputChange}
                  required
                />

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Send To</label>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {([
                      { key: 'everyone', label: 'Everyone' },
                      { key: 'team_leads', label: 'Team Leads Only' },
                      { key: 'role', label: 'A Role' },
                      { key: 'operation', label: 'An Operation' },
                      { key: 'users', label: 'Specific Users' },
                    ] as const).map(opt => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setTargetMode(opt.key)}
                        className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                          targetMode === opt.key
                            ? 'bg-gray-900 text-white border-gray-900'
                            : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {targetMode === 'role' && (
                    <select
                      value={selectedRole}
                      onChange={(e) => setSelectedRole(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm bg-white"
                    >
                      <option value="" disabled>Select a role</option>
                      {Object.entries(roleDetails).map(([role, details]) => (
                        <option key={role} value={role}>{details.title}</option>
                      ))}
                    </select>
                  )}

                  {targetMode === 'operation' && (
                    <select
                      value={selectedOperationId}
                      onChange={(e) => setSelectedOperationId(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm bg-white"
                    >
                      <option value="" disabled>Select an operation</option>
                      {operations.map(op => (
                        <option key={op.id} value={op.id}>{op.name}</option>
                      ))}
                    </select>
                  )}

                  {targetMode === 'users' && (
                    <div className="border border-gray-200 rounded-md max-h-40 overflow-y-auto p-3 space-y-2">
                      {allUsers.length > 0 ? allUsers.map(u => (
                        <label key={u.id} className="flex items-center">
                          <input
                            type="checkbox"
                            checked={selectedUserIds.includes(u.id)}
                            onChange={() => toggleUserSelection(u.id)}
                            className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                          />
                          <span className="ml-2 text-sm text-gray-700">{u.firstname} {u.lastname} ({u.user_name})</span>
                        </label>
                      )) : <p className="text-sm text-gray-500">No users available.</p>}
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="type" className="block text-sm font-medium text-gray-700 mb-1">Broadcast Type</label>
                  <select
                    id="type"
                    name="type"
                    value={newBroadcast.type}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="text">Text</option>
                    <option value="audio">Audio</option>
                    <option value="emergency">Emergency</option>
                  </select>
                </div>
                
                {newBroadcast.type === 'text' || newBroadcast.type === 'emergency' ? (
                  <div>
                    <label htmlFor="message" className="block text-sm font-medium text-gray-700 mb-1">Message</label>
                    <textarea
                      id="message"
                      name="message"
                      rows={6}
                      value={newBroadcast.message}
                      onChange={handleInputChange}
                      className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                      required
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="file" className="block text-sm font-medium text-gray-700 mb-1">Upload File</label>
                    <input
                      id="file"
                      name="file"
                      type="file"
                      onChange={handleFileChange}
                      className="w-full text-sm text-gray-500
                        file:mr-4 file:py-2 file:px-4
                        file:rounded-md file:border-0
                        file:text-sm file:font-semibold
                        file:bg-gray-100 file:text-gray-700
                        hover:file:bg-gray-200"
                      required
                    />
                    {newBroadcast.message && (
                        <div className="mt-2 text-xs text-green-600">File loaded!</div>
                    )}
                  </div>
                )}
                
                <div className="pt-4 flex justify-end">
                  <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                    {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                    Send Broadcast
                  </Button>
                </div>
              </form>
            </div>
          </>
        );
      
      default:
        return (
          <div className="flex items-center justify-center h-full">
            <h2 className="text-xl font-semibold text-gray-500">
              Page not found
            </h2>
          </div>
        );
    }
  };


  return (
    <div className="flex flex-col lg:flex-row h-full overflow-hidden">
      {/* Mobile tab bar - the vertical sidebar below doesn't fit a phone width */}
      <div className="lg:hidden flex-shrink-0 border-b border-gray-200 bg-white overflow-x-auto">
        <div className="flex gap-1 p-2 min-w-max">
          {sidebarItems.map((item, index) => (
            <button
              key={index}
              onClick={() => setActivePage(item.title)}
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
      <div className="hidden lg:block w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0">
        <div className="mb-6">
          <div className="text-xs font-medium text-gray-600 uppercase tracking-wider mb-3">
            Broadcast
          </div>
          <div className="space-y-1">
            {sidebarItems.map((item, index) => (
              <button
                key={index}
                onClick={() => setActivePage(item.title)} // Update active page
                className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title // Style based on activePage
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
      <div className="flex-1 p-6 overflow-y-auto bg-gray-50">
         {renderMainContent()} {/* Render dynamic content */}
      </div>
    </div>
  );
};

export default CommunicationCenter;