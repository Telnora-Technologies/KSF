import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Search, Loader2, Calendar, X, ChevronLeft, ChevronRight, Users, Download } from 'lucide-react';
import {
  operationsApi, incidentApi, blacklistApi, specialRolesApi,
  ApiOperation, ApiBlacklistEntry, ApiSpecialRoleAssignment,
} from '../../services/api';

type StatusFilter = 'all' | 'active' | 'completed' | 'archived' | 'cancelled';
type ResolutionType = 'Resolved' | 'Transferred' | 'False Alarm';
const PAGE_SIZE = 10;

const REASSIGN_TARGETS: { role: 'qrf' | 'access_control' | 'crowd_control' | 'surveillance' | 'traffic'; label: string }[] = [
  { role: 'qrf', label: 'QRF' },
  { role: 'access_control', label: 'Access Control' },
  { role: 'crowd_control', label: 'Crowd Control' },
  { role: 'surveillance', label: 'Surveillance' },
  { role: 'traffic', label: 'Traffic' },
];

const toBackendDate = (d: string) => d; // <input type=date> already yields YYYY-MM-DD

const opStatusClass = (s?: string) =>
  s === 'active' ? 'bg-green-100 text-green-700' : s === 'cancelled' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700';
const sevClass = (s: string) =>
  s === 'critical' ? 'bg-red-100 text-red-700' : s === 'moderate' ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-700';

// Mirrors frontend/src/features/admin/screens/AdminReportsScreen.tsx
// ("Reports / Operations overview"): Operation Summary tiles, Find an
// Operation (search, status chips, dates, paging), an operation sheet (details,
// Incident Summary, Incidents) and a report sheet (Report, Blacklist Link,
// and - for Admin/Gideon only - Add a Note, Send to a Team, Close This
// Report). M&E gets the same screen without the three management sections,
// exactly as the phone does (readOnly).
const OperationReportsReview: React.FC<{ readOnly?: boolean; onOpenSummaries?: () => void }> = ({ readOnly = false, onOpenSummaries }) => {
  const [allOps, setAllOps] = useState<ApiOperation[]>([]);
  const [loadingStats, setLoadingStats] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [filtered, setFiltered] = useState<ApiOperation[]>([]);
  const [fetching, setFetching] = useState(true);

  const [selectedOp, setSelectedOp] = useState<ApiOperation | null>(null);
  const [incidents, setIncidents] = useState<any[] | null>(null);
  const [incidentsError, setIncidentsError] = useState(false);
  const [roster, setRoster] = useState<ApiSpecialRoleAssignment[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<any | null>(null);

  const [noteText, setNoteText] = useState('');
  const [busy, setBusy] = useState(false);
  const [showCloseForm, setShowCloseForm] = useState(false);
  const [resolutionType, setResolutionType] = useState<ResolutionType>('Resolved');
  const [closeNotes, setCloseNotes] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [outcome, setOutcome] = useState('');
  const [blacklist, setBlacklist] = useState<ApiBlacklistEntry[]>([]);
  const [blacklistSearch, setBlacklistSearch] = useState('');
  const [showPicker, setShowPicker] = useState(false);

  const loadAll = () => {
    setLoadingStats(true);
    operationsApi.getAllOperations()
      .then((res) => setAllOps(res.success && Array.isArray(res.data) ? res.data : []))
      .catch(() => setAllOps([]))
      .finally(() => setLoadingStats(false));
  };
  useEffect(() => { loadAll(); }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(searchText.trim()), 350);
    return () => clearTimeout(t);
  }, [searchText]);
  useEffect(() => { setPage(1); }, [debounced, statusFilter, fromDate, toDate]);

  useEffect(() => {
    setFetching(true);
    operationsApi.searchOperations({
      name: debounced || undefined,
      status: statusFilter === 'all' ? undefined : statusFilter,
      from: fromDate ? new Date(toBackendDate(fromDate)).toISOString() : undefined,
      to: toDate ? new Date(toBackendDate(toDate)).toISOString() : undefined,
    })
      .then((res) => {
        // The server answers {data: {operations, total}}, not a bare list.
        const d: any = res.data;
        setFiltered(res.success ? (Array.isArray(d) ? d : d?.operations || []) : []);
      })
      .catch(() => setFiltered([]))
      .finally(() => setFetching(false));
  }, [debounced, statusFilter, fromDate, toDate]);

  useEffect(() => {
    blacklistApi.getBlacklistedUsers()
      .then((res) => setBlacklist(res.success && Array.isArray(res.data) ? res.data : []))
      .catch(() => setBlacklist([]));
  }, []);

  const stats = useMemo(() => ({
    total: allOps.length,
    active: allOps.filter((o) => o.status === 'active').length,
    completed: allOps.filter((o) => o.status === 'completed').length,
    archived: allOps.filter((o) => o.status === 'archived').length,
    cancelled: allOps.filter((o) => o.status === 'cancelled').length,
  }), [allOps]);

  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const pageOps = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const loadIncidents = (opId: number) => {
    setIncidents(null);
    setIncidentsError(false);
    operationsApi.getOperationIncidents(opId)
      .then((res) => setIncidents(res.success && Array.isArray(res.data) ? res.data : []))
      .catch(() => { setIncidents([]); setIncidentsError(true); });
  };

  const openOperation = (op: ApiOperation) => {
    setSelectedOp(op);
    setRoster([]);
    loadIncidents(op.id);
    specialRolesApi.getAssignments(op.id)
      .then((res) => setRoster(res.success && Array.isArray(res.data) ? res.data : []))
      .catch(() => setRoster([]));
  };

  const teamLeadFor = (reportType?: string) => {
    if (!reportType) return null;
    const entry = roster.find((r) => r.role === reportType && r.is_lead);
    if (!entry?.user) return null;
    return [entry.user.firstname, entry.user.lastname].filter(Boolean).join(' ') || entry.user.user_name || null;
  };

  const summary = useMemo(() => {
    const list = incidents || [];
    const byStatus: Record<string, number> = {};
    const bySeverity: Record<string, number> = {};
    const byQRF: Record<string, number> = {};
    let escalated = 0;
    list.forEach((i) => {
      byStatus[i.status] = (byStatus[i.status] || 0) + 1;
      bySeverity[i.severity] = (bySeverity[i.severity] || 0) + 1;
      if (i.escalated_to_qrf) escalated += 1;
      if (i.qrf_status) byQRF[i.qrf_status] = (byQRF[i.qrf_status] || 0) + 1;
    });
    return { total: list.length, byStatus, bySeverity, byQRF, escalated };
  }, [incidents]);

  const openIncident = (inc: any) => {
    setSelectedIncident(inc);
    setNoteText(''); setShowCloseForm(false); setResolutionType('Resolved');
    setCloseNotes(''); setActionTaken(''); setOutcome(''); setBlacklistSearch(''); setShowPicker(false);
  };

  const refreshIncident = async (id: number) => {
    if (!selectedOp) return;
    const res = await operationsApi.getOperationIncidents(selectedOp.id);
    const list = res.success && Array.isArray(res.data) ? res.data : [];
    setIncidents(list);
    const fresh = list.find((i: any) => i.id === id);
    if (fresh) setSelectedIncident(fresh);
  };

  const run = async (fn: () => Promise<unknown>, failure: string, after?: () => void) => {
    setBusy(true);
    try { await fn(); after?.(); } catch (e: any) { alert(e?.message || failure); } finally { setBusy(false); }
  };

  const link = (entryId: number) => selectedIncident && run(
    async () => { await blacklistApi.linkIncidentToBlacklist(selectedIncident.id, entryId); await refreshIncident(selectedIncident.id); },
    entryId ? 'Could not link this report to the blacklist entry.' : 'Could not remove the blacklist link.',
    () => { setShowPicker(false); setBlacklistSearch(''); }
  );

  const addNote = () => selectedIncident && noteText.trim() && run(
    async () => { await incidentApi.addIncidentNote(selectedIncident.id, noteText.trim()); setNoteText(''); await refreshIncident(selectedIncident.id); },
    'Could not add the note.'
  );

  const reassign = (role: typeof REASSIGN_TARGETS[number]['role'], label: string) => selectedIncident && run(
    async () => { await incidentApi.reassignIncident(selectedIncident.id, role); },
    'Could not reassign the report.',
    () => alert(`Report sent to the ${label} queue.`)
  );

  const closeReport = () => selectedIncident && run(
    async () => {
      await incidentApi.closeIncidentReport(selectedIncident.id, { resolution_type: resolutionType, notes: closeNotes, action_taken: actionTaken, outcome });
      if (selectedOp) loadIncidents(selectedOp.id);
    },
    'Could not close the report.',
    () => { alert('The report is closed.'); setSelectedIncident(null); }
  );

  const filteredBlacklist = blacklist.filter((e) => (e.name || '').toLowerCase().includes(blacklistSearch.toLowerCase()));
  const gideonName = (op: ApiOperation) => op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : 'Unassigned';

  const sectionTitle = 'text-[13px] font-bold uppercase tracking-wide text-gray-900 mt-4 mb-3';
  const detailLabel = 'text-xs font-semibold text-gray-500 mt-3';
  const detailValue = 'text-sm text-gray-900';
  const chip = (active: boolean) => `px-3.5 py-1.5 rounded-full text-sm font-semibold border ${active ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`;
  const actionBtn = 'w-full mt-3 py-3 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50';
  const textInput = 'w-full px-3 py-2.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500';

  const tile = (label: string, value: number, color: string) => (
    <div className="flex-1 min-w-[28%] bg-white rounded-xl border border-gray-200 p-3.5" style={{ borderTop: `3px solid ${color}` }}>
      <div className="text-2xl font-extrabold" style={{ color }}>{value}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  );

  const breakdown = (title: string, data: Record<string, number>) => (
    <>
      <div className={detailLabel}>{title}</div>
      {Object.entries(data).map(([k, v]) => (
        <div key={k} className="flex justify-between text-sm py-0.5"><span className="text-gray-700">{k}</span><span className="font-semibold text-gray-900">{v}</span></div>
      ))}
    </>
  );

  return (
    <div className="p-6 max-w-3xl space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
            <BarChart3 className="w-5 h-5 text-blue-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
            <p className="text-sm text-gray-600">Operations overview</p>
          </div>
        </div>
        {onOpenSummaries && (
          <button onClick={onOpenSummaries} className="flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:underline">
            <Download className="w-4 h-4" /> Event Summaries &amp; Export
          </button>
        )}
      </div>

      <div className={sectionTitle}>Operation Summary</div>
      {loadingStats ? <Loader2 className="w-5 h-5 animate-spin text-gray-500" /> : (
        <div className="flex flex-wrap gap-2">
          {tile('Total', stats.total, '#4A5CFF')}
          {tile('Active', stats.active, '#10B981')}
          {tile('Completed', stats.completed, '#06B6D4')}
          {tile('Archived', stats.archived, '#6B7280')}
          {tile('Cancelled', stats.cancelled, '#EF4444')}
        </div>
      )}

      <div className={sectionTitle}>Find an Operation</div>
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <input className={`${textInput} pl-9`} placeholder="Search by operation name..." value={searchText} onChange={(e) => setSearchText(e.target.value)} />
        {searchText && <button onClick={() => setSearchText('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2"><X className="w-4 h-4 text-gray-500" /></button>}
      </div>
      <div className="flex flex-wrap gap-2 pt-1">
        {(['all', 'active', 'completed', 'archived', 'cancelled'] as StatusFilter[]).map((k) => (
          <button key={k} onClick={() => setStatusFilter(k)} className={chip(statusFilter === k)}>{k === 'all' ? 'All' : k[0].toUpperCase() + k.slice(1)}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <label className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm text-gray-700">
          <Calendar className="w-4 h-4 text-gray-500" /> From Date
          <input type="date" value={fromDate} max={toDate || undefined} onChange={(e) => setFromDate(e.target.value)} className="ml-1 outline-none" />
        </label>
        <label className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm text-gray-700">
          <Calendar className="w-4 h-4 text-gray-500" /> To Date
          <input type="date" value={toDate} min={fromDate || undefined} onChange={(e) => setToDate(e.target.value)} className="ml-1 outline-none" />
        </label>
        {(fromDate || toDate) && (
          <button onClick={() => { setFromDate(''); setToDate(''); }} className="flex items-center gap-1 text-sm font-semibold text-red-600"><X className="w-4 h-4" /> Clear</button>
        )}
      </div>

      <div className={sectionTitle}>{fetching ? 'Loading…' : `${totalCount} Operation${totalCount !== 1 ? 's' : ''}`}</div>
      {fetching && pageOps.length === 0 ? (
        <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
      ) : pageOps.length === 0 ? (
        <div className="text-center text-gray-500 py-10">
          {debounced || statusFilter !== 'all' ? 'No operations match your search or filters.' : 'No operations found.'}
        </div>
      ) : (
        <div className="space-y-2">
          {pageOps.map((op) => (
            <button key={op.id} onClick={() => openOperation(op)} className="w-full flex items-center bg-white rounded-xl border border-gray-200 p-3.5 text-left hover:bg-gray-50">
              <div className="flex-1 min-w-0">
                <div className="font-bold text-gray-900 truncate">{op.name}</div>
                <div className="text-xs text-gray-500 truncate">{op.venue} · {op.event_date ? new Date(op.event_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''}</div>
                <div className="text-xs text-gray-500 truncate">{gideonName(op)}</div>
              </div>
              <span className={`px-2 py-0.5 rounded text-xs font-medium uppercase ${opStatusClass(op.status)}`}>{op.status}</span>
            </button>
          ))}
        </div>
      )}
      {totalCount > 0 && (
        <div className="flex items-center justify-between pt-3 text-sm">
          <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="flex items-center gap-1 px-3 py-2 border border-gray-300 rounded-lg disabled:opacity-40"><ChevronLeft className="w-4 h-4" /> Prev</button>
          <span className="text-gray-500">Page {page} of {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="flex items-center gap-1 px-3 py-2 border border-gray-300 rounded-lg disabled:opacity-40">Next <ChevronRight className="w-4 h-4" /></button>
        </div>
      )}

      {/* Operation sheet */}
      {selectedOp && !selectedIncident && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setSelectedOp(null)}>
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-extrabold text-gray-900 truncate">{selectedOp.name}</h3>
              <button onClick={() => setSelectedOp(null)} className="text-blue-600 font-semibold text-sm">Close</button>
            </div>
            <div className={sectionTitle}>Operation Details</div>
            <div className={detailLabel}>Venue</div><div className={detailValue}>{selectedOp.venue}</div>
            <div className={detailLabel}>Event Date</div><div className={detailValue}>{selectedOp.event_date ? new Date(selectedOp.event_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''}</div>
            <div className={detailLabel}>Status</div><div className={detailValue}>{selectedOp.status}</div>
            <div className={detailLabel}>Assigned Gideon</div><div className={detailValue}>{gideonName(selectedOp)}</div>
            <div className={detailLabel}>Created</div><div className={detailValue}>{selectedOp.created_at ? new Date(selectedOp.created_at).toLocaleString() : 'Not available'}</div>
            {!readOnly && (
              <a href={`/admin?page=operations&roster=${selectedOp.id}`} className="inline-flex items-center gap-1.5 mt-3 text-sm font-semibold text-blue-600 hover:underline">
                <Users className="w-4 h-4" /> View Roster
              </a>
            )}

            <div className={sectionTitle}>Incident Summary</div>
            {incidents === null ? <Loader2 className="w-5 h-5 animate-spin text-gray-500" /> : incidentsError ? (
              <p className="text-sm text-gray-500">Could not load incidents for this operation.</p>
            ) : summary.total === 0 ? (
              <p className="text-sm text-gray-500">No incidents recorded for this operation.</p>
            ) : (
              <>
                <div className="flex gap-3">
                  <div className="flex-1 bg-gray-50 rounded-xl p-3 text-center"><div className="text-2xl font-extrabold text-blue-600">{summary.total}</div><div className="text-xs text-gray-500">Total Incidents</div></div>
                  <div className="flex-1 bg-gray-50 rounded-xl p-3 text-center"><div className="text-2xl font-extrabold text-amber-500">{summary.escalated}</div><div className="text-xs text-gray-500">Escalated to QRF</div></div>
                </div>
                {breakdown('By Status', summary.byStatus)}
                {breakdown('By Severity', summary.bySeverity)}
                {Object.keys(summary.byQRF).length > 0 && breakdown('QRF Status', summary.byQRF)}
              </>
            )}

            {incidents && incidents.length > 0 && (
              <>
                <div className={sectionTitle}>Incidents</div>
                <div className="space-y-2">
                  {incidents.map((r) => (
                    <button key={r.id} onClick={() => openIncident(r)} className="w-full text-left bg-white rounded-xl border border-gray-200 p-3 hover:bg-gray-50">
                      <div className="flex justify-between"><span className="font-bold text-gray-900">{r.type}</span><span className={`px-2 py-0.5 rounded text-xs font-medium uppercase ${sevClass(String(r.severity))}`}>{String(r.severity)}</span></div>
                      <div className="text-xs text-gray-500">{r.creator?.firstname} {r.creator?.lastname} · {new Date(r.created_at).toLocaleString()}</div>
                      <div className="text-sm text-gray-900 mt-1.5 line-clamp-2">{r.description}</div>
                      <div className="flex justify-between items-center mt-1.5 text-xs text-gray-500"><span>Status: {r.status}</span><ChevronRight className="w-4 h-4" /></div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Report sheet */}
      {selectedIncident && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setSelectedIncident(null)}>
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-extrabold text-gray-900 truncate">{selectedIncident.type}</h3>
              <button onClick={() => setSelectedIncident(null)} className="text-blue-600 font-semibold text-sm">Close</button>
            </div>
            <div className="flex gap-2 mt-2">
              <span className={`px-2 py-0.5 rounded text-xs font-medium uppercase ${sevClass(String(selectedIncident.severity))}`}>{String(selectedIncident.severity)}</span>
              <span className={`px-2 py-0.5 rounded text-xs font-medium ${selectedIncident.status === 'Closed' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}`}>{selectedIncident.status}</span>
            </div>

            <div className={sectionTitle}>Report</div>
            <div className={detailLabel}>Filed By</div><div className={detailValue}>{selectedIncident.creator?.firstname} {selectedIncident.creator?.lastname}</div>
            {!!selectedIncident.report_type && (
              <>
                <div className={detailLabel}>Team Lead</div>
                <div className={detailValue}>{teamLeadFor(selectedIncident.report_type) || `No lead currently set for ${selectedIncident.report_type}`}</div>
              </>
            )}
            <div className={detailLabel}>When</div><div className={detailValue}>{new Date(selectedIncident.created_at).toLocaleString()}</div>
            <div className={detailLabel}>Location</div><div className={detailValue}>{selectedIncident.incident_location?.address || 'Not recorded'}</div>
            <div className={detailLabel}>Description</div><div className={detailValue}>{selectedIncident.description || 'None given'}</div>
            {!!selectedIncident.notes && (<><div className={detailLabel}>Notes</div><div className={`${detailValue} whitespace-pre-wrap`}>{selectedIncident.notes}</div></>)}
            {!!selectedIncident.media_urls && (
              <>
                <div className={detailLabel}>Evidence</div>
                <div className="flex gap-2 overflow-x-auto mt-1.5">
                  {String(selectedIncident.media_urls).split(',').filter(Boolean).map((u: string) => (
                    <img key={u} src={u} alt="Evidence" className="w-24 h-24 object-cover rounded-lg border border-gray-200" />
                  ))}
                </div>
              </>
            )}

            <div className={sectionTitle}>Blacklist Link</div>
            {selectedIncident.suspect_name ? (
              <>
                <div className={detailLabel}>Linked To</div><div className={detailValue}>{selectedIncident.suspect_name}</div>
                <button disabled={busy} onClick={() => link(0)} className={`${actionBtn} !bg-red-600 hover:!bg-red-700`}>Remove Link</button>
              </>
            ) : !showPicker ? (
              <button onClick={() => setShowPicker(true)} className={actionBtn}>Link to a Blacklist Entry</button>
            ) : (
              <>
                <input className={textInput} value={blacklistSearch} onChange={(e) => setBlacklistSearch(e.target.value)} placeholder="Search the blacklist by name..." />
                <div className="space-y-2 mt-2">
                  {filteredBlacklist.slice(0, 8).map((e) => (
                    <button key={e.id} disabled={busy} onClick={() => link(e.id)} className="w-full text-left bg-white rounded-xl border border-gray-200 p-3 hover:bg-gray-50">
                      <div className="font-bold text-gray-900">{e.name}</div>
                      <div className="text-xs text-gray-500">{e.blacklist_type} · {e.threat_level}</div>
                    </button>
                  ))}
                  {blacklistSearch.trim() !== '' && filteredBlacklist.length === 0 && <p className="text-xs text-gray-500">No matching blacklist entries.</p>}
                </div>
              </>
            )}

            {!readOnly && selectedIncident.status !== 'Closed' && (
              <>
                <div className={sectionTitle}>Add a Note</div>
                <textarea className={textInput} rows={3} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Type a note for the record..." />
                <button disabled={!noteText.trim() || busy} onClick={addNote} className={actionBtn}>Add Note</button>

                <div className={sectionTitle}>Send to a Team</div>
                <div className="flex flex-wrap gap-2">
                  {REASSIGN_TARGETS.map((t) => (
                    <button key={t.role} disabled={busy} onClick={() => reassign(t.role, t.label)} className={chip(false)}>{t.label}</button>
                  ))}
                </div>

                <div className={sectionTitle}>Close This Report</div>
                {!showCloseForm ? (
                  <button onClick={() => setShowCloseForm(true)} className={`${actionBtn} !bg-red-600 hover:!bg-red-700`}>Close Report</button>
                ) : (
                  <>
                    <div className={detailLabel}>How Was It Resolved</div>
                    <div className="flex flex-wrap gap-2 mt-1.5">
                      {(['Resolved', 'Transferred', 'False Alarm'] as ResolutionType[]).map((r) => (
                        <button key={r} onClick={() => setResolutionType(r)} className={chip(resolutionType === r)}>{r}</button>
                      ))}
                    </div>
                    <div className={detailLabel}>Action Taken</div>
                    <textarea className={textInput} rows={2} value={actionTaken} onChange={(e) => setActionTaken(e.target.value)} placeholder="What was done..." />
                    <div className={detailLabel}>Outcome</div>
                    <textarea className={textInput} rows={2} value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="What happened..." />
                    <div className={detailLabel}>Closing Notes</div>
                    <textarea className={textInput} rows={2} value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} placeholder="Anything else for the record..." />
                    <button disabled={busy} onClick={closeReport} className={`${actionBtn} !bg-red-600 hover:!bg-red-700`}>Confirm Close</button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default OperationReportsReview;
