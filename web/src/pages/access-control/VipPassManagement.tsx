import React, { useState, useEffect } from 'react';
import { 
  Users, Plus, Search, Filter, Shield, 
  CheckCircle, Ban, Clock, Printer, AlertTriangle, 
  RotateCcw, X, Loader2, Save, FileText,
  Edit, Trash2, Eye, User, Calendar, Phone, Mail, MapPin, Hash
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { accessControlApi, ApiVipPass } from '../../services/api';

// Helper to format dates nicely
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

const vipHolderName = (pass: ApiVipPass) => `${pass.first_name} ${pass.last_name}`.trim();

const VipPassManagement: React.FC = () => {
  // Added 'inactive' to the state type
  const [activeTab, setActiveTab] = useState<'all' | 'active' | 'inactive' | 'expired'>('all');
  const [vipPasses, setVipPasses] = useState<ApiVipPass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  // Added 'edit' and 'detail' to modal types
  const [modalType, setModalType] = useState<'create' | 'edit' | 'detail' | 'reportLost' | 'suspend' | null>(null);
  const [selectedPass, setSelectedPass] = useState<ApiVipPass | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Forms
  const initialPassFormData = {
    first_name: '', last_name: '', contact_number: '', email: '', photo: '',
    expires_at: '', notes: '', allowed_areas: ''
  };
  const [passFormData, setPassFormData] = useState({ ...initialPassFormData });
  const [suspendReason, setSuspendReason] = useState('');
  const [lostDescription, setLostDescription] = useState('');

  const fetchPasses = async () => {
    setLoading(true);
    setError(null);
    try {
      let res;
      // Fixed logic to ensure correct API calls for each tab
      switch (activeTab) {
        case 'expired':
          res = await accessControlApi.getExpiredVipPasses();
          break;
        case 'active':
          res = await accessControlApi.getActiveVipPasses();
          break;
        case 'inactive':
          // Using getAllVipPasses with query param for inactive
          res = await accessControlApi.getAllVipPasses('inactive');
          break;
        case 'all':
        default:
          res = await accessControlApi.getAllVipPasses();
          break;
      }
      
      if (res.success) {
        setVipPasses(res.data);
      } else {
        throw new Error('Failed to fetch passes');
      }
    } catch (err: any) {
      console.error("Error fetching passes:", err);
      setError(err.message || "Failed to load VIP passes.");
      setVipPasses([]); // Clear data on error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPasses();
  }, [activeTab]);

  // --- Actions ---

  const handleCreateOrUpdatePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const payload = {
        ...passFormData,
        email: passFormData.email || undefined,
        notes: passFormData.notes || undefined,
        expires_at: new Date(passFormData.expires_at).toISOString()
      };

      let res;
      if (modalType === 'edit' && selectedPass) {
        res = await accessControlApi.updateVipPass(selectedPass.id, payload);
      } else {
        res = await accessControlApi.createVipPass(payload);
      }

      if (res.success) {
        closeModal();
        fetchPasses();
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickAction = async (action: string, pass: ApiVipPass) => {
    // If called from the detail modal, we might want to close/refresh it differently
    // For now, standard confirmation
    if (!window.confirm(`Are you sure you want to ${action.replace(/([A-Z])/g, ' $1').toLowerCase()}?`)) return;

    try {
      let res;
      switch (action) {
        case 'revoke': res = await accessControlApi.revokeVipPass(pass.id); break;
        case 'activate': res = await accessControlApi.activateVipPass(pass.id); break;
        case 'markPrinted': res = await accessControlApi.markVipPassPrinted(pass.id); break;
        case 'reprint': res = await accessControlApi.recordVipPassReprint(pass.id); break;
      }
      
      if (res?.success) {
        fetchPasses();
        // If we are in detail view, update the selected pass to reflect changes immediately in UI if needed
        // Or just close the modal
        if (modalType === 'detail') {
           // Optionally fetch single pass to update detail view, but closing is safer for sync
           closeModal(); 
        }
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    }
  };

  const handleSuspendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPass) return;
    setIsSubmitting(true);
    try {
      await accessControlApi.suspendVipPass(selectedPass.id, suspendReason);
      closeModal();
      fetchPasses();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReportLostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPass) return;
    setIsSubmitting(true);
    try {
      await accessControlApi.reportLostVipPass(selectedPass.id);
      await accessControlApi.createLostPassRequest({
        pass_number: selectedPass.pass_number,
        pass_type: 'VIP',
        description: lostDescription
      });
      closeModal();
      fetchPasses();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Modal Management ---

  const openCreateModal = () => {
    setPassFormData({ ...initialPassFormData });
    setModalType('create');
    setIsModalOpen(true);
  };

  const openDetailModal = (pass: ApiVipPass) => {
    setSelectedPass(pass);
    setModalType('detail');
    setIsModalOpen(true);
  };

  const openEditModal = (pass: ApiVipPass) => {
    setSelectedPass(pass);
    setPassFormData({
      first_name: pass.first_name,
      last_name: pass.last_name,
      contact_number: pass.contact_number,
      email: pass.email || '',
      photo: pass.photo,
      // Format date for datetime-local input (YYYY-MM-DDTHH:mm)
      expires_at: pass.expires_at ? new Date(pass.expires_at).toISOString().slice(0, 16) : '',
      notes: pass.notes || '',
      allowed_areas: pass.allowed_areas || ''
    });
    setModalType('edit');
    setIsModalOpen(true); // Re-opens if switching from detail
  };

  const openActionModal = (type: 'suspend' | 'reportLost', pass: ApiVipPass) => {
    setSelectedPass(pass);
    setModalType(type);
    setSuspendReason('');
    setLostDescription('');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setModalType(null);
    setSelectedPass(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => setPassFormData(prev => ({ ...prev, photo: reader.result as string }));
      reader.readAsDataURL(file);
    }
  };

  const filteredPasses = vipPasses.filter(p =>
    vipHolderName(p).toLowerCase().includes(searchTerm.toLowerCase()) ||
    (p.pass_number || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  // --- Render Helpers ---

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
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">VIP Pass Management</h1>
          <p className="text-sm text-gray-600">For dignitaries and elite guests — for staff/visitor badges, use Badge Management</p>
        </div>
        <Button className="bg-gray-900 hover:bg-gray-700 text-white" onClick={openCreateModal}>
          <Plus className="w-4 h-4 mr-2" /> Issue VIP Pass
        </Button>
      </div>

      {/* Filters and Search */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex space-x-2 bg-gray-100 p-1 rounded-lg">
          {['all', 'active', 'inactive', 'expired'].map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab as any)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                activeTab === tab 
                  ? 'bg-white text-gray-900 shadow-sm' 
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200'
              }`}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            placeholder="Search passes..."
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
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Holder</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Pass Info</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Validity</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredPasses.length > 0 ? (
                filteredPasses.map((pass) => (
                  <tr 
                    key={pass.id} 
                    className="hover:bg-gray-50 cursor-pointer transition-colors"
                    onClick={() => openDetailModal(pass)}
                  >
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <img
                          className="h-10 w-10 rounded-full object-cover border border-gray-200"
                          src={pass.photo || `https://ui-avatars.com/api/?name=${vipHolderName(pass)}&background=random`}
                          alt=""
                        />
                        <div className="ml-4">
                          <div className="text-sm font-medium text-gray-900">{vipHolderName(pass)}</div>
                          <div className="text-xs text-gray-500">{pass.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900 font-medium">{pass.pass_number}</div>
                      <div className="text-xs text-gray-500">{pass.access_level}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {renderStatusBadge(pass.status, pass.is_lost)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">Exp: {formatDate(pass.expires_at)}</div>
                      <div className="text-xs text-gray-500">
                        {new Date(pass.expires_at) < new Date() ? <span className="text-red-500">Expired</span> : <span className="text-green-600">Valid</span>}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-400 hover:bg-gray-900" onClick={(e) => { e.stopPropagation(); openDetailModal(pass); }}>
                        <Eye className="w-4 h-4" />
                      </Button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                    No VIP passes found matching your criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* --- MODALS --- */}

      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={closeModal}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            
            {/* Modal Header */}
            <div className="flex justify-between items-center px-6 py-4 border-b border-gray-100">
              <h3 className="text-xl font-bold text-gray-900">
                {modalType === 'create' ? 'Issue New VIP Pass' : 
                 modalType === 'edit' ? 'Update VIP Pass' : 
                 modalType === 'detail' ? 'VIP Pass Details' :
                 modalType === 'suspend' ? 'Suspend Pass' : 'Report Lost Pass'}
              </h3>
              <button onClick={closeModal} className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              
              {/* CREATE / EDIT FORM */}
              {(modalType === 'create' || modalType === 'edit') && (
                <form onSubmit={handleCreateOrUpdatePass} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Input label="First Name" value={passFormData.first_name} onChange={e => setPassFormData({...passFormData, first_name: e.target.value})} required />
                    <Input label="Last Name" value={passFormData.last_name} onChange={e => setPassFormData({...passFormData, last_name: e.target.value})} required />
                    <Input label="Phone Number" value={passFormData.contact_number} onChange={e => setPassFormData({...passFormData, contact_number: e.target.value})} required />
                    <Input label="Email Address" type="email" value={passFormData.email} onChange={e => setPassFormData({...passFormData, email: e.target.value})} />
                    <Input label="Expiry Date" type="datetime-local" value={passFormData.expires_at} onChange={e => setPassFormData({...passFormData, expires_at: e.target.value})} required />
                  </div>
                  <Input label="Allowed Areas (comma separated)" value={passFormData.allowed_areas} onChange={e => setPassFormData({...passFormData, allowed_areas: e.target.value})} required placeholder="e.g. Lounge, Conference Room" />
                  <Input label="Notes" value={passFormData.notes} onChange={e => setPassFormData({...passFormData, notes: e.target.value})} />
                  
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Photo Upload</label>
                    <div className="flex items-center space-x-4">
                      {passFormData.photo && (
                        <img src={passFormData.photo} alt="Preview" className="h-16 w-16 rounded-lg object-cover border border-gray-200" />
                      )}
                      <input 
                        type="file" 
                        accept="image/*" 
                        onChange={handleFileChange} 
                        className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100" 
                        required={modalType === 'create'}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-4 space-x-3">
                    <Button type="button" variant="outline" onClick={closeModal} className="border-gray-300 text-gray-700">Cancel</Button>
                    <Button type="submit" disabled={isSubmitting} className="bg-gray-900 text-white">
                      {isSubmitting ? <Loader2 className="animate-spin w-4 h-4 mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                      {modalType === 'create' ? 'Issue Pass' : 'Save Changes'}
                    </Button>
                  </div>
                </form>
              )}

              {/* SUSPEND FORM */}
              {modalType === 'suspend' && selectedPass && (
                <form onSubmit={handleSuspendSubmit} className="space-y-4">
                  <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 flex items-start space-x-3">
                    <AlertTriangle className="w-5 h-5 text-yellow-600 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-semibold text-yellow-800">Suspending Pass for {vipHolderName(selectedPass)}</h4>
                      <p className="text-sm text-yellow-700 mt-1">This will temporarily disable access. You can reactivate it later.</p>
                    </div>
                  </div>
                  <Input label="Reason for Suspension" value={suspendReason} onChange={e => setSuspendReason(e.target.value)} required placeholder="e.g. Suspicious activity, Investigation pending" />
                  <div className="flex justify-end pt-4 space-x-3">
                    <Button type="button" variant="outline" onClick={closeModal} className="border-gray-300 text-gray-700">Cancel</Button>
                    <Button type="submit" disabled={isSubmitting} className="bg-yellow-600 text-white hover:bg-yellow-700">
                      Confirm Suspension
                    </Button>
                  </div>
                </form>
              )}

              {/* REPORT LOST FORM */}
              {modalType === 'reportLost' && selectedPass && (
                <form onSubmit={handleReportLostSubmit} className="space-y-4">
                  <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start space-x-3">
                    <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-semibold text-red-800">Reporting Lost Pass: {selectedPass.pass_number}</h4>
                      <p className="text-sm text-red-700 mt-1">This will invalidate the current pass permanently.</p>
                    </div>
                  </div>
                  <Input label="Incident Description" value={lostDescription} onChange={e => setLostDescription(e.target.value)} required placeholder="Where was it last seen?" />
                  <div className="flex justify-end pt-4 space-x-3">
                    <Button type="button" variant="outline" onClick={closeModal} className="border-gray-300 text-gray-700">Cancel</Button>
                    <Button type="submit" disabled={isSubmitting} className="bg-red-600 text-white hover:bg-red-700">
                      Report Lost
                    </Button>
                  </div>
                </form>
              )}

              {/* DETAIL VIEW */}
              {modalType === 'detail' && selectedPass && (
                <div className="space-y-6">
                  {/* Top Section: Photo & Primary Info */}
                  <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 pb-6 border-b border-gray-100">
                    <img
                      src={selectedPass.photo || `https://ui-avatars.com/api/?name=${vipHolderName(selectedPass)}&size=128`}
                      alt={vipHolderName(selectedPass)}
                      className="w-24 h-24 rounded-xl object-cover shadow-sm border border-gray-200"
                    />
                    <div className="flex-1 text-center sm:text-left space-y-2">
                      <div className="flex flex-col sm:flex-row items-center sm:justify-between gap-2">
                        <h2 className="text-2xl font-bold text-gray-900">{vipHolderName(selectedPass)}</h2>
                        {renderStatusBadge(selectedPass.status, selectedPass.is_lost)}
                      </div>
                      <p className="text-gray-500 font-medium">{selectedPass.pass_number}</p>
                      <div className="flex flex-wrap justify-center sm:justify-start gap-3 mt-2">
                        <span className="inline-flex items-center text-xs text-gray-600 bg-gray-100 px-2 py-1 rounded">
                          <Mail className="w-3 h-3 mr-1" /> {selectedPass.email}
                        </span>
                        <span className="inline-flex items-center text-xs text-gray-600 bg-gray-100 px-2 py-1 rounded">
                          <Phone className="w-3 h-3 mr-1" /> {selectedPass.contact_number}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Details Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 bg-gray-50 rounded-lg border border-gray-100">
                      <div className="flex items-center text-gray-500 mb-1"><Calendar className="w-4 h-4 mr-2" /> <span className="text-xs uppercase font-semibold">Expires At</span></div>
                      <div className="font-medium text-gray-900">{formatDate(selectedPass.expires_at)}</div>
                    </div>
                    <div className="p-4 bg-gray-50 rounded-lg border border-gray-100">
                      <div className="flex items-center text-gray-500 mb-1"><User className="w-4 h-4 mr-2" /> <span className="text-xs uppercase font-semibold">Issued By</span></div>
                      <div className="font-medium text-gray-900">{selectedPass.issued_by?.user_name || 'System'}</div>
                    </div>
                    <div className="p-4 bg-gray-50 rounded-lg border border-gray-100 col-span-1 sm:col-span-2">
                      <div className="flex items-center text-gray-500 mb-1"><MapPin className="w-4 h-4 mr-2" /> <span className="text-xs uppercase font-semibold">Allowed Areas</span></div>
                      <div className="font-medium text-gray-900">{selectedPass.allowed_areas || 'None specified'}</div>
                    </div>
                    {selectedPass.notes && (
                      <div className="p-4 bg-gray-50 rounded-lg border border-gray-100 col-span-1 sm:col-span-2">
                        <div className="flex items-center text-gray-500 mb-1"><FileText className="w-4 h-4 mr-2" /> <span className="text-xs uppercase font-semibold">Notes</span></div>
                        <div className="text-sm text-gray-700 italic">"{selectedPass.notes}"</div>
                      </div>
                    )}
                    <div className="p-4 bg-gray-50 rounded-lg border border-gray-100">
                      <div className="flex items-center text-gray-500 mb-1"><Printer className="w-4 h-4 mr-2" /> <span className="text-xs uppercase font-semibold">Print Status</span></div>
                      <div className="font-medium text-gray-900 capitalize">{selectedPass.print_status?.replace('_', ' ') || 'N/A'}</div>
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div className="pt-4 border-t border-gray-100 flex flex-wrap gap-3 justify-end">
                    {/* Basic Actions */}
                    <Button variant="outline" className="border-gray-300 text-gray-700" onClick={() => openEditModal(selectedPass)}>
                      <Edit className="w-4 h-4 mr-2" /> Edit Details
                    </Button>

                    {/* Status Based Actions */}
                    {selectedPass.status === 'active' && (
                      <>
                        <Button variant="outline" className="border-yellow-300 text-yellow-700 hover:bg-yellow-50" onClick={() => openActionModal('suspend', selectedPass)}>
                          <Ban className="w-4 h-4 mr-2" /> Suspend
                        </Button>
                        <Button variant="outline" className="border-red-300 text-red-700 hover:bg-red-50" onClick={() => openActionModal('reportLost', selectedPass)}>
                          <AlertTriangle className="w-4 h-4 mr-2" /> Report Lost
                        </Button>
                      </>
                    )}

                    {(selectedPass.status === 'suspended' || selectedPass.status === 'inactive') && (
                      <Button variant="outline" className="border-green-300 text-green-700 hover:bg-green-50" onClick={() => handleQuickAction('activate', selectedPass)}>
                        <CheckCircle className="w-4 h-4 mr-2" /> Activate
                      </Button>
                    )}

                    {/* Printing Actions */}
                    {selectedPass.print_status === 'not_printed' ? (
                      <Button variant="outline" className="border-blue-300 text-blue-700 hover:bg-blue-50" onClick={() => handleQuickAction('markPrinted', selectedPass)}>
                        <Printer className="w-4 h-4 mr-2" /> Mark Printed
                      </Button>
                    ) : (
                      <Button variant="outline" className="border-purple-300 text-purple-700 hover:bg-purple-50" onClick={() => handleQuickAction('reprint', selectedPass)}>
                        <RotateCcw className="w-4 h-4 mr-2" /> Record Reprint
                      </Button>
                    )}

                    {/* Destructive Action */}
                    {selectedPass.status !== 'revoked' && (
                      <Button variant="outline" className="border-red-300 text-red-700 hover:bg-red-50 hover:text-red-800 ml-auto" onClick={() => handleQuickAction('revoke', selectedPass)}>
                        <X className="w-4 h-4 mr-2" /> Revoke Pass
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

export default VipPassManagement;