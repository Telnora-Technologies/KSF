import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  MapPin,
  ToggleLeft,
  ToggleRight,
  X,
  Save,
  Loader2,
  ParkingCircle,
  BarChart3,
  Car,
  Clock,
  Search,
  CheckCircle,
  LogOut,
  LayoutGrid,
  Activity,
  User,
  FileText,
  Calendar,
  Edit
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { 
  trafficControlApi, 
  parkingApi,
  ApiParkingZone,
  ApiParkingRecord,
  ApiParkingSummary,
  ApiOtherUser
} from '../../services/api';
import { useAuth } from '../../hooks/useAuth';

// Helper for date formatting
const formatTime = (dateString: string) => {
  try {
    return new Date(dateString).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch (e) {
    return dateString;
  }
};

const formatDateFull = (dateString: string) => {
  try {
    return new Date(dateString).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch (e) {
    return dateString;
  }
};

const ParkingManagement: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'live' | 'config'>('live');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // --- Live Data ---
  const [parkingRecords, setParkingRecords] = useState<ApiParkingRecord[]>([]);
  const [parkingStats, setParkingStats] = useState<ApiParkingSummary | null>(null);
  const [filterZone, setFilterZone] = useState<'ALL' | 'TRAFFIC' | 'ACCESS'>('ALL');

  // --- Config Data ---
  const [parkingZones, setParkingZones] = useState<ApiParkingZone[]>([]);
  
  // --- Plate Check State ---
  const [plateSearch, setPlateSearch] = useState('');
  const [plateCheckResult, setPlateCheckResult] = useState<ApiOtherUser | null>(null);
  const [isCheckingPlate, setIsCheckingPlate] = useState(false);
  const [plateCheckError, setPlateCheckError] = useState<string | null>(null);

  // --- Modal State ---
  const [isModalOpen, setIsModalOpen] = useState(false);
  // Modal types: 'checkIn', 'updateStatus', 'createZone', 'updateCapacity', 'recordDetail'
  const [modalType, setModalType] = useState<string | null>(null);
  
  // --- Forms & Selections ---
  const [selectedZoneConfig, setSelectedZoneConfig] = useState<ApiParkingZone | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<ApiParkingRecord | null>(null);
  
  // Zone Config Form
  const [newZoneData, setNewZoneData] = useState({ name: '', address: '', capacity: 0, longitude: 0, latitude: 0 });
  
  // Check In Form
  const [checkInForm, setCheckInForm] = useState({
    main_zone: 'TRAFFIC',
    sub_zone: '',
    plate_number: '',
    category: '', // for ACCESS
    notes: ''
  });

  // Status Update Form
  const [statusForm, setStatusForm] = useState({
    status: '',
    notes: ''
  });

  // --- Initial Fetch ---
  const fetchAllData = async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'live') {
        const [statsRes, currentRes] = await Promise.all([
          parkingApi.getSummary(),
          parkingApi.getCurrentParking(filterZone !== 'ALL' ? filterZone as any : undefined)
        ]);
        
        if (statsRes.success) setParkingStats(statsRes.data);
        if (currentRes.success) setParkingRecords(currentRes.data.data || []);
      } else {
        const zonesRes = await trafficControlApi.getAllParkingZones();
        if (zonesRes.success) setParkingZones(zonesRes.data || []);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, [activeTab, filterZone]);

  // --- Handlers: Live Operations ---

  const handleRowClick = async (id: number) => {
    // Don't trigger if clicking buttons (handled by stopPropagation on buttons)
    try {
      // Optimistically find the record first for immediate feedback
      const record = parkingRecords.find(r => r.id === id);
      if (record) setSelectedRecord(record);
      
      setModalType('recordDetail');
      setIsModalOpen(true);

      // Fetch fresh details
      const res = await parkingApi.getRecordById(id);
      if (res.success) {
        setSelectedRecord(res.data);
      }
    } catch (error) {
      console.error("Failed to fetch record details", error);
    }
  };

  const handlePlateCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plateSearch) return;
    
    setIsCheckingPlate(true);
    setPlateCheckError(null);
    setPlateCheckResult(null);
    try {
      const res = await trafficControlApi.checkPlate(plateSearch);
      if (res.success) {
        setPlateCheckResult(res.data);
        if (modalType === 'checkIn') {
            setCheckInForm(prev => ({ ...prev, plate_number: res.data.plate_number }));
        }
      } else {
        throw new Error((res as any).message || "Plate not found.");
      }
    } catch (err: any) {
      setPlateCheckError(err.message);
    } finally {
      setIsCheckingPlate(false);
    }
  };

  const handleCheckInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    
    const handlerName = user ? `${user.firstName} ${user.lastName}` : 'System Admin';

    try {
      let res;
      if (checkInForm.main_zone === 'TRAFFIC') {
        res = await parkingApi.createTrafficRecord({
          sub_zone: checkInForm.sub_zone,
          plate_number: checkInForm.plate_number,
          handled_by: handlerName,
          notes: checkInForm.notes
        });
      } else {
        res = await parkingApi.createAccessRecord({
          sub_zone: checkInForm.sub_zone,
          plate_number: checkInForm.plate_number,
          category: checkInForm.category,
          handled_by: handlerName,
          notes: checkInForm.notes
        });
      }

      if (res.success) {
        closeModal();
        fetchAllData();
      }
    } catch (err: any) {
      alert(`Check-in failed: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord) return;
    setIsSubmitting(true);
    try {
      await parkingApi.updateStatus(selectedRecord.id, {
        status: statusForm.status,
        notes: statusForm.notes
      });
      closeModal();
      fetchAllData();
    } catch (err: any) {
      alert(`Update failed: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Handlers: Zone Configuration ---

  const handleCreateZone = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await trafficControlApi.createParkingZone({
        ...newZoneData,
        location: { longitude: newZoneData.longitude, latitude: newZoneData.latitude }
      });
      closeModal();
      fetchAllData();
    } catch (err: any) {
      alert(`Failed: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateCapacity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedZoneConfig) return;
    setIsSubmitting(true);
    try {
      await trafficControlApi.updateZoneCapacity(selectedZoneConfig.id, { 
        capacity: newZoneData.capacity 
      });
      closeModal();
      fetchAllData();
    } catch (err: any) {
      alert(`Failed: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleZoneStatus = async (zone: ApiParkingZone) => {
    try {
      await trafficControlApi.setZoneOpenStatus(zone.id, { open: !zone.is_open });
      fetchAllData();
    } catch (err: any) {
      alert(err.message);
    }
  };

  // --- Modal Management ---

  const openCheckInModal = () => {
    setCheckInForm({ main_zone: 'TRAFFIC', sub_zone: '', plate_number: '', category: '', notes: '' });
    setModalType('checkIn');
    setIsModalOpen(true);
  };

  const openStatusModal = (record: ApiParkingRecord, newStatus: string) => {
    // If opening from detail view, close detail view first but keep record selection
    setSelectedRecord(record);
    setStatusForm({ 
      status: newStatus || record.status, 
      notes: record.notes || '' 
    });
    setModalType('updateStatus');
    setIsModalOpen(true);
  };

  const openCreateZoneModal = () => {
    setNewZoneData({ name: '', address: '', capacity: 0, longitude: 0, latitude: 0 });
    setModalType('createZone');
    setIsModalOpen(true);
  };

  const openUpdateCapacityModal = (zone: ApiParkingZone) => {
    setSelectedZoneConfig(zone);
    setNewZoneData(prev => ({ ...prev, capacity: zone.capacity || 0 }));
    setModalType('updateCapacity');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setModalType(null);
    setSelectedRecord(null);
    setSelectedZoneConfig(null);
  };

  // --- Render Helpers ---

  const renderLiveTab = () => (
    <>
      {/* Plate Checker */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm mb-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Quick Plate Check</h3>
        <form onSubmit={handlePlateCheck} className="flex items-center space-x-4">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
            <input
              type="text"
              placeholder="Enter license plate..."
              value={plateSearch}
              onChange={(e) => setPlateSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isCheckingPlate}>
            {isCheckingPlate ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Check'}
          </Button>
        </form>
        {plateCheckError && <p className="text-sm text-red-600 mt-3">{plateCheckError}</p>}
        {plateCheckResult && (
          <div className="mt-4 p-4 bg-green-50 border border-green-200 rounded-lg flex items-center space-x-3">
            <CheckCircle className="w-5 h-5 text-green-600" />
            <div>
              <p className="text-sm font-medium text-green-800">Vehicle Registered to: {plateCheckResult.name}</p>
              <p className="text-xs text-green-700">Tag: {plateCheckResult.tag} | Identity: {plateCheckResult.identity}</p>
            </div>
          </div>
        )}
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6">
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
           <div className="flex justify-between items-start">
             <div>
               <p className="text-sm text-gray-500 font-medium">Currently Parked</p>
               <h3 className="text-2xl font-bold text-gray-900 mt-1">{parkingStats?.currently_parked || 0}</h3>
             </div>
             <div className="p-2 bg-blue-50 rounded-lg">
               <Car className="w-5 h-5 text-blue-600" />
             </div>
           </div>
        </div>
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
           <div className="flex justify-between items-start">
             <div>
               <p className="text-sm text-gray-500 font-medium">Traffic Zones</p>
               <h3 className="text-2xl font-bold text-gray-900">{parkingStats?.traffic_zone_count || 0}</h3>
             </div>
             <div className="p-2 bg-green-50 rounded-lg">
               <ParkingCircle className="w-5 h-5 text-green-600" />
             </div>
           </div>
        </div>
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
           <div className="flex justify-between items-start">
             <div>
               <p className="text-sm text-gray-500 font-medium">Access Zones</p>
               <h3 className="text-2xl font-bold text-gray-900">{parkingStats?.access_zone_count || 0}</h3>
             </div>
             <div className="p-2 bg-purple-50 rounded-lg">
               <CheckCircle className="w-5 h-5 text-purple-600" />
             </div>
           </div>
        </div>
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
           <div className="flex justify-between items-start">
             <div>
               <p className="text-sm text-gray-500 font-medium">Total Activity</p>
               <h3 className="text-2xl font-bold text-gray-900">{parkingStats?.total_records || 0}</h3>
             </div>
             <div className="p-2 bg-gray-50 rounded-lg">
               <BarChart3 className="w-5 h-5 text-gray-600" />
             </div>
           </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex justify-between items-center mb-6">
        <div className="flex space-x-2">
          <Button 
            variant={filterZone === 'ALL' ? 'primary' : 'outline'} 
            size="sm" 
            onClick={() => setFilterZone('ALL')}
          >
            All
          </Button>
          <Button 
            variant={filterZone === 'TRAFFIC' ? 'primary' : 'outline'} 
            size="sm" 
            onClick={() => setFilterZone('TRAFFIC')}
          >
            Traffic Zones
          </Button>
          <Button 
            variant={filterZone === 'ACCESS' ? 'primary' : 'outline'} 
            size="sm" 
            onClick={() => setFilterZone('ACCESS')}
          >
            Access Zones
          </Button>
        </div>
        
        <div className="flex items-center space-x-3">
          <Button className="bg-gray-900 text-white hover:bg-gray-800" onClick={openCheckInModal}>
            <Plus className="w-4 h-4 mr-2" /> Check In Vehicle
          </Button>
        </div>
      </div>

      {/* Live Table */}
      <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Plate</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Zone</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Time In</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Handler</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {parkingRecords.length > 0 ? parkingRecords.map(record => (
              <tr 
                key={record.id} 
                className="hover:bg-gray-50 transition-colors cursor-pointer"
                onClick={() => handleRowClick(record.id)}
              >
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="flex items-center">
                    <div className="h-8 w-8 rounded bg-gray-100 flex items-center justify-center mr-3 font-mono font-bold text-gray-700 text-xs">
                      {record.plate_number?.slice(0,2) || '—'}
                    </div>
                    <div>
                      <div className="text-sm font-medium text-gray-900 font-mono">{record.plate_number}</div>
                      {record.category && <span className="text-xs text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">{record.category}</span>}
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm text-gray-900">{record.main_zone}</div>
                  <div className="text-xs text-gray-500">Sub-zone: {record.sub_zone}</div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="flex items-center text-sm text-gray-700">
                    <Clock className="w-4 h-4 mr-2 text-gray-400" />
                    {formatTime(record.time_in)}
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium
                    ${record.status === 'ARRIVED' ? 'bg-yellow-100 text-yellow-800' : 
                      record.status === 'PARKED' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
                    {record.status}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {record.handled_by}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium" onClick={(e) => e.stopPropagation()}>
                  {record.status === 'ARRIVED' && (
                    <Button size="sm" variant="ghost" className="text-green-600 hover:bg-green-50" onClick={() => openStatusModal(record, 'PARKED')}>
                      <CheckCircle className="w-4 h-4 mr-1" /> Park
                    </Button>
                  )}
                  {record.status === 'PARKED' && (
                    <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-600" onClick={() => openStatusModal(record, 'EXIT')}>
                      <LogOut className="w-4 h-4 mr-1" /> Exit
                    </Button>
                  )}
                </td>
              </tr>
            )) : (
              <tr>
                <td colSpan={6} className="px-6 py-8 text-center text-gray-500">
                  No active vehicles found in {filterZone === 'ALL' ? 'any' : filterZone.toLowerCase()} zone.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </div>
    </>
  );

  const renderConfigTab = () => (
    <>
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-lg font-bold text-gray-900">Zone Configuration</h2>
        <Button className="bg-gray-900 text-white" onClick={openCreateZoneModal}>
          <Plus className="w-4 h-4 mr-2" /> New Zone
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {parkingZones.map(zone => (
          <div key={zone.id} className="p-4 bg-white rounded-lg border border-gray-200 shadow-sm">
            <div className="flex justify-between items-center mb-2">
              <h4 className="font-semibold text-gray-900">{zone.name}</h4>
              <span className={`text-xs px-2 py-0.5 rounded-full ${zone.is_open ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                {zone.is_open ? 'Open' : 'Closed'}
              </span>
            </div>
            <p className="text-sm text-gray-600 mb-1 flex items-center"><MapPin className="w-3 h-3 mr-1"/> {zone.address}</p>
            
            {/* Capacity Bar */}
            <div className="mt-3 mb-1 flex justify-between text-xs text-gray-500">
              <span>Occupied: {zone.occupied || 0}</span>
              <span>Max: {zone.capacity || 0}</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2 mb-4">
              <div 
                className="bg-blue-600 h-2 rounded-full transition-all" 
                style={{ width: `${Math.min(((zone.occupied || 0) / (zone.capacity || 1)) * 100, 100)}%` }} 
              />
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-gray-200">
              <Button size="sm" variant="outline" className="text-xs" onClick={() => openUpdateCapacityModal(zone)}>
                Set Capacity
              </Button>
              <button onClick={() => handleToggleZoneStatus(zone)} title={zone.is_open ? 'Click to Close' : 'Click to Open'}>
                {zone.is_open ? <ToggleRight className="w-6 h-6 text-green-600" /> : <ToggleLeft className="w-6 h-6 text-gray-400" />}
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );

  return (
    <div className="p-6 space-y-6 bg-white min-h-screen">
      {/* Top Header with Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Parking Management</h1>
          <p className="text-sm text-gray-600">Control zones and monitor live parking activity</p>
        </div>
        <div className="flex bg-gray-100 p-1 rounded-lg self-start">
          <button 
            onClick={() => setActiveTab('live')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === 'live' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
          >
            <div className="flex items-center"><Activity className="w-4 h-4 mr-2" /> Live Monitor</div>
          </button>
          <button 
            onClick={() => setActiveTab('config')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === 'config' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
          >
            <div className="flex items-center"><LayoutGrid className="w-4 h-4 mr-2" /> Zones Config</div>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center h-64 items-center"><Loader2 className="animate-spin w-8 h-8 text-gray-500" /></div>
      ) : error ? (
        <div className="p-4 bg-red-50 text-red-700 rounded-md">{error}</div>
      ) : (
        activeTab === 'live' ? renderLiveTab() : renderConfigTab()
      )}

      {/* --- MODALS --- */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={closeModal}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-900">
                {modalType === 'checkIn' && 'Check In Vehicle'}
                {modalType === 'updateStatus' && `Update Status`}
                {modalType === 'createZone' && 'Create Parking Zone'}
                {modalType === 'updateCapacity' && 'Update Zone Capacity'}
                {modalType === 'recordDetail' && 'Record Details'}
              </h3>
              <button onClick={closeModal} className="p-1 hover:bg-gray-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>

            {/* Check In Form */}
            {modalType === 'checkIn' && (
              <form onSubmit={handleCheckInSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Zone Type</label>
                  <div className="grid grid-cols-2 gap-3">
                    <button 
                      type="button" 
                      onClick={() => setCheckInForm(prev => ({ ...prev, main_zone: 'TRAFFIC' }))}
                      className={`py-2 px-3 text-sm font-medium rounded-md border ${checkInForm.main_zone === 'TRAFFIC' ? 'bg-blue-50 border-blue-500 text-blue-700' : 'border-gray-300 text-gray-700'}`}
                    >
                      Traffic Zone
                    </button>
                    <button 
                      type="button" 
                      onClick={() => setCheckInForm(prev => ({ ...prev, main_zone: 'ACCESS' }))}
                      className={`py-2 px-3 text-sm font-medium rounded-md border ${checkInForm.main_zone === 'ACCESS' ? 'bg-purple-50 border-purple-500 text-purple-700' : 'border-gray-300 text-gray-700'}`}
                    >
                      Access Zone
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Sub Zone" value={checkInForm.sub_zone} onChange={e => setCheckInForm(prev => ({...prev, sub_zone: e.target.value}))} placeholder={checkInForm.main_zone === 'TRAFFIC' ? "e.g. A, B, C" : "e.g. VIP"} required />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Plate Number" value={checkInForm.plate_number} onChange={e => setCheckInForm(prev => ({...prev, plate_number: e.target.value}))} placeholder="ABC-123" required />
                </div>

                {checkInForm.main_zone === 'ACCESS' && (
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Category" value={checkInForm.category} onChange={e => setCheckInForm(prev => ({...prev, category: e.target.value}))} placeholder="e.g. VIP, STAFF" required />
                )}

                <Input
              className="bg-white border-gray-300 text-gray-900" label="Notes" value={checkInForm.notes} onChange={e => setCheckInForm(prev => ({...prev, notes: e.target.value}))} />

                <div className="flex justify-end pt-4">
                  <Button type="submit" disabled={isSubmitting} className="w-full bg-gray-900 text-white">
                    {isSubmitting ? <Loader2 className="animate-spin w-4 h-4 mr-2" /> : <Save className="w-4 h-4 mr-2" />} Check In
                  </Button>
                </div>
              </form>
            )}

            {/* Status Update Form */}
            {modalType === 'updateStatus' && (
              <form onSubmit={handleStatusUpdate} className="space-y-4">
                <div className="p-3 bg-gray-50 rounded-lg text-sm text-gray-700 mb-2">
                  <p>Current Status: <strong>{selectedRecord?.status}</strong></p>
                  <p>New Status: <strong>{statusForm.status}</strong></p>
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">New Status</label>
                  <select 
                    value={statusForm.status} 
                    onChange={e => setStatusForm(prev => ({...prev, status: e.target.value}))}
                    className="w-full border rounded p-2"
                  >
                    <option value="ARRIVED">ARRIVED</option>
                    <option value="PARKED">PARKED</option>
                    <option value="EXIT">EXIT</option>
                  </select>
                </div>

                <Input
              className="bg-white border-gray-300 text-gray-900" label="Notes / Updates" value={statusForm.notes} onChange={e => setStatusForm(prev => ({...prev, notes: e.target.value}))} placeholder="e.g. Vehicle secured in slot A-12" />
                
                <div className="flex justify-end pt-4">
                  <Button type="submit" disabled={isSubmitting} className="w-full bg-blue-600 text-white">
                    Update Record
                  </Button>
                </div>
              </form>
            )}

            {/* Record Detail View */}
            {modalType === 'recordDetail' && selectedRecord && (
              <div className="space-y-6">
                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-100">
                  <div>
                    <h2 className="text-2xl font-bold text-gray-900 font-mono">{selectedRecord.plate_number}</h2>
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium mt-2
                      ${selectedRecord.status === 'ARRIVED' ? 'bg-yellow-100 text-yellow-800' : 
                        selectedRecord.status === 'PARKED' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
                      {selectedRecord.status}
                    </span>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-medium text-gray-500">Record ID</div>
                    <div className="text-lg font-bold text-gray-900">#{selectedRecord.id}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="space-y-1">
                    <span className="text-gray-500 text-xs uppercase font-semibold">Zone</span>
                    <div className="font-medium">{selectedRecord.main_zone}</div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-gray-500 text-xs uppercase font-semibold">Sub Zone</span>
                    <div className="font-medium">{selectedRecord.sub_zone}</div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-gray-500 text-xs uppercase font-semibold">Category</span>
                    <div className="font-medium">{selectedRecord.category || '-'}</div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-gray-500 text-xs uppercase font-semibold">Time In</span>
                    <div className="font-medium">{formatDateFull(selectedRecord.time_in)}</div>
                  </div>
                  <div className="space-y-1 col-span-2">
                    <span className="text-gray-500 text-xs uppercase font-semibold">Handled By</span>
                    <div className="font-medium flex items-center">
                      <User className="w-3 h-3 mr-1 text-gray-400" />
                      {selectedRecord.handled_by}
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-yellow-50 rounded border border-yellow-100">
                  <span className="text-xs font-bold text-yellow-800 block mb-1">NOTES</span>
                  <p className="text-sm text-yellow-900 italic">
                    {selectedRecord.notes || "No notes available."}
                  </p>
                </div>

                <div className="flex justify-end pt-2 border-t border-gray-100">
                  <Button onClick={() => openStatusModal(selectedRecord, selectedRecord.status)} className="bg-blue-600 text-white">
                    <Edit className="w-4 h-4 mr-2" /> Update Status / Notes
                  </Button>
                </div>
              </div>
            )}

            {/* Create Zone Form */}
            {modalType === 'createZone' && (
              <form onSubmit={handleCreateZone} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Zone Name" value={newZoneData.name} onChange={e => setNewZoneData(prev => ({...prev, name: e.target.value}))} required />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Address" value={newZoneData.address} onChange={e => setNewZoneData(prev => ({...prev, address: e.target.value}))} required />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Capacity" type="number" inputMode="numeric" value={newZoneData.capacity} onChange={e => setNewZoneData(prev => ({...prev, capacity: Number(e.target.value)}))} required />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Latitude" type="number" inputMode="decimal" value={newZoneData.latitude} onChange={e => setNewZoneData(prev => ({...prev, latitude: Number(e.target.value)}))} />
                  <Input
              className="bg-white border-gray-300 text-gray-900" label="Longitude" type="number" inputMode="decimal" value={newZoneData.longitude} onChange={e => setNewZoneData(prev => ({...prev, longitude: Number(e.target.value)}))} />
                </div>
                <Button type="submit" disabled={isSubmitting} className="w-full bg-gray-900 text-white">Create Zone</Button>
              </form>
            )}

            {/* Update Capacity Form */}
            {modalType === 'updateCapacity' && (
              <form onSubmit={handleUpdateCapacity} className="space-y-4">
                <Input
              className="bg-white border-gray-300 text-gray-900" label="New Capacity" type="number" inputMode="numeric" value={newZoneData.capacity} onChange={e => setNewZoneData(prev => ({...prev, capacity: Number(e.target.value)}))} required />
                <Button type="submit" disabled={isSubmitting} className="w-full bg-gray-900 text-white">Update</Button>
              </form>
            )}

          </div>
        </div>
      )}
    </div>
  );
};

export default ParkingManagement;