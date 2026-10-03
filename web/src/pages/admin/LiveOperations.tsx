import React, { useState, useEffect } from 'react';
import {
  Eye,
  Plus,
  Activity,
  AlertTriangle,
  User,
  X,
  Loader2,
  Save,
  Search,
  Shield,
  CheckCircle,
  Clock,
  ClipboardList,
  Star,
  Trash2,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  adminApi,
  operationsApi,
  specialRolesApi,
  incidentApi,
  ApiZone,
  ApiIncident,
  ApiUser,
  ApiSpecialRoleAssignment,
} from '../../services/api';
import { exportToCsv } from '../../utils/exportCsv';

// Roster role LABELS — mirrors the mobile app's ROLE_LABELS so the same
// role names are used consistently across both clients. Used for DISPLAYING
// any roster entry that already exists, whatever role it holds.
const ROSTER_ROLE_LABELS: Record<string, string> = {
  monitoring_evaluation: 'M&E',
  surveillance: 'Surveillance',
  access_control: 'Access Control',
  traffic_unit: 'Traffic Unit',
  crowd_control: 'Crowd Control',
  quick_response: 'Quick Response (QRF)',
  transport_lead: 'Transport Lead',
  transport_dispatcher: 'Transport Dispatcher',
  transport_coordinator: 'Transport Coordinator',
  transport_conductor: 'Transport Conductor',
  qrf: 'QRF (Specialist)',
  medical: 'Medical',
  k9: 'K9 Unit',
  vip_detail: 'VIP Detail',
  intel: 'Intelligence',
  crowd: 'Crowd Control (Specialist)',
  comms: 'Comms Officer',
  logistics: 'Logistics',
};

// The roles Admin can actually put someone IN, for the "Select a role"
// dropdown when ADDING a new roster entry — matches the mobile app's
// ROSTER_ROLES exactly. M&E is a permanent, org-wide role granted from the
// separate User Management role editor, not a per-operation roster role, so
// it's excluded here even though it displays fine if it already exists. The
// old specialist tags (qrf/medical/k9/vip_detail/intel/crowd/comms/
// logistics) are retired and grant no role - the mobile app only shows them
// for existing rows so Admin can remove them, never lets you create new
// ones. This dropdown now matches that: you can't accidentally re-create a
// dead role tag or grant M&E from here.
const ROSTER_ADD_ROLES = [
  'surveillance', 'access_control', 'traffic_unit', 'crowd_control', 'quick_response',
  'transport_lead', 'transport_dispatcher', 'transport_coordinator', 'transport_conductor',
];

// Transport already has its own real commanding role (transport_lead) with
// authority over every dispatcher/coordinator/conductor on the operation.
// The generic roster "team lead" star only unlocks OTHER, unrelated features
// (broadcast/chat/incident scope) - nothing in the transport domain itself
// reads it. Showing a star that looks like it grants transport authority but
// doesn't is misleading, so it's hidden for these roles, matching mobile.
const NO_LEAD_STAR_ROLES = ['transport_lead', 'transport_dispatcher', 'transport_coordinator', 'transport_conductor'];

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

const LiveOperations: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Data State
  // Mirrors the phone app's own three stat cards on this screen exactly
  // (Live Ops / Total Ops / Active Alerts) - this used to show a different
  // fourth metric (Active Personnel) and two placeholder cards that never
  // had real data ("Critical Alerts: N/A - No endpoint", "System Health:
  // N/A - No endpoint") even though both the operations and incidents
  // endpoints needed to compute them for real already existed and were
  // already used elsewhere in this app.
  const [stats, setStats] = useState([
    { title: 'Live Ops', value: '0', change: 'Loading...', trend: 'up', icon: Activity },
    { title: 'Total Ops', value: '0', change: 'Loading...', trend: 'up', icon: ClipboardList },
    { title: 'Active Alerts', value: '0', change: 'Loading...', trend: 'neutral', icon: AlertTriangle },
  ]);
  const [operations, setOperations] = useState<any[]>([]);
  const [operationSearchTerm, setOperationSearchTerm] = useState('');
  const [archivingOperationId, setArchivingOperationId] = useState<number | null>(null);
  // Lifecycle actions (cancel/reactivate/end-now) and Gideon (re)assignment -
  // both existed on the backend with zero web UI before this (O-lifecycle,
  // O-gideon). Previously the only lifecycle action web had was Archive, and
  // there was no way at all to assign or change an operation's commander.
  const [lifecycleActionId, setLifecycleActionId] = useState<number | null>(null);
  const [gideonModalOperation, setGideonModalOperation] = useState<{ id: number; title: string } | null>(null);
  const [selectedGideonUserId, setSelectedGideonUserId] = useState<string>('');
  const [assigningGideon, setAssigningGideon] = useState(false);
  const [isOperationReportsModalOpen, setIsOperationReportsModalOpen] = useState(false);
  const [selectedOperationTitle, setSelectedOperationTitle] = useState('');
  const [selectedOperationReports, setSelectedOperationReports] = useState<ApiIncident[]>([]);
  const [loadingOperationReports, setLoadingOperationReports] = useState(false);
  const [zones, setZones] = useState<ApiZone[]>([]);

  // Modal State: Operation
  const [isOpModalOpen, setIsOpModalOpen] = useState(false);
  const [newOperationName, setNewOperationName] = useState('');
  const [newOperationVenue, setNewOperationVenue] = useState('');
  const [newOperationDate, setNewOperationDate] = useState('');
  const [selectedZoneId, setSelectedZoneId] = useState<number | null>(null);
  // Reuses the create-operation modal in edit mode - web previously had no
  // way at all to correct an operation's own details once created, or
  // delete one (O-edit); both backend routes already existed, unused.
  const [editingOperationId, setEditingOperationId] = useState<number | null>(null);
  const [deletingOperationId, setDeletingOperationId] = useState<number | null>(null);

  // Zone management - mirrors ManageZonesScreen.tsx (phone). Web could
  // previously only pick an existing zone when creating an operation; there
  // was no create/edit/delete UI at all (O-zones), and updateZone/deleteZone
  // weren't even defined in api.ts.
  const [isZonesModalOpen, setIsZonesModalOpen] = useState(false);
  const [editingZoneId, setEditingZoneId] = useState<number | null>(null);
  const [zoneForm, setZoneForm] = useState({ name: '', zone: '', address: '', latitude: '', longitude: '', is_restricted: false });
  const [savingZone, setSavingZone] = useState(false);
  const [deletingZoneId, setDeletingZoneId] = useState<number | null>(null);

  // Org-wide "who's online right now" (mirrors PersonnelStatusScreen.tsx) -
  // the real-time locations endpoint was already called elsewhere (Gideon's
  // own dashboard map) but had no equivalent reachable from Admin's
  // Operations pages (O-personnel).
  const [isPersonnelModalOpen, setIsPersonnelModalOpen] = useState(false);
  const [personnelList, setPersonnelList] = useState<ApiUser[]>([]);
  const [loadingPersonnel, setLoadingPersonnel] = useState(false);
  const [personnelSearch, setPersonnelSearch] = useState('');

  // Modal State: Roster / Team Lead
  const [isRosterModalOpen, setIsRosterModalOpen] = useState(false);
  const [rosterOperationId, setRosterOperationId] = useState<number | null>(null);
  const [rosterOperationTitle, setRosterOperationTitle] = useState('');
  const [rosterEntries, setRosterEntries] = useState<ApiSpecialRoleAssignment[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [allUsers, setAllUsers] = useState<ApiUser[]>([]);
  const [newRosterRole, setNewRosterRole] = useState('');
  const [newRosterUserId, setNewRosterUserId] = useState<number | null>(null);
  const [isAddingRoster, setIsAddingRoster] = useState(false);
  const [togglingLeadId, setTogglingLeadId] = useState<number | null>(null);
  const [removingRosterId, setRemovingRosterId] = useState<number | null>(null);

  // Mock Data (Static)
  const systemStatus = [
    { name: 'Facial Recognition', status: 'Online', color: 'bg-green-500' },
    { name: 'GPS Tracking', status: 'Online', color: 'bg-green-500' },
    { name: 'Communication', status: 'Warning', color: 'bg-yellow-500' },
    { name: 'Training Center', status: 'Online', color: 'bg-green-500' },
    { name: 'Incident System', status: 'Error', color: 'bg-red-500' },
  ];

  // Fetch all data on load
  const fetchLiveData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        operationsResponse,
        zonesResponse,
        incidentsResponse,
      ] = await Promise.all([
        operationsApi.getAllOperations(),
        operationsApi.getAllZones(),
        incidentApi.getIncidents(),
      ]);

      const allOperationsData = (operationsResponse.success && Array.isArray(operationsResponse.data)) ? operationsResponse.data : [];
      const liveOpsCount = allOperationsData.filter((op: any) => (op.status || '').toLowerCase() === 'active').length;
      const activeAlertsCount = incidentsResponse.success && Array.isArray(incidentsResponse.data) ? incidentsResponse.data.length : 0;

      setOperations(allOperationsData.map((op: any) => ({
        id: op.id,
        title: op.name,
        startTime: formatDate(op.event_date),
        // op.gideon is a GideonSummary object ({id, firstname, lastname}),
        // never a string - rendering it directly as a React child throws
        // "Objects are not valid as a React child".
        assignee: op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : 'Unassigned',
        status: op.status || 'Active',
        icon: getOperationIcon(op.status || 'Active'),
      })));

      setZones(zonesResponse.success ? zonesResponse.data : []);

      setStats([
        { title: 'Live Ops', value: liveOpsCount.toLocaleString(), change: 'Fetched from API', trend: 'up', icon: Activity },
        { title: 'Total Ops', value: allOperationsData.length.toLocaleString(), change: 'Fetched from API', trend: 'up', icon: ClipboardList },
        { title: 'Active Alerts', value: activeAlertsCount.toLocaleString(), change: 'Fetched from API', trend: 'neutral', icon: AlertTriangle },
      ]);
    } catch (error: any) {
      console.error('Error fetching live operations data:', error);
      setError(error.message || "Failed to fetch data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLiveData();
  }, []);

  // --- Handlers: Operations ---
  const handleOpenEditOperation = (operation: any) => {
    setEditingOperationId(operation.id);
    setNewOperationName(operation.name || operation.title || '');
    setNewOperationVenue(operation.venue || '');
    setNewOperationDate(operation.event_date ? new Date(operation.event_date).toISOString().slice(0, 16) : '');
    setSelectedZoneId(operation.operational_zone_id || null);
    setIsOpModalOpen(true);
  };

  const handleDeleteOperation = async (operationId: number) => {
    if (!window.confirm('Delete this operation permanently? This cannot be undone.')) return;
    setDeletingOperationId(operationId);
    try {
      await operationsApi.deleteOperation(operationId);
      fetchLiveData();
    } catch (error: any) {
      alert(`Failed to delete operation: ${error.message}`);
    } finally {
      setDeletingOperationId(null);
    }
  };

  const handleCreateOperation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOperationName || !newOperationVenue || !newOperationDate || !selectedZoneId) {
      alert('Please fill all fields, including selecting a zone.');
      return;
    }
    setIsSubmitting(true);
    try {
      if (editingOperationId) {
        await operationsApi.updateOperation(editingOperationId, {
          name: newOperationName,
          venue: newOperationVenue,
          event_date: new Date(newOperationDate).toISOString(),
          operational_zone_id: selectedZoneId,
        });
      } else {
        await operationsApi.createOperation({
          name: newOperationName,
          venue: newOperationVenue,
          event_date: new Date(newOperationDate).toISOString(),
          operational_zone_id: selectedZoneId,
        });
      }
      setIsOpModalOpen(false);
      setEditingOperationId(null);
      setNewOperationName('');
      setNewOperationVenue('');
      setNewOperationDate('');
      setSelectedZoneId(null);
      fetchLiveData();
    } catch (error: any) {
      alert(`Failed to ${editingOperationId ? 'update' : 'create'} operation: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleArchiveOperation = async (operationId: number) => {
    if (!window.confirm('Archive this operation? It will move out of the active list.')) return;
    setArchivingOperationId(operationId);
    try {
      await operationsApi.archiveOperation(operationId);
      fetchLiveData();
    } catch (error: any) {
      alert(`Failed to archive operation: ${error.message}`);
    } finally {
      setArchivingOperationId(null);
    }
  };

  const handleCancelOperation = async (operationId: number) => {
    if (!window.confirm('Cancel this operation?')) return;
    setLifecycleActionId(operationId);
    try {
      await operationsApi.cancelOperation(operationId);
      fetchLiveData();
    } catch (error: any) {
      alert(`Failed to cancel operation: ${error.message}`);
    } finally {
      setLifecycleActionId(null);
    }
  };

  const handleReactivateOperation = async (operationId: number) => {
    setLifecycleActionId(operationId);
    try {
      await operationsApi.reactivateOperation(operationId);
      fetchLiveData();
    } catch (error: any) {
      alert(`Failed to reactivate operation: ${error.message}`);
    } finally {
      setLifecycleActionId(null);
    }
  };

  const handleEndOperationNow = async (operationId: number) => {
    if (!window.confirm('End this operation right now?')) return;
    setLifecycleActionId(operationId);
    try {
      await operationsApi.endOperationNow(operationId);
      fetchLiveData();
    } catch (error: any) {
      alert(`Failed to end operation: ${error.message}`);
    } finally {
      setLifecycleActionId(null);
    }
  };

  const resetZoneForm = () => {
    setZoneForm({ name: '', zone: '', address: '', latitude: '', longitude: '', is_restricted: false });
    setEditingZoneId(null);
  };

  const handleOpenEditZone = (zone: ApiZone) => {
    setEditingZoneId(zone.id);
    setZoneForm({
      name: zone.name || '',
      zone: zone.zone || '',
      address: zone.address || '',
      latitude: zone.location?.latitude !== undefined ? String(zone.location.latitude) : '',
      longitude: zone.location?.longitude !== undefined ? String(zone.location.longitude) : '',
      is_restricted: zone.is_restricted || false,
    });
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneForm.name.trim() || !zoneForm.zone.trim()) {
      alert('Name and area code are required.');
      return;
    }
    setSavingZone(true);
    try {
      const payload = {
        name: zoneForm.name.trim(),
        zone: zoneForm.zone.trim(),
        address: zoneForm.address.trim(),
        latitude: Number(zoneForm.latitude) || 0,
        longitude: Number(zoneForm.longitude) || 0,
        is_restricted: zoneForm.is_restricted,
      };
      if (editingZoneId) {
        await operationsApi.updateZone(editingZoneId, payload);
      } else {
        await operationsApi.createZone(payload);
      }
      resetZoneForm();
      fetchLiveData();
    } catch (error: any) {
      alert(`Failed to save zone: ${error.message}`);
    } finally {
      setSavingZone(false);
    }
  };

  const handleDeleteZone = async (zoneId: number) => {
    if (!window.confirm('Delete this zone? Operations using it will be unaffected, but it will no longer be selectable.')) return;
    setDeletingZoneId(zoneId);
    try {
      await operationsApi.deleteZone(zoneId);
      fetchLiveData();
    } catch (error: any) {
      alert(`Failed to delete zone: ${error.message}`);
    } finally {
      setDeletingZoneId(null);
    }
  };

  // Same thresholds as PersonnelStatusScreen.tsx: Online within 5 minutes,
  // Idle within 15, Offline otherwise or if there's no location on file.
  const presenceStatusFor = (updatedAt?: string | null): { status: 'Online' | 'Idle' | 'Offline'; lastSeen: string } => {
    if (!updatedAt) return { status: 'Offline', lastSeen: 'No location on file' };
    const diffMinutes = (Date.now() - new Date(updatedAt).getTime()) / 60000;
    const lastSeen = new Date(updatedAt).toLocaleString();
    if (diffMinutes <= 5) return { status: 'Online', lastSeen };
    if (diffMinutes <= 15) return { status: 'Idle', lastSeen };
    return { status: 'Offline', lastSeen };
  };

  const handleOpenPersonnelStatus = async () => {
    setIsPersonnelModalOpen(true);
    setLoadingPersonnel(true);
    try {
      const res = await adminApi.getUsersLocations();
      if (res.success && Array.isArray(res.data)) setPersonnelList(res.data);
    } catch {
      setPersonnelList([]);
    } finally {
      setLoadingPersonnel(false);
    }
  };

  const handleOpenGideonModal = (operationId: number, title: string) => {
    setGideonModalOperation({ id: operationId, title });
    setSelectedGideonUserId('');
  };

  const handleAssignGideon = async () => {
    if (!gideonModalOperation || !selectedGideonUserId) return;
    setAssigningGideon(true);
    try {
      await operationsApi.attachGideonToOperation({ user_id: Number(selectedGideonUserId), operation_id: gideonModalOperation.id });
      setGideonModalOperation(null);
      fetchLiveData();
    } catch (error: any) {
      alert(`Failed to assign Gideon: ${error.message}`);
    } finally {
      setAssigningGideon(false);
    }
  };

  const handleViewOperationReports = async (operationId: number, title: string) => {
    setSelectedOperationTitle(title);
    setIsOperationReportsModalOpen(true);
    setLoadingOperationReports(true);
    try {
      const res = await operationsApi.getOperationIncidents(operationId);
      setSelectedOperationReports(res.success && Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error('Failed to fetch operation reports:', error);
      setSelectedOperationReports([]);
    } finally {
      setLoadingOperationReports(false);
    }
  };

  const handleOpenRoster = async (operationId: number, title: string) => {
    setRosterOperationId(operationId);
    setRosterOperationTitle(title);
    setIsRosterModalOpen(true);
    setNewRosterRole('');
    setNewRosterUserId(null);
    setLoadingRoster(true);
    try {
      const [rosterRes, usersRes] = await Promise.all([
        specialRolesApi.getAssignments(operationId),
        allUsers.length > 0 ? Promise.resolve({ success: true, data: allUsers }) : adminApi.getAllUsers(),
      ]);
      setRosterEntries(rosterRes.success && Array.isArray(rosterRes.data) ? rosterRes.data : []);
      if (usersRes.success && Array.isArray(usersRes.data)) setAllUsers(usersRes.data);
    } catch (error) {
      console.error('Failed to fetch roster:', error);
      setRosterEntries([]);
    } finally {
      setLoadingRoster(false);
    }
  };

  const refreshRoster = async () => {
    if (!rosterOperationId) return;
    const res = await specialRolesApi.getAssignments(rosterOperationId);
    setRosterEntries(res.success && Array.isArray(res.data) ? res.data : []);
  };

  const handleAddRosterEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rosterOperationId || !newRosterRole || !newRosterUserId) return;
    setIsAddingRoster(true);
    try {
      await specialRolesApi.createAssignment({
        role: newRosterRole,
        user_id: newRosterUserId,
        operation_id: rosterOperationId,
      });
      setNewRosterRole('');
      setNewRosterUserId(null);
      await refreshRoster();
    } catch (error: any) {
      alert(`Failed to add to roster: ${error.message}`);
    } finally {
      setIsAddingRoster(false);
    }
  };

  const handleRemoveRosterEntry = async (id: number) => {
    if (!window.confirm('Remove this person from the roster?')) return;
    setRemovingRosterId(id);
    try {
      await specialRolesApi.deleteAssignment(id);
      await refreshRoster();
    } catch (error: any) {
      alert(`Failed to remove roster entry: ${error.message}`);
    } finally {
      setRemovingRosterId(null);
    }
  };

  // Toggles whether this entry is the team lead for its role on this
  // operation — separate from, and unrelated to, the permanent Unit Head.
  // A different person can hold this on the next operation.
  const handleToggleLead = async (entry: ApiSpecialRoleAssignment) => {
    setTogglingLeadId(entry.id);
    try {
      if (entry.is_lead) {
        await specialRolesApi.unsetLead(entry.id);
      } else {
        await specialRolesApi.setLead(entry.id);
      }
      await refreshRoster();
    } catch (error: any) {
      alert(`Failed to update team lead: ${error.message}`);
    } finally {
      setTogglingLeadId(null);
    }
  };

  const getStatusColor = (status: string) => {
    if (!status) return 'text-gray-400';
    switch (status.toLowerCase()) {
      case 'active': return 'text-green-400';
      case 'critical': return 'text-red-400';
      case 'warning': return 'text-yellow-400';
      default: return 'text-gray-400';
    }
  };

  const getStatusIcon = (status: string) => {
    if (!status) return <Clock className="w-4 h-4 text-gray-400" />;
    switch (status.toLowerCase()) {
      case 'active': return <CheckCircle className="w-4 h-4 text-green-400" />;
      case 'critical': return <AlertTriangle className="w-4 h-4 text-red-400" />;
      case 'warning': return <Clock className="w-4 h-4 text-yellow-400" />;
      default: return <Clock className="w-4 h-4 text-gray-400" />;
    }
  };

  function getOperationIcon(status: string) {
    if (!status) return Eye;
    switch (status.toLowerCase()) {
      case 'active': return Shield;
      case 'critical': return AlertTriangle;
      default: return Eye;
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
          <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
          <span className="ml-3 text-gray-600">Loading Operations Data...</span>
      </div>
    );
  }

  if (error) {
    return (
        <div className="p-6 text-center text-red-600">
            <p>Error: {error}</p>
            <Button onClick={fetchLiveData} className="mt-4">Try Again</Button>
        </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 p-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
            <Eye className="w-5 h-5 text-gray-900" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">
            Live Operations Dashboard
          </h1>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search operations..."
              value={operationSearchTerm}
              onChange={(e) => setOperationSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 sm:w-56"
            />
          </div>
          <Button
            className="bg-gray-900 hover:bg-gray-800 text-white"
            onClick={() => setIsOpModalOpen(true)}
          >
            <Plus className="w-4 h-4 mr-2" />
            New Operation
          </Button>
          <Button
            variant="outline"
            className="text-gray-600 border-gray-300 hover:bg-gray-900"
            onClick={() => exportToCsv('operations', operations.map((op: any) => ({
              id: op.id, title: op.title, status: op.status, startTime: op.startTime, assignee: op.assignee,
            })))}
          >
            Export
          </Button>
          <Button
            variant="outline"
            className="text-gray-600 border-gray-300 hover:bg-gray-100"
            onClick={() => setIsZonesModalOpen(true)}
          >
            Manage Zones
          </Button>
          <Button
            variant="outline"
            className="text-gray-600 border-gray-300 hover:bg-gray-100"
            onClick={handleOpenPersonnelStatus}
          >
            <Activity className="w-4 h-4 mr-2" /> Personnel Status
          </Button>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {stats.map((stat, index) => (
          <div
            key={index}
            className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="text-sm text-gray-600">{stat.title}</div>
              <stat.icon className="w-5 h-5 text-gray-600" />
            </div>
            <div className="text-2xl font-bold text-gray-900 mb-2">
              {stat.value}
            </div>
            <div className="flex items-center text-sm text-green-600">
              <span>{stat.change}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Active Operations */}
        <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-gray-900">
              Operations
            </h3>
          </div>
          <div className="space-y-4">
            {(() => {
              const filteredOps = operations.filter((op) =>
                op.title?.toLowerCase().includes(operationSearchTerm.toLowerCase())
              );
              if (filteredOps.length === 0) {
                return <p className="text-gray-500 text-sm text-center">No operations found.</p>;
              }
              return filteredOps.map((operation) => {
                const OperationIcon = operation.icon;
                const isArchived = operation.status === 'archived';
                return (
                  <div
                    key={operation.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 p-4 bg-gray-50 rounded-lg"
                  >
                    <div className="flex items-center space-x-4">
                      <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center flex-shrink-0">
                        <OperationIcon className="w-5 h-5 text-gray-700" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center space-x-3 mb-1">
                          <h4 className="text-sm font-medium text-gray-900">
                            {operation.title}
                          </h4>
                          {getStatusIcon(operation.status)}
                        </div>
                        <div className="text-xs text-gray-600">
                          {operation.startTime}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <div className="flex items-center space-x-2">
                        <div className="w-6 h-6 bg-gray-200 rounded-full flex items-center justify-center">
                          <User className="w-3 h-3 text-gray-700" />
                        </div>
                        <span className="text-sm text-gray-700">
                          {operation.assignee}
                        </span>
                      </div>
                      <span
                        className={`text-sm font-medium ${getStatusColor(
                          operation.status
                        )}`}
                      >
                        {operation.status}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-blue-600 hover:bg-blue-50"
                        onClick={() => handleViewOperationReports(operation.id, operation.title)}
                      >
                        Reports
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-purple-600 hover:bg-purple-50"
                        onClick={() => handleOpenRoster(operation.id, operation.title)}
                      >
                        <ClipboardList className="w-3.5 h-3.5 mr-1" /> Roster
                      </Button>
                      {!isArchived && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-indigo-600 hover:bg-indigo-50"
                          onClick={() => handleOpenGideonModal(operation.id, operation.title)}
                        >
                          <Star className="w-3.5 h-3.5 mr-1" /> Assign Gideon
                        </Button>
                      )}
                      {operation.status === 'active' && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-amber-600 hover:bg-amber-50"
                            disabled={lifecycleActionId === operation.id}
                            onClick={() => handleEndOperationNow(operation.id)}
                          >
                            {lifecycleActionId === operation.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'End Now'}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50"
                            disabled={lifecycleActionId === operation.id}
                            onClick={() => handleCancelOperation(operation.id)}
                          >
                            Cancel
                          </Button>
                        </>
                      )}
                      {operation.status === 'cancelled' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-emerald-600 hover:bg-emerald-50"
                          disabled={lifecycleActionId === operation.id}
                          onClick={() => handleReactivateOperation(operation.id)}
                        >
                          {lifecycleActionId === operation.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Reactivate'}
                        </Button>
                      )}
                      {!isArchived && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-gray-600 hover:bg-gray-100"
                          onClick={() => handleOpenEditOperation(operation)}
                        >
                          Edit
                        </Button>
                      )}
                      {!isArchived && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-gray-600 hover:bg-gray-100"
                          disabled={archivingOperationId === operation.id}
                          onClick={() => handleArchiveOperation(operation.id)}
                        >
                          {archivingOperationId === operation.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Archive'}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-700 hover:bg-red-50"
                        disabled={deletingOperationId === operation.id}
                        onClick={() => handleDeleteOperation(operation.id)}
                      >
                        {deletingOperationId === operation.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      </Button>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>

        {/* System Status */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <h3 className="text-lg font-semibold text-gray-900 mb-6">
            System Status
          </h3>
          <div className="space-y-4">
            {systemStatus.map((system, index) => (
              <div
                key={index}
                className="flex items-center justify-between"
              >
                <div className="flex items-center space-x-3">
                  <div
                    className={`w-2 h-2 ${system.color} rounded-full`}
                  ></div>
                  <span className="text-sm text-gray-700">
                    {system.name}
                  </span>
                </div>
                <span className="text-xs text-gray-600">
                  {system.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* --- Modals --- */}
      {isOpModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">{editingOperationId ? 'Edit Operation' : 'Create New Operation'}</h3>
              <Button variant="ghost" size="sm" onClick={() => { setIsOpModalOpen(false); setEditingOperationId(null); }}><X className="w-4 h-4" /></Button>
            </div>
            <form onSubmit={handleCreateOperation} className="space-y-4">
                <Input
              className="bg-white border-gray-300 text-gray-900" label="Operation Name" value={newOperationName} onChange={(e) => setNewOperationName(e.target.value)} required />
                <Input
              className="bg-white border-gray-300 text-gray-900" label="Venue" value={newOperationVenue} onChange={(e) => setNewOperationVenue(e.target.value)} required />
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Operational Zone</label>
                  <select value={selectedZoneId || ''} onChange={(e) => setSelectedZoneId(Number(e.target.value))} required className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500">
                    <option value="" disabled>Select a zone</option>
                    {zones.map((zone) => (<option key={zone.id} value={zone.id}>{zone.name}</option>))}
                  </select>
                </div>
                <Input
              className="bg-white border-gray-300 text-gray-900" label="Event Date" type="datetime-local" value={newOperationDate} onChange={(e) => setNewOperationDate(e.target.value)} required />
              <div className="mt-6 flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={() => { setIsOpModalOpen(false); setEditingOperationId(null); }} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                    {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} {editingOperationId ? 'Save' : 'Create'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isPersonnelModalOpen && (() => {
        const q = personnelSearch.trim().toLowerCase();
        const rows = personnelList
          .map(u => ({ user: u, ...presenceStatusFor(u.current_location?.updated_at) }))
          .filter(r => !q || `${r.user.firstname} ${r.user.lastname} ${r.user.user_name}`.toLowerCase().includes(q))
          .sort((a, b) => ({ Online: 0, Idle: 1, Offline: 2 } as const)[a.status] - ({ Online: 0, Idle: 1, Offline: 2 } as const)[b.status]);
        const counts = { Online: 0, Idle: 0, Offline: 0 };
        personnelList.forEach(u => { counts[presenceStatusFor(u.current_location?.updated_at).status]++; });
        const dotColor = { Online: 'bg-emerald-500', Idle: 'bg-amber-500', Offline: 'bg-gray-400' } as const;
        return (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg p-6 w-full max-w-lg max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">Personnel Status</h3>
                <Button variant="ghost" size="sm" onClick={() => setIsPersonnelModalOpen(false)}><X className="w-4 h-4" /></Button>
              </div>
              <div className="grid grid-cols-3 gap-3 mb-4 text-center">
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg py-2"><div className="text-lg font-bold text-emerald-700">{counts.Online}</div><div className="text-xs text-emerald-700">Online</div></div>
                <div className="bg-amber-50 border border-amber-200 rounded-lg py-2"><div className="text-lg font-bold text-amber-700">{counts.Idle}</div><div className="text-xs text-amber-700">Idle</div></div>
                <div className="bg-gray-50 border border-gray-200 rounded-lg py-2"><div className="text-lg font-bold text-gray-700">{counts.Offline}</div><div className="text-xs text-gray-700">Offline</div></div>
              </div>
              <input
                type="text"
                placeholder="Search personnel..."
                value={personnelSearch}
                onChange={(e) => setPersonnelSearch(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm mb-3"
              />
              {loadingPersonnel ? (
                <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {rows.map(r => (
                    <div key={r.user.id} className="flex items-center justify-between py-2">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${dotColor[r.status]}`} />
                        <span className="text-sm text-gray-900">{r.user.firstname} {r.user.lastname}</span>
                      </div>
                      <span className="text-xs text-gray-500">{r.lastSeen}</span>
                    </div>
                  ))}
                  {rows.length === 0 && <p className="text-sm text-gray-500 text-center py-6">No personnel found.</p>}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {isZonesModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Manage Zones</h3>
              <Button variant="ghost" size="sm" onClick={() => { setIsZonesModalOpen(false); resetZoneForm(); }}><X className="w-4 h-4" /></Button>
            </div>

            <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 mb-4">
              <h4 className="text-sm font-semibold text-gray-900 mb-3">{editingZoneId ? 'Edit Zone' : 'Add New Zone'}</h4>
              <form onSubmit={handleSaveZone} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Name" value={zoneForm.name} onChange={(e) => setZoneForm(prev => ({ ...prev, name: e.target.value }))} required />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Area Code" value={zoneForm.zone} onChange={(e) => setZoneForm(prev => ({ ...prev, zone: e.target.value }))} required />
                </div>
                <Input
              className="bg-white border-gray-300 text-gray-900" label="Address" value={zoneForm.address} onChange={(e) => setZoneForm(prev => ({ ...prev, address: e.target.value }))} />
                <div className="grid grid-cols-2 gap-3">
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Latitude" type="number" step="any" inputMode="decimal" value={zoneForm.latitude} onChange={(e) => setZoneForm(prev => ({ ...prev, latitude: e.target.value }))} />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Longitude" type="number" step="any" inputMode="decimal" value={zoneForm.longitude} onChange={(e) => setZoneForm(prev => ({ ...prev, longitude: e.target.value }))} />
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={zoneForm.is_restricted} onChange={(e) => setZoneForm(prev => ({ ...prev, is_restricted: e.target.checked }))} />
                  Restricted zone
                </label>
                <div className="flex justify-end gap-2">
                  {editingZoneId && <Button type="button" variant="outline" size="sm" onClick={resetZoneForm} className="text-gray-700 border-gray-300">Cancel Edit</Button>}
                  <Button type="submit" size="sm" disabled={savingZone} className="bg-gray-900 hover:bg-gray-800 text-white">
                    {savingZone ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Save className="w-3.5 h-3.5 mr-1" />} {editingZoneId ? 'Save' : 'Add Zone'}
                  </Button>
                </div>
              </form>
            </div>

            <h4 className="text-sm font-semibold text-gray-900 mb-2">Existing Zones</h4>
            <div className="divide-y divide-gray-200 border border-gray-200 rounded-lg">
              {zones.length === 0 ? (
                <p className="text-sm text-gray-500 p-4 text-center">No zones yet.</p>
              ) : zones.map(zone => (
                <div key={zone.id} className="flex items-center justify-between p-3">
                  <div>
                    <div className="text-sm font-medium text-gray-900">{zone.name} <span className="text-xs text-gray-500 font-mono ml-1">{zone.zone}</span></div>
                    <div className="text-xs text-gray-500">{zone.address}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="ghost" className="text-blue-600 hover:bg-blue-50" onClick={() => handleOpenEditZone(zone)}>Edit</Button>
                    <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" disabled={deletingZoneId === zone.id} onClick={() => handleDeleteZone(zone.id)}>
                      {deletingZoneId === zone.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {gideonModalOperation && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Assign Gideon — {gideonModalOperation.title}</h3>
              <Button variant="ghost" size="sm" onClick={() => setGideonModalOperation(null)}><X className="w-4 h-4" /></Button>
            </div>
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-2 mb-4">
              Reassigning revokes the previous commander's access to this operation.
            </p>
            <select
              value={selectedGideonUserId}
              onChange={(e) => setSelectedGideonUserId(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm mb-4"
            >
              <option value="" disabled>Select a person</option>
              {allUsers.map(u => (<option key={u.id} value={u.id}>{u.firstname} {u.lastname} ({u.user_name})</option>))}
            </select>
            <div className="flex justify-end space-x-3">
              <Button type="button" variant="outline" onClick={() => setGideonModalOperation(null)} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
              <Button type="button" disabled={!selectedGideonUserId || assigningGideon} onClick={handleAssignGideon} className="bg-gray-900 hover:bg-gray-800 text-white">
                {assigningGideon ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Star className="mr-2 h-4 w-4" />} Assign
              </Button>
            </div>
          </div>
        </div>
      )}

      {isOperationReportsModalOpen && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[80vh] overflow-y-auto">
                  <div className="flex justify-between items-center mb-4 border-b pb-2">
                      <h3 className="text-lg font-bold">Reports — {selectedOperationTitle}</h3>
                      <button onClick={() => setIsOperationReportsModalOpen(false)}><X className="text-gray-500"/></button>
                  </div>

                  {loadingOperationReports ? (
                      <div className="flex justify-center p-8"><Loader2 className="animate-spin h-8 w-8 text-blue-600"/></div>
                  ) : selectedOperationReports.length > 0 ? (
                      <div className="space-y-2">
                          {selectedOperationReports.map(report => (
                              <div key={report.id} className="border p-3 rounded-lg bg-gray-50">
                                  <div className="flex justify-between items-start mb-1">
                                      <div>
                                          <p className="text-sm font-medium text-gray-900">{report.type}</p>
                                          <p className="text-xs text-gray-500">
                                              {report.creator?.firstname} {report.creator?.lastname} &middot; {new Date(report.created_at).toLocaleString()}
                                          </p>
                                      </div>
                                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                          report.severity === 'critical' ? 'bg-red-100 text-red-800' :
                                          report.severity === 'moderate' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-700'
                                      }`}>
                                          {report.severity}
                                      </span>
                                  </div>
                                  <p className="text-sm text-gray-700">{report.description}</p>
                                  <span className="inline-block mt-2 text-xs text-gray-500">Status: {report.status}</span>
                              </div>
                          ))}
                      </div>
                  ) : (
                      <p className="text-center text-gray-500 py-6">No reports have been submitted for this operation yet.</p>
                  )}
              </div>
          </div>
      )}

      {isRosterModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-1 border-b pb-2">
              <h3 className="text-lg font-bold">Roster — {rosterOperationTitle}</h3>
              <button onClick={() => setIsRosterModalOpen(false)}><X className="text-gray-500" /></button>
            </div>
            <p className="text-xs text-gray-500 mb-4">
              The star marks this operation's team lead for that role — a different person
              from this operation's group can hold that lead on the next operation.
              Unrelated to the standing Unit Head.
            </p>

            <form onSubmit={handleAddRosterEntry} className="flex flex-wrap gap-2 items-end mb-4 bg-gray-50 p-3 rounded-lg border border-gray-200">
              <div className="flex-1 min-w-[160px]">
                <label className="block text-xs font-medium text-gray-700 mb-1">Role</label>
                <select
                  value={newRosterRole}
                  onChange={(e) => setNewRosterRole(e.target.value)}
                  required
                  className="w-full px-2 py-2 bg-white border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="" disabled>Select a role</option>
                  {ROSTER_ADD_ROLES.map((value) => (
                    <option key={value} value={value}>{ROSTER_ROLE_LABELS[value]}</option>
                  ))}
                </select>
              </div>
              <div className="flex-1 min-w-[180px]">
                <label className="block text-xs font-medium text-gray-700 mb-1">Person</label>
                <select
                  value={newRosterUserId || ''}
                  onChange={(e) => setNewRosterUserId(Number(e.target.value))}
                  required
                  className="w-full px-2 py-2 bg-white border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="" disabled>Select a person</option>
                  {allUsers.map((u) => (
                    <option key={u.id} value={u.id}>{u.firstname} {u.lastname} ({u.user_name})</option>
                  ))}
                </select>
              </div>
              <Button type="submit" size="sm" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isAddingRoster}>
                {isAddingRoster ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              </Button>
            </form>

            {loadingRoster ? (
              <div className="flex justify-center p-8"><Loader2 className="animate-spin h-8 w-8 text-blue-600" /></div>
            ) : rosterEntries.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No one has been assigned a role for this operation yet.</p>
            ) : (
              <div className="space-y-2">
                {rosterEntries.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between p-3 rounded-lg bg-gray-50 border border-gray-200">
                    <div>
                      <p className="text-sm font-medium text-gray-900">
                        {entry.user ? `${entry.user.firstname ?? ''} ${entry.user.lastname ?? ''}`.trim() || entry.user.user_name : `User #${entry.user_id}`}
                      </p>
                      <p className="text-xs text-gray-500">
                        {ROSTER_ROLE_LABELS[entry.role] || entry.role}
                        {entry.is_lead ? ' · Team lead for this operation' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {ROSTER_ADD_ROLES.includes(entry.role) && !NO_LEAD_STAR_ROLES.includes(entry.role) && (
                        <button
                          title={entry.is_lead ? 'Unset as team lead' : 'Set as team lead for this operation'}
                          onClick={() => handleToggleLead(entry)}
                          disabled={togglingLeadId === entry.id}
                          className="p-2 rounded hover:bg-gray-200"
                        >
                          {togglingLeadId === entry.id ? (
                            <Loader2 className="w-4 h-4 animate-spin text-gray-500" />
                          ) : (
                            <Star className={`w-4 h-4 ${entry.is_lead ? 'text-amber-500 fill-amber-500' : 'text-gray-400'}`} />
                          )}
                        </button>
                      )}
                      <button
                        title="Remove from roster"
                        onClick={() => handleRemoveRosterEntry(entry.id)}
                        disabled={removingRosterId === entry.id}
                        className="p-2 rounded hover:bg-red-50"
                      >
                        {removingRosterId === entry.id ? (
                          <Loader2 className="w-4 h-4 animate-spin text-red-500" />
                        ) : (
                          <Trash2 className="w-4 h-4 text-red-500" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default LiveOperations;
