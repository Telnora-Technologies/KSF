import React, { useState, useEffect } from 'react';
import {
  Search, Plus, RotateCcw, User,
  X, Printer, AlertTriangle,
  Loader2, Save, Eye, Calendar, Phone, FileText,
  Hash, ChevronDown, ChevronUp
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { accessControlApi, ApiBadge } from '../../services/api';

const badgeHolderName = (badge: ApiBadge) => `${badge.first_name} ${badge.last_name}`.trim();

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

const BadgeManagement: React.FC = () => {
  const [badges, setBadges] = useState<ApiBadge[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<'create' | 'detail'>('create');
  const [selectedBadge, setSelectedBadge] = useState<ApiBadge | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAdditionalDetails, setShowAdditionalDetails] = useState(false);
  
  // Form State
  const initialBadgeFormData = {
    prefix: '',
    first_name: '',
    middle_name: '',
    last_name: '',
    aliases: '',
    suffix: '',
    gender: '',
    marital_status: '',
    contact_number: '',
    email: '',
    address: '',
    state_of_origin: '',
    lga: '',
    children: 'no',
    number_of_children: '',
    membership_status: '',
    year_joined: '',
    department_affiliation: '',
    hospitality_needs: '',
    personal_assistant_name: '',
    personal_assistant_number: '',
    personal_assistant_address: '',
    emergency_contact_name: '',
    emergency_contact_relationship: '',
    emergency_contact_number: '',
    parking_privileges: 'no',
    privileged_seating: 'no',
    motorcade: 'no',
    number_of_cars_in_motorcade: '',
    plate_number_priority_car: '',
    notes: '',
    photo: '',
    access_type: 'visitor',
    expires_at: ''
  };

  const [badgeFormData, setBadgeFormData] = useState({ ...initialBadgeFormData });

  const fetchBadges = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await accessControlApi.getAllBadges();
      if (res.success) setBadges(res.data);
      else throw new Error('Failed to fetch badges');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBadges();
  }, []);

  const handleCreateBadge = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await accessControlApi.createBadge({
        prefix: badgeFormData.prefix || undefined,
        first_name: badgeFormData.first_name,
        middle_name: badgeFormData.middle_name || undefined,
        last_name: badgeFormData.last_name,
        aliases: badgeFormData.aliases || undefined,
        suffix: badgeFormData.suffix || undefined,
        contact_number: badgeFormData.contact_number,
        email: badgeFormData.email || undefined,
        address: badgeFormData.address || undefined,
        state_of_origin: badgeFormData.state_of_origin || undefined,
        lga: badgeFormData.lga || undefined,
        gender: badgeFormData.gender || undefined,
        marital_status: badgeFormData.marital_status || undefined,
        has_children: badgeFormData.children === 'yes',
        number_of_children: badgeFormData.number_of_children ? Number(badgeFormData.number_of_children) : undefined,
        membership_status: badgeFormData.membership_status || undefined,
        year_joined: badgeFormData.year_joined ? Number(badgeFormData.year_joined) : undefined,
        department_unit_affiliation: badgeFormData.department_affiliation || undefined,
        hospitality_needs: badgeFormData.hospitality_needs || undefined,
        personal_assistant_name: badgeFormData.personal_assistant_name || undefined,
        personal_assistant_number: badgeFormData.personal_assistant_number || undefined,
        personal_assistant_address: badgeFormData.personal_assistant_address || undefined,
        emergency_contact_name: badgeFormData.emergency_contact_name || undefined,
        emergency_contact_relationship: badgeFormData.emergency_contact_relationship || undefined,
        emergency_contact_number: badgeFormData.emergency_contact_number || undefined,
        parking_privileges: badgeFormData.parking_privileges || undefined,
        privileged_seating_position: badgeFormData.privileged_seating === 'yes',
        motorcade: badgeFormData.motorcade === 'yes',
        number_of_cars_in_motorcade: badgeFormData.number_of_cars_in_motorcade ? Number(badgeFormData.number_of_cars_in_motorcade) : undefined,
        plate_number_of_priority_car: badgeFormData.plate_number_priority_car || undefined,
        access_type: badgeFormData.access_type,
        photo: badgeFormData.photo,
        expires_at: badgeFormData.expires_at ? new Date(badgeFormData.expires_at).toISOString() : undefined,
        notes: badgeFormData.notes || undefined,
      });
      if (res.success) {
        closeModal();
        setBadgeFormData({ ...initialBadgeFormData });
        setShowAdditionalDetails(false);
        fetchBadges();
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAction = async (action: string, badgeId: number) => {
    if (!window.confirm(`Are you sure you want to ${action.replace(/([A-Z])/g, ' $1').toLowerCase()}?`)) return;
    
    setIsSubmitting(true);
    try {
      let res;
      if (action === 'reportLost') res = await accessControlApi.reportLostBadge(badgeId);
      if (action === 'reprint') res = await accessControlApi.recordBadgeReprint(badgeId);
      if (action === 'markPrinted') res = await accessControlApi.markBadgePrinted(badgeId);
      
      if (res?.success) {
        fetchBadges();
        closeModal(); // Close detail modal to refresh state view if open
      } else {
        throw new Error('Action failed');
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => setBadgeFormData(prev => ({ ...prev, photo: reader.result as string }));
      reader.readAsDataURL(file);
    }
  };

  const openCreateModal = () => {
    setModalType('create');
    setBadgeFormData({ ...initialBadgeFormData });
    setIsModalOpen(true);
  };

  const openDetailModal = (badge: ApiBadge) => {
    setSelectedBadge(badge);
    setModalType('detail');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setSelectedBadge(null);
  };

  const filteredBadges = badges.filter(b =>
    badgeHolderName(b).toLowerCase().includes(searchTerm.toLowerCase()) ||
    (b.badge_number || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const renderStatusBadge = (status: string, isLost?: boolean) => {
    if (isLost) return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-red-100 text-red-800">LOST</span>;
    switch (status) {
      case 'active': return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">Active</span>;
      case 'expired': return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-gray-100 text-gray-800">Expired</span>;
      case 'suspended': return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100 text-yellow-800">Suspended</span>;
      case 'revoked': return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-red-100 text-red-800">Revoked</span>;
      case 'inactive': return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-gray-200 text-gray-600">Inactive</span>;
      default: return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-gray-100 text-gray-800">{status}</span>;
    }
  };

  return (
    <div className="p-6 space-y-6 bg-white min-h-screen">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Badge Management</h1>
          <p className="text-sm text-gray-600">For staff and visitors — for dignitaries and VIP guests, use VIP Pass Management</p>
        </div>
        <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={openCreateModal}>
          <Plus className="w-4 h-4 mr-2" /> Issue Badge
        </Button>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
        <input
          type="text"
          placeholder="Search badges by name or number..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full pl-10 pr-4 py-2 bg-white text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {/* Data Table */}
      {loading ? (
        <div className="flex justify-center h-64 items-center"><Loader2 className="animate-spin w-8 h-8 text-gray-500" /></div>
      ) : error ? (
        <div className="p-4 bg-red-50 text-red-700 rounded-md border border-red-200 text-center">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Badge Holder</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Badge Number</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Expires</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">View</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredBadges.length > 0 ? filteredBadges.map((badge) => (
                <tr 
                  key={badge.id} 
                  className="hover:bg-gray-50 cursor-pointer transition-colors"
                  onClick={() => openDetailModal(badge)}
                >
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <div className="h-9 w-9 rounded-full bg-gray-200 flex items-center justify-center overflow-hidden border border-gray-300">
                        {badge.photo ? (
                          <img src={badge.photo} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <User className="h-5 w-5 text-gray-500" />
                        )}
                      </div>
                      <div className="ml-4">
                        <div className="text-sm font-medium text-gray-900">{badgeHolderName(badge)}</div>
                        <div className="text-xs text-gray-500">{badge.contact_number}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 font-mono">{badge.badge_number}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 capitalize">{badge.access_type}</td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {renderStatusBadge(badge.status, badge.is_lost)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {new Date(badge.expires_at).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-600">
                      <Eye className="w-4 h-4" />
                    </Button>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={6} className="text-center py-12 text-gray-500">No badges found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* --- MODALS --- */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={closeModal}>
          <div 
            className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto transform transition-all"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex justify-between items-center px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">
                {modalType === 'create' ? 'Issue New Badge' : 'Badge Details'}
              </h3>
              <button onClick={closeModal} className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              {/* CREATE FORM */}
              {modalType === 'create' && (
                <form onSubmit={handleCreateBadge} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <Input label="First Name" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.first_name} onChange={e => setBadgeFormData({...badgeFormData, first_name: e.target.value})} required />
                    <Input label="Last Name" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.last_name} onChange={e => setBadgeFormData({...badgeFormData, last_name: e.target.value})} required />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <Input label="Contact Number" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.contact_number} onChange={e => setBadgeFormData({...badgeFormData, contact_number: e.target.value})} required />
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Access Type</label>
                      <select
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md text-gray-900 shadow-sm"
                        value={badgeFormData.access_type}
                        onChange={e => setBadgeFormData({...badgeFormData, access_type: e.target.value})}
                      >
                        <option value="visitor">Visitor</option>
                        <option value="contractor">Contractor</option>
                        <option value="vendor">Vendor</option>
                        <option value="temporary">Temporary</option>
                        <option value="emergency">Emergency</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAdditionalDetails(v => !v)}
                    className="w-full flex items-center justify-between text-sm font-medium text-gray-700 py-2 border-t border-b border-gray-100"
                  >
                    <span>Additional Details (optional)</span>
                    {showAdditionalDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>

                  {showAdditionalDetails && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-4 gap-4">
                        <Input label="Prefix" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.prefix} onChange={e => setBadgeFormData({...badgeFormData, prefix: e.target.value})} />
                        <Input label="Middle Name" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.middle_name} onChange={e => setBadgeFormData({...badgeFormData, middle_name: e.target.value})} />
                        <Input label="Aliases" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.aliases} onChange={e => setBadgeFormData({...badgeFormData, aliases: e.target.value})} />
                        <Input label="Suffix" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.suffix} onChange={e => setBadgeFormData({...badgeFormData, suffix: e.target.value})} />
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Gender</label>
                          <select className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md text-gray-900" value={badgeFormData.gender} onChange={e => setBadgeFormData({...badgeFormData, gender: e.target.value})}>
                            <option value="">Select</option>
                            <option value="male">Male</option>
                            <option value="female">Female</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Marital Status</label>
                          <select className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md text-gray-900" value={badgeFormData.marital_status} onChange={e => setBadgeFormData({...badgeFormData, marital_status: e.target.value})}>
                            <option value="">Select</option>
                            <option value="single">Single</option>
                            <option value="engaged">Engaged</option>
                            <option value="married">Married</option>
                            <option value="divorced">Divorced</option>
                            <option value="widowed">Widowed</option>
                          </select>
                        </div>
                      </div>

                      <Input label="Email" type="email" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.email} onChange={e => setBadgeFormData({...badgeFormData, email: e.target.value})} />
                      <Input label="Address" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.address} onChange={e => setBadgeFormData({...badgeFormData, address: e.target.value})} />
                      <div className="grid grid-cols-3 gap-4">
                        <Input label="State of Origin" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.state_of_origin} onChange={e => setBadgeFormData({...badgeFormData, state_of_origin: e.target.value})} />
                        <Input label="LGA" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.lga} onChange={e => setBadgeFormData({...badgeFormData, lga: e.target.value})} />
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Children</label>
                          <select className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md text-gray-900" value={badgeFormData.children} onChange={e => setBadgeFormData({...badgeFormData, children: e.target.value})}>
                            <option value="no">No</option>
                            <option value="yes">Yes</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <Input label="Number of Children" className='bg-white text-gray-900 border-gray-300' type="number" value={badgeFormData.number_of_children} onChange={e => setBadgeFormData({...badgeFormData, number_of_children: e.target.value})} />
                        <Input label="Membership Status" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.membership_status} onChange={e => setBadgeFormData({...badgeFormData, membership_status: e.target.value})} />
                      </div>

                      <div className="grid grid-cols-3 gap-4">
                        <Input label="Year Joined" className='bg-white text-gray-900 border-gray-300' type="number" value={badgeFormData.year_joined} onChange={e => setBadgeFormData({...badgeFormData, year_joined: e.target.value})} />
                        <Input label="Department / Unit" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.department_affiliation} onChange={e => setBadgeFormData({...badgeFormData, department_affiliation: e.target.value})} />
                        <Input label="Hospitality Needs" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.hospitality_needs} onChange={e => setBadgeFormData({...badgeFormData, hospitality_needs: e.target.value})} placeholder="Water, Tea, Light Snack" />
                      </div>

                      <div className="grid grid-cols-3 gap-4">
                        <Input label="Personal Assistant Name" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.personal_assistant_name} onChange={e => setBadgeFormData({...badgeFormData, personal_assistant_name: e.target.value})} />
                        <Input label="Personal Assistant Number" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.personal_assistant_number} onChange={e => setBadgeFormData({...badgeFormData, personal_assistant_number: e.target.value})} />
                        <Input label="Personal Assistant Address" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.personal_assistant_address} onChange={e => setBadgeFormData({...badgeFormData, personal_assistant_address: e.target.value})} />
                      </div>

                      <div className="grid grid-cols-3 gap-4">
                        <Input label="Emergency Contact Name" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.emergency_contact_name} onChange={e => setBadgeFormData({...badgeFormData, emergency_contact_name: e.target.value})} />
                        <Input label="Relationship" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.emergency_contact_relationship} onChange={e => setBadgeFormData({...badgeFormData, emergency_contact_relationship: e.target.value})} />
                        <Input label="Emergency Contact Number" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.emergency_contact_number} onChange={e => setBadgeFormData({...badgeFormData, emergency_contact_number: e.target.value})} />
                      </div>

                      <div className="grid grid-cols-3 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Parking Privileges</label>
                          <select className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md text-gray-900" value={badgeFormData.parking_privileges} onChange={e => setBadgeFormData({...badgeFormData, parking_privileges: e.target.value})}>
                            <option value="no">No</option>
                            <option value="yes">Yes</option>
                            <option value="conditional">Conditional</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Privileged Seating</label>
                          <select className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md text-gray-900" value={badgeFormData.privileged_seating} onChange={e => setBadgeFormData({...badgeFormData, privileged_seating: e.target.value})}>
                            <option value="no">No</option>
                            <option value="yes">Yes</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Motorcade</label>
                          <select className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md text-gray-900" value={badgeFormData.motorcade} onChange={e => setBadgeFormData({...badgeFormData, motorcade: e.target.value})}>
                            <option value="no">No</option>
                            <option value="yes">Yes</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <Input label="Number of Cars in Motorcade" className='bg-white text-gray-900 border-gray-300' type="number" value={badgeFormData.number_of_cars_in_motorcade} onChange={e => setBadgeFormData({...badgeFormData, number_of_cars_in_motorcade: e.target.value})} />
                        <Input label="Plate Number of Priority Car" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.plate_number_priority_car} onChange={e => setBadgeFormData({...badgeFormData, plate_number_priority_car: e.target.value})} />
                      </div>
                    </div>
                  )}

                  <div className="mt-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Photo Upload</label>
                    <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-md">
                      <div className="space-y-1 text-center">
                        {badgeFormData.photo ? (
                          <img src={badgeFormData.photo} alt="Preview" className="mx-auto h-24 w-24 object-cover rounded-md" />
                        ) : (
                          <User className="mx-auto h-12 w-12 text-gray-400" />
                        )}
                        <div className="flex text-sm text-gray-600">
                          <label htmlFor="file-upload" className="relative cursor-pointer bg-white rounded-md font-medium text-blue-600 hover:text-blue-500 focus-within:outline-none">
                            <span>Upload a file</span>
                            <input id="file-upload" name="file-upload" type="file" accept="image/*" className="sr-only" onChange={handleFileChange} />
                          </label>
                          <p className="pl-1">or drag and drop</p>
                        </div>
                        <p className="text-xs text-gray-500">PNG, JPG up to 5MB</p>
                      </div>
                    </div>
                  </div>

                  <Input label="Additional Notes" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.notes} onChange={e => setBadgeFormData({...badgeFormData, notes: e.target.value})} />

                  <Input label="Expiration Date" type="date" className='bg-white text-gray-900 border-gray-300' value={badgeFormData.expires_at} onChange={e => setBadgeFormData({...badgeFormData, expires_at: e.target.value})} required />

                  <div className="flex justify-end pt-4">
                    <Button type="submit" disabled={isSubmitting} className="bg-gray-900 text-white w-full sm:w-auto">
                      {isSubmitting ? <Loader2 className="animate-spin w-4 h-4 mr-2" /> : <Save className="w-4 h-4 mr-2" />} Issue Badge
                    </Button>
                  </div>
                </form>
              )}

              {/* DETAIL VIEW */}
              {modalType === 'detail' && selectedBadge && (
                <div className="space-y-6">
                  {/* Badge Preview Card */}
                  <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 flex flex-col sm:flex-row gap-5 items-center sm:items-start">
                    <div className="flex-shrink-0">
                      <img
                        src={selectedBadge.photo || `https://ui-avatars.com/api/?name=${badgeHolderName(selectedBadge)}`}
                        alt="Badge Photo"
                        className="w-32 h-32 rounded-lg object-cover shadow-sm bg-white text-gray-500 border border-gray-300"
                      />
                    </div>
                    <div className="flex-1 text-center sm:text-left space-y-1 w-full">
                      <div className="flex justify-center sm:justify-between items-start">
                        <div>
                          <h2 className="text-xl font-bold text-gray-900">{badgeHolderName(selectedBadge)}</h2>
                          <p className="text-sm text-gray-500 uppercase tracking-wide font-semibold">{selectedBadge.access_type}</p>
                        </div>
                        <div className="hidden sm:block">
                          {renderStatusBadge(selectedBadge.status, selectedBadge.is_lost)}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 mt-4 text-sm">
                        <div className="flex items-center justify-center sm:justify-start text-gray-700">
                          <Hash className="w-4 h-4 mr-2 text-gray-400" />
                          <span className="font-mono">{selectedBadge.badge_number}</span>
                        </div>
                        <div className="flex items-center justify-center sm:justify-start text-gray-700">
                          <Phone className="w-4 h-4 mr-2 text-gray-400" />
                          {selectedBadge.contact_number}
                        </div>
                        <div className="flex items-center justify-center sm:justify-start text-gray-700">
                          <Calendar className="w-4 h-4 mr-2 text-gray-400" />
                          Exp: {formatDate(selectedBadge.expires_at)}
                        </div>
                      </div>
                      
                      <div className="sm:hidden mt-2 flex justify-center">
                         {renderStatusBadge(selectedBadge.status, selectedBadge.is_lost)}
                      </div>
                    </div>
                  </div>

                  {/* Additional Info */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-3 bg-white border rounded-lg">
                      <div className="text-xs text-gray-500 mb-1 flex items-center"><User className="w-3 h-3 mr-1" /> Issued By</div>
                      <div className="text-gray-700 font-medium text-sm">{selectedBadge.issued_by?.user_name || 'System'}</div>
                    </div>
                    <div className="p-3 bg-white border rounded-lg">
                      <div className="text-xs text-gray-500 mb-1 flex items-center"><Printer className="w-3 h-3 mr-1" /> Print Status</div>
                      <div className="text-gray-700 font-medium text-sm capitalize">{selectedBadge.print_status?.replace('_', ' ') || 'Not Printed'}</div>
                    </div>
                    {selectedBadge.notes && (
                      <div className="col-span-2 p-3 bg-white border rounded-lg">
                        <div className="text-xs text-gray-500 mb-1 flex items-center"><FileText className="w-3 h-3 mr-1" /> Notes</div>
                        <div className="text-sm italic text-gray-700">{selectedBadge.notes}</div>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="pt-4 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Print Actions */}
                    {selectedBadge.print_status === 'not_printed' ? (
                      <Button 
                        variant="outline" 
                        onClick={() => handleAction('markPrinted', selectedBadge.id)}
                        disabled={isSubmitting}
                        className="justify-center border-blue-200 text-blue-700"
                      >
                        <Printer className="w-4 h-4 mr-2" /> Mark as Printed
                      </Button>
                    ) : (
                      <Button 
                        variant="outline" 
                        onClick={() => handleAction('reprint', selectedBadge.id)}
                        disabled={isSubmitting}
                        className="justify-center border-purple-200 text-purple-700"
                      >
                        <RotateCcw className="w-4 h-4 mr-2" /> Record Reprint
                      </Button>
                    )}

                    {/* Danger Zone */}
                    {!selectedBadge.is_lost && (
                      <Button 
                        variant="outline" 
                        onClick={() => handleAction('reportLost', selectedBadge.id)}
                        disabled={isSubmitting}
                        className="justify-center border-red-200 text-red-700"
                      >
                        <AlertTriangle className="w-4 h-4 mr-2" /> Report Lost
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BadgeManagement;