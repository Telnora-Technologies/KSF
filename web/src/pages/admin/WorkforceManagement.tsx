import React, { useState, useEffect, useMemo } from 'react';
import {
  Briefcase,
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
  Upload,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  workforceApi,
  ApiWorkforce,
  ApiDepartment,
  ApiRegion,
  ApiOrganization,
  ApiBulkImportJob,
} from '../../services/api';

const PAGE_SIZE = 20;

type Tab = 'Organizations' | 'Locations' | 'Departments' | 'Members';
type ModalType =
  | 'createWorkforce' | 'editWorkforce'
  | 'createDepartment' | 'editDepartment'
  | 'createRegion' | 'editRegion'
  | 'createOrganization' | 'editOrganization'
  | null;

// Mirrors frontend/src/features/admin/screens/ManageStructureScreen.tsx (list,
// search, page, edit, delete for all four) plus AddWorkforceScreen.tsx /
// EditWorkforceScreen.tsx (the real create/edit payload shape: age as a
// number, department_id AND location_id, no "workforce_state" field - that
// field never existed on the real backend).
const WorkforceManagement: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('Members');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [workforceList, setWorkforceList] = useState<ApiWorkforce[]>([]);
  const [departmentsList, setDepartmentsList] = useState<ApiDepartment[]>([]);
  const [regionsList, setRegionsList] = useState<ApiRegion[]>([]);
  const [organizationsList, setOrganizationsList] = useState<ApiOrganization[]>([]);
  const [allDepartments, setAllDepartments] = useState<ApiDepartment[]>([]);
  const [allRegions, setAllRegions] = useState<ApiRegion[]>([]);
  const [totalCount, setTotalCount] = useState(0);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<ModalType>(null);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [workforceFormData, setWorkforceFormData] = useState({ name: '', age: '', phone_number: '', department_id: '', location_id: '' });
  const [departmentFormData, setDepartmentFormData] = useState({ name: '', expression: '' });
  const [regionFormData, setRegionFormData] = useState({ name: '', expression: '' });
  const [organizationFormData, setOrganizationFormData] = useState({ name: '', code: '' });

  // --- Workforce CSV bulk upload (mirrors DepartmentMembersScreen.tsx's
  // pickAndUploadCsv on the phone - never existed on web before this) ---
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvDepartmentId, setCsvDepartmentId] = useState('');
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

  // Departments and Locations are always loaded in full (small reference
  // lists), used to populate the pickers in the Workforce/Department forms
  // regardless of which tab is active.
  useEffect(() => {
    (async () => {
      try {
        const [deptRes, regionRes] = await Promise.all([
          workforceApi.getAllDepartments(),
          workforceApi.getAllRegions(),
        ]);
        if (deptRes.success) setAllDepartments(deptRes.data);
        if (regionRes.success) setAllRegions(regionRes.data);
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
      } else if (activeTab === 'Departments') {
        const res = await workforceApi.searchDepartments({ page, limit: PAGE_SIZE, search: debouncedSearch || undefined });
        if (!res.success) throw new Error('Failed to fetch departments');
        setDepartmentsList(res.data.departments);
        setTotalCount(res.data.total);
      } else if (activeTab === 'Organizations') {
        const res = await workforceApi.searchOrganizations({ page, limit: PAGE_SIZE, search: debouncedSearch || undefined });
        if (!res.success) throw new Error('Failed to fetch organizations');
        setOrganizationsList(res.data.organizations);
        setTotalCount(res.data.total);
      } else {
        const res = await workforceApi.getAllRegions();
        if (!res.success) throw new Error('Failed to fetch regions');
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

  // Locations render as a parent/child tree (COUNTRY -> STATE -> CITY ->
  // OPERATIONAL_REGION), same as the phone app - it's reference data, not a
  // browsable list, so it isn't paginated.
  const locationTree = useMemo(() => {
    const byParent = new Map<number | null, ApiRegion[]>();
    for (const loc of regionsList) {
      const key = loc.parent_id ?? null;
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key)!.push(loc);
    }
    const result: Array<ApiRegion & { depth: number }> = [];
    const visit = (parentId: number | null, depth: number) => {
      for (const child of byParent.get(parentId) || []) {
        result.push({ ...child, depth });
        visit(child.id, depth + 1);
      }
    };
    visit(null, 0);
    return result.length ? result : regionsList.map(r => ({ ...r, depth: 0 }));
  }, [regionsList]);

  const getDepartmentName = (deptId: number) => allDepartments.find(d => d.id === deptId)?.name || 'N/A';

  const openModal = (type: ModalType, item?: any) => {
    setError(null);
    setModalType(type);
    setEditingId(item?.id ?? null);
    if (type === 'createWorkforce') {
      setWorkforceFormData({ name: '', age: '', phone_number: '', department_id: '', location_id: '' });
    } else if (type === 'editWorkforce' && item) {
      setWorkforceFormData({
        name: item.name || '',
        age: item.age ? String(item.age) : '',
        phone_number: item.phone_number || '',
        department_id: item.department_id ? String(item.department_id) : '',
        location_id: item.location_id ? String(item.location_id) : '',
      });
    } else if (type === 'createDepartment') {
      setDepartmentFormData({ name: '', expression: '' });
    } else if (type === 'editDepartment' && item) {
      setDepartmentFormData({ name: item.name || '', expression: item.expression || '' });
    } else if (type === 'createRegion') {
      setRegionFormData({ name: '', expression: '' });
    } else if (type === 'editRegion' && item) {
      setRegionFormData({ name: item.name || '', expression: item.expression || '' });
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
        department_id: Number(workforceFormData.department_id),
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
    setCsvDepartmentId('');
    setCsvLocationId('');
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
    if (!csvFile || !csvDepartmentId || !csvLocationId) {
      setCsvError('Choose a file, a department, and a branch.');
      return;
    }
    setCsvUploading(true);
    setCsvError(null);
    try {
      const res = await workforceApi.uploadWorkforceCsv(csvFile, Number(csvDepartmentId), Number(csvLocationId));
      if (!res.success) throw new Error((res as any).message || 'Upload failed');
      setCsvJob(res.data);
      pollCsvJob(res.data.id);
    } catch (err: any) {
      setCsvError(err.message);
      setCsvUploading(false);
    }
  };

  const handleDeleteWorkforce = async (item: ApiWorkforce) => {
    if (!window.confirm(`Delete ${item.name}? This cannot be undone.`)) return;
    try {
      const res = await workforceApi.deleteWorkforce(item.id);
      if (!res.success) throw new Error('Failed to delete');
      fetchData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateOrEditDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const res = editingId
        ? await workforceApi.updateDepartment(editingId, departmentFormData)
        : await workforceApi.createDepartment(departmentFormData);
      if (!res.success) throw new Error((res as any).message || 'Failed to save department');
      closeModal();
      fetchData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteDepartment = async (item: ApiDepartment) => {
    if (!window.confirm(`Delete ${item.name}? This cannot be undone.`)) return;
    try {
      const res = await workforceApi.deleteDepartment(item.id);
      if (!res.success) throw new Error((res as any).message || 'Failed to delete department');
      fetchData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateOrEditRegion = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const res = editingId
        ? await workforceApi.updateRegion(editingId, regionFormData)
        : await workforceApi.createRegion(regionFormData);
      if (!res.success) throw new Error((res as any).message || 'Failed to save region');
      closeModal();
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
      if (!res.success) throw new Error((res as any).message || 'Failed to delete region');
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

  const tabIcons: Record<Tab, any> = { Organizations: Building, Locations: MapPin, Departments: Briefcase, Members: Users };
  const addLabel: Record<Tab, string> = { Organizations: 'New Organization', Locations: 'New Region', Departments: 'New Department', Members: 'New Workforce' };
  const addAction: Record<Tab, ModalType> = { Organizations: 'createOrganization', Locations: 'createRegion', Departments: 'createDepartment', Members: 'createWorkforce' };

  const renderTable = () => {
    if (activeTab === 'Members') {
      return (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          <div className="grid grid-cols-7 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
            <div className="col-span-2">Name</div>
            <div>Age</div>
            <div>Phone</div>
            <div>Department</div>
            <div>ID / Status</div>
            <div>Actions</div>
          </div>
          <div className="divide-y divide-gray-200">
            {workforceList.map(item => (
              <div key={item.id} className="grid grid-cols-7 gap-4 px-4 py-3 items-center">
                <div className="col-span-2 text-sm font-medium text-gray-900">{item.name}</div>
                <div className="text-sm text-gray-600">{item.age}</div>
                <div className="text-sm text-gray-600">{item.phone_number}</div>
                <div className="text-sm text-gray-600">{getDepartmentName(item.department_id)}</div>
                <div className="text-sm text-gray-600">{item.label || '—'}</div>
                <div className="flex items-center gap-3">
                  <button onClick={() => openModal('editWorkforce', item)} aria-label={`Edit ${item.name}`} className="text-blue-600 hover:text-blue-800"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => handleDeleteWorkforce(item)} aria-label={`Delete ${item.name}`} className="text-red-600 hover:text-red-800"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
            {!loading && workforceList.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-gray-500 italic">{debouncedSearch ? `No members match "${debouncedSearch}"` : 'No workforce members found'}</div>
            )}
          </div>
        </div>
      );
    }
    if (activeTab === 'Departments') {
      return (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          <div className="grid grid-cols-4 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
            <div>Name</div><div>Expression</div><div>Creator</div><div>Actions</div>
          </div>
          <div className="divide-y divide-gray-200">
            {departmentsList.map(item => (
              <div key={item.id} className="grid grid-cols-4 gap-4 px-4 py-3 items-center">
                <div className="text-sm font-medium text-gray-900">{item.name}</div>
                <div className="text-sm text-gray-600">{item.expression}</div>
                <div className="text-sm text-gray-600">{item.creator?.user_name || 'N/A'}</div>
                <div className="flex items-center gap-3">
                  <button onClick={() => openModal('editDepartment', item)} aria-label={`Edit ${item.name}`} className="text-blue-600 hover:text-blue-800"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => handleDeleteDepartment(item)} aria-label={`Delete ${item.name}`} className="text-red-600 hover:text-red-800"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
            {!loading && departmentsList.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-gray-500 italic">{debouncedSearch ? `No departments match "${debouncedSearch}"` : 'No departments found'}</div>
            )}
          </div>
        </div>
      );
    }
    if (activeTab === 'Organizations') {
      return (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          <div className="grid grid-cols-4 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
            <div>Name</div><div>Code</div><div>Issued IDs</div><div>Actions</div>
          </div>
          <div className="divide-y divide-gray-200">
            {organizationsList.map(item => (
              <div key={item.id} className="grid grid-cols-4 gap-4 px-4 py-3 items-center">
                <div className="text-sm font-medium text-gray-900">{item.name}</div>
                <div className="text-sm text-gray-600">{item.code}</div>
                <div className="text-sm text-gray-600">{item.issued_count ?? 0}</div>
                <div className="flex items-center gap-3">
                  <button onClick={() => openModal('editOrganization', item)} aria-label={`Edit ${item.name}`} className="text-blue-600 hover:text-blue-800"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => handleDeleteOrganization(item)} aria-label={`Delete ${item.name}`} className="text-red-600 hover:text-red-800"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
            {!loading && organizationsList.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-gray-500 italic">{debouncedSearch ? `No organizations match "${debouncedSearch}"` : 'No organizations found'}</div>
            )}
          </div>
        </div>
      );
    }
    // Locations - tree, no pagination, matching the phone app.
    return (
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
        <div className="grid grid-cols-4 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
          <div>Name</div><div>Type</div><div>Expression</div><div>Actions</div>
        </div>
        <div className="divide-y divide-gray-200">
          {locationTree.map(item => (
            <div key={item.id} className="grid grid-cols-4 gap-4 px-4 py-3 items-center" style={{ paddingLeft: `${1 + item.depth * 1.25}rem` }}>
              <div className="text-sm font-medium text-gray-900">{item.name}</div>
              <div className="text-sm text-gray-600">{item.type?.replace('_', ' ') || ''}</div>
              <div className="text-sm text-gray-600">{item.expression}</div>
              <div className="flex items-center gap-3">
                <button onClick={() => openModal('editRegion', item)} aria-label={`Edit ${item.name}`} className="text-blue-600 hover:text-blue-800"><Pencil className="w-4 h-4" /></button>
                <button onClick={() => handleDeleteRegion(item)} aria-label={`Delete ${item.name}`} className="text-red-600 hover:text-red-800"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          ))}
          {!loading && locationTree.length === 0 && (
            <div className="px-4 py-8 text-center text-sm text-gray-500 italic">No regions found</div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full overflow-hidden">
      <div className="w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0 overflow-y-auto">
        <div className="mb-6">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">WORKFORCE MGMT</div>
          <div className="space-y-1">
            {(['Organizations', 'Locations', 'Departments', 'Members'] as Tab[]).map((tab) => {
              const Icon = tabIcons[tab];
              return (
                <button
                  key={tab}
                  onClick={() => { setActiveTab(tab); setSearchText(''); }}
                  className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${activeTab === tab ? 'bg-gray-100 text-gray-900 font-medium' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'}`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-sm">{tab}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex-1 p-6 bg-gray-50 overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-2xl font-bold text-gray-900">{activeTab}</h1>
          <div className="flex items-center gap-3">
            {activeTab === 'Members' && (
              <Button variant="outline" className="text-gray-700 border-gray-300 hover:bg-gray-50" onClick={openCsvModal}>
                <Upload className="w-4 h-4 mr-2" /> Upload CSV
              </Button>
            )}
            <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => openModal(addAction[activeTab])}>
              <Plus className="w-4 h-4 mr-2" /> {addLabel[activeTab]}
            </Button>
          </div>
        </div>

        {isSearchableTab && (
          <div className="relative mb-4 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder={`Search ${activeTab.toLowerCase()}...`}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 text-sm"
            />
          </div>
        )}

        {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{error}</div>}

        {loading ? (
          <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>
        ) : renderTable()}

        {isSearchableTab && totalCount > 0 && (
          <div className="flex items-center justify-between mt-4">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-md border border-gray-300 disabled:opacity-50"
            >
              <ChevronLeft className="w-4 h-4" /> Prev
            </button>
            <span className="text-sm text-gray-600">Page {page} of {totalPages}</span>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-md border border-gray-300 disabled:opacity-50"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* --- Modals --- */}
      {isModalOpen && (modalType === 'createWorkforce' || modalType === 'editWorkforce') && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">{editingId ? 'Edit Workforce Member' : 'Add Workforce Member'}</h3>
              <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
            </div>
            {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
            <form onSubmit={handleCreateOrEditWorkforce} className="space-y-4">
              <Input label="Full name" name="name" value={workforceFormData.name} onChange={(e) => setWorkforceFormData({ ...workforceFormData, name: e.target.value })} required />
              <Input label="Age" name="age" type="number" value={workforceFormData.age} onChange={(e) => setWorkforceFormData({ ...workforceFormData, age: e.target.value })} required />
              <Input label="Phone number" name="phone_number" value={workforceFormData.phone_number} onChange={(e) => setWorkforceFormData({ ...workforceFormData, phone_number: e.target.value })} required />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Branch</label>
                <select value={workforceFormData.location_id} onChange={(e) => setWorkforceFormData({ ...workforceFormData, location_id: e.target.value })} required className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500">
                  <option value="" disabled>Select a branch</option>
                  {allRegions.map(r => (<option key={r.id} value={r.id}>{r.name}</option>))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
                <select value={workforceFormData.department_id} onChange={(e) => setWorkforceFormData({ ...workforceFormData, department_id: e.target.value })} required className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500">
                  <option value="" disabled>Select a department</option>
                  {allDepartments.map(d => (<option key={d.id} value={d.id}>{d.name}</option>))}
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

      {isModalOpen && (modalType === 'createDepartment' || modalType === 'editDepartment') && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">{editingId ? 'Edit Department' : 'Create New Department'}</h3>
              <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
            </div>
            {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
            <form onSubmit={handleCreateOrEditDepartment} className="space-y-4">
              <Input label="Department Name" name="name" value={departmentFormData.name} onChange={(e) => setDepartmentFormData({ ...departmentFormData, name: e.target.value })} required />
              <Input label="Expression" name="expression" value={departmentFormData.expression} onChange={(e) => setDepartmentFormData({ ...departmentFormData, expression: e.target.value })} required />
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
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">{editingId ? 'Edit Region' : 'Create New Region'}</h3>
              <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
            </div>
            {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
            <form onSubmit={handleCreateOrEditRegion} className="space-y-4">
              <Input label="Region Name" name="name" value={regionFormData.name} onChange={(e) => setRegionFormData({ ...regionFormData, name: e.target.value })} required />
              <Input label="Expression" name="expression" value={regionFormData.expression} onChange={(e) => setRegionFormData({ ...regionFormData, expression: e.target.value })} required />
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
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">{editingId ? 'Edit Organization' : 'Create New Organization'}</h3>
              <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
            </div>
            {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
            <form onSubmit={handleCreateOrEditOrganization} className="space-y-4">
              <Input label="Organization Name" name="name" value={organizationFormData.name} onChange={(e) => setOrganizationFormData({ ...organizationFormData, name: e.target.value })} required />
              <Input label="Code" name="code" value={organizationFormData.code} onChange={(e) => setOrganizationFormData({ ...organizationFormData, code: e.target.value })} required />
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
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto">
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
                  <div className="flex items-center gap-2 text-sm text-gray-600"><Loader2 className="h-4 w-4 animate-spin" /> Processing {csvJob.processed} of {csvJob.total}…</div>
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
                  <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
                  <select value={csvDepartmentId} onChange={(e) => setCsvDepartmentId(e.target.value)} required className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500">
                    <option value="" disabled>Select a department</option>
                    {allDepartments.map(d => (<option key={d.id} value={d.id}>{d.name}</option>))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Branch</label>
                  <select value={csvLocationId} onChange={(e) => setCsvLocationId(e.target.value)} required className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500">
                    <option value="" disabled>Select a branch</option>
                    {allRegions.map(r => (<option key={r.id} value={r.id}>{r.name}</option>))}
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
