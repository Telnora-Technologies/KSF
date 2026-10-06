import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Users,
  Building,
  MapPin,
  Plus,
  Loader2,
  X,
  Search,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Upload,
  UploadCloud,
  UserPlus,
  Map as MapIcon,
  ArrowLeft,
  CloudOff,
  Download,
  FileText,
} from 'lucide-react';
import {
  workforceApi,
  ApiWorkforce,
  ApiRegion,
  ApiOrganization,
  ApiBulkImportJob,
} from '../../services/api';

import { workforceToRows, downloadWorkforceCsv, openPrintWindow, printWorkforceTable } from '../../utils/workforceExport';

const PAGE_SIZE = 20;
const PRIMARY = '#4F46E5';

type Tab = 'Organizations' | 'Locations' | 'Members';
type ModalType =
  | 'createWorkforce' | 'editWorkforce'
  | 'createRegion' | 'editRegion'
  | 'createOrganization' | 'editOrganization'
  | null;

const INPUT_CLASS = 'w-full px-4 py-3 bg-white border border-gray-200 rounded-xl text-[15px] text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-100';
const SUBMIT_CLASS = 'w-full flex items-center justify-center gap-2.5 text-white font-black text-base tracking-wider uppercase p-[18px] rounded-2xl disabled:opacity-60';

// --- Person rules: same as frontend/src/utils/workforcePerson.ts (and the
// server, pkg/workforce/model/person.go) so the Admin sees the reason before
// anything is sent. ---
const MIN_AGE = 1;
const MAX_AGE = 120;

const normalizePhone = (raw: string): string => {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/[^0-9]/g, '');
  return (trimmed.startsWith('+') ? '+' : '') + digits;
};

const personProblem = (input: { name: string; age: string; phone: string }): string | null => {
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name) return 'Name is required.';
  const nameLength = Array.from(name).length;
  if (nameLength < 2 || nameLength > 120) return 'Name must be 2 to 120 characters.';

  const ageText = input.age.trim();
  if (!/^[0-9]+$/.test(ageText)) return `Age must be a number from ${MIN_AGE} to ${MAX_AGE}.`;
  const age = parseInt(ageText, 10);
  if (age < MIN_AGE || age > MAX_AGE) return `Age must be a number from ${MIN_AGE} to ${MAX_AGE}.`;

  const rawPhone = input.phone.trim();
  const digits = normalizePhone(rawPhone).replace('+', '');
  if (digits.length < 7 || digits.length > 15) return 'Phone number must have 7 to 15 digits.';
  if (!/^\+?[0-9 ().-]+$/.test(rawPhone)) return 'Phone number can only contain digits, spaces, dashes and a leading +.';
  return null;
};

const personPayload = (input: { name: string; age: string; phone: string }) => ({
  name: input.name.trim().replace(/\s+/g, ' '),
  age: parseInt(input.age.trim(), 10),
  phone_number: normalizePhone(input.phone),
});

type Notice = { kind: 'success' | 'error'; title: string; text: string } | null;

// Mirrors the phone's Force Structure family: ManageStructureScreen (tabs, list,
// search, page, edit, delete), AddOrganizationScreen, AddRegionScreen (the
// replacement for the retired AddDepartmentScreen), AddWorkforceScreen,
// RegionDepartmentsScreen (an organization's Locations) and
// DepartmentMembersScreen (a Location's members, with CSV upload and revoke),
// plus the Edit Organization / Edit Location / Edit Person screens. Workforce =
// outside people the organisation manages, not app users.
const WorkforceManagement: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('Organizations');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [workforceList, setWorkforceList] = useState<ApiWorkforce[]>([]);
  const [regionsList, setRegionsList] = useState<ApiRegion[]>([]);
  const [organizationsList, setOrganizationsList] = useState<ApiOrganization[]>([]);
  const [allRegions, setAllRegions] = useState<ApiRegion[]>([]);
  const [allOrganizations, setAllOrganizations] = useState<ApiOrganization[]>([]);
  const [regionsLoading, setRegionsLoading] = useState(true);
  const [regionsFailed, setRegionsFailed] = useState(false);
  const [totalCount, setTotalCount] = useState(0);

  // A Location's members (RegionDepartments -> DepartmentMembers on the phone).
  const [locationMembers, setLocationMembers] = useState<ApiWorkforce[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<ModalType>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingMeta, setEditingMeta] = useState<{ label: string; issuedCount: number }>({ label: '', issuedCount: 0 });

  const [workforceFormData, setWorkforceFormData] = useState({ name: '', age: '', phone: '', organization_id: '', location_id: '' });
  const [regionFormData, setRegionFormData] = useState({ name: '', expression: '', organization_id: '' });
  const [organizationFormData, setOrganizationFormData] = useState({ name: '', code: '' });

  // Drill-down: Organizations -> tap an org -> its Locations screen -> tap a
  // Location -> its Members screen. Tapping a row on the Locations tab opens
  // that Location's members directly (membersFromOrg = false).
  const [scopedOrg, setScopedOrg] = useState<{ id: number; name: string } | null>(null);
  const [scopedLocation, setScopedLocation] = useState<ApiRegion | null>(null);
  const [membersFromOrg, setMembersFromOrg] = useState(false);

  // --- Workforce CSV bulk upload (mirrors DepartmentMembersScreen.tsx's
  // pickAndUploadCsv on the phone). Inside a Location the organization and
  // location are fixed, so the file is uploaded straight away; from the main
  // Members tab (web-only) a small dialog asks for the organization and branch. ---
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvOrganizationId, setCsvOrganizationId] = useState('');
  const [csvLocationId, setCsvLocationId] = useState('');
  const [csvUploading, setCsvUploading] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvJob, setCsvJob] = useState<ApiBulkImportJob | null>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const csvPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const screen: 'main' | 'locations' | 'members' = scopedLocation ? 'members' : scopedOrg ? 'locations' : 'main';
  const isSearchableTab = activeTab !== 'Locations';

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchText.trim()), 350);
    return () => clearTimeout(t);
  }, [searchText]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, activeTab]);

  useEffect(() => () => {
    if (csvPollRef.current) clearInterval(csvPollRef.current);
  }, []);

  const reloadReferenceLists = async () => {
    try {
      const [regionRes, orgRes] = await Promise.all([
        workforceApi.getAllRegions(),
        workforceApi.getOrganizations(),
      ]);
      if (regionRes.success) setAllRegions(regionRes.data);
      if (orgRes.success) setAllOrganizations(orgRes.data);
      setRegionsFailed(!regionRes.success);
    } catch {
      setRegionsFailed(true);
    } finally {
      setRegionsLoading(false);
    }
  };

  // Locations and Organizations are always loaded in full (small reference
  // lists), used for the pickers in the forms and the organization's Locations screen.
  useEffect(() => {
    reloadReferenceLists();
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

  const loadLocationMembers = async (showSpinner = true) => {
    if (showSpinner) setMembersLoading(true);
    try {
      const res = await workforceApi.getAllWorkforce();
      if (res.success) setLocationMembers(res.data);
    } catch {
      // The list simply stays as it was; the empty state is shown.
    } finally {
      setMembersLoading(false);
    }
  };

  useEffect(() => {
    if (scopedLocation) loadLocationMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedLocation?.id]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  // Revoked (inactive) people are kept on the server for ID history but aren't
  // current members, so they don't belong in a Location's list.
  const membersOfLocation = useMemo(() => {
    if (!scopedLocation) return [];
    return locationMembers.filter(m => m.location_id === scopedLocation.id && m.is_active);
  }, [locationMembers, scopedLocation]);

  const locationsOfOrg = useMemo(() => {
    if (!scopedOrg) return [];
    return allRegions.filter(l => l.organization_id === scopedOrg.id);
  }, [allRegions, scopedOrg]);

  // Locations scoped to a given organization, used by the Workforce
  // form/CSV-upload Branch picker (filter client-side by organization_id).
  const locationsForOrg = (orgId: string) => allRegions.filter(r => String(r.organization_id) === orgId);

  const refreshAfterChange = async () => {
    await reloadReferenceLists();
    fetchData();
    if (scopedLocation) loadLocationMembers(false);
  };

  const openModal = (type: ModalType, item?: any) => {
    setModalError(null);
    setNotice(null);
    setModalType(type);
    setEditingId(item?.id ?? null);
    setEditingMeta({ label: item?.label || '', issuedCount: item?.issued_count || 0 });
    if (type === 'createWorkforce') {
      setWorkforceFormData({
        name: '', age: '', phone: '',
        organization_id: scopedOrg ? String(scopedOrg.id) : '',
        location_id: scopedLocation ? String(scopedLocation.id) : '',
      });
    } else if (type === 'editWorkforce' && item) {
      setWorkforceFormData({
        name: item.name || '',
        age: item.age ? String(item.age) : '',
        phone: item.phone_number || '',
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
    setModalError(null);
    const person = { name: workforceFormData.name, age: workforceFormData.age, phone: workforceFormData.phone };
    const problem = personProblem(person);
    if (problem) { setModalError(problem); return; }
    if (editingId === null && (!workforceFormData.organization_id || !workforceFormData.location_id)) {
      setModalError('Choose an organization and a branch.');
      return;
    }
    setIsSubmitting(true);
    try {
      if (editingId !== null) {
        // The ID, organization and branch are fixed when the ID is issued - only
        // the person's own details can be edited (same as the phone).
        const res = await workforceApi.updateWorkforce(editingId, personPayload(person));
        if (!res.success) throw new Error((res as any).message || 'Please try again.');
        closeModal();
        setNotice({ kind: 'success', title: 'Saved', text: 'The details were updated.' });
      } else {
        const res = await workforceApi.createWorkforceMember({
          ...personPayload(person),
          organization_id: Number(workforceFormData.organization_id),
          location_id: Number(workforceFormData.location_id),
        });
        if (!res.success) throw new Error((res as any).message || 'Registration failed. Please try again.');
        closeModal();
        setNotice({ kind: 'success', title: 'Person added', text: `${res.data.name} now holds ID ${res.data.label}.` });
      }
      refreshAfterChange();
    } catch (err: any) {
      setModalError(err.message || (editingId !== null ? 'Please try again.' : 'Registration failed. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const stopCsvPolling = () => {
    if (csvPollRef.current) {
      clearInterval(csvPollRef.current);
      csvPollRef.current = null;
    }
  };

  // Shown when an import job finishes - same wording as the phone's alerts.
  const reportCsvResult = (job: ApiBulkImportJob) => {
    if (job.status === 'completed') {
      if (job.failed_count > 0) {
        const failed = ((job.results as any)?.failed || []) as { row: number; name?: string; error: string }[];
        const detail = failed.map(f => `Row ${f.row}${f.name ? ` (${f.name})` : ''}: ${f.error}`).join('\n');
        setNotice({
          kind: 'error',
          title: 'Upload Completed With Errors',
          text: `${job.success_count} ID(s) assigned, ${job.failed_count} row(s) failed.${detail ? '\n\n' + detail : ''}`,
        });
      } else {
        setNotice({ kind: 'success', title: 'Success', text: `${job.success_count} workforce ID(s) assigned successfully.` });
      }
    } else {
      setNotice({ kind: 'error', title: 'Upload Failed', text: job.error || 'The import job failed.' });
    }
  };

  // Polls the import job until it leaves "processing" (every 2s, as on the phone).
  const pollCsvJob = (jobId: number) => {
    stopCsvPolling();
    csvPollRef.current = setInterval(async () => {
      try {
        const res = await workforceApi.getWorkforceUploadJob(jobId);
        if (res.success) {
          setCsvJob(res.data);
          if (res.data.status !== 'processing') {
            stopCsvPolling();
            setCsvUploading(false);
            reportCsvResult(res.data);
            refreshAfterChange();
          }
        }
      } catch {
        stopCsvPolling();
        setCsvUploading(false);
        setNotice({ kind: 'error', title: 'Lost Contact', text: 'Could not check on the upload. It may still be running - refresh this list before uploading again.' });
      }
    }, 2000);
  };

  const startCsvUpload = async (file: File, organizationId: number, locationId: number) => {
    setCsvUploading(true);
    setCsvError(null);
    setNotice(null);
    try {
      const res = await workforceApi.uploadWorkforceCsv(file, organizationId, locationId);
      if (!res.success) throw new Error((res as any).message || 'Could not upload the file. Please try again.');
      setCsvJob(res.data);
      pollCsvJob(res.data.id);
      return true;
    } catch (err: any) {
      setCsvError(err.message);
      setNotice({ kind: 'error', title: 'Upload Failed', text: err.message || 'Could not upload the file. Please try again.' });
      setCsvUploading(false);
      return false;
    }
  };

  // Inside a Location: pick a file and upload straight away.
  const handleScopedCsvPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !scopedOrg || !scopedLocation) return;
    setCsvJob(null);
    await startCsvUpload(file, scopedOrg.id, scopedLocation.id);
  };

  const openCsvModal = () => {
    setCsvFile(null);
    setCsvOrganizationId('');
    setCsvLocationId('');
    setCsvError(null);
    setCsvJob(null);
    setIsCsvModalOpen(true);
  };

  const closeCsvModal = () => {
    setIsCsvModalOpen(false);
  };

  const handleUploadCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile || !csvOrganizationId || !csvLocationId) {
      setCsvError('Choose a file, an organization, and a branch.');
      return;
    }
    await startCsvUpload(csvFile, Number(csvOrganizationId), Number(csvLocationId));
  };

  const handleCreateOrEditRegion = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const name = regionFormData.name.trim();
    const expression = regionFormData.expression.trim();
    const codeLocked = editingId !== null && editingMeta.issuedCount > 0;
    if (editingId !== null) {
      if (!name || (!codeLocked && !expression)) { setModalError('Name and identifier are required.'); return; }
    } else if (!name || !expression || !regionFormData.organization_id) {
      setModalError('Please fill all fields, including the Organization.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = editingId !== null
        ? await workforceApi.updateRegion(editingId, { name, ...(codeLocked ? {} : { expression }) })
        : await workforceApi.createRegion({ name, expression, organization_id: Number(regionFormData.organization_id) });
      if (!res.success) throw new Error((res as any).message || (editingId !== null ? 'Failed to update location.' : 'Creation failed'));
      closeModal();
      setNotice({ kind: 'success', title: 'Success', text: editingId !== null ? 'Location updated successfully.' : 'Location created successfully.' });
      refreshAfterChange();
    } catch (err: any) {
      setModalError(err.message || (editingId !== null ? 'Failed to update location.' : 'Creation failed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Same confirm-then-call shape as the phone: the backend blocks (never
  // cascades) a delete that would orphan dependent rows and returns a clear
  // "cannot delete: ..." message, which is shown as the error.
  const handleDeleteRegion = async (item: ApiRegion) => {
    if (!window.confirm(`Delete location\n\nDelete ${item.name || 'this location'}? This cannot be undone.`)) return;
    try {
      const res = await workforceApi.deleteRegion(item.id);
      if (!res.success) throw new Error((res as any).message || 'Failed to delete this location.');
      refreshAfterChange();
    } catch (err: any) {
      setNotice({ kind: 'error', title: 'Error', text: err.message || 'Failed to delete this location.' });
    }
  };

  const handleCreateOrEditOrganization = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const codeLocked = editingId !== null && editingMeta.issuedCount > 0;
    if (editingId === null && (!organizationFormData.name || !organizationFormData.code)) {
      setModalError('Please fill all fields.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = editingId !== null
        ? await workforceApi.updateOrganization(editingId, { name: organizationFormData.name, ...(codeLocked ? {} : { code: organizationFormData.code }) })
        : await workforceApi.createOrganization({ name: organizationFormData.name, code: organizationFormData.code.toUpperCase() });
      if (!res.success) throw new Error((res as any).message || (editingId !== null ? 'Failed to update organization.' : 'Creation failed'));
      closeModal();
      setNotice({ kind: 'success', title: 'Success', text: editingId !== null ? 'Organization updated successfully.' : 'Organization created successfully.' });
      refreshAfterChange();
    } catch (err: any) {
      setModalError(err.message || (editingId !== null ? 'Failed to update organization.' : 'Creation failed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteOrganization = async (item: ApiOrganization) => {
    if (!window.confirm(`Delete organization\n\nDelete ${item.name || 'this organization'}? This cannot be undone.`)) return;
    try {
      const res = await workforceApi.deleteOrganization(item.id);
      if (!res.success) throw new Error((res as any).message || 'Failed to delete this organization.');
      refreshAfterChange();
    } catch (err: any) {
      setNotice({ kind: 'error', title: 'Error', text: err.message || 'Failed to delete this organization.' });
    }
  };

  const handleRevokeMember = async (member: ApiWorkforce) => {
    const name = member.name || member.label || 'Unnamed';
    if (!window.confirm(`Revoke ID Badge\n\nRevoke ${name}'s ID badge and remove them from this list? Their badge number stays locked for 72 hours before it can be reissued.`)) return;
    setIsRevoking(true);
    try {
      const res = await workforceApi.deleteWorkforce(member.id);
      if (!res.success) throw new Error((res as any).message || 'Failed to revoke the ID badge.');
      await loadLocationMembers(false);
    } catch (err: any) {
      setNotice({ kind: 'error', title: 'Error', text: err.message || 'Failed to revoke the ID badge.' });
    } finally {
      setIsRevoking(false);
    }
  };

  const switchTab = (tab: Tab) => {
    setActiveTab(tab);
    setSearchText('');
    setNotice(null);
  };

  const openOrganizationLocations = (org: ApiOrganization) => {
    setNotice(null);
    setScopedOrg({ id: org.id, name: org.name });
    setScopedLocation(null);
    setMembersFromOrg(true);
  };

  const openLocationMembers = (loc: ApiRegion, fromOrg: boolean) => {
    setNotice(null);
    setCsvJob(null);
    if (!fromOrg) {
      const org = allOrganizations.find(o => o.id === loc.organization_id);
      setScopedOrg({ id: loc.organization_id, name: org?.name || loc.organization?.name || 'Organization' });
    }
    setMembersFromOrg(fromOrg);
    setScopedLocation(loc);
  };

  const goBack = () => {
    setNotice(null);
    if (scopedLocation) {
      setScopedLocation(null);
      if (!membersFromOrg) setScopedOrg(null);
    } else {
      setScopedOrg(null);
    }
  };

  const addAction: Record<Tab, ModalType> = { Organizations: 'createOrganization', Locations: 'createRegion', Members: 'createWorkforce' };

  const itemIcon = activeTab === 'Members' ? Users : activeTab === 'Locations' ? MapPin : Building;
  const singular = activeTab.slice(0, -1);

  type Row = { key: number; title: string; sub: string; badge: string; onOpen?: () => void; onEdit: () => void; onDelete?: () => void };
  const rows: Row[] =
    activeTab === 'Members'
      ? workforceList.map((item) => ({
          key: item.id,
          title: item.name || 'Unnamed',
          sub: item.label || '',
          badge: item.is_active ? 'ACTIVE' : 'IDLE',
          onEdit: () => openModal('editWorkforce', item),
        }))
      : activeTab === 'Organizations'
      ? organizationsList.map((item) => ({
          key: item.id,
          title: item.name || 'Unnamed',
          sub: item.code || 'Standard force unit',
          badge: 'OPERATIONAL',
          onOpen: () => openOrganizationLocations(item),
          onEdit: () => openModal('editOrganization', item),
          onDelete: () => handleDeleteOrganization(item),
        }))
      : regionsList.map((item) => ({
          key: item.id,
          title: item.name || 'Unnamed',
          sub: item.expression,
          badge: 'OPERATIONAL',
          onOpen: () => openLocationMembers(item, false),
          onEdit: () => openModal('editRegion', item),
          onDelete: () => handleDeleteRegion(item),
        }));

  // --- Shared pieces ---
  const header = (title: string, subtitle: string, Icon: React.ElementType, back?: boolean) => (
    <div className="flex items-center gap-4">
      {back && (
        <button onClick={goBack} aria-label="Back" className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-700 hover:border-gray-300">
          <ArrowLeft className="w-5 h-5" />
        </button>
      )}
      <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center"><Icon className="w-6 h-6 text-indigo-600" /></span>
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-gray-900 truncate">{title}</h1>
        <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">{subtitle}</p>
      </div>
    </div>
  );

  const noticeBanner = notice && (
    <div role="status" className={`p-3 rounded-xl border text-sm whitespace-pre-line ${notice.kind === 'success' ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-red-100 border-red-300 text-red-700'}`}>
      <div className="font-bold">{notice.title}</div>
      <div>{notice.text}</div>
    </div>
  );

  const addCard = (title: string, subtitle: string, onClick: () => void, label: string) => (
    <button onClick={onClick} aria-label={label}
      className="w-full flex items-center justify-between bg-white border border-gray-200 rounded-2xl p-4 text-left hover:border-gray-300">
      <span>
        <span className="block text-base font-bold text-gray-900">{title}</span>
        <span className="block text-sm text-gray-500">{subtitle}</span>
      </span>
      <span className="w-10 h-10 rounded-full flex items-center justify-center" style={{ backgroundColor: PRIMARY }}><Plus className="w-6 h-6 text-white" /></span>
    </button>
  );

  const emptyState = (Icon: React.ElementType, title: string, subtitle: string) => (
    <div className="flex flex-col items-center p-8 gap-2 text-center">
      <Icon className="w-8 h-8 text-gray-500" />
      <div className="text-base font-bold text-gray-900">{title}</div>
      <div className="text-xs text-gray-500">{subtitle}</div>
    </div>
  );

  const modalShell = (title: string, subtitle: string | null, children: React.ReactNode, onClose: () => void) => (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-50 rounded-2xl p-6 w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900">{title}</h3>
            {subtitle && <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="text-gray-500 hover:text-gray-800"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );

  const field = (label: string, children: React.ReactNode, plain = false) => (
    <div className="mb-5">
      <label className={plain ? 'block text-base font-semibold text-gray-900 mb-2' : 'block text-[13px] font-extrabold uppercase tracking-wide text-gray-900 mb-2'}>{label}</label>
      {children}
    </div>
  );

  const modalErrorBox = modalError && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-xl text-sm">{modalError}</div>;

  const organizationOptions = (extra?: { id: number; name: string } | null) => (
    <>
      <option value="">-- Select Organization --</option>
      {allOrganizations.map(o => (<option key={o.id} value={o.id}>{o.name}</option>))}
      {extra && !allOrganizations.some(o => o.id === extra.id) && (<option value={extra.id}>{extra.name}</option>)}
    </>
  );

  const memberRows = membersOfLocation.map((item) => {
    const name = item.name || item.label || 'Unnamed';
    return (
      <div key={item.id} onClick={() => openModal('editWorkforce', item)} role="button" aria-label={`Edit ${name}`}
        className="flex items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl p-4 cursor-pointer hover:border-gray-300">
        <div className="flex items-center gap-3 min-w-0">
          <Users className="w-[22px] h-[22px] text-gray-500 flex-shrink-0" />
          <div className="min-w-0">
            <div className="text-base font-semibold text-gray-900 truncate">{name}</div>
            <div className="text-xs text-gray-500">{item.label || 'Location member'}</div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2 flex-shrink-0">
          <span className="text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">{item.is_active ? 'ACTIVE' : 'IDLE'}</span>
          <button onClick={(e) => { e.stopPropagation(); handleRevokeMember(item); }} disabled={isRevoking}
            aria-label={`Revoke ID badge for ${name}`} className="p-1.5 text-red-500 hover:text-red-700 disabled:opacity-50">
            <Trash2 className="w-[18px] h-[18px]" />
          </button>
        </div>
      </div>
    );
  });

  // --- Export the IDs of a branch (already loaded) or of a whole organization ---
  const [exporting, setExporting] = useState(false);
  const exportIds = async (kind: 'csv' | 'pdf', scope: 'branch' | 'org') => {
    const win = kind === 'pdf' ? openPrintWindow() : null; // opened inside the click so it is not blocked
    setExporting(true);
    try {
      let members: ApiWorkforce[] = membersOfLocation;
      if (scope === 'org') {
        const res = await workforceApi.getAllWorkforce();
        if (!res.success) throw new Error('Could not load the members.');
        members = (res.data || []).filter((m) => m.organization_id === scopedOrg?.id && m.is_active);
      }
      const orgName = (id: number) => allOrganizations.find((o) => o.id === id)?.name || scopedOrg?.name || '';
      const rows = workforceToRows(members, orgName);
      const title = scope === 'org' ? (scopedOrg?.name || 'Organization') + ' - all IDs' : (scopedOrg?.name ? scopedOrg.name + ' - ' : '') + (scopedLocation?.name || 'Branch') + ' - IDs';
      if (rows.length === 0) {
        win?.close();
        setNotice({ kind: 'error', title: 'Nothing to export', text: 'There are no members with an ID to export here yet.' });
        return;
      }
      if (kind === 'csv') downloadWorkforceCsv(rows, title);
      else printWorkforceTable(win, rows, title);
    } catch {
      win?.close();
      setNotice({ kind: 'error', title: 'Export failed', text: 'Could not export. Please try again.' });
    } finally {
      setExporting(false);
    }
  };
  const exportButtons = (scope: 'branch' | 'org') => (
    <div className="flex gap-3">
      <button onClick={() => exportIds('csv', scope)} disabled={exporting} aria-label={scope === 'org' ? 'Export all IDs of this organization as CSV' : 'Export IDs as CSV'}
        className="flex-1 flex items-center justify-center gap-2 p-3.5 bg-white border border-gray-200 rounded-2xl text-[13px] font-bold text-gray-900 hover:border-gray-300 disabled:opacity-60">
        <Download className="w-5 h-5 text-indigo-600" /> {scope === 'org' ? 'Export all IDs (CSV)' : 'Export CSV'}
      </button>
      <button onClick={() => exportIds('pdf', scope)} disabled={exporting} aria-label={scope === 'org' ? 'Export all IDs of this organization as PDF' : 'Export IDs as PDF'}
        className="flex-1 flex items-center justify-center gap-2 p-3.5 bg-white border border-gray-200 rounded-2xl text-[13px] font-bold text-gray-900 hover:border-gray-300 disabled:opacity-60">
        <FileText className="w-5 h-5 text-indigo-600" /> {scope === 'org' ? 'Export all IDs (PDF)' : 'Export PDF'}
      </button>
    </div>
  );

  const showCsvProgress = csvJob && csvJob.status === 'processing' && screen === 'members';

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="max-w-3xl p-6 space-y-4">
        {noticeBanner}

        {/* ===== An organization's Locations (phone: RegionDepartmentsScreen) ===== */}
        {screen === 'locations' && scopedOrg && (
          <>
            {header(scopedOrg.name, 'Locations', Building, true)}
            {addCard('Register New Location', 'Add a branch under this organization', () => openModal('createRegion'), 'Register New Location')}
            {exportButtons('org')}
            {regionsLoading ? (
              <div className="flex justify-center items-center h-40"><Loader2 className="h-8 w-8 animate-spin text-indigo-600" /></div>
            ) : locationsOfOrg.length === 0 ? (
              regionsFailed
                ? emptyState(CloudOff, 'Failed to load locations', 'Please try again shortly.')
                : emptyState(MapPin, 'No locations yet', 'Create the first location for this organization.')
            ) : locationsOfOrg.map((item) => (
              <div key={item.id} onClick={() => openLocationMembers(item, true)} role="button" aria-label={`${item.name}, ${item.expression || 'Location'}`}
                className="flex items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl p-4 cursor-pointer hover:border-gray-300">
                <div className="flex items-center gap-3 min-w-0">
                  <MapPin className="w-[22px] h-[22px] text-gray-500 flex-shrink-0" />
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-gray-900 truncate">{item.name}</div>
                    <div className="text-xs text-gray-500">{item.expression}</div>
                  </div>
                </div>
                <span className="text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 flex-shrink-0">OPERATIONAL</span>
              </div>
            ))}
          </>
        )}

        {/* ===== A Location's members (phone: DepartmentMembersScreen) ===== */}
        {screen === 'members' && scopedLocation && (
          <>
            {header(scopedLocation.name || 'Location', 'Members', Users, true)}
            <div className="flex gap-3">
              <button onClick={() => openModal('createWorkforce')} aria-label="Add Person"
                className="flex-1 flex items-center justify-center gap-2 p-3.5 bg-white border border-gray-200 rounded-2xl text-[13px] font-bold text-gray-900 hover:border-gray-300">
                <UserPlus className="w-5 h-5 text-indigo-600" /> Add Person
              </button>
              <button onClick={() => csvInputRef.current?.click()} disabled={csvUploading} aria-label={csvUploading ? 'Uploading CSV' : 'Upload CSV'}
                className="flex-1 flex items-center justify-center gap-2 p-3.5 bg-white border border-gray-200 rounded-2xl text-[13px] font-bold text-gray-900 hover:border-gray-300 disabled:opacity-60">
                <UploadCloud className="w-5 h-5 text-indigo-600" /> {csvUploading ? 'Uploading…' : 'Upload CSV'}
              </button>
              <input ref={csvInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleScopedCsvPicked} />
            </div>
            {exportButtons('branch')}
            {showCsvProgress && csvJob && (
              <div>
                <div className="text-[13px] font-bold text-gray-900 mb-1.5">Assigning IDs… {csvJob.processed} of {csvJob.total}</div>
                <div className="h-[5px] rounded-full bg-gray-200 overflow-hidden">
                  <div className="h-full rounded-full" style={{ backgroundColor: PRIMARY, width: `${csvJob.total ? Math.round((csvJob.processed / csvJob.total) * 100) : 0}%` }} />
                </div>
              </div>
            )}
            {membersLoading ? (
              <div className="flex justify-center items-center h-40"><Loader2 className="h-8 w-8 animate-spin text-indigo-600" /></div>
            ) : membersOfLocation.length === 0 ? (
              emptyState(Users, 'No members yet', 'Add a person, or upload a CSV file with the columns name, age and phone, to populate this location.')
            ) : memberRows}
          </>
        )}

        {/* ===== Force Structure (phone: ManageStructureScreen) ===== */}
        {screen === 'main' && (
          <>
            {header('Force Structure', 'Organization & Location Control', Building)}

            <div className="flex gap-2">
              {(['Organizations', 'Locations', 'Members'] as Tab[]).map((tab) => (
                <button key={tab} onClick={() => switchTab(tab)} aria-label={`${tab} tab`}
                  className={`flex-1 py-2.5 rounded-xl border text-sm font-bold ${activeTab === tab ? 'text-white border-indigo-600' : 'bg-white text-gray-500 border-gray-200'}`}
                  style={activeTab === tab ? { backgroundColor: PRIMARY } : undefined}>
                  {tab}
                </button>
              ))}
            </div>

            {addCard(`Register New ${singular}`, 'Expand the force structure', () => openModal(addAction[activeTab]), `Register new ${singular}`)}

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

            {csvJob && csvJob.status === 'processing' && !isCsvModalOpen && (
              <div>
                <div className="text-[13px] font-bold text-gray-900 mb-1.5">Assigning IDs… {csvJob.processed} of {csvJob.total}</div>
                <div className="h-[5px] rounded-full bg-gray-200 overflow-hidden">
                  <div className="h-full rounded-full" style={{ backgroundColor: PRIMARY, width: `${csvJob.total ? Math.round((csvJob.processed / csvJob.total) * 100) : 0}%` }} />
                </div>
              </div>
            )}

            {loading ? (
              <div className="flex justify-center items-center h-40"><Loader2 className="h-8 w-8 animate-spin text-indigo-600" /></div>
            ) : rows.length === 0 ? (
              <p className="text-center text-sm italic text-gray-500 mt-10">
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
                  className="flex items-center gap-1 p-2 text-[13px] text-gray-900 disabled:opacity-50">
                  <ChevronLeft className="w-4 h-4" /> Prev
                </button>
                <span className="text-sm text-gray-500">{loading ? 'Loading…' : `Page ${page} of ${totalPages}`}</span>
                <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} aria-label="Next page"
                  className="flex items-center gap-1 p-2 text-[13px] text-gray-900 disabled:opacity-50">
                  Next <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* --- Add Workforce / Edit Person --- */}
      {isModalOpen && (modalType === 'createWorkforce' || modalType === 'editWorkforce') && modalShell(
        editingId !== null ? 'Edit Person' : 'Add Workforce',
        editingId !== null ? null : 'Add Workforce Person',
        <form onSubmit={handleCreateOrEditWorkforce} noValidate>
          {modalErrorBox}
          <div className="text-sm font-extrabold uppercase tracking-wide text-gray-900 mb-4">Person</div>
          {editingId !== null && field('ID', <div className="text-base font-bold text-gray-900">{editingMeta.label || '—'}</div>)}
          {field('Full name', <input className={INPUT_CLASS} value={workforceFormData.name} placeholder={editingId !== null ? 'Full name' : 'e.g. Ngozi Eze'}
            onChange={(e) => setWorkforceFormData({ ...workforceFormData, name: e.target.value })} />)}
          {field('Age', <input className={INPUT_CLASS} inputMode="numeric" maxLength={3} value={workforceFormData.age} placeholder={editingId !== null ? 'Age' : 'e.g. 34'}
            onChange={(e) => setWorkforceFormData({ ...workforceFormData, age: e.target.value })} />)}
          {field('Phone number', <input className={INPUT_CLASS} type="tel" inputMode="tel" value={workforceFormData.phone} placeholder={editingId !== null ? 'Phone number' : 'e.g. 0803 123 4567'}
            onChange={(e) => setWorkforceFormData({ ...workforceFormData, phone: e.target.value })} />)}
          {editingId === null && (
            <>
              {field('Organization', (
                <select className={INPUT_CLASS} value={workforceFormData.organization_id} disabled={!!scopedOrg}
                  onChange={(e) => setWorkforceFormData({ ...workforceFormData, organization_id: e.target.value, location_id: '' })}>
                  {organizationOptions(scopedOrg)}
                </select>
              ))}
              {field('Branch', (
                <select className={INPUT_CLASS} value={workforceFormData.location_id} disabled={!!scopedLocation || !workforceFormData.organization_id}
                  onChange={(e) => setWorkforceFormData({ ...workforceFormData, location_id: e.target.value })}>
                  <option value="">-- Select Branch --</option>
                  {locationsForOrg(workforceFormData.organization_id).map(r => (<option key={r.id} value={r.id}>{r.name}</option>))}
                </select>
              ))}
              {workforceFormData.organization_id && locationsForOrg(workforceFormData.organization_id).length === 0 && (
                <p className="text-xs text-gray-500 -mt-3 mb-4">No locations exist yet for this organization — create one first.</p>
              )}
            </>
          )}
          <button type="submit" disabled={isSubmitting} style={{ backgroundColor: PRIMARY }} className={SUBMIT_CLASS}
            aria-label={isSubmitting ? (editingId !== null ? 'Saving' : 'Adding person and issuing ID') : (editingId !== null ? 'Save changes' : 'Add Person & Issue ID')}>
            {isSubmitting ? <Loader2 className="h-5 w-5 animate-spin" /> : editingId !== null ? 'Save Changes' : <><UserPlus className="w-5 h-5" /> Add Person &amp; Issue ID</>}
          </button>
          {editingId !== null && (
            <p className="mt-6 text-sm text-gray-600 leading-5">
              The ID, organization and branch cannot be changed here. To move this person, revoke their ID from the
              Location members screen and add them again.
            </p>
          )}
        </form>,
        closeModal,
      )}

      {/* --- Add Region (Location) / Edit Location --- */}
      {isModalOpen && (modalType === 'createRegion' || modalType === 'editRegion') && modalShell(
        editingId !== null ? 'Edit Location' : 'Add Region',
        editingId !== null ? null : 'New Location',
        <form onSubmit={handleCreateOrEditRegion} noValidate>
          {modalErrorBox}
          {editingId === null && <div className="text-sm font-extrabold uppercase tracking-wide text-gray-900 mb-4">Location Definition</div>}
          {editingId === null && field('Organization', (
            <select className={INPUT_CLASS} value={regionFormData.organization_id} disabled={!!scopedOrg}
              onChange={(e) => setRegionFormData({ ...regionFormData, organization_id: e.target.value })}>
              {organizationOptions(scopedOrg)}
            </select>
          ))}
          {field(editingId !== null ? 'Location Name:' : 'Location Name', <input className={INPUT_CLASS} value={regionFormData.name} placeholder={editingId !== null ? undefined : 'e.g. Lagos'}
            onChange={(e) => setRegionFormData({ ...regionFormData, name: e.target.value })} />, editingId !== null)}
          {editingId !== null && editingMeta.issuedCount > 0 ? (
            <div className="mb-5">
              <label className="block text-base font-semibold text-gray-900 mb-2">Identifier / Expression:</label>
              <div className={`${INPUT_CLASS} bg-gray-100 text-gray-600`}>{regionFormData.expression}</div>
              <p className="text-[13px] text-gray-500 mt-1.5">
                {editingMeta.issuedCount} badge{editingMeta.issuedCount === 1 ? '' : 's'} already use this code, so it cannot be changed.
              </p>
            </div>
          ) : field(editingId !== null ? 'Identifier / Expression:' : 'Identifier / Code', (
            <input className={`${INPUT_CLASS}${editingId === null ? ' uppercase' : ''}`} value={regionFormData.expression}
              placeholder={editingId !== null ? undefined : 'e.g. LAG — used as the ID segment for this location'}
              onChange={(e) => setRegionFormData({ ...regionFormData, expression: e.target.value })} />
          ), editingId !== null)}
          <button type="submit" disabled={isSubmitting} style={{ backgroundColor: PRIMARY }} className={SUBMIT_CLASS}
            aria-label={isSubmitting ? (editingId !== null ? 'Saving' : 'Provisioning location') : (editingId !== null ? 'Save' : 'Provision location')}>
            {isSubmitting ? <Loader2 className="h-5 w-5 animate-spin" /> : editingId !== null ? 'Save' : <><MapIcon className="w-5 h-5" /> Provision Location</>}
          </button>
        </form>,
        closeModal,
      )}

      {/* --- Add Organization / Edit Organization --- */}
      {isModalOpen && (modalType === 'createOrganization' || modalType === 'editOrganization') && modalShell(
        editingId !== null ? 'Edit Organization' : 'Add Organization',
        editingId !== null ? null : 'New Organization',
        <form onSubmit={handleCreateOrEditOrganization} noValidate>
          {modalErrorBox}
          {editingId === null && <div className="text-sm font-extrabold uppercase tracking-wide text-gray-900 mb-4">Organization Definition</div>}
          {field(editingId !== null ? 'Organization Name:' : 'Organization Name', <input className={INPUT_CLASS} value={organizationFormData.name} placeholder={editingId !== null ? undefined : 'e.g. Koinonia Media'}
            onChange={(e) => setOrganizationFormData({ ...organizationFormData, name: e.target.value })} />, editingId !== null)}
          {editingId !== null && editingMeta.issuedCount > 0 ? (
            <div className="mb-5">
              <label className="block text-base font-semibold text-gray-900 mb-2">Organization Code:</label>
              <div className={`${INPUT_CLASS} bg-gray-100 text-gray-600`}>{organizationFormData.code}</div>
              <p className="text-[13px] text-gray-500 mt-1.5">
                {editingMeta.issuedCount} badge{editingMeta.issuedCount === 1 ? '' : 's'} already use this code, so it cannot be changed.
              </p>
            </div>
          ) : field(editingId !== null ? 'Organization Code:' : 'Organization Code', (
            <input className={`${INPUT_CLASS} uppercase`} value={organizationFormData.code}
              placeholder={editingId !== null ? undefined : 'e.g. KMEDIA — used as the first part of every ID'}
              onChange={(e) => setOrganizationFormData({ ...organizationFormData, code: e.target.value })} />
          ), editingId !== null)}
          <button type="submit" disabled={isSubmitting} style={{ backgroundColor: PRIMARY }} className={SUBMIT_CLASS}
            aria-label={isSubmitting ? (editingId !== null ? 'Saving' : 'Provisioning organization') : (editingId !== null ? 'Save' : 'Provision organization')}>
            {isSubmitting ? <Loader2 className="h-5 w-5 animate-spin" /> : editingId !== null ? 'Save' : <><Building className="w-5 h-5" /> Provision Organization</>}
          </button>
        </form>,
        closeModal,
      )}

      {/* --- Upload CSV from the main Members tab (web-only: picks org + branch) --- */}
      {isCsvModalOpen && modalShell(
        'Upload Workforce CSV',
        null,
        <>
          {csvError && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-xl text-sm">{csvError}</div>}
          {csvJob ? (
            <div className="space-y-3">
              <div className="text-sm text-gray-700">
                Status: <span className="font-medium">{csvJob.status}</span>
              </div>
              {csvJob.status === 'processing' ? (
                <div>
                  <div className="text-[13px] font-bold text-gray-900 mb-1.5">Assigning IDs… {csvJob.processed} of {csvJob.total}</div>
                  <div className="h-[5px] rounded-full bg-gray-200 overflow-hidden">
                    <div className="h-full rounded-full" style={{ backgroundColor: PRIMARY, width: `${csvJob.total ? Math.round((csvJob.processed / csvJob.total) * 100) : 0}%` }} />
                  </div>
                </div>
              ) : (
                <div className="text-sm text-gray-700 space-y-1">
                  <div>Total rows: {csvJob.total}</div>
                  <div className="text-emerald-700">{csvJob.success_count} ID(s) assigned</div>
                  {csvJob.failed_count > 0 && <div className="text-red-700">{csvJob.failed_count} row(s) failed</div>}
                  {csvJob.error && <div className="text-red-700">{csvJob.error}</div>}
                </div>
              )}
              <div className="flex justify-end">
                <button type="button" onClick={closeCsvModal} className="px-4 py-2 text-sm font-semibold text-gray-700 border border-gray-300 rounded-xl hover:bg-gray-100">Close</button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleUploadCsv}>
              {field('Organization', (
                <select className={INPUT_CLASS} value={csvOrganizationId} onChange={(e) => { setCsvOrganizationId(e.target.value); setCsvLocationId(''); }}>
                  {organizationOptions()}
                </select>
              ))}
              {field('Branch', (
                <select className={INPUT_CLASS} value={csvLocationId} disabled={!csvOrganizationId} onChange={(e) => setCsvLocationId(e.target.value)}>
                  <option value="">-- Select Branch --</option>
                  {locationsForOrg(csvOrganizationId).map(r => (<option key={r.id} value={r.id}>{r.name}</option>))}
                </select>
              ))}
              {field('CSV File', <input type="file" accept=".csv,text/csv" onChange={(e) => setCsvFile(e.target.files?.[0] || null)} className="w-full text-sm" />)}
              <p className="text-xs text-gray-500 mb-4">Use the columns name, age and phone.</p>
              <button type="submit" disabled={csvUploading} style={{ backgroundColor: PRIMARY }} className={SUBMIT_CLASS}>
                {csvUploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <><UploadCloud className="w-5 h-5" /> Upload CSV</>}
              </button>
            </form>
          )}
        </>,
        closeCsvModal,
      )}
    </div>
  );
};

export default WorkforceManagement;
