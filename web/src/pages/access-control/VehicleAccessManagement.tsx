import React, { useState, useEffect, useMemo } from 'react';
import { 
  Car, Plus, Download, Search, Filter, Trash2, Eye, X, User, 
  CheckCircle, Clock, Ban, Loader2, Save, ArrowLeft, Shield, 
  FileText, Hash, Calendar, Phone, AlertCircle
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { 
  trafficControlApi, 
  adminApi 
} from '../../services/api';

// --- Types based on your JSON Response ---
interface ApiOtherUser {
  id: number;
  name: string;
  identity: string;
  tag: string;
  contact: string;
  plate_number: string;
  photo?: string;
}

interface ApiVehicleRegistration {
  id: number;
  plate_number: string;
  make: string;
  model: string;
  color: string;
  created_at: string;
  updated_at: string;
  owner_id: number | null;
  owner?: ApiOtherUser; // Nested owner object
}

// Helper for date formatting
const formatDate = (dateString: string) => {
  if (!dateString) return 'N/A';
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const VehicleAccessManagement: React.FC = () => {
  // Data State
  const [vehicles, setVehicles] = useState<ApiVehicleRegistration[]>([]);
  const [users, setUsers] = useState<ApiOtherUser[]>([]); // Initialize as empty array
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'detail' | 'assign'>('detail');
  const [selectedVehicle, setSelectedVehicle] = useState<ApiVehicleRegistration | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form State
  const [vehicleForm, setVehicleForm] = useState({
    plate_number: '',
    make: '',
    model: '',
    color: '',
    owner_id: ''
  });
  const [selectedOwnerId, setSelectedOwnerId] = useState('');

  // --- Fetch Data ---
  const fetchData = async () => {
    setLoading(true);
    try {
      const [vehiclesRes, usersRes] = await Promise.all([
        trafficControlApi.getAllVehicles(),
        // Ensure your service calls the endpoint: admin/other-user?tag=regular&limit=50
        adminApi.getAllSpecialUsers() 
      ]);

      // 1. Handle Vehicles
      if (vehiclesRes.success && Array.isArray(vehiclesRes.data)) {
        setVehicles(vehiclesRes.data);
      }

      // 2. Handle Users (CRITICAL FIX)
      if (usersRes.success) {
        const responseData = usersRes.data;
        
        // Check if data is directly an array OR nested inside a 'users' property (like your JSON)
        if (Array.isArray(responseData)) {
            setUsers(responseData);
        } else if (responseData && Array.isArray(responseData.users)) {
            // This matches the JSON structure: { total: 521, users: [...] }
            setUsers(responseData.users);
        } else {
            console.warn("Unexpected users API structure", responseData);
            setUsers([]);
        }
      }
    } catch (error) {
      console.error('Failed to load data:', error);
      // Fallback to avoid crashes
      setUsers([]); 
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // --- Handlers ---
  const handleOpenCreate = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setModalMode('create');
    setVehicleForm({ plate_number: '', make: '', model: '', color: '', owner_id: '' });
    setIsModalOpen(true);
  };

  const handleOpenDetail = (vehicle: ApiVehicleRegistration) => {
    setSelectedVehicle(vehicle);
    setModalMode('detail');
    setIsModalOpen(true);
  };

  const handleOpenAssign = () => {
    if (!selectedVehicle) return;
    // Pre-fill if owner exists
    setSelectedOwnerId(selectedVehicle.owner_id ? String(selectedVehicle.owner_id) : '');
    setModalMode('assign');
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setSelectedVehicle(null);
    setModalMode('detail');
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      // 1. Create Vehicle
      const res = await trafficControlApi.registerVehicle({
        plate_number: vehicleForm.plate_number,
        make: vehicleForm.make,
        model: vehicleForm.model,
        color: vehicleForm.color
      });
      
      if (res.success) {
        // 2. If owner selected, assign immediately
        if (vehicleForm.owner_id) {
            await trafficControlApi.attachOwnerToVehicle(res.data.id, {
                owner_id: Number(vehicleForm.owner_id)
            });
        }
        await fetchData();
        handleCloseModal();
      }
    } catch (error: any) {
      alert(`Registration failed: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle || !selectedOwnerId) return;

    setIsSubmitting(true);
    try {
      // API Call
      const res = await trafficControlApi.attachOwnerToVehicle(selectedVehicle.id, {
        owner_id: Number(selectedOwnerId)
      });
      
      if(res.success) {
          // Find the full user object from our list to update the UI immediately
          const newOwner = users.find(u => u.id === Number(selectedOwnerId));

          // Update the selected vehicle in local state
          const updatedVehicle: ApiVehicleRegistration = { 
              ...selectedVehicle, 
              owner_id: Number(selectedOwnerId),
              owner: newOwner
          };

          // Update Main List
          setVehicles(prev => prev.map(v => v.id === updatedVehicle.id ? updatedVehicle : v));
          
          // Update Modal View
          setSelectedVehicle(updatedVehicle);
          setModalMode('detail');
      }

    } catch (error: any) {
      alert(`Assignment failed: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredVehicles = useMemo(() => {
    return vehicles.filter(v => 
      v.plate_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (v.owner?.name || '').toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [vehicles, searchTerm]);

  // Stats
  const stats = [
    { title: 'Total Vehicles', value: vehicles.length.toString(), icon: Car },
    { title: 'Assigned', value: vehicles.filter(v => v.owner_id).length.toString(), icon: CheckCircle },
    { title: 'Unassigned', value: vehicles.filter(v => !v.owner_id).length.toString(), icon: Clock },
    { title: 'Recent (7 Days)', value: vehicles.filter(v => {
        const d = new Date(v.created_at);
        const now = new Date();
        return (now.getTime() - d.getTime()) / (1000 * 3600 * 24) <= 7;
      }).length.toString(), icon: Plus }
  ];

  return (
    <div className="p-6 space-y-6 bg-white min-h-screen">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Vehicle Access Management</h1>
          <p className="text-sm text-gray-600 mt-1">Manage registered vehicles and owner assignments</p>
        </div>
        <div className="flex items-center space-x-3">
          <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={handleOpenCreate}>
            <Plus className="w-4 h-4 mr-2" />
            Register Vehicle
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {stats.map((stat, index) => (
          <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm flex items-center justify-between">
            <div>
              <div className="text-2xl font-bold text-gray-900">{stat.value}</div>
              <div className="text-sm text-gray-600">{stat.title}</div>
            </div>
            <div className="p-3 bg-gray-50 rounded-lg">
              <stat.icon className="w-6 h-6 text-gray-600" />
            </div>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="flex items-center justify-between">
        <div className="relative w-full max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            placeholder="Search license plate, make, or owner..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Plate</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Vehicle Info</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Owner</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Action</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {loading ? (
              <tr><td colSpan={5} className="text-center py-8"><Loader2 className="w-8 h-8 animate-spin mx-auto text-gray-400" /></td></tr>
            ) : filteredVehicles.length === 0 ? (
              <tr><td colSpan={5} className="text-center py-8 text-gray-500">No vehicles found.</td></tr>
            ) : (
              filteredVehicles.map((vehicle) => (
                <tr 
                  key={vehicle.id} 
                  className="hover:bg-gray-50 cursor-pointer transition-colors"
                  onClick={() => handleOpenDetail(vehicle)}
                >
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <div className="h-8 w-8 bg-gray-100 rounded-lg flex items-center justify-center mr-3">
                        <Car className="w-4 h-4 text-gray-600" />
                      </div>
                      <span className="font-mono text-sm font-medium text-gray-900">{vehicle.plate_number}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-900">{vehicle.make} {vehicle.model}</div>
                    <div className="text-xs text-gray-500 capitalize">{vehicle.color}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {vehicle.owner ? (
                      <div className="flex items-center">
                        <div className="h-6 w-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold mr-2">
                          {vehicle.owner.name.charAt(0)}
                        </div>
                        <div>
                          <div className="text-sm font-medium text-gray-900">{vehicle.owner.name}</div>
                          <div className="text-xs text-gray-500">{vehicle.owner.tag}</div>
                        </div>
                      </div>
                    ) : (
                      <span className="text-sm text-gray-400 italic">Unassigned</span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {vehicle.owner_id ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                        Assigned
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                        Unassigned
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-600">
                      <Eye className="w-4 h-4" />
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* --- MODAL --- */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={handleCloseModal}>
          <div 
            className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
              <h3 className="text-lg font-bold text-gray-900">
                {modalMode === 'create' ? 'Register New Vehicle' : 
                 modalMode === 'assign' ? 'Assign Vehicle Owner' : 
                 'Vehicle Details'}
              </h3>
              <button onClick={handleCloseModal} className="p-2 hover:bg-gray-200 rounded-full text-gray-500 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto">
              {/* CREATE MODE */}
              {modalMode === 'create' && (
                <form onSubmit={handleCreateSubmit} className="space-y-4">
                   <div className="grid grid-cols-2 gap-4">
                      <div className="col-span-2">
                        <Input 
                          label="License Plate" 
                          value={vehicleForm.plate_number} 
                          onChange={e => setVehicleForm({...vehicleForm, plate_number: e.target.value})} 
                          required 
                          placeholder="e.g. ABC-123"
                        />
                      </div>
                      <Input label="Make" value={vehicleForm.make} onChange={e => setVehicleForm({...vehicleForm, make: e.target.value})} placeholder="e.g. Toyota" />
                      <Input label="Model" value={vehicleForm.model} onChange={e => setVehicleForm({...vehicleForm, model: e.target.value})} placeholder="e.g. Camry" />
                      <Input label="Color" value={vehicleForm.color} onChange={e => setVehicleForm({...vehicleForm, color: e.target.value})} placeholder="e.g. Silver" />
                   </div>
                   
                   <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Assign Owner (Optional)</label>
                      <select
                        value={vehicleForm.owner_id}
                        onChange={e => setVehicleForm({...vehicleForm, owner_id: e.target.value})}
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select an owner...</option>
                        {Array.isArray(users) && users.map(user => (
                          <option key={user.id} value={user.id}>{user.name} ({user.tag})</option>
                        ))}
                      </select>
                   </div>

                   <div className="flex justify-end pt-4">
                      <Button type="submit" disabled={isSubmitting} className="bg-gray-900 text-white w-full sm:w-auto">
                         {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                         Register Vehicle
                      </Button>
                   </div>
                </form>
              )}

              {/* DETAIL MODE */}
              {modalMode === 'detail' && selectedVehicle && (
                <div className="space-y-6">
                   {/* Vehicle Card */}
                   <div className="bg-gray-50 rounded-xl p-5 border border-gray-200">
                      <div className="flex justify-between items-start mb-4">
                         <div>
                            <h2 className="text-2xl font-bold text-gray-900 font-mono">{selectedVehicle.plate_number}</h2>
                            <p className="text-gray-500 text-sm mt-1">Registered on {formatDate(selectedVehicle.created_at)}</p>
                         </div>
                         <div className="h-10 w-10 bg-white rounded-full flex items-center justify-center border border-gray-200 shadow-sm">
                            <Car className="w-5 h-5 text-gray-700" />
                         </div>
                      </div>
                      
                      <div className="grid grid-cols-3 gap-4 text-sm">
                         <div>
                            <span className="block text-xs text-gray-500 uppercase font-semibold mb-1">Make</span>
                            <span className="font-medium text-gray-900">{selectedVehicle.make || 'N/A'}</span>
                         </div>
                         <div>
                            <span className="block text-xs text-gray-500 uppercase font-semibold mb-1">Model</span>
                            <span className="font-medium text-gray-900">{selectedVehicle.model || 'N/A'}</span>
                         </div>
                         <div>
                            <span className="block text-xs text-gray-500 uppercase font-semibold mb-1">Color</span>
                            <span className="font-medium text-gray-900 capitalize">{selectedVehicle.color || 'N/A'}</span>
                         </div>
                      </div>
                   </div>

                   {/* Owner Section */}
                   <div>
                      <h4 className="text-sm font-bold text-gray-900 uppercase mb-3 flex items-center">
                         <User className="w-4 h-4 mr-2" /> Current Owner
                      </h4>
                      {selectedVehicle.owner ? (
                         <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                            <div className="flex items-center">
                               <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold mr-3">
                                  {selectedVehicle.owner.name.charAt(0)}
                               </div>
                               <div>
                                  <div className="font-medium text-gray-900">{selectedVehicle.owner.name}</div>
                                  <div className="text-xs text-gray-500">{selectedVehicle.owner.tag} • {selectedVehicle.owner.identity}</div>
                               </div>
                            </div>
                            <Button size="sm" variant="outline" onClick={handleOpenAssign}>
                               Change
                            </Button>
                         </div>
                      ) : (
                         <div className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-gray-200 rounded-lg bg-gray-50 text-center">
                            <AlertCircle className="w-8 h-8 text-gray-400 mb-2" />
                            <p className="text-sm text-gray-600 mb-3">This vehicle has no assigned owner.</p>
                            <Button size="sm" className="bg-blue-600 text-white hover:bg-blue-700" onClick={handleOpenAssign}>
                               Assign Owner
                            </Button>
                         </div>
                      )}
                   </div>
                   
                   {/* Meta Info */}
                   <div className="grid grid-cols-2 gap-4 pt-4 border-t border-gray-100">
                      <div className="text-xs text-gray-500">
                         <span className="block font-semibold">Registration ID</span>
                         <span className="font-mono">{selectedVehicle.id}</span>
                      </div>
                      <div className="text-xs text-gray-500">
                         <span className="block font-semibold">Last Updated</span>
                         <span>{formatDate(selectedVehicle.updated_at)}</span>
                      </div>
                   </div>
                </div>
              )}

              {/* ASSIGN MODE */}
              {modalMode === 'assign' && selectedVehicle && (
                <form onSubmit={handleAssignSubmit} className="space-y-6">
                   <div className="flex items-center space-x-3 p-3 bg-blue-50 text-blue-700 rounded-lg text-sm">
                      <Car className="w-5 h-5" />
                      <span>Assigning owner for vehicle <strong>{selectedVehicle.plate_number}</strong></span>
                   </div>

                   <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Select User</label>
                      <div className="relative">
                         <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                         <select
                           value={selectedOwnerId}
                           onChange={e => setSelectedOwnerId(e.target.value)}
                           className="w-full pl-10 pr-4 py-2.5 bg-white border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none"
                           required
                         >
                           <option value="">Select a user...</option>
                           {/* CRITICAL FIX: Ensure users is an array before mapping */}
                           {Array.isArray(users) && users.map(user => (
                             <option key={user.id} value={user.id}>
                               {user.name} ({user.tag}) - {user.identity}
                             </option>
                           ))}
                         </select>
                      </div>
                      <p className="text-xs text-gray-500 mt-2">Only registered VIP or Regular users can be assigned.</p>
                   </div>

                   <div className="flex justify-end pt-4 space-x-3">
                      <Button type="button" variant="outline" onClick={() => setModalMode('detail')}>
                         Back
                      </Button>
                      <Button type="submit" disabled={isSubmitting || !selectedOwnerId} className="bg-blue-600 hover:bg-blue-700 text-white">
                         {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                         Confirm Assignment
                      </Button>
                   </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VehicleAccessManagement;