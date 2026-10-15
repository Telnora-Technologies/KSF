import React, { useState, useEffect } from 'react';
import {
  Plus,
  Search,
  X,
  Save,
  Loader2,
  CarFront,
  ArrowDownCircle,
  ArrowUpCircle,
  Ban,
  CheckCircle,
  Trash2,
  Edit,
  AlertTriangle,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import VehicleRegistryPanel from './VehicleRegistryPanel';
import { vipVehicleApi, broadcastApi, ApiVipVehicle, ApiCreateVipVehiclePayload } from '../../services/api';

const VEHICLE_TYPES = ['Sedan', 'SUV', 'Van', 'Bus', 'Motorcycle', 'Truck', 'Other'];
const VIP_LEVELS: Array<{ value: 'standard' | 'priority' | 'vvip'; label: string }> = [
  { value: 'standard', label: 'Standard' },
  { value: 'priority', label: 'Priority' },
  { value: 'vvip', label: 'VVIP' },
];

const initialFormData: ApiCreateVipVehiclePayload = {
  plate_number: '',
  vehicle_type: 'Sedan',
  vehicle_make: '',
  vehicle_model: '',
  vehicle_color: '',
  owner_name: '',
  owner_phone: '',
  owner_email: '',
  owner_title: '',
  owner_affiliation: '',
  driver_name: '',
  driver_phone: '',
  vip_level: 'standard',
  parking_slot: '',
  notes: '',
};

// Matches the phone's VehicleAccessScreen: a vehicle entry log for VIP
// vehicles with Mark Entry/Exit, Block/Unblock, and registration. This is
// the access_control/vip-vehicles subsystem — not the generic
// traffic_control vehicle registry (that one has its own page under
// Traffic Unit) — and shares the same backend routes and vipVehicleApi
// wrapper functions as the Traffic Unit's VIP Vehicles page, so the UI
// pattern here intentionally mirrors that one.
const VehicleAccessManagement: React.FC = () => {
  const [vehicles, setVehicles] = useState<ApiVipVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<'all' | 'on_premises' | 'active' | 'blacklisted'>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<'create' | 'edit' | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<ApiVipVehicle | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState<ApiCreateVipVehiclePayload>({ ...initialFormData });
  const [alertingSecurity, setAlertingSecurity] = useState(false);

  const fetchVehicles = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await vipVehicleApi.getVipVehicles();
      if (res.success) setVehicles(res.data);
      else throw new Error('Failed to fetch VIP vehicles.');
    } catch (err: any) {
      setError(err.message || 'Failed to load VIP vehicles.');
      setVehicles([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVehicles();
  }, []);

  const filteredVehicles = vehicles.filter(v => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      v.plate_number.toLowerCase().includes(q) ||
      v.owner_name.toLowerCase().includes(q) ||
      (v.vehicle_make || '').toLowerCase().includes(q) ||
      (v.vehicle_model || '').toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (filter === 'on_premises') return v.is_on_premises;
    if (filter === 'active') return v.status === 'active';
    if (filter === 'blacklisted') return v.status === 'blacklisted';
    return true;
  });

  const stats = {
    total: vehicles.length,
    onPremises: vehicles.filter(v => v.is_on_premises).length,
    blocked: vehicles.filter(v => v.status === 'blacklisted').length,
  };

  const openCreateModal = () => {
    setFormData({ ...initialFormData });
    setModalType('create');
    setIsModalOpen(true);
  };

  const openEditModal = (vehicle: ApiVipVehicle) => {
    setSelectedVehicle(vehicle);
    setFormData({
      plate_number: vehicle.plate_number,
      vehicle_type: vehicle.vehicle_type || 'Sedan',
      vehicle_make: vehicle.vehicle_make || '',
      vehicle_model: vehicle.vehicle_model || '',
      vehicle_color: vehicle.vehicle_color || '',
      owner_name: vehicle.owner_name,
      owner_phone: vehicle.owner_phone || '',
      owner_email: vehicle.owner_email || '',
      owner_title: vehicle.owner_title || '',
      owner_affiliation: vehicle.owner_affiliation || '',
      driver_name: vehicle.driver_name || '',
      driver_phone: vehicle.driver_phone || '',
      vip_level: vehicle.vip_level || 'standard',
      parking_slot: vehicle.parking_slot || '',
      notes: vehicle.notes || '',
    });
    setModalType('edit');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setModalType(null);
    setSelectedVehicle(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = modalType === 'edit' && selectedVehicle
        ? await vipVehicleApi.updateVipVehicle(selectedVehicle.id, formData)
        : await vipVehicleApi.createVipVehicle(formData);
      if (res.success) {
        closeModal();
        fetchVehicles();
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMarkEntry = async (vehicle: ApiVipVehicle) => {
    if (vehicle.status === 'blacklisted') return alert('This vehicle is blacklisted and cannot enter.');
    if (vehicle.is_on_premises) return alert('This vehicle is already on premises.');
    try {
      await vipVehicleApi.markVipVehicleEntry(vehicle.id);
      fetchVehicles();
    } catch (err: any) {
      alert(err.message || 'Failed to mark entry.');
    }
  };

  const handleMarkExit = async (vehicle: ApiVipVehicle) => {
    if (!vehicle.is_on_premises) return alert('This vehicle is not currently on premises.');
    try {
      await vipVehicleApi.markVipVehicleExit(vehicle.id);
      fetchVehicles();
    } catch (err: any) {
      alert(err.message || 'Failed to mark exit.');
    }
  };

  const handleToggleBlock = async (vehicle: ApiVipVehicle) => {
    const isBlocked = vehicle.status === 'blacklisted';
    if (!window.confirm(isBlocked ? `Unblock ${vehicle.plate_number}?` : `Block ${vehicle.plate_number}?`)) return;
    try {
      if (isBlocked) await vipVehicleApi.unblockVipVehicle(vehicle.id);
      else await vipVehicleApi.blockVipVehicle(vehicle.id, 'Blocked by access control');
      fetchVehicles();
    } catch (err: any) {
      alert(err.message || 'Operation failed.');
    }
  };

  const handleDelete = async (vehicle: ApiVipVehicle) => {
    if (!window.confirm(`Delete ${vehicle.plate_number}? This action cannot be undone.`)) return;
    try {
      await vipVehicleApi.deleteVipVehicle(vehicle.id);
      fetchVehicles();
    } catch (err: any) {
      alert(err.message || 'Failed to delete vehicle.');
    }
  };

  // Matches the phone app's "URGENT QRF REQUEST" button on this same screen -
  // an instant broadcast to Quick Response for assistance at the vehicle
  // entry point, not tied to any specific vehicle.
  const handleAlertSecurity = async () => {
    setAlertingSecurity(true);
    try {
      await broadcastApi.createBroadcast({
        title: 'Security Alert: Entry Point',
        type: 'text',
        message: 'Assistance needed at VIP entry point.',
        targets: [{ role_name: 'quick_response' }],
      });
      alert('Security alerted.');
    } catch (err: any) {
      alert(err.message || 'Failed to alert.');
    } finally {
      setAlertingSecurity(false);
    }
  };

  const getStatusBadge = (vehicle: ApiVipVehicle) => {
    if (vehicle.status === 'blacklisted') return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-red-100 text-red-800">BLOCKED</span>;
    if (vehicle.is_on_premises) return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">ON SITE</span>;
    return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100 text-yellow-800">OFF SITE</span>;
  };

  const getVipLevelBadge = (level: string) => {
    const classes = level === 'vvip' ? 'bg-purple-100 text-purple-800' : level === 'priority' ? 'bg-orange-100 text-orange-800' : 'bg-blue-100 text-blue-800';
    return <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${classes}`}>{level}</span>;
  };

  return (
    <div className="p-6 space-y-6 bg-white min-h-screen">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Vehicle Registry</h1>
          <p className="text-sm text-gray-600">VIP & Entry Log</p>
        </div>
        <Button className="bg-gray-900 hover:bg-gray-700 text-white" onClick={openCreateModal}>
          <Plus className="w-4 h-4 mr-2" /> Add VIP Vehicle
        </Button>
      </div>

      <VehicleRegistryPanel vehicles={vehicles} loading={loading} onChanged={fetchVehicles} />

      <h2 className="text-lg font-bold text-gray-900 pt-4 border-t border-gray-200">All VIP Vehicles</h2>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
          <p className="text-sm text-gray-500 font-medium">Total</p>
          <h3 className="text-2xl font-bold text-gray-900 mt-1">{stats.total}</h3>
        </div>
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
          <p className="text-sm text-gray-500 font-medium">On Site</p>
          <h3 className="text-2xl font-bold text-gray-900 mt-1">{stats.onPremises}</h3>
        </div>
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
          <p className="text-sm text-gray-500 font-medium">Blocked</p>
          <h3 className="text-2xl font-bold text-gray-900 mt-1">{stats.blocked}</h3>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex space-x-2 bg-gray-100 p-1 rounded-lg">
          {(['all', 'on_premises', 'active', 'blacklisted'] as const).map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                filter === f ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200'
              }`}
            >
              {f === 'all' ? 'All' : f === 'on_premises' ? 'On Site' : f === 'active' ? 'Active' : 'Blocked'}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            placeholder="Search plate, owner, make..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center h-64 items-center"><Loader2 className="animate-spin w-8 h-8 text-gray-500" /></div>
      ) : error ? (
        <div className="p-4 bg-red-50 text-red-700 rounded-md border border-red-200 text-center">{error}</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredVehicles.length > 0 ? filteredVehicles.map(vehicle => (
            <div key={vehicle.id} className="p-4 bg-white rounded-lg border border-gray-200 shadow-sm">
              <div className="flex justify-between items-start mb-2">
                <div className="flex items-center space-x-2">
                  <span className="font-mono font-bold text-gray-900 text-lg tracking-wide">{vehicle.plate_number}</span>
                  {getVipLevelBadge(vehicle.vip_level)}
                </div>
                {getStatusBadge(vehicle)}
              </div>
              <div className="mb-3">
                <div className="text-sm font-semibold text-gray-900">{vehicle.owner_name}</div>
                {vehicle.owner_title && <div className="text-xs text-blue-600">{vehicle.owner_title}</div>}
                <div className="text-xs text-gray-500 mt-1">
                  {[vehicle.vehicle_color, vehicle.vehicle_make, vehicle.vehicle_model].filter(Boolean).join(' ')}
                </div>
                {vehicle.parking_slot && <div className="text-xs text-green-600 font-medium mt-1">Reserved: {vehicle.parking_slot}</div>}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-gray-100">
                <Button size="sm" disabled={vehicle.is_on_premises} className="bg-green-600 hover:bg-green-700 text-white disabled:opacity-40" onClick={() => handleMarkEntry(vehicle)}>
                  <ArrowDownCircle className="w-4 h-4 mr-1" /> Entry
                </Button>
                <Button size="sm" disabled={!vehicle.is_on_premises} className="bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40" onClick={() => handleMarkExit(vehicle)}>
                  <ArrowUpCircle className="w-4 h-4 mr-1" /> Exit
                </Button>
                <Button size="sm" variant="outline" className={vehicle.status === 'blacklisted' ? 'border-green-300 text-green-700' : 'border-red-300 text-red-700'} onClick={() => handleToggleBlock(vehicle)}>
                  {vehicle.status === 'blacklisted' ? <CheckCircle className="w-4 h-4 mr-1" /> : <Ban className="w-4 h-4 mr-1" />}
                  {vehicle.status === 'blacklisted' ? 'Unblock' : 'Block'}
                </Button>
                <Button size="sm" variant="outline" className="border-gray-300 text-gray-700" onClick={() => openEditModal(vehicle)}>
                  <Edit className="w-4 h-4 mr-1" /> Edit
                </Button>
              </div>
              <button
                onClick={() => handleDelete(vehicle)}
                className="w-full mt-2 flex items-center justify-center text-xs text-red-500 hover:text-red-700 py-1"
              >
                <Trash2 className="w-3 h-3 mr-1" /> Delete Vehicle
              </button>
            </div>
          )) : (
            <div className="col-span-full text-center py-12 text-gray-500">
              <CarFront className="w-12 h-12 mx-auto text-gray-300 mb-3" />
              No VIP vehicles found.
            </div>
          )}
        </div>
      )}

      <button
        onClick={handleAlertSecurity}
        data-tour="ac.qrf_request"
        disabled={alertingSecurity}
        className="w-full flex items-center justify-center gap-3 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-extrabold tracking-wide py-4 rounded-xl shadow-lg"
      >
        {alertingSecurity ? <Loader2 className="w-5 h-5 animate-spin" /> : <AlertTriangle className="w-5 h-5" />}
        URGENT QRF REQUEST
      </button>

      {/* --- MODAL --- */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={closeModal}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center px-6 py-4 border-b border-gray-100">
              <h3 className="text-xl font-bold text-gray-900">
                {modalType === 'create' ? 'Add VIP Vehicle' : 'Edit VIP Vehicle'}
              </h3>
              <button onClick={closeModal} className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-6">
              <div>
                <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3">Vehicle Information</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Plate Number" value={formData.plate_number} onChange={e => setFormData({ ...formData, plate_number: e.target.value })} required />
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Vehicle Type</label>
                    <select
                      value={formData.vehicle_type}
                      onChange={e => setFormData({ ...formData, vehicle_type: e.target.value })}
                      className="w-full border border-gray-300 rounded-md p-2 text-sm"
                    >
                      {VEHICLE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Make" value={formData.vehicle_make} onChange={e => setFormData({ ...formData, vehicle_make: e.target.value })} />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Model" value={formData.vehicle_model} onChange={e => setFormData({ ...formData, vehicle_model: e.target.value })} />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Color" value={formData.vehicle_color} onChange={e => setFormData({ ...formData, vehicle_color: e.target.value })} />
                </div>
              </div>

              <div>
                <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3">Owner Information</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Owner Name" value={formData.owner_name} onChange={e => setFormData({ ...formData, owner_name: e.target.value })} required />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Title" value={formData.owner_title} onChange={e => setFormData({ ...formData, owner_title: e.target.value })} placeholder="e.g. Pastor, Bishop" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <Input
              className="bg-white border-gray-300 text-gray-900" type="tel" inputMode="tel" label="Phone" value={formData.owner_phone} onChange={e => setFormData({ ...formData, owner_phone: e.target.value })} />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Email" type="email" value={formData.owner_email} onChange={e => setFormData({ ...formData, owner_email: e.target.value })} />
                </div>
                <Input
              className="bg-white border-gray-300 text-gray-900" label="Affiliation" value={formData.owner_affiliation} onChange={e => setFormData({ ...formData, owner_affiliation: e.target.value })} placeholder="Department or Ministry" />
              </div>

              <div>
                <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3">Driver (Optional)</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Driver Name" value={formData.driver_name} onChange={e => setFormData({ ...formData, driver_name: e.target.value })} />
                  <Input
              className="bg-white border-gray-300 text-gray-900" type="tel" inputMode="tel" label="Driver Phone" value={formData.driver_phone} onChange={e => setFormData({ ...formData, driver_phone: e.target.value })} />
                </div>
              </div>

              <div>
                <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3">Access Level</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                  {VIP_LEVELS.map(level => (
                    <button
                      key={level.value}
                      type="button"
                      onClick={() => setFormData({ ...formData, vip_level: level.value })}
                      className={`py-2 px-3 text-sm font-semibold rounded-md border transition-colors ${
                        formData.vip_level === level.value ? 'bg-gray-900 border-gray-900 text-white' : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {level.label}
                    </button>
                  ))}
                </div>
                <Input
              className="bg-white border-gray-300 text-gray-900" label="Reserved Parking Slot" value={formData.parking_slot} onChange={e => setFormData({ ...formData, parking_slot: e.target.value })} placeholder="e.g. VIP-A1" />
              </div>

              <Input
              className="bg-white border-gray-300 text-gray-900" label="Notes" value={formData.notes} onChange={e => setFormData({ ...formData, notes: e.target.value })} />

              <div className="flex justify-end pt-2 space-x-3">
                <Button type="button" variant="outline" onClick={closeModal} className="border-gray-300 text-gray-700">Cancel</Button>
                <Button type="submit" disabled={isSubmitting} className="bg-gray-900 text-white">
                  {isSubmitting ? <Loader2 className="animate-spin w-4 h-4 mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                  {modalType === 'create' ? 'Register Vehicle' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default VehicleAccessManagement;
