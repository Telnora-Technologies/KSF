import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  UserX,
  Plus,
  Search,
  X,
  Trash2,
  Pencil,
  Eye,
  Upload,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import {
  adminApi,
  blacklistApi,
  ApiUser,
  ApiOtherUser,
  ApiBlacklistEntry,
  ApiBulkBlacklistImportJob,
} from '../../services/api';
import Input from '../../components/ui/Input';

const formatDate = (dateString: string) => {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'Invalid Date';
    return date.toLocaleString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return dateString;
  }
};

type BlacklistType = 'person' | 'vehicle' | 'company';
type ThreatLevel = 'Low' | 'Medium' | 'High' | 'Critical';
type LinkType = 'none' | 'staff' | 'outsider_existing' | 'outsider_new';

interface EntryFormState {
  name: string;
  identification: string;
  contact: string;
  reason: string;
  blacklist_type: BlacklistType;
  threat_level: ThreatLevel;
  notes: string;
  incident_date: string;
  incident_location: string;
  is_active: boolean;
}

const emptyForm: EntryFormState = {
  name: '', identification: '', contact: '', reason: '',
  blacklist_type: 'person', threat_level: 'Low', notes: '',
  incident_date: '', incident_location: '', is_active: true,
};

const threatBadge = (level: string) => {
  const map: Record<string, string> = {
    Low: 'bg-gray-100 text-gray-700',
    Medium: 'bg-amber-100 text-amber-800',
    High: 'bg-orange-100 text-orange-800',
    Critical: 'bg-red-100 text-red-800',
  };
  return <span className={`inline-block px-2 py-0.5 text-xs rounded-full font-medium ${map[level] || map.Low}`}>{level}</span>;
};

const BlacklistManagement: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [blacklist, setBlacklist] = useState<ApiBlacklistEntry[]>([]);
  const [staffUsers, setStaffUsers] = useState<ApiUser[]>([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [modal, setModal] = useState<'add' | 'edit' | 'view' | 'bulk' | null>(null);
  const [activeEntry, setActiveEntry] = useState<ApiBlacklistEntry | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState<EntryFormState>(emptyForm);
  const [linkType, setLinkType] = useState<LinkType>('none');
  const [staffUserId, setStaffUserId] = useState<string>('');
  const [outsiderSearch, setOutsiderSearch] = useState('');
  const [outsiderResults, setOutsiderResults] = useState<ApiOtherUser[]>([]);
  const [outsiderSearching, setOutsiderSearching] = useState(false);
  const [selectedOutsiderId, setSelectedOutsiderId] = useState<string>('');
  const [newOutsider, setNewOutsider] = useState({ name: '', identity: '', contact: '', tag: 'regular' as 'regular' | 'VIP' });

  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [bulkJob, setBulkJob] = useState<ApiBulkBlacklistImportJob | null>(null);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const bulkPollRef = useRef<number | null>(null);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [blacklistRes, usersRes] = await Promise.all([
        blacklistApi.getBlacklistedUsers(),
        adminApi.getAllUsers(),
      ]);
      if (blacklistRes.success && Array.isArray(blacklistRes.data)) {
        setBlacklist(blacklistRes.data);
      } else {
        throw new Error('Failed to fetch blacklist');
      }
      if (usersRes.success && Array.isArray(usersRes.data)) {
        setStaffUsers(usersRes.data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    return () => {
      if (bulkPollRef.current) window.clearInterval(bulkPollRef.current);
    };
  }, []);

  // Outsider search for the "existing outsider" link option, debounced.
  useEffect(() => {
    if (linkType !== 'outsider_existing') return;
    const handle = window.setTimeout(async () => {
      setOutsiderSearching(true);
      try {
        const res = await blacklistApi.searchBlacklistOtherUsers({ search: outsiderSearch, limit: 20 });
        if (res.success) setOutsiderResults(res.data.users || []);
      } catch {
        setOutsiderResults([]);
      } finally {
        setOutsiderSearching(false);
      }
    }, 300);
    return () => window.clearTimeout(handle);
  }, [outsiderSearch, linkType]);

  const stats = useMemo(() => {
    const total = blacklist.length;
    const active = blacklist.filter(e => e.is_active).length;
    const highRisk = blacklist.filter(e => e.threat_level === 'High' || e.threat_level === 'Critical').length;
    return { total, active, highRisk };
  }, [blacklist]);

  const filteredBlacklist = useMemo(() => {
    return blacklist.filter(entry => {
      if (statusFilter === 'active' && !entry.is_active) return false;
      if (statusFilter === 'inactive' && entry.is_active) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        entry.name?.toLowerCase().includes(q) ||
        entry.reason?.toLowerCase().includes(q) ||
        entry.identification?.toLowerCase().includes(q) ||
        entry.other_user?.name?.toLowerCase().includes(q)
      );
    });
  }, [blacklist, search, statusFilter]);

  const resetForm = () => {
    setForm(emptyForm);
    setLinkType('none');
    setStaffUserId('');
    setOutsiderSearch('');
    setOutsiderResults([]);
    setSelectedOutsiderId('');
    setNewOutsider({ name: '', identity: '', contact: '', tag: 'regular' });
    setFormError(null);
  };

  const openAddModal = () => {
    resetForm();
    setModal('add');
  };

  const openEditModal = (entry: ApiBlacklistEntry) => {
    resetForm();
    setForm({
      name: entry.name || '',
      identification: entry.identification || '',
      contact: entry.contact || '',
      reason: entry.reason || '',
      blacklist_type: entry.blacklist_type || 'person',
      threat_level: entry.threat_level || 'Low',
      notes: entry.notes || '',
      incident_date: entry.incident_date || '',
      incident_location: entry.incident_location || '',
      is_active: entry.is_active,
    });
    if (entry.user_id) {
      setLinkType('staff');
      setStaffUserId(String(entry.user_id));
    } else if (entry.other_user_id) {
      setLinkType('outsider_existing');
      setSelectedOutsiderId(String(entry.other_user_id));
      setOutsiderResults(entry.other_user ? [entry.other_user] : []);
    }
    setActiveEntry(entry);
    setModal('edit');
  };

  const openViewModal = (entry: ApiBlacklistEntry) => {
    setActiveEntry(entry);
    setModal('view');
  };

  const closeModal = () => {
    setModal(null);
    setActiveEntry(null);
    resetForm();
  };

  const handleRemove = async (id: number) => {
    if (!window.confirm('Are you sure you want to remove this entry from the blacklist?')) return;
    try {
      const response = await blacklistApi.removeUserFromBlacklist(id);
      if (response.success) {
        setBlacklist(prev => prev.filter(entry => entry.id !== id));
      } else {
        throw new Error('Failed to remove entry');
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.reason.trim()) {
      setFormError('Name and reason are required.');
      return;
    }
    if (linkType === 'outsider_new' && (!newOutsider.name.trim() || !newOutsider.identity.trim() || !newOutsider.contact.trim())) {
      setFormError('A new person needs a name, identification and contact.');
      return;
    }
    setIsSubmitting(true);
    setFormError(null);

    try {
      let userId: number | undefined;
      let otherUserId: number | undefined;
      if (linkType === 'staff' && staffUserId) {
        userId = Number(staffUserId);
      } else if (linkType === 'outsider_existing' && selectedOutsiderId) {
        otherUserId = Number(selectedOutsiderId);
      } else if (linkType === 'outsider_new') {
        const created = await blacklistApi.createBlacklistOtherUser({
          name: newOutsider.name.trim(),
          identity: newOutsider.identity.trim(),
          contact: newOutsider.contact.trim(),
          tag: newOutsider.tag,
        });
        otherUserId = created.data.id;
      }

      const payload = {
        name: form.name.trim(),
        reason: form.reason.trim(),
        blacklist_type: form.blacklist_type,
        identification: form.identification.trim() || undefined,
        contact: form.contact.trim() || undefined,
        threat_level: form.threat_level,
        notes: form.notes.trim() || undefined,
        incident_date: form.incident_date || undefined,
        incident_location: form.incident_location.trim() || undefined,
        user_id: userId,
        other_user_id: otherUserId,
      };

      if (modal === 'edit' && activeEntry) {
        const response = await blacklistApi.updateBlacklistEntry(activeEntry.id, { ...payload, is_active: form.is_active });
        if (!response.success) throw new Error('Failed to update entry');
      } else {
        const response = await blacklistApi.addUserToBlacklist(payload);
        if (!response.success) throw new Error('Failed to add to blacklist');
      }
      closeModal();
      fetchData();
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Bulk import ---

  const openBulkModal = () => {
    setBulkFile(null);
    setBulkJob(null);
    setModal('bulk');
  };

  const pollBulkJob = (jobId: number) => {
    if (bulkPollRef.current) window.clearInterval(bulkPollRef.current);
    bulkPollRef.current = window.setInterval(async () => {
      try {
        const res = await blacklistApi.getBulkBlacklistImportJob(jobId);
        if (res.success) {
          setBulkJob(res.data);
          if (res.data.status !== 'processing' && bulkPollRef.current) {
            window.clearInterval(bulkPollRef.current);
            bulkPollRef.current = null;
            fetchData();
          }
        }
      } catch {
        if (bulkPollRef.current) window.clearInterval(bulkPollRef.current);
        bulkPollRef.current = null;
      }
    }, 2000);
  };

  const handleBulkSubmit = async () => {
    if (!bulkFile) return;
    setBulkSubmitting(true);
    try {
      const res = await blacklistApi.uploadBlacklistCsv(bulkFile);
      if (res.success) {
        setBulkJob(res.data);
        pollBulkJob(res.data.id);
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setBulkSubmitting(false);
    }
  };

  // --- Render ---

  const renderLinkPicker = () => (
    <div className="space-y-3">
      <label className="block text-sm font-medium text-gray-700">Link to a Person (optional)</label>
      <div className="grid grid-cols-3 gap-2">
        {(['none', 'staff', 'outsider_existing'] as LinkType[]).map(t => (
          <button
            type="button"
            key={t}
            onClick={() => setLinkType(t)}
            className={`px-3 py-2 text-xs rounded-md border ${linkType === t ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}
          >
            {t === 'none' ? 'None' : t === 'staff' ? 'Workforce' : 'Existing Outsider'}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setLinkType('outsider_new')}
        className={`w-full px-3 py-2 text-xs rounded-md border ${linkType === 'outsider_new' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}
      >
        New Outsider Record
      </button>

      {linkType === 'staff' && (
        <select
          value={staffUserId}
          onChange={(e) => setStaffUserId(e.target.value)}
          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm"
        >
          <option value="">Select a workforce member...</option>
          {staffUsers.map(u => (
            <option key={u.id} value={u.id}>{u.firstname} {u.lastname}</option>
          ))}
        </select>
      )}

      {linkType === 'outsider_existing' && (
        <div className="space-y-2">
          <Input
              className="bg-white border-gray-300 text-gray-900" placeholder="Search outsiders by name, ID or contact..." value={outsiderSearch} onChange={(e) => setOutsiderSearch(e.target.value)} />
          <div className="max-h-40 overflow-y-auto border border-gray-200 rounded-md divide-y divide-gray-100">
            {outsiderSearching ? (
              <div className="p-3 text-center text-sm text-gray-500"><Loader2 className="w-4 h-4 animate-spin inline mr-2" />Searching...</div>
            ) : outsiderResults.length === 0 ? (
              <div className="p-3 text-center text-sm text-gray-500">No outsiders found.</div>
            ) : (
              outsiderResults.map(ou => (
                <div
                  key={ou.id}
                  onClick={() => setSelectedOutsiderId(String(ou.id))}
                  className={`p-2 text-sm cursor-pointer hover:bg-gray-50 ${selectedOutsiderId === String(ou.id) ? 'bg-gray-100 font-medium' : ''}`}
                >
                  {ou.name} <span className="text-gray-500">({ou.tag} - {ou.identity})</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {linkType === 'outsider_new' && (
        <div className="space-y-2 p-3 bg-gray-50 rounded-md border border-gray-200">
          <Input
              className="bg-white border-gray-300 text-gray-900" label="Name" value={newOutsider.name} onChange={(e) => setNewOutsider({ ...newOutsider, name: e.target.value })} required />
          <Input
              className="bg-white border-gray-300 text-gray-900" label="Identification" value={newOutsider.identity} onChange={(e) => setNewOutsider({ ...newOutsider, identity: e.target.value })} required />
          <Input
              className="bg-white border-gray-300 text-gray-900" type="tel" inputMode="tel" label="Contact" value={newOutsider.contact} onChange={(e) => setNewOutsider({ ...newOutsider, contact: e.target.value })} required />
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Tag</label>
            <select value={newOutsider.tag} onChange={(e) => setNewOutsider({ ...newOutsider, tag: e.target.value as 'regular' | 'VIP' })} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm">
              <option value="regular">Regular</option>
              <option value="VIP">VIP</option>
            </select>
          </div>
        </div>
      )}
    </div>
  );

  const renderFormModal = () => (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg p-6 w-full max-w-lg mx-auto max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900">{modal === 'edit' ? 'Edit Blacklist Entry' : 'Add to Blacklist'}</h3>
          <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
        </div>
        {formError && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{formError}</div>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
              className="bg-white border-gray-300 text-gray-900" label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <Input
              className="bg-white border-gray-300 text-gray-900" label="Identification" value={form.identification} onChange={(e) => setForm({ ...form, identification: e.target.value })} />
          <Input
              className="bg-white border-gray-300 text-gray-900" type="tel" inputMode="tel" label="Contact" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} />

          {renderLinkPicker()}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Reason</label>
            <textarea
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              rows={2}
              required
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
              <select value={form.blacklist_type} onChange={(e) => setForm({ ...form, blacklist_type: e.target.value as BlacklistType })} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm">
                <option value="person">Person</option>
                <option value="vehicle">Vehicle</option>
                <option value="company">Company</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Threat Level</label>
              <select value={form.threat_level} onChange={(e) => setForm({ ...form, threat_level: e.target.value as ThreatLevel })} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm">
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input
              className="bg-white border-gray-300 text-gray-900" label="Incident Date" type="date" value={form.incident_date} onChange={(e) => setForm({ ...form, incident_date: e.target.value })} />
            <Input
              className="bg-white border-gray-300 text-gray-900" label="Incident Location" value={form.incident_location} onChange={(e) => setForm({ ...form, incident_location: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              rows={2}
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm"
            />
          </div>
          {modal === 'edit' && (
            <label className="flex items-center space-x-2">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              <span className="text-sm text-gray-700">Active (on the blacklist)</span>
            </label>
          )}
          <div className="mt-6 flex justify-end space-x-3">
            <Button type="button" variant="outline" onClick={closeModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
            <Button type="submit" className="bg-red-600 hover:bg-red-700 text-white" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserX className="mr-2 h-4 w-4" />}
              {modal === 'edit' ? 'Save Changes' : 'Add to Blacklist'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );

  const renderViewModal = () => {
    if (!activeEntry) return null;
    const entry = activeEntry;
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-lg p-6 w-full max-w-lg mx-auto max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-gray-900">Blacklist Entry Details</h3>
            <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
          </div>
          <div className="space-y-3 text-sm">
            <div className="flex items-center space-x-3">
              <img src={entry.other_user?.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(entry.name)}&background=e2e8f0&color=334155`} alt="avatar" className="w-12 h-12 rounded-full" />
              <div>
                <div className="font-semibold text-gray-900">{entry.name}</div>
                <div className="flex items-center space-x-2 mt-1">
                  {threatBadge(entry.threat_level)}
                  <span className={`inline-block px-2 py-0.5 text-xs rounded-full font-medium ${entry.is_active ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-600'}`}>
                    {entry.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-gray-500">Type</span><div className="font-medium capitalize">{entry.blacklist_type}</div></div>
              <div><span className="text-gray-500">Identification</span><div className="font-medium">{entry.identification || 'N/A'}</div></div>
              <div><span className="text-gray-500">Contact</span><div className="font-medium">{entry.contact || entry.other_user?.contact || 'N/A'}</div></div>
              <div><span className="text-gray-500">Added By</span><div className="font-medium">{entry.creator?.user_name || 'N/A'}</div></div>
              <div><span className="text-gray-500">Incident Date</span><div className="font-medium">{entry.incident_date || 'N/A'}</div></div>
              <div><span className="text-gray-500">Incident Location</span><div className="font-medium">{entry.incident_location || 'N/A'}</div></div>
              <div><span className="text-gray-500">Date Added</span><div className="font-medium">{formatDate(entry.created_at)}</div></div>
              <div><span className="text-gray-500">Last Updated</span><div className="font-medium">{formatDate(entry.updated_at)}</div></div>
            </div>
            <div>
              <span className="text-gray-500">Reason</span>
              <div className="font-medium whitespace-pre-wrap">{entry.reason}</div>
            </div>
            {entry.notes && (
              <div>
                <span className="text-gray-500">Notes</span>
                <div className="font-medium whitespace-pre-wrap">{entry.notes}</div>
              </div>
            )}
          </div>
          <div className="mt-6 flex justify-end">
            <Button variant="outline" onClick={closeModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Close</Button>
          </div>
        </div>
      </div>
    );
  };

  const renderBulkModal = () => (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg p-6 w-full max-w-lg mx-auto max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900">Bulk Import Blacklist</h3>
          <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
        </div>
        <p className="text-sm text-gray-600 mb-4">
          Upload a CSV file with required columns <code className="bg-gray-100 px-1 rounded">name</code> and <code className="bg-gray-100 px-1 rounded">reason</code>.
          Optional columns: <code className="bg-gray-100 px-1 rounded">blacklist_type</code>, <code className="bg-gray-100 px-1 rounded">contact</code>, <code className="bg-gray-100 px-1 rounded">threat_level</code>, <code className="bg-gray-100 px-1 rounded">notes</code>, <code className="bg-gray-100 px-1 rounded">incident_date</code>, <code className="bg-gray-100 px-1 rounded">incident_location</code>.
        </p>
        <input
          type="file"
          accept=".csv"
          onChange={(e) => setBulkFile(e.target.files?.[0] || null)}
          className="w-full text-sm text-gray-700 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:bg-gray-900 file:text-white hover:file:bg-gray-800"
        />
        {bulkJob && (
          <div className="mt-4 p-3 bg-gray-50 rounded-md border border-gray-200 text-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="font-medium">Status: {bulkJob.status}</span>
              <span>{bulkJob.processed}/{bulkJob.total}</span>
            </div>
            {bulkJob.status === 'processing' && <Loader2 className="w-4 h-4 animate-spin" />}
            {bulkJob.status !== 'processing' && (
              <div className="space-y-1">
                <div className="text-green-700">{bulkJob.success_count} succeeded</div>
                {bulkJob.failed_count > 0 && <div className="text-red-700">{bulkJob.failed_count} failed</div>}
                {bulkJob.results?.filter(r => !r.success).map(r => (
                  <div key={r.row} className="text-xs text-red-600">Row {r.row} ({r.name}): {r.error}</div>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="mt-6 flex justify-end space-x-3">
          <Button type="button" variant="outline" onClick={closeModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Close</Button>
          <Button
            type="button"
            className="bg-gray-900 hover:bg-gray-800 text-white"
            onClick={handleBulkSubmit}
            disabled={!bulkFile || bulkSubmitting || bulkJob?.status === 'processing'}
          >
            {bulkSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
            Upload
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-full overflow-y-auto p-6 bg-gray-50">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
            <UserX className="w-5 h-5 text-gray-900" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Blacklist Management</h1>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Button variant="outline" className="text-gray-700 border-gray-300 hover:bg-gray-50" onClick={openBulkModal}>
            <Upload className="w-4 h-4 mr-2" />
            Bulk Import
          </Button>
          <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={openAddModal}>
            <Plus className="w-4 h-4 mr-2" />
            Add to Blacklist
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-sm text-gray-500">Total Entries</div>
          <div className="text-2xl font-bold text-gray-900">{stats.total}</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-sm text-gray-500 flex items-center"><ShieldCheck className="w-4 h-4 mr-1" />Active</div>
          <div className="text-2xl font-bold text-gray-900">{stats.active}</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-sm text-gray-500 flex items-center"><ShieldAlert className="w-4 h-4 mr-1" />High Risk</div>
          <div className="text-2xl font-bold text-red-600">{stats.highRisk}</div>
        </div>
      </div>

      {/* Search + filter */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name, reason or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <div className="flex items-center bg-white border border-gray-200 rounded-md overflow-hidden self-start">
          {(['all', 'active', 'inactive'] as const).map(f => (
            <button
              key={f}
              onClick={() => setStatusFilter(f)}
              className={`px-3 py-2 text-sm capitalize ${statusFilter === f ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
          <div className="min-w-[900px]">
            <div className="grid grid-cols-7 gap-4 px-6 py-4 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
              <div className="col-span-2">Name</div>
              <div>Threat Level</div>
              <div>Status</div>
              <div>Added By</div>
              <div>Date Added</div>
              <div className="text-right">Actions</div>
            </div>
            <div className="divide-y divide-gray-200">
              {filteredBlacklist.length === 0 ? (
                <p className="text-center text-gray-500 py-8">
                  {blacklist.length === 0 ? 'The blacklist is currently empty.' : 'No entries match your search/filter.'}
                </p>
              ) : (
                filteredBlacklist.map(entry => (
                  <div key={entry.id} className="grid grid-cols-7 gap-4 px-6 py-4 items-center">
                    <div className="col-span-2 flex items-center space-x-3">
                      <img
                        src={entry.other_user?.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(entry.name)}&background=e2e8f0&color=334155`}
                        alt="avatar"
                        className="w-8 h-8 rounded-full"
                      />
                      <div>
                        <div className="text-sm font-medium text-gray-900">{entry.name}</div>
                        <div className="text-xs text-gray-600">{entry.reason}</div>
                      </div>
                    </div>
                    <div>{threatBadge(entry.threat_level)}</div>
                    <div>
                      <span className={`inline-block px-2 py-0.5 text-xs rounded-full font-medium ${entry.is_active ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-600'}`}>
                        {entry.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <div className="text-sm text-gray-700">{entry.creator?.user_name || 'N/A'}</div>
                    <div className="text-sm text-gray-700">{formatDate(entry.created_at)}</div>
                    <div className="text-right flex justify-end space-x-1">
                      <Button title="View Details" size="sm" variant="ghost" className="text-gray-600 hover:text-gray-900 hover:bg-gray-100" onClick={() => openViewModal(entry)}>
                        <Eye className="w-4 h-4" />
                      </Button>
                      <Button title="Edit" size="sm" variant="ghost" className="text-blue-600 hover:text-blue-700 hover:bg-blue-50" onClick={() => openEditModal(entry)}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button title="Remove from Blacklist" size="sm" variant="ghost" className="text-red-600 hover:text-red-700 hover:bg-red-50" onClick={() => handleRemove(entry.id)}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {(modal === 'add' || modal === 'edit') && renderFormModal()}
      {modal === 'view' && renderViewModal()}
      {modal === 'bulk' && renderBulkModal()}
    </div>
  );
};

export default BlacklistManagement;
