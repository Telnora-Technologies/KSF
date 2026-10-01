import React, { useEffect, useState } from 'react';
import { Star, Search, Loader2, X, Calendar, Mail, Phone, MapPin, FileText, Printer, User } from 'lucide-react';
import { accessControlApi, ApiVipPass } from '../../services/api';

const formatDate = (dateString: string) => {
  if (!dateString) return 'N/A';
  return new Date(dateString).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const vipHolderName = (pass: ApiVipPass) => `${pass.first_name} ${pass.last_name}`.trim();

const renderStatusBadge = (status: string, isLost?: boolean) => {
  if (isLost) return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-red-100 text-red-800">LOST</span>;
  switch (status) {
    case 'active': return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">Active</span>;
    case 'expired': return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-gray-100 text-gray-800">Expired</span>;
    case 'suspended': return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100 text-yellow-800">Suspended</span>;
    case 'revoked': return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-red-100 text-red-800">Revoked</span>;
    default: return <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-gray-100 text-gray-800">{status}</span>;
  }
};

// Read-only view of VIP passes for the Gideon. The backend has no
// operation-scoping on VIP passes (access-control/VipPassManagement.tsx's
// ApiVipPass carries no operation_id), so this shows the full org-wide list
// per the instructions' fallback - but without the issue/edit/suspend/revoke
// actions, since VIP pass issuance is Access Control's responsibility, not
// Gideon's.
const GideonVipPasses: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'all' | 'active' | 'expired'>('active');
  const [vipPasses, setVipPasses] = useState<ApiVipPass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPass, setSelectedPass] = useState<ApiVipPass | null>(null);

  const fetchPasses = async () => {
    setLoading(true);
    setError(null);
    try {
      let res;
      if (activeTab === 'expired') res = await accessControlApi.getExpiredVipPasses();
      else if (activeTab === 'active') res = await accessControlApi.getActiveVipPasses();
      else res = await accessControlApi.getAllVipPasses();

      if (res.success) setVipPasses(res.data);
      else throw new Error('Failed to fetch passes');
    } catch (err: any) {
      setError(err.message || 'Failed to load VIP passes.');
      setVipPasses([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchPasses(); }, [activeTab]);

  const filteredPasses = vipPasses.filter((p) =>
    vipHolderName(p).toLowerCase().includes(searchTerm.toLowerCase()) ||
    (p.pass_number || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><Star className="w-5 h-5 text-gray-900" /></div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">VIP Passes</h1>
            <p className="text-sm text-gray-600">Read-only — issuance and status changes are managed by Access Control</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex space-x-2 bg-gray-100 p-1 rounded-lg">
          {(['active', 'all', 'expired'] as const).map((tab) => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === tab ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200'}`}>
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
          <input type="text" placeholder="Search passes..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
      </div>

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
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Holder</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Pass Info</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Validity</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredPasses.length > 0 ? filteredPasses.map((pass) => (
                <tr key={pass.id} className="hover:bg-gray-50 cursor-pointer transition-colors" onClick={() => setSelectedPass(pass)}>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <img className="h-10 w-10 rounded-full object-cover border border-gray-200" src={pass.photo || `https://ui-avatars.com/api/?name=${vipHolderName(pass)}&background=random`} alt="" />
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
                  <td className="px-6 py-4 whitespace-nowrap">{renderStatusBadge(pass.status, pass.is_lost)}</td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-900">Exp: {formatDate(pass.expires_at)}</div>
                    <div className="text-xs text-gray-500">{new Date(pass.expires_at) < new Date() ? <span className="text-red-500">Expired</span> : <span className="text-green-600">Valid</span>}</div>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={4} className="px-6 py-12 text-center text-gray-500">No VIP passes found matching your criteria.</td></tr>
              )}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {selectedPass && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={() => setSelectedPass(null)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center px-6 py-4 border-b border-gray-100">
              <h3 className="text-xl font-bold text-gray-900">VIP Pass Details</h3>
              <button onClick={() => setSelectedPass(null)} className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-6">
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 pb-6 border-b border-gray-100">
                <img src={selectedPass.photo || `https://ui-avatars.com/api/?name=${vipHolderName(selectedPass)}&size=128`} alt={vipHolderName(selectedPass)} className="w-24 h-24 rounded-xl object-cover shadow-sm border border-gray-200" />
                <div className="flex-1 text-center sm:text-left space-y-2">
                  <div className="flex flex-col sm:flex-row items-center sm:justify-between gap-2">
                    <h2 className="text-2xl font-bold text-gray-900">{vipHolderName(selectedPass)}</h2>
                    {renderStatusBadge(selectedPass.status, selectedPass.is_lost)}
                  </div>
                  <p className="text-gray-500 font-medium">{selectedPass.pass_number}</p>
                  <div className="flex flex-wrap justify-center sm:justify-start gap-3 mt-2">
                    <span className="inline-flex items-center text-xs text-gray-600 bg-gray-100 px-2 py-1 rounded"><Mail className="w-3 h-3 mr-1" /> {selectedPass.email}</span>
                    <span className="inline-flex items-center text-xs text-gray-600 bg-gray-100 px-2 py-1 rounded"><Phone className="w-3 h-3 mr-1" /> {selectedPass.contact_number}</span>
                  </div>
                </div>
              </div>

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
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GideonVipPasses;
