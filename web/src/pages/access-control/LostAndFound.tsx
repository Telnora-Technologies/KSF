import React, { useState, useEffect, useMemo } from 'react';
import { 
  Search, 
  Filter, 
  Plus, 
  Eye, 
  Package, 
  CheckCircle, 
  Clock, 
  AlertTriangle,
  ChevronDown,
  Hand,
  Loader2,
  X,
  Save,
  Wallet,
  Smartphone,
  Key,
  Laptop
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input'; // Assuming you have an Input component
import { lostAndFoundApi, ApiLostAndFoundItem } from '../../services/api';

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

// --- Report Item Modal ---
const ReportItemModal = ({ onClose, onSave }: { onClose: () => void; onSave: () => void }) => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [itemData, setItemData] = useState({
    type: '',
    description: '',
    address: { name: '' },
    photo: '', // This will be the base64 string
  });
  const [file, setFile] = useState<File | null>(null);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'address') {
      setItemData(prev => ({ ...prev, address: { name: value } }));
    } else {
      setItemData(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setFile(file);
      // Convert file to base64
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        setItemData(prev => ({ ...prev, photo: reader.result as string }));
      };
      reader.onerror = () => {
        setError("Failed to read file.");
      };
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemData.photo) {
      setError("A photo is required.");
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await lostAndFoundApi.createLostAndFoundItem(itemData);
      if (res.success) {
        onSave(); // Trigger refresh
        onClose(); // Close modal
      } else {
        throw new Error((res as any).message || "Failed to report item.");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900">Report Found Item</h3>
          <Button variant="ghost" size="sm" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
              className="bg-white border-gray-300 text-gray-900" label="Item Type (e.g., Phone, Wallet, Keys)" name="type" value={itemData.type} onChange={handleInputChange} required />
          <Input
              className="bg-white border-gray-300 text-gray-900" label="Location Found (e.g., Cafeteria, Room B)" name="address" value={itemData.address.name} onChange={handleInputChange} required />
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea
              name="description"
              rows={3}
              value={itemData.description}
              onChange={handleInputChange}
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Photo of Item</label>
            <input type="file" accept="image/*" onChange={handleFileChange} className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-gray-100 file:text-gray-700 hover:file:bg-gray-200" required />
            {file && <span className="text-xs text-gray-500 mt-1 block">Selected: {file.name}</span>}
          </div>
          <div className="mt-6 flex justify-end space-x-3">
            <Button type="button" variant="outline" onClick={onClose} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
            <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Report Item
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

// --- View Item Modal ---
const ViewItemModal = ({ item, onClose }: { item: ApiLostAndFoundItem; onClose: () => void }) => {
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-lg p-6 w-full max-w-lg mx-auto max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900">{item.type}</h3>
          <Button variant="ghost" size="sm" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        <div className="space-y-4">
          <img src={item.photo} alt={item.type} className="w-full h-64 object-cover rounded-md border border-gray-200" />
          <div>
            <label className="text-xs font-medium text-gray-500">Description</label>
            <p className="text-sm text-gray-800">{item.description}</p>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500">Location Found</label>
            <p className="text-sm text-gray-800">{item.address.name}</p>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500">Reported By</label>
            {/* FIX: Added optional chaining (?.). If item.creator is undefined, 
              it will show 'N/A' instead of crashing.
            */}
            <p className="text-sm text-gray-800">{item.creator?.user_name || 'N/A'}</p>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500">Date Found</label>
            <p className="text-sm text-gray-800">{formatDate(item.created_at)}</p>
          </div>
        </div>
      </div>
    </div>
  );
};


const LostAndFound: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // --- STATE FOR FILTERING ---
  const [items, setItems] = useState<ApiLostAndFoundItem[]>([]); // Master list
  const [filteredItems, setFilteredItems] = useState<ApiLostAndFoundItem[]>([]); // Displayed list
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  // -------------------------

  const [stats, setStats] = useState([
    { title: 'Total Items Found', value: '0', change: '', icon: Package },
    { title: 'Items Claimed', value: 'N/A', change: 'API N/A', icon: CheckCircle },
    { title: 'Pending Claims', value: 'N/A', change: 'API N/A', icon: Clock }
  ]);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ApiLostAndFoundItem | null>(null);
  const [claimingItemId, setClaimingItemId] = useState<number | null>(null);
  const [claimForm, setClaimForm] = useState({ name: '', phone: '' });
  const [isClaiming, setIsClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  // --- Dynamic category list ---
  const categories = useMemo(() => {
    const allCategories = items.map(item => item.type);
    return ['All', ...new Set(allCategories)];
  }, [items]);

  // Fetch all items on mount
  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await lostAndFoundApi.getLostAndFoundItems();
      if (res.success && Array.isArray(res.data)) {
        setItems(res.data);
        setFilteredItems(res.data); // Initialize filtered list
      } else {
        throw new Error((res as any).message || 'Failed to fetch items');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);
  
  // Update stats when items change
  useEffect(() => {
    setStats(prev => [
      { ...prev[0], value: items.length.toLocaleString() },
      prev[1],
      prev[2]
    ]);
  }, [items]);
  
  // --- EFFECT FOR FILTERING ---
  useEffect(() => {
    let tempItems = items;
    const lowerSearchTerm = searchTerm.toLowerCase();

    // Filter by search term
    if (lowerSearchTerm) {
      tempItems = tempItems.filter(item => 
        item.type.toLowerCase().includes(lowerSearchTerm) ||
        item.description.toLowerCase().includes(lowerSearchTerm) ||
        item.address.name.toLowerCase().includes(lowerSearchTerm)
      );
    }

    // Filter by category
    if (selectedCategory !== 'All') {
      tempItems = tempItems.filter(item => item.type === selectedCategory);
    }

    setFilteredItems(tempItems);
  }, [searchTerm, selectedCategory, items]);
  // -------------------------
  
  // --- API Handlers ---
  // The backend requires the claimer's name and phone on every claim (it logs
  // who an OUTSIDER'S item was picked up by, not an action on the signed-in
  // user's own behalf - see pkg/lost_and_found/model ClaimRequest.Validate())
  // so this opens a small form instead of acting on a bare confirm().
  const openClaimModal = (itemId: number) => {
    setClaimingItemId(itemId);
    setClaimForm({ name: '', phone: '' });
    setClaimError(null);
  };

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (claimingItemId === null) return;
    if (!claimForm.name.trim() || !claimForm.phone.trim()) {
      setClaimError('Name and phone are required.');
      return;
    }
    setIsClaiming(true);
    setClaimError(null);
    try {
      const res = await lostAndFoundApi.claimLostAndFoundItem(claimingItemId, {
        name: claimForm.name.trim(),
        phone: claimForm.phone.trim(),
      });
      if (res.success) {
        setClaimingItemId(null);
        fetchData();
      } else {
        throw new Error((res as any).message || 'Failed to claim item');
      }
    } catch (err: any) {
      setClaimError(err.message);
    } finally {
      setIsClaiming(false);
    }
  };

  const handleViewDetails = async (itemId: number) => {
    setIsDetailModalOpen(true);
    setIsDetailLoading(true);
    try {
      const res = await lostAndFoundApi.getLostAndFoundItemById(itemId);
      if (res.success) {
        setSelectedItem(res.data);
      } else {
        throw new Error((res as any).message || 'Failed to fetch item details');
      }
    } catch (err: any) {
      setError(err.message);
      setIsDetailModalOpen(false);
    } finally {
      setIsDetailLoading(false);
    }
  };
  
  const getItemIcon = (type: string) => {
    const itemType = type.toLowerCase();
    if (itemType.includes('phone') || itemType.includes('iphone')) return <Smartphone className="w-6 h-6" />;
    if (itemType.includes('wallet')) return <Wallet className="w-6 h-6" />;
    if (itemType.includes('key')) return <Key className="w-6 h-6" />;
    if (itemType.includes('laptop') || itemType.includes('macbook')) return <Laptop className="w-6 h-6" />;
    return <Package className="w-6 h-6" />;
  };

  return (
    <div className="p-6 space-y-6 bg-white min-h-screen">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Lost & Found</h1>
          <p className="text-sm text-gray-600 mt-1">Manage, report, and claim found items</p>
        </div>
        <div className="flex items-center space-x-3">
          <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => setIsModalOpen(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Report Found Item
          </Button>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {stats.map((stat, index) => (
          <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <stat.icon className="w-6 h-6 text-gray-600" />
              <div className="text-sm text-gray-600">{stat.change}</div>
            </div>
            <div className="text-2xl font-bold text-gray-900 mb-2">{stat.value}</div>
            <div className="text-sm text-gray-600">{stat.title}</div>
          </div>
        ))}
      </div>

      {/* Search and Filter */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center space-x-4 mb-4">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
            <input
              type="text"
              placeholder="Search by item type, description, or location..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-4 py-2 bg-white border border-gray-300 rounded-lg text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {categories.map(category => (
              <option key={category} value={category}>{category}</option>
            ))}
          </select>
        </div>
      </div>

      {/* All Found Items List */}
      <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-semibold text-gray-900">
            All Found Items ({filteredItems.length})
          </h3>
        </div>
        
        {loading && <div className="flex justify-center p-8"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>}
        {error && <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>}
        
        {!loading && !error && items.length === 0 && (
          <p className="text-center text-gray-500 py-8">No found items have been reported yet.</p>
        )}
        
        {!loading && !error && items.length > 0 && filteredItems.length === 0 && (
          <p className="text-center text-gray-500 py-8">No items match your search criteria.</p>
        )}
        
        {!loading && !error && filteredItems.length > 0 && (
          <div className="space-y-4">
            {filteredItems.map((item) => (
              <div key={item.id} className="flex items-start space-x-4 p-4 bg-gray-50 rounded-lg">
                <div className="text-gray-600">{getItemIcon(item.type)}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-sm font-medium text-gray-900">{item.type}</h4>
                    <div className="flex items-center space-x-2">
                      <Button size="sm" className="bg-green-600 hover:bg-green-700 text-xs" onClick={() => openClaimModal(item.id)}>
                        <Hand className="w-3 h-3 mr-1" />
                        Claim
                      </Button>
                      <Button size="sm" variant="ghost" className="w-6 h-6 p-0 text-gray-600 hover:text-gray-900" onClick={() => handleViewDetails(item.id)}>
                        <Eye className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                  <p className="text-sm text-gray-600 mb-2 truncate" title={item.description}>{item.description}</p>
                  <div className="text-xs text-gray-600">
                    Found at: {item.address.name} • {formatDate(item.created_at)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modals */}
      {isModalOpen && (
        <ReportItemModal 
          onClose={() => setIsModalOpen(false)} 
          onSave={() => fetchData()}
        />
      )}
      
      {isDetailModalOpen && selectedItem && (
        <ViewItemModal 
          item={selectedItem} 
          onClose={() => {
            setIsDetailModalOpen(false);
            setSelectedItem(null);
          }}
        />
      )}
      
      {isDetailModalOpen && isDetailLoading && (
         <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
           <Loader2 className="w-8 h-8 animate-spin text-white" />
         </div>
      )}

      {claimingItemId !== null && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Claim Item</h3>
              <Button variant="ghost" size="sm" onClick={() => setClaimingItemId(null)}><X className="w-4 h-4" /></Button>
            </div>
            {claimError && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{claimError}</div>}
            <form onSubmit={handleClaimSubmit} className="space-y-4">
              <Input
              className="bg-white border-gray-300 text-gray-900" label="Claimer's Name" value={claimForm.name} onChange={(e) => setClaimForm({ ...claimForm, name: e.target.value })} required />
              <Input
              className="bg-white border-gray-300 text-gray-900" type="tel" inputMode="tel" label="Claimer's Phone" value={claimForm.phone} onChange={(e) => setClaimForm({ ...claimForm, phone: e.target.value })} required />
              <div className="flex justify-end space-x-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setClaimingItemId(null)} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-green-600 hover:bg-green-700 text-white" disabled={isClaiming}>
                  {isClaiming ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Hand className="w-4 h-4 mr-2" />}
                  Confirm Claim
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default LostAndFound;