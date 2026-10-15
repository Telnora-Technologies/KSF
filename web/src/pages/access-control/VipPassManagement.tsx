import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus, Search, X, Save, Loader2, Flag, LogIn, LogOut,
  Trash2, Edit, History, User, AlertTriangle
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { vipMemberApi, vipVehicleApi, ApiVipMember, ApiCreateVipMemberPayload, ApiVipVisit, ApiVipVehicle, ApiCreateVipVehiclePayload } from '../../services/api';

const VEHICLE_TYPES = ['Sedan', 'SUV', 'Van', 'Bus', 'Motorcycle', 'Truck', 'Other'];
const VIP_LEVELS: Array<{ value: 'standard' | 'priority' | 'vvip'; label: string }> = [
  { value: 'standard', label: 'Standard' },
  { value: 'priority', label: 'Priority' },
  { value: 'vvip', label: 'VVIP' },
];
const emptyVehicleForm: ApiCreateVipVehiclePayload = {
  owner_name: '', plate_number: '', vehicle_type: 'Sedan', vehicle_make: '', vehicle_model: '', vehicle_color: '',
  driver_name: '', driver_phone: '', vip_level: 'standard', parking_slot: '', notes: '',
};

const formatDate = (dateString?: string) => {
  if (!dateString) return 'N/A';
  return new Date(dateString).toLocaleString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });
};

const vipName = (m: ApiVipMember) => `${m.first_name} ${m.last_name}`.trim();

const initialFormData: ApiCreateVipMemberPayload = {
  first_name: '', last_name: '', title: '', contact: '', photo: '',
};

const PAGE_SIZE = 20;

// This matches the phone's BadgePassScreen: a permanent VIP directory with
// server-side search/pagination, flag/unflag (a visible warning marker that
// never blocks check-in) and check-in/check-out, plus a visit history view.
// Register/Edit also matches the phone's merged AddVipScreen.tsx - one form,
// an optional linked vehicle ("This VIP has a vehicle"), not two separate
// person/vehicle flows. This is a different data model from the standalone
// VIP vehicle registry (VehicleAccessManagement, its own access_control/
// vip-vehicles routes, for vehicles not linked to a directory person) and
// from the legacy VIP *passes* entity (pass_number/expiry/suspend/revoke)
// still used by Gideon's read-only view - neither of those is touched here.
// readOnly: Gideon can view the VIP directory, presence and visit history but not change anything
// (same rule as the phone's BadgePassScreen: canManageVip).
const VipPassManagement: React.FC<{ readOnly?: boolean }> = ({ readOnly = false }) => {
  const [members, setMembers] = useState<ApiVipMember[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [presenceFilter, setPresenceFilter] = useState<'all' | 'present' | 'away'>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<'create' | 'edit' | 'flag' | 'history' | null>(null);
  const [selectedMember, setSelectedMember] = useState<ApiVipMember | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState<ApiCreateVipMemberPayload>({ ...initialFormData });
  // Matches the phone's AddVipScreen.tsx: registering/editing a VIP is one
  // merged form (person + an optional linked vehicle), not two separate
  // flows - "Owner decision: one form, real link."
  const [hasVehicle, setHasVehicle] = useState(false);
  const [vehicleForm, setVehicleForm] = useState<ApiCreateVipVehiclePayload>({ ...emptyVehicleForm });
  const [linkedVehicleId, setLinkedVehicleId] = useState<number | null>(null);
  const [flagReason, setFlagReason] = useState('');
  const [visits, setVisits] = useState<ApiVipVisit[]>([]);
  const [visitsLoading, setVisitsLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 350);
    return () => clearTimeout(t);
  }, [searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const fetchMembers = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await vipMemberApi.searchVipMembers({
        page,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
      });
      if (res.success) {
        setMembers(res.data.vip_members || []);
        setTotal(res.data.total || 0);
      } else {
        throw new Error('Failed to fetch VIP members.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load the VIP directory.');
      setMembers([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const filteredMembers = useMemo(() => {
    const byPresence = presenceFilter === 'all'
      ? members
      : members.filter((m) => (presenceFilter === 'present' ? m.present : !m.present));
    return [...byPresence].sort((a, b) => {
      if (a.present !== b.present) return a.present ? -1 : 1;
      return a.first_name.localeCompare(b.first_name);
    });
  }, [members, presenceFilter]);

  const presentCount = members.filter((m) => m.present).length;

  // --- Modal management ---
  const openCreateModal = () => {
    setFormData({ ...initialFormData });
    setHasVehicle(false);
    setVehicleForm({ ...emptyVehicleForm });
    setLinkedVehicleId(null);
    setModalType('create');
    setIsModalOpen(true);
  };

  const openEditModal = async (member: ApiVipMember) => {
    setSelectedMember(member);
    setFormData({
      first_name: member.first_name,
      last_name: member.last_name,
      title: member.title || '',
      contact: member.contact || '',
      photo: member.photo || '',
    });
    setHasVehicle(false);
    setVehicleForm({ ...emptyVehicleForm });
    setLinkedVehicleId(null);
    setModalType('edit');
    setIsModalOpen(true);
    // No dedicated "vehicle by member" lookup on web yet - find it the same
    // way the full list already works, by matching vip_member_id.
    try {
      const res = await vipVehicleApi.getVipVehicles();
      const linked = res.success && Array.isArray(res.data)
        ? res.data.find((v: ApiVipVehicle) => v.vip_member_id === member.id)
        : null;
      if (linked) {
        setHasVehicle(true);
        setLinkedVehicleId(linked.id);
        setVehicleForm({
          owner_name: (linked as any).owner_name || '',
          plate_number: linked.plate_number,
          vehicle_type: linked.vehicle_type || 'Sedan',
          vehicle_make: linked.vehicle_make || '',
          vehicle_model: linked.vehicle_model || '',
          vehicle_color: linked.vehicle_color || '',
          driver_name: linked.driver_name || '',
          driver_phone: linked.driver_phone || '',
          vip_level: linked.vip_level || 'standard',
          parking_slot: linked.parking_slot || '',
          notes: linked.notes || '',
        });
      }
    } catch {
      // No linked vehicle, or the lookup failed - the form just starts
      // without one, same as if this VIP never had one.
    }
  };

  const openFlagModal = (member: ApiVipMember) => {
    setSelectedMember(member);
    setFlagReason('');
    setModalType('flag');
    setIsModalOpen(true);
  };

  const openHistoryModal = async (member: ApiVipMember) => {
    setSelectedMember(member);
    setModalType('history');
    setIsModalOpen(true);
    setVisitsLoading(true);
    try {
      const res = await vipMemberApi.getVipVisitHistory(member.id);
      setVisits(res.success ? res.data : []);
    } catch {
      setVisits([]);
    } finally {
      setVisitsLoading(false);
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setModalType(null);
    setSelectedMember(null);
    setVisits([]);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => setFormData((prev) => ({ ...prev, photo: reader.result as string }));
      reader.readAsDataURL(file);
    }
  };

  // --- Actions ---
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hasVehicle && !vehicleForm.plate_number.trim()) {
      alert('Plate number is required.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = modalType === 'edit' && selectedMember
        ? await vipMemberApi.updateVipMember(selectedMember.id, formData)
        : await vipMemberApi.createVipMember(formData);
      if (!res.success) return;
      const member = res.data;

      if (hasVehicle) {
        // Owner fields stay denormalized onto the vehicle too (not just the
        // vip_member_id link) - every existing screen that reads
        // vehicle.owner_name/phone/title directly (the vehicle list,
        // activity log, blacklist checks) keeps working unchanged.
        const vehiclePayload: ApiCreateVipVehiclePayload = {
          ...vehicleForm,
          vip_member_id: member.id,
          owner_name: `${formData.first_name} ${formData.last_name}`.trim(),
          owner_phone: formData.contact || undefined,
          owner_title: formData.title || undefined,
        };
        try {
          if (linkedVehicleId) await vipVehicleApi.updateVipVehicle(linkedVehicleId, vehiclePayload);
          else await vipVehicleApi.createVipVehicle(vehiclePayload);
        } catch (vehicleErr: any) {
          alert(`${formData.first_name} was saved, but the vehicle could not be: ${vehicleErr.message || 'unknown error'}`);
          closeModal();
          fetchMembers();
          return;
        }
      }

      closeModal();
      fetchMembers();
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitFlag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;
    setIsSubmitting(true);
    try {
      await vipMemberApi.flagVipMember(selectedMember.id, flagReason.trim());
      closeModal();
      fetchMembers();
    } catch (err: any) {
      alert(err.message || 'Failed to flag.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnflag = async (member: ApiVipMember) => {
    try {
      await vipMemberApi.unflagVipMember(member.id);
      fetchMembers();
    } catch (err: any) {
      alert(err.message || 'Failed to unflag.');
    }
  };

  const handleCheckIn = async (member: ApiVipMember) => {
    try {
      await vipMemberApi.checkInVipMember(member.id);
      fetchMembers();
    } catch (err: any) {
      alert(err.message || 'Failed to check in.');
    }
  };

  const handleCheckOut = async (member: ApiVipMember) => {
    try {
      await vipMemberApi.checkOutVipMember(member.id);
      fetchMembers();
    } catch (err: any) {
      alert(err.message || 'Failed to check out.');
    }
  };

  const handleDelete = async (member: ApiVipMember) => {
    if (!window.confirm(`Remove ${vipName(member)} from the VIP directory?`)) return;
    try {
      await vipMemberApi.deleteVipMember(member.id);
      fetchMembers();
    } catch (err: any) {
      alert(err.message || 'Failed to remove VIP member.');
    }
  };

  return (
    <div className="p-6 space-y-6 bg-white min-h-screen">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{readOnly ? 'VIP Directory' : 'VIP Management'}</h1>
          <p className="text-sm text-gray-600">{readOnly ? 'View VIPs, presence, and visit history (read-only)' : 'The VIP directory — search, check in/out, and flag VIPs for attention'}</p>
        </div>
        {!readOnly && (
          <Button className="bg-gray-900 hover:bg-gray-700 text-white" onClick={openCreateModal}>
            <Plus className="w-4 h-4 mr-2" /> Register VIP
          </Button>
        )}
      </div>

      <div className="flex items-center gap-2 bg-green-50 text-green-700 rounded-lg px-4 py-2 w-fit">
        <User className="w-4 h-4" />
        <span className="text-sm font-semibold">{presentCount} on premises on this page</span>
      </div>

      {/* Filters and Search */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex space-x-2 bg-gray-100 p-1 rounded-lg">
          {(['all', 'present', 'away'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setPresenceFilter(f)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                presenceFilter === f ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200'
              }`}
            >
              {f === 'all' ? 'All' : f === 'present' ? 'Present' : 'Away'}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            data-tour="ac.vip_search"
            placeholder="Search name, title, contact..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="flex justify-center h-64 items-center"><Loader2 className="animate-spin w-8 h-8 text-gray-500" /></div>
      ) : error ? (
        <div className="p-4 bg-red-50 text-red-700 rounded-md border border-red-200 text-center">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">VIP</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Contact</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Presence</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredMembers.length > 0 ? (
                filteredMembers.map((member, mi) => (
                  <tr key={member.id} data-tour={mi === 0 ? 'ac.vip_card' : undefined} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <img
                          className="h-10 w-10 rounded-full object-cover border border-gray-200"
                          src={member.photo || `https://ui-avatars.com/api/?name=${vipName(member)}&background=random`}
                          alt=""
                        />
                        <div className="ml-4">
                          <div className="text-sm font-medium text-gray-900">{vipName(member)}</div>
                          {member.title && <div className="text-xs text-gray-500">{member.title}</div>}
                          {member.flagged && (
                            <div className="flex items-center gap-1 mt-1 text-xs text-amber-700 bg-amber-50 rounded px-1.5 py-0.5 w-fit">
                              <Flag className="w-3 h-3" /> {member.flag_reason || 'Flagged for attention'}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{member.contact || 'N/A'}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {member.present ? (
                        <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">PRESENT</span>
                      ) : (
                        <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-gray-100 text-gray-600">AWAY</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-1">
                      {!readOnly && (member.present ? (
                        <Button size="sm" variant="outline" className="border-gray-300 text-gray-700" onClick={() => handleCheckOut(member)}>
                          <LogOut className="w-4 h-4 mr-1" /> Check Out
                        </Button>
                      ) : (
                        <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white" onClick={() => handleCheckIn(member)}>
                          <LogIn className="w-4 h-4 mr-1" /> Check In
                        </Button>
                      ))}
                      <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-700" onClick={() => openHistoryModal(member)} title="Visit history">
                        <History className="w-4 h-4" />
                      </Button>
                      {!readOnly && (<>
                      <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-700" onClick={() => openEditModal(member)} title="Edit">
                        <Edit className="w-4 h-4" />
                      </Button>
                      {member.flagged ? (
                        <Button variant="ghost" size="sm" className="text-amber-500 hover:text-amber-700" onClick={() => handleUnflag(member)} title="Unflag">
                          <Flag className="w-4 h-4" />
                        </Button>
                      ) : (
                        <Button variant="ghost" size="sm" className="text-gray-400 hover:text-amber-600" onClick={() => openFlagModal(member)} title="Flag">
                          <Flag className="w-4 h-4" />
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" className="text-red-400 hover:text-red-700" onClick={() => handleDelete(member)} title="Remove">
                        <Trash2 className="w-4 h-4" />
                      </Button>
                      </>)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                    {debouncedSearch ? `No VIPs match "${debouncedSearch}"` : 'No VIPs found'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>

          {total > 0 && (
            <div className="flex items-center justify-between px-6 py-3 border-t border-gray-200">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Prev
              </Button>
              <span className="text-sm text-gray-500">Page {page} of {totalPages} · {total} VIP{total !== 1 ? 's' : ''}</span>
              <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                Next
              </Button>
            </div>
          )}
        </div>
      )}

      {/* --- MODALS --- */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={closeModal}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center px-6 py-4 border-b border-gray-100">
              <h3 className="text-xl font-bold text-gray-900">
                {modalType === 'create' ? 'Register New VIP' :
                 modalType === 'edit' ? 'Update VIP' :
                 modalType === 'flag' ? `Flag ${selectedMember ? vipName(selectedMember) : ''}` :
                 'Visit History'}
              </h3>
              <button onClick={closeModal} className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              {(modalType === 'create' || modalType === 'edit') && (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Input
              className="bg-white border-gray-300 text-gray-900" label="First Name" value={formData.first_name} onChange={(e) => setFormData({ ...formData, first_name: e.target.value })} required />
                    <Input
              className="bg-white border-gray-300 text-gray-900" label="Last Name" value={formData.last_name} onChange={(e) => setFormData({ ...formData, last_name: e.target.value })} required />
                  </div>
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Title" value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} placeholder="e.g. Pastor, Bishop" />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Contact" value={formData.contact} onChange={(e) => setFormData({ ...formData, contact: e.target.value })} placeholder="Phone or email" />

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Photo</label>
                    <div className="flex items-center space-x-4">
                      {formData.photo && (
                        <img src={formData.photo} alt="Preview" className="h-16 w-16 rounded-lg object-cover border border-gray-200" />
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasVehicle}
                      onChange={(e) => setHasVehicle(e.target.checked)}
                      className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                    />
                    <span className="text-sm font-bold text-gray-900">This VIP has a vehicle</span>
                  </label>

                  {hasVehicle && (
                    <>
                      <div>
                        <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3">Vehicle Information</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                          <Input
                            className="bg-white border-gray-300 text-gray-900" label="Plate Number"
                            value={vehicleForm.plate_number}
                            onChange={(e) => setVehicleForm({ ...vehicleForm, plate_number: e.target.value.toUpperCase() })}
                            required
                          />
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">Vehicle Type</label>
                            <select
                              value={vehicleForm.vehicle_type}
                              onChange={(e) => setVehicleForm({ ...vehicleForm, vehicle_type: e.target.value })}
                              className="w-full border border-gray-300 rounded-md p-2 text-sm"
                            >
                              {VEHICLE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <Input className="bg-white border-gray-300 text-gray-900" label="Make" value={vehicleForm.vehicle_make} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicle_make: e.target.value })} />
                          <Input className="bg-white border-gray-300 text-gray-900" label="Model" value={vehicleForm.vehicle_model} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicle_model: e.target.value })} />
                          <Input className="bg-white border-gray-300 text-gray-900" label="Color" value={vehicleForm.vehicle_color} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicle_color: e.target.value })} />
                        </div>
                      </div>

                      <div>
                        <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3">Driver Information (Optional)</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <Input className="bg-white border-gray-300 text-gray-900" label="Driver Name" value={vehicleForm.driver_name} onChange={(e) => setVehicleForm({ ...vehicleForm, driver_name: e.target.value })} />
                          <Input className="bg-white border-gray-300 text-gray-900" type="tel" inputMode="tel" label="Driver Phone" value={vehicleForm.driver_phone} onChange={(e) => setVehicleForm({ ...vehicleForm, driver_phone: e.target.value })} />
                        </div>
                      </div>

                      <div>
                        <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3">Access Level</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                          {VIP_LEVELS.map((level) => (
                            <button
                              key={level.value}
                              type="button"
                              onClick={() => setVehicleForm({ ...vehicleForm, vip_level: level.value })}
                              className={`py-2 px-3 text-sm font-semibold rounded-md border transition-colors ${
                                vehicleForm.vip_level === level.value ? 'bg-gray-900 border-gray-900 text-white' : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                              }`}
                            >
                              {level.label}
                            </button>
                          ))}
                        </div>
                        <Input className="bg-white border-gray-300 text-gray-900" label="Reserved Parking Slot" value={vehicleForm.parking_slot} onChange={(e) => setVehicleForm({ ...vehicleForm, parking_slot: e.target.value.toUpperCase() })} placeholder="e.g. VIP-A1" />
                      </div>

                      <Input className="bg-white border-gray-300 text-gray-900" label="Notes" value={vehicleForm.notes} onChange={(e) => setVehicleForm({ ...vehicleForm, notes: e.target.value })} />
                    </>
                  )}

                  <div className="flex justify-end pt-4 space-x-3">
                    <Button type="button" variant="outline" onClick={closeModal} className="border-gray-300 text-gray-700">Cancel</Button>
                    <Button type="submit" disabled={isSubmitting} className="bg-gray-900 text-white">
                      {isSubmitting ? <Loader2 className="animate-spin w-4 h-4 mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                      {modalType === 'create' ? 'Register' : 'Save Changes'}
                    </Button>
                  </div>
                </form>
              )}

              {modalType === 'flag' && selectedMember && (
                <form onSubmit={handleSubmitFlag} className="space-y-4">
                  <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 flex items-start space-x-3">
                    <AlertTriangle className="w-5 h-5 text-yellow-600 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-semibold text-yellow-800">Flagging {vipName(selectedMember)}</h4>
                      <p className="text-sm text-yellow-700 mt-1">This just adds a visible warning marker — it will not block check-in.</p>
                    </div>
                  </div>
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Reason (optional)" value={flagReason} onChange={(e) => setFlagReason(e.target.value)} placeholder="Reason for flagging" />
                  <div className="flex justify-end pt-4 space-x-3">
                    <Button type="button" variant="outline" onClick={closeModal} className="border-gray-300 text-gray-700">Cancel</Button>
                    <Button type="submit" disabled={isSubmitting} className="bg-yellow-600 text-white hover:bg-yellow-700">
                      {isSubmitting ? <Loader2 className="animate-spin w-4 h-4 mr-2" /> : <Flag className="w-4 h-4 mr-2" />}
                      Flag
                    </Button>
                  </div>
                </form>
              )}

              {modalType === 'history' && selectedMember && (
                <div>
                  <p className="text-sm text-gray-500 mb-4">{vipName(selectedMember)}</p>
                  {visitsLoading ? (
                    <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
                  ) : visits.length === 0 ? (
                    <p className="text-center text-gray-500 py-8">No visits recorded yet.</p>
                  ) : (
                    <div className="space-y-3 max-h-96 overflow-y-auto">
                      {visits.map((visit) => (
                        <div key={visit.id} className="flex items-start gap-3 border-b border-gray-100 pb-3">
                          <LogIn className="w-4 h-4 text-green-600 mt-0.5" />
                          <div className="flex-1 text-sm">
                            <div className="text-gray-900">
                              Checked in {formatDate(visit.check_in_time)}
                              {visit.checked_in_by?.firstname ? ` by ${visit.checked_in_by.firstname} ${visit.checked_in_by.lastname || ''}` : ''}
                            </div>
                            <div className="text-gray-500">
                              {visit.check_out_time
                                ? `Checked out ${formatDate(visit.check_out_time)}${visit.checked_out_by?.firstname ? ` by ${visit.checked_out_by.firstname} ${visit.checked_out_by.lastname || ''}` : ''}`
                                : 'Still on premises'}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VipPassManagement;
