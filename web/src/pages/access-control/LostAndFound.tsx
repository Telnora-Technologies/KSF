import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Plus,
  Package,
  Clock,
  AlertTriangle,
  MapPin,
  User,
  Tag,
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


const PAGE_SIZE = 20;
const FILTERS = ['All Items', 'Awaiting', 'High Value', 'Returned'] as const;
type LostFilter = (typeof FILTERS)[number];

// The server never sends a status for a lost/found item; an item is "Returned"
// once someone has claimed it (claimer_name is filled), otherwise it is
// "Awaiting". (The phone app reads a `status` field that does not exist, so it
// shows every item as Awaiting - web reads the real data instead.)
const isReturned = (item: ApiLostAndFoundItem) => !!(item.claimer_name && item.claimer_name.trim());
const isHighValue = (item: ApiLostAndFoundItem) => /high value|valuable/i.test(item.description || '');

const personName = (p?: { firstname?: string; lastname?: string; user_name?: string } | null) => {
  if (!p) return '';
  return [p.firstname, p.lastname].filter(Boolean).join(' ') || p.user_name || '';
};

// Mirrors frontend/src/features/shared/screens/LostFoundScreen.tsx (phone):
// "Item registry & management", a Total/Pending/Returned bar, the four filter
// chips, "Search lost items...", one card per item with View Details / Mark
// Returned, a "Mark as Returned" claimant form, and "Load More (N more)".
const LostAndFound: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [fetchingMore, setFetchingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<ApiLostAndFoundItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  // True counts across ALL items from the server (older servers do not send them).
  const [serverCounts, setServerCounts] = useState<{ returned: number; pending: number } | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState<LostFilter>('All Items');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ApiLostAndFoundItem | null>(null);
  const [claimingItemId, setClaimingItemId] = useState<number | null>(null);
  const [claimForm, setClaimForm] = useState({ name: '', phone: '' });
  const [isClaiming, setIsClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchData = async (currentLimit: number) => {
    setError(null);
    try {
      const res = await lostAndFoundApi.getLostAndFoundItems({ limit: currentLimit });
      if (res.success && Array.isArray(res.data)) {
        setItems(res.data);
        setTotalItems(res.metadata?.total ?? res.data.length);
        const meta = res.metadata as { returned?: number; pending?: number } | undefined;
        setServerCounts(typeof meta?.returned === 'number' && typeof meta?.pending === 'number' ? { returned: meta.returned, pending: meta.pending } : null);
      } else {
        throw new Error((res as any).message || 'Failed to fetch items');
      }
    } catch {
      setError('Failed to load items. Please try again.');
    } finally {
      setLoading(false);
      setFetchingMore(false);
    }
  };

  useEffect(() => {
    fetchData(limit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit]);

  const filteredItems = useMemo(() => {
    let list = [...items];
    if (activeFilter === 'Awaiting') list = list.filter((i) => !isReturned(i));
    else if (activeFilter === 'High Value') list = list.filter(isHighValue);
    else if (activeFilter === 'Returned') list = list.filter(isReturned);
    const q = searchTerm.trim().toLowerCase();
    if (q) {
      list = list.filter((i) =>
        (i.type || '').toLowerCase().includes(q) ||
        (i.description || '').toLowerCase().includes(q) ||
        (i.address?.name || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [items, activeFilter, searchTerm]);

  const returnedCount = serverCounts?.returned ?? items.filter(isReturned).length;
  const pendingCount = serverCounts?.pending ?? items.length - items.filter(isReturned).length;
  const hasMoreItems = items.length < totalItems;

  const openClaimModal = (itemId: number) => {
    setClaimingItemId(itemId);
    setClaimForm({ name: '', phone: '' });
    setClaimError(null);
  };

  const closeClaimModal = () => {
    setClaimingItemId(null);
    setClaimForm({ name: '', phone: '' });
  };

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (claimingItemId === null || !claimForm.name.trim() || !claimForm.phone.trim()) return;
    setIsClaiming(true);
    setClaimError(null);
    try {
      const res = await lostAndFoundApi.claimLostAndFoundItem(claimingItemId, {
        name: claimForm.name.trim(),
        phone: claimForm.phone.trim(),
      });
      if (!res.success) throw new Error('claim failed');
      closeClaimModal();
      setNotice('Item marked as returned successfully');
      fetchData(limit);
    } catch {
      setClaimError('Failed to update item status');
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
    const itemType = (type || '').toLowerCase();
    if (itemType.includes('phone') || itemType.includes('iphone')) return <Smartphone className="w-6 h-6" />;
    if (itemType.includes('wallet')) return <Wallet className="w-6 h-6" />;
    if (itemType.includes('key')) return <Key className="w-6 h-6" />;
    if (itemType.includes('laptop') || itemType.includes('macbook')) return <Laptop className="w-6 h-6" />;
    return <Package className="w-6 h-6" />;
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-gray-600">
        <Loader2 className="w-8 h-8 animate-spin" />
        <p className="text-sm">Loading lost &amp; found items...</p>
      </div>
    );
  }

  if (error && items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-gray-700">
        <AlertTriangle className="w-12 h-12 text-red-500" />
        <p className="font-semibold">{error}</p>
        <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => { setLoading(true); fetchData(limit); }}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 bg-white min-h-screen max-w-3xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Lost &amp; Found</h1>
          <p className="text-sm text-gray-600 mt-1">Item registry &amp; management</p>
        </div>
        <Button
          className="bg-gray-900 hover:bg-gray-800 text-white"
          onClick={() => setIsModalOpen(true)}
          aria-label="Add lost or found item"
        >
          <Plus className="w-4 h-4 mr-2" />
          Add lost or found item
        </Button>
      </div>

      {notice && (
        <div className="flex items-start justify-between gap-3 p-3 text-green-800 bg-green-100 border border-green-300 rounded-md text-sm">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}
      {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{error}</div>}

      <div className="grid grid-cols-3 rounded-2xl bg-blue-500 text-white py-5 text-center">
        <div>
          <div className="text-3xl font-extrabold">{serverCounts ? totalItems : items.length}</div>
          <div className="text-sm">Total Items</div>
        </div>
        <div className="border-x border-white/40">
          <div className="text-3xl font-extrabold">{pendingCount}</div>
          <div className="text-sm">Pending</div>
        </div>
        <div>
          <div className="text-3xl font-extrabold">{returnedCount}</div>
          <div className="text-sm">Returned</div>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setActiveFilter(f)}
            aria-label={f}
            className={`flex-shrink-0 px-5 py-2 rounded-full text-sm font-bold ${activeFilter === f ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="w-5 h-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
        <input
          type="text"
          placeholder="Search lost items..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full pl-11 pr-4 py-3 bg-white border border-gray-300 rounded-xl text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {filteredItems.length === 0 ? (
        <div className="flex flex-col items-center text-center gap-2 py-14 text-gray-500">
          <Package className="w-16 h-16" />
          <p className="text-lg font-bold text-gray-900">No items found</p>
          <p className="text-sm">{searchTerm ? 'Try a different search term' : 'No items match the selected filter'}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((item) => {
            const returned = isReturned(item);
            const highValue = !returned && isHighValue(item);
            const badge = returned
              ? { label: 'Returned', cls: 'bg-emerald-100 text-green-700' }
              : highValue
                ? { label: 'High Value', cls: 'bg-violet-100 text-violet-700' }
                : { label: 'Awaiting', cls: 'bg-yellow-100 text-yellow-800' };
            return (
              <div key={item.id} className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="text-gray-500 mt-0.5">{getItemIcon(item.type)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-base font-bold text-gray-900 truncate">{item.type}</h4>
                      <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${badge.cls}`}>{badge.label}</span>
                    </div>
                    <p className="text-sm text-gray-600 mt-1">{item.description || item.type}</p>
                  </div>
                </div>
                <div className="mt-3 space-y-1.5 text-sm text-gray-600">
                  <div className="flex items-center gap-2"><MapPin className="w-4 h-4" /> Found: {item.address?.name || 'Unknown location'}</div>
                  <div className="flex items-center gap-2"><User className="w-4 h-4" /> Tagged by: {personName(item.creator) || 'Unknown'}</div>
                  <div className="flex items-center gap-2"><Clock className="w-4 h-4" /> {item.created_at ? new Date(item.created_at).toLocaleString() : 'Unknown time'}</div>
                  <div className="flex items-center gap-2"><Tag className="w-4 h-4" /> Item ID: {item.id}</div>
                </div>
                <div className="flex gap-2 mt-4">
                  <Button
                    variant="outline"
                    className="flex-1 text-indigo-700 border-indigo-300 hover:bg-indigo-50"
                    onClick={() => handleViewDetails(item.id)}
                    aria-label={`View details for ${item.type || 'item'}`}
                  >
                    View Details
                  </Button>
                  {!returned && (
                    <Button
                      className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                      onClick={() => openClaimModal(item.id)}
                      aria-label={`Mark ${item.type || 'item'} returned`}
                    >
                      Mark Returned
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {hasMoreItems && (
        <Button
          variant="outline"
          className="w-full text-indigo-700 border-indigo-300 hover:bg-indigo-50"
          disabled={fetchingMore}
          onClick={() => { setFetchingMore(true); setLimit((prev) => prev + PAGE_SIZE); }}
          aria-label="Load more items"
        >
          {fetchingMore ? <Loader2 className="w-4 h-4 animate-spin" /> : `Load More (${totalItems - items.length} more)`}
        </Button>
      )}

      {isModalOpen && (
        <ReportItemModal
          onClose={() => setIsModalOpen(false)}
          onSave={() => fetchData(limit)}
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
          <div className="bg-white rounded-2xl p-6 w-full max-w-md mx-auto">
            <h3 className="text-lg font-bold text-gray-900">Mark as Returned</h3>
            <p className="text-sm text-gray-600 mb-4">Who is claiming this item?</p>
            {claimError && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{claimError}</div>}
            <form onSubmit={handleClaimSubmit} className="space-y-3">
              <input
                type="text"
                placeholder="Claimant name"
                value={claimForm.name}
                onChange={(e) => setClaimForm({ ...claimForm, name: e.target.value })}
                className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="tel"
                inputMode="tel"
                placeholder="Claimant phone"
                value={claimForm.phone}
                onChange={(e) => setClaimForm({ ...claimForm, phone: e.target.value })}
                className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="flex justify-end gap-3 pt-2">
                <Button type="button" variant="outline" onClick={closeClaimModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button
                  type="submit"
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                  disabled={isClaiming || !claimForm.name.trim() || !claimForm.phone.trim()}
                >
                  {isClaiming ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Confirm'}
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