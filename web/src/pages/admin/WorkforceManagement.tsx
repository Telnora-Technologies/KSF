import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  Building,
  MapPin,
  Plus,
  Loader2,
  Save,
  X,
  Search,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronRight as BreadcrumbArrow,
  Upload,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  workforceApi,
  ApiWorkforce,
  ApiRegion,
  ApiOrganization,
  ApiBulkImportJob,
} from '../../services/api';

const PAGE_SIZE = 20;

type Tab = 'Organizations' | 'Locations' | 'Members';
type ModalType =
  | 'createWorkforce' | 'editWorkforce'
  | 'createRegion' | 'editRegion'
  | 'createOrganization' | 'editOrganization'
  | null;

// Mirrors frontend/src/features/admin/screens/ManageStructureScreen.tsx (list,
// search, page, edit, delete) plus AddWorkforceScreen.tsx /
// EditWorkforceScreen.tsx for the real create/edit payload shape. The
// hierarchy is Organization -> Location -> Workforce; Department is no
// longer something an admin picks, manages, or sees here (the backend files
// every new ID under a quiet internal default department - see
// pkg/workforce/usecase.AssignWorkforceID).
const WorkforceManagement: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('Organizations');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [workforceList, setWorkforceList] = useState<ApiWorkforce[]>([]);
  const [regionsList, setRegionsList] = useState<ApiRegion[]>([]);
  const [organizationsList, setOrganizationsList] = useState<ApiOrganization[]>([]);
  const [allRegions, setAllRegions] = useState<ApiRegion[]>([]);
  const [allOrganizations, setAllOrganizations] = useState<ApiOrganization[]>([]);
  const [totalCount, setTotalCount] = useState(0);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<ModalType>(null);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [workforceFormData, setWorkforceFormData] = useState({ name: '', age: '', phone_number: '', organization_id: '', location_id: '' });
  const [regionFormData, setRegionFormData] = useState({ name: '', expression: '', organization_id: '' });
  const [organizationFormData, setOrganizationFormData] = useState({ name: '', code: '' });

  // Drill-down scope: Organizations -> tap an org -> see its Locations ->
  // tap a Location -> see its Members (with the bulk upload entry point).
  // Mirrors the phone app's Organizations tab -> org -> Locations -> Members
  // flow now that Department no longer sits in between.
  const [scopedOrg, setScopedOrg] = useState<ApiOrganization | null>(null);
  const [scopedLocation, setScopedLocation] = useState<ApiRegion | null>(null);

  // --- Workforce CSV bulk upload (mirrors DepartmentMembersScreen.tsx's
  // pickAndUploadCsv on the phone) ---
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvOrganizationId, setCsvOrganizationId] = useState('');
  const [csvLocationId, setCsvLocationId] = useState('');
  const [csvUploading, setCsvUploading] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvJob, setCsvJob] = useState<ApiBulkImportJob | null>(null);

  const isSearchableTab = activeTab !== 'Locations';

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchText.trim()), 350);
    return () => clearTimeout(t);
  }, [searchText]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, activeTab]);

  // Locations and Organizations are always loaded in full (small reference
  // lists), used to populate the pickers in the Workforce/Location forms
  // regardless of which tab is active.
  useEffect(() => {
    (async () => {
      try {
        const [regionRes, orgRes] = await Promise.all([
          workforceApi.getAllRegions(),
          workforceApi.getOrganizations(),
        ]);
        if (regionRes.success) setAllRegions(regionRes.data);
        if (orgRes.success) setAllOrganizations(orgRes.data);
      } catch {
        // Non-fatal - pickers just show empty until a retry succeeds.
      }
    })();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'Members') {
        const res = await workforceApi.searchWorkforce({ page, limit: PAGE_SIZE, search: debouncedSearch || undefined });
        if (!res.success) throw new Error('Failed to fetch workforce');
        setWorkforceList(res.data.workforce);
        setTotalCount(res.data.total);
      } else if (activeTab === 'Organizations') {
        const res = await workforceApi.searchOrganizations({ page, limit: PAGE_SIZE, search: debouncedSearch || undefined });
        if (!res.success) throw new Error('Failed to fetch organizations');
        setOrganizationsList(res.data.organizations);
        setTotalCount(res.data.total);
      } else {
        const res = await workforceApi.getAllRegions();
        if (!res.success) throw new Error('Failed to fetch locations');
        setRegionsList(res.data);
        setTotalCount(0);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, page, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  // Locations shown on the Locations tab, scoped to the tapped-into
  // Organization if there is one.
  const visibleLocations = useMemo(() => {
    if (!scopedOrg) return regionsList;
    return regionsList.filter(r => r.organization_id === scopedOrg.id);
  }, [regionsList, scopedOrg]);

  // Members shown on the Members tab, scoped to the tapped-into Location if
  // there is one (client-side filter of the current search/page results).
  const visibleWorkforce = useMemo(() => {
    if (!scopedLocation) return workforceList;
    return workforceList.filter(w => w.location_id === scopedLocation.id);
  }, [workforceList, scopedLocation]);

  // Locations scoped to a given organization, used by the Workforce
  // form/CSV-upload Location picker (filter client-side by organization_id).
  const locationsForOrg = (orgId: string) => allRegions.filter(r => String(r.organization_id) === orgId);

  const openModal = (type: ModalType, item?: any) => {
    setError(null);
    setModalType(type);
    setEditingId(item?.id ?? null);
    if (type === 'createWorkforce') {
      setWorkforceFormData({
        name: '', age: '', phone_number: '',
        organization_id: scopedOrg ? String(scopedOrg.id) : '',
        location_id: scopedLocation ? String(scopedLocation.id) : '',
      });
    } else if (type === 'editWorkforce' && item) {
      setWorkforceFormData({
        name: item.name || '',
        age: item.age ? String(item.age) : '',
        phone_number: item.phone_number || '',
        organization_id: item.organization_id ? String(item.organization_id) : '',
        location_id: item.location_id ? String(item.location_id) : '',
      });
    } else if (type === 'createRegion') {
      setRegionFormData({ name: '', expression: '', organization_id: scopedOrg ? String(scopedOrg.id) : '' });
    } else if (type === 'editRegion' && item) {
      setRegionFormData({ name: item.name || '', expression: item.expression || '', organization_id: item.organization_id ? String(item.organization_id) : '' });
    } else if (type === 'createOrganization') {
      setOrganizationFormData({ name: '', code: '' });
    } else if (type === 'editOrganization' && item) {
      setOrganizationFormData({ name: item.name || '', code: item.code || '' });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setModalType(null);
    setEditingId(null);
  };

  const handleCreateOrEditWorkforce = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const payload = {
        name: workforceFormData.name,
        age: Number(workforceFormData.age),
        phone_number: workforceFormData.phone_number,
        organization_id: Number(workforceFormData.organization_id),
        location_id: Number(workforceFormData.location_id),
      };
      const res = editingId
        ? await workforceApi.updateWorkforce(editingId, payload)
        : await workforceApi.createWorkforceMember(payload);
      if (!res.success) throw new Error((res as any).message || 'Failed to save workforce member');
      closeModal();
      fetchData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const openCsvModal = () => {
    setCsvFile(null);
    setCsvOrganizationId(scopedOrg ? String(scopedOrg.id) : '');
    setCsvLocationId(scopedLocation ? String(scopedLocation.id) : '');
    setCsvError(null);
    setCsvJob(null);
    setIsCsvModalOpen(true);
  };

  const closeCsvModal = () => {
    setIsCsvModalOpen(false);
    setCsvUploading(false);
  };

  // Polls the import job until it leaves "processing", same pattern as the
  // phone app's job-status polling for this same upload.
  const pollCsvJob = (jobId: number) => {
    const interval = setInterval(async () => {
      try {
        const res = await workforceApi.getWorkforceUploadJob(jobId);
        if (res.success) {
          setCsvJob(res.data);
          if (res.data.status !== 'processing') {
            clearInterval(interval);
            setCsvUploading(false);
            fetchData();
          }
        }
      } catch {
        clearInterval(interval);
        setCsvUploading(false);
      }
    }, 2000);
  };

  const handleUploadCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile || !csvOrganizationId || !csvLocationId) {
      setCsvError('Choose a file, an organization, and a branch.');
      return;
    }
    setCsvUploading(true);
    setCsvError(null);
    try {
      const res = await workforceApi.uploadWorkforceCsv(csvFile, Number(csvOrganizationId), Number(csvLocationId));
      if (!res.success) throw new Error((res as any).message || 'Upload failed');
      setCsvJob(res.data);
      pollCsvJob(res.data.id);
    } catch (err: any) {
      setCsvError(err.message);
      setCsvUploading(false);
    }
  };

  const handleCreateOrEditRegion = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const res = editingId
        ? await workforceApi.updateRegion(editingId, { name: regionFormData.name, expression: regionFormData.expression })
        : await workforceApi.createRegion({ name: regionFormData.name, expression: regionFormData.expression, organization_id: Number(regionFormData.organization_id) });
      if (!res.success) throw new Error((res as any).message || 'Failed to save location');
      closeModal();
      const regionRes = await workforceApi.getAllRegions();
      if (regionRes.success) setAllRegions(regionRes.data);
      fetchData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteRegion = async (item: ApiRegion) => {
    if (!window.confirm(`Delete ${item.name}? This cannot be undone.`)) return;
    try {
      const res = await workforceApi.deleteRegion(item.id);
      if (!res.success) throw new Error((res as any).message || 'Failed to delete location');
      const regionRes = await workforceApi.getAllRegions();
      if (regionRes.success) setAllRegions(regionRes.data);
      fetchData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateOrEditOrganization = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const res = editingId
        ? await workforceApi.updateOrganization(editingId, organizationFormData)
        : await workforceApi.createOrganization(organizationFormData);
      if (!res.success) throw new Error((res as any).message || 'Failed to save organization');
      closeModal();
      fetchData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteOrganization = async (item: ApiOrganization) => {
    if (!window.confirm(`Delete ${item.name}? This cannot be undone.`)) return;
    try {
      const res = await workforceApi.deleteOrganization(item.id);
      if (!res.success) throw new Error((res as any).message || 'Failed to delete organization');
      fetchData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const switchTab = (tab: Tab) => {
    setActiveTab(tab);
    setSearchText('');
    // Changing tabs from the sidebar (rather than drilling in) clears any
    // active drill-down scope.
    setScopedOrg(null);
    setScopedLocation(null);
  };

  const drillIntoOrganization = (org: ApiOrganization) => {
    setScopedOrg(org);
    setScopedLocation(null);
    setActiveTab('Locations');
    setSearchText('');
  };

  const drillIntoLocation = (loc: ApiRegion) => {
    setScopedLocation(loc);
    setActiveTab('Members');
    setSearchText('');
  };

  const addAction: Record<Tab, ModalType> = { Organizations: 'createOrganization', Locations: 'createRegion', Members: 'createWorkforce' };

  const breadcrumb = () => {
    if (activeTab === 'Locations' && scopedOrg) {
      return (
        <div className="flex items-center text-sm text-gray-500 mb-2">
          <button className="hover:text-gray-900" onClick={() => switchTab('Organizations')}>Organizations</button>
          <BreadcrumbArrow className="w-3.5 h-3.5 mx-1" />
          <span className="font-medium text-gray-700">{scopedOrg.name}</span>
        </div>
      );
    }
    if (activeTab === 'Members' && scopedLocation) {
      return (
        <div className="flex items-center text-sm text-gray-500 mb-2">
          <button className="hover:text-gray-900" onClick={() => switchTab('Organizations')}>Organizations</button>
          <BreadcrumbArrow className="w-3.5 h-3.5 mx-1" />
          <button className="hover:text-gray-900" onClick={() => { setActiveTab('Locations'); setScopedLocation(null); }}>
            {scopedOrg ? scopedOrg.name : 'Locations'}
          </button>
          <BreadcrumbArrow className="w-3.5 h-3.5 mx-1" />
          <span className="font-medium text-gray-700">{scopedLocation.name}</span>
        </div>
      );
    }
    return null;
  };

  const itemIcon = activeTab === 'Members' ? Users : activeTab === 'Locations' ? MapPin : Building;
  const singular = activeTab.slice(0, -1);
  const PRIMARY = '#4F46E5';

  type Row = { key: number; title: string; sub: string; badge: string; onOpen?: () => void; onEdit: () => void; onDelete?: () => void };
  const rows: Row[] =
    activeTab === 'Members'
      ? visibleWorkforce.map((item) => ({
          key: item.id,
          title: item.name || 'Unnamed',
          sub: `${item.label || ''}${item.phone_number ? ' · ' + item.phone_number : ''}`,
          // The phone reads is_active, which the server never sends (so it always
          // shows IDLE there). A member holding an ID label is the real "active".
          badge: (item as any).is_active ?? !!item.label ? 'ACTIVE' : 'IDLE',
          onEdit: () => openModal('editWorkforce', item),
        }))
      : activeTab === 'Organizations'
      ? organizationsList.map((item) => ({
          key: item.id,
          title: item.name || 'Unnamed',
          sub: item.code || 'Standard force unit',
          badge: 'OPERATIONAL',
          onOpen: () => drillIntoOrganization(item),
          onEdit: () => openModal('editOrganization', item),
          onDelete: () => handleDeleteOrganization(item),
        }))
      : visibleLocations.map((item) => ({
          key: item.id,
          title: item.name || 'Unnamed',
          sub: item.expression,
          badge: 'OPERATIONAL',
          onOpen: () => drillIntoLocation(item),
          onEdit: () => openModal('editRegion', item),
          onDelete: () => handleDeleteRegion(item),
        }));

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="max-w-3xl p-6 space-y-4">
        {breadcrumb()}

        <div className="flex items-center gap-4">
          <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center"><Building className="w-6 h-6 text-indigo-600" /></span>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Force Structure</h1>
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Organization &amp; Location Control</p>
          </div>
        </div>

        <div className="flex gap-2">
          {(['Organizations', 'Locations', 'Members'] as Tab[]).map((tab) => (
            <button key={tab} onClick={() => switchTab(tab)} aria-label={`${tab} tab`}
              className={`flex-1 py-2.5 rounded-xl border text-sm font-bold ${activeTab === tab ? 'text-white border-indigo-600' : 'bg-white text-gray-500 border-gray-200'}`}
              style={activeTab === tab ? { backgroundColor: PRIMARY } : undefined}>
              {tab}
            </button>
          ))}
        </div>

        <button onClick={() => openModal(addAction[activeTab])} aria-label={`Register new ${singular}`}
          className="w-full flex items-center justify-between bg-white border border-gray-200 rounded-2xl p-4 text-left hover:border-gray-300">
          <span>
            <span className="block text-base font-bold text-gray-900">Register New {singular}</span>
            <span className="block text-sm text-gray-500">Expand the force structure</span>
          </span>
          <span className="w-10 h-10 rounded-full flex items-center justify-center" style={{ backgroundColor: PRIMARY }}><Plus className="w-6 h-6 text-white" /></span>
        </button>

        {activeTab === 'Members' && (
          <button onClick={openCsvModal} className="flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:underline">
            <Upload className="w-4 h-4" /> Upload CSV
          </button>
        )}

        {isSearchableTab && (
          <div className="relative">
            <Search className="w-[18px] h-[18px] absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              type="text"
              placeholder={`Search ${activeTab.toLowerCase()}...`}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="w-full pl-10 pr-9 py-3 bg-white border border-gray-200 rounded-xl text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {searchText && (
              <button onClick={() => setSearchText('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500"><X className="w-[18px] h-[18px]" /></button>
            )}
          </div>
        )}

        {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{error}</div>}

        {loading ? (
          <div className="flex justify-center items-center h-40"><Loader2 className="h-8 w-8 animate-spin text-indigo-600" /></div>
        ) : rows.length === 0 ? (
          <p className="text-center text-sm text-gray-500 mt-6">
            {error
              ? `Failed to load ${activeTab.toLowerCase()}. Please try again shortly.`
              : debouncedSearch ? `No ${activeTab.toLowerCase()} match "${debouncedSearch}"` : `No ${activeTab.toLowerCase()} found`}
          </p>
        ) : rows.map((r) => {
          const Icon = itemIcon;
          return (
            <div key={r.key} onClick={r.onOpen} role={r.onOpen ? 'button' : undefined} aria-label={r.onOpen ? `Open ${r.title}` : undefined}
              className={`flex items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl p-4 ${r.onOpen ? 'cursor-pointer hover:border-gray-300' : ''}`}>
              <div className="flex items-center gap-3 min-w-0">
                <Icon className="w-[22px] h-[22px] text-gray-500 flex-shrink-0" />
                <div className="min-w-0">
                  <div className="text-base font-semibold text-gray-900 truncate">{r.title}</div>
                  <div className="text-xs text-gray-500">{r.sub}</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                <button onClick={r.onEdit} aria-label={`Edit ${r.title}`} className="text-indigo-600 hover:text-indigo-800"><Pencil className="w-5 h-5" /></button>
                {r.onDelete && (
                  <button onClick={r.onDelete} aria-label={`Delete ${r.title}`} className="text-red-500 hover:text-red-700"><Trash2 className="w-5 h-5" /></button>
                )}
                <span className="text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">{r.badge}</span>
              </div>
            </div>
          );
        })}

        {isSearchableTab && totalCount > 0 && (
          <div className="flex items-center justify-between pt-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} aria-label="Previous page"
              className="flex items-center gap-1 p-2 text-[13px] font-bold text-indigo-600 disabled:opacity-50 disabled:text-gray-500">
              <ChevronLeft className="w-4 h-4" /> Prev
            </button>
            <span className="text-xs text-gray-500">Page {page} of {totalPages}</span>
            <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} aria-label="Next page"
              className="flex items-center gap-1 p-2 text-[13px] font-bold text-indigo-600 disabled:opacity-50 disabled:text-gray-500">
              Next <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
      {/* --- Modals --- */}
      {isModalOpen && (modalType === 'createWorkforce' || modalType === 'editWorkforce') && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">{editingId ? 'Edit Workforce Member' : 'Add Workforce Member'}</h3>
              <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
            </div>
            {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
            <form onSubmit={handleCreateOrEditWorkforce} className="space-y-4">
              <Input
              className="bg-white border-gray-300 text-gray-900" label="Full name" name="name" value={workforceFormData.name} onChange={(e) => setWorkforceFormData({ ...workforceFormData, name: e.target.value })} required />
              <Input
              className="bg-white border-gray-300 text-gray-900" label="Age" name="age" type="number" inputMode="numeric" value={workforceFormData.age} onChange={(e) => setWorkforceFormData({ ...workforceFormData, age: e.target.value })} required />
              <Input
              className="bg-white border-gray-300 text-gray-900" type="tel" inputMode="tel" label="Phone number" name="phone_number" value={workforceFormData.phone_number} onChange={(e) => setWorkforceFormData({ ...workforceFormData, phone_number: e.target.value })} required />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Organization</label>
                <select
                  value={workforceFormData.organization_id}
                  onChange={(e) => setWorkforceFormData({ ...workforceFormData, organization_id: e.target.value, location_id: '' })}
                  required
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="" disabled>Select an organization</option>
                  {allOrganizations.map(o => (<option key={o.id} value={o.id}>{o.name}</option>))}
                  {scopedOrg && !allOrganizations.some(o => o.id === scopedOrg.id) && (
                    <option value={scopedOrg.id}>{scopedOrg.name}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Branch</label>
                <select
                  value={workforceFormData.location_id}
                  onChange={(e) => setWorkforceFormData({ ...workforceFormData, location_id: e.target.value })}
                  required
                  disabled={!workforceFormData.organization_id}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100"
                >
                  <option value="" disabled>{workforceFormData.organization_id ? 'Select a branch' : 'Select an organization first'}</option>
                  {locationsForOrg(workforceFormData.organization_id).map(r => (<option key={r.id} value={r.id}>{r.name}</option>))}
                </select>
              </div>
              <div className="mt-6 flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={closeModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} {editingId ? 'Save' : 'Create'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isModalOpen && (modalType === 'createRegion' || modalType === 'editRegion') && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">{editingId ? 'Edit Location' : 'Create New Location'}</h3>
              <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
            </div>
            {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
            <form onSubmit={handleCreateOrEditRegion} className="space-y-4">
              {!editingId && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Organization</label>
                  <select
                    value={regionFormData.organization_id}
                    onChange={(e) => setRegionFormData({ ...regionFormData, organization_id: e.target.value })}
                    required
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="" disabled>Select an organization</option>
                    {allOrganizations.map(o => (<option key={o.id} value={o.id}>{o.name}</option>))}
                    {scopedOrg && !allOrganizations.some(o => o.id === scopedOrg.id) && (
                      <option value={scopedOrg.id}>{scopedOrg.name}</option>
                    )}
                  </select>
                </div>
              )}
              <Input
              className="bg-white border-gray-300 text-gray-900" label="Location Name" name="name" value={regionFormData.name} onChange={(e) => setRegionFormData({ ...regionFormData, name: e.target.value })} required />
              <Input
              className="bg-white border-gray-300 text-gray-900" label="Identifier Code" name="expression" value={regionFormData.expression} onChange={(e) => setRegionFormData({ ...regionFormData, expression: e.target.value })} required />
              <div className="mt-6 flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={closeModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} {editingId ? 'Save' : 'Create'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isModalOpen && (modalType === 'createOrganization' || modalType === 'editOrganization') && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">{editingId ? 'Edit Organization' : 'Create New Organization'}</h3>
              <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
            </div>
            {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
            <form onSubmit={handleCreateOrEditOrganization} className="space-y-4">
              <Input
              className="bg-white border-gray-300 text-gray-900" label="Organization Name" name="name" value={organizationFormData.name} onChange={(e) => setOrganizationFormData({ ...organizationFormData, name: e.target.value })} required />
              <Input
              className="bg-white border-gray-300 text-gray-900" label="Code" name="code" value={organizationFormData.code} onChange={(e) => setOrganizationFormData({ ...organizationFormData, code: e.target.value })} required />
              <div className="mt-6 flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={closeModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} {editingId ? 'Save' : 'Create'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
      {isCsvModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Upload Workforce CSV</h3>
              <Button variant="ghost" size="sm" onClick={closeCsvModal}><X className="w-4 h-4" /></Button>
            </div>
            {csvError && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{csvError}</div>}
            {csvJob ? (
              <div className="space-y-3">
                <div className="text-sm text-gray-700">
                  Status: <span className="font-medium">{csvJob.status}</span>
                </div>
                {csvJob.status === 'processing' ? (
                  <div className="flex items-center gap-2 text-sm text-gray-600"><Loader2 className="h-4 w-4 animate-spin" /> Processing {csvJob.processed} of {csvJob.total}â€¦</div>
                ) : (
                  <div className="text-sm text-gray-700 space-y-1">
                    <div>Total rows: {csvJob.total}</div>
                    <div className="text-emerald-700">Added: {csvJob.success_count}</div>
                    {csvJob.failed_count > 0 && <div className="text-red-700">Failed: {csvJob.failed_count}</div>}
                    {csvJob.error && <div className="text-red-700">{csvJob.error}</div>}
                  </div>
                )}
                <div className="flex justify-end">
                  <Button type="button" variant="outline" onClick={closeCsvModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Close</Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleUploadCsv} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Organization</label>
                  <select
                    value={csvOrganizationId}
                    onChange={(e) => setCsvOrganizationId(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="" disabled>Select an organization</option>
                    {allOrganizations.map(o => (<option key={o.id} value={o.id}>{o.name}</option>))}
                    {scopedOrg && !allOrganizations.some(o => o.id === scopedOrg.id) && (
                      <option value={scopedOrg.id}>{scopedOrg.name}</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Branch</label>
                  <select
                    value={csvLocationId}
                    onChange={(e) => setCsvLocationId(e.target.value)}
                    required
                    disabled={!csvOrganizationId}
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100"
                  >
                    <option value="" disabled>{csvOrganizationId ? 'Select a branch' : 'Select an organization first'}</option>
                    {locationsForOrg(csvOrganizationId).map(r => (<option key={r.id} value={r.id}>{r.name}</option>))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">CSV File</label>
                  <input type="file" accept=".csv,text/csv" onChange={(e) => setCsvFile(e.target.files?.[0] || null)} required className="w-full text-sm" />
                </div>
                <div className="mt-6 flex justify-end space-x-3">
                  <Button type="button" variant="outline" onClick={closeCsvModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                  <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={csvUploading}>
                    {csvUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />} Upload
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default WorkforceManagement;
