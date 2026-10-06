import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  TextInput,
  Modal,
  ScrollView,
  RefreshControl,
  Alert,
  Image,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { useLocalSearchParams, router } from 'expo-router';
import { RootState } from '../../../state/store';
import { Operation, OperationReport, ResolutionType } from '../../../types';
import {
  useGetOperationsQuery,
  useSearchOperationsQuery,
  useGetOperationIncidentsOversightQuery,
  useGetIncidentByIdQuery,
  useAddIncidentNoteMutation,
  useCloseIncidentMutation,
  useReassignIncidentMutation,
  useGetBlacklistQuery,
  useLinkIncidentToBlacklistMutation,
  useGetSpecialRoleAssignmentsQuery,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { dateToEventDateString } from '../../../utils/eventDate';

// Shared components — same design system as the rest of Admin
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatusBadge } from '../../shared/components/StatusBadge';

const PAGE_SIZE = 20;

type StatusFilter = 'all' | 'active' | 'completed' | 'archived' | 'cancelled';

// Date-range filter: the backend previously required a strict
// "2006-01-02 15:04:05.000" timestamp and compared it as a plain string
// against Operations.event_date (a bare "YYYY-MM-DD"), so a real date could
// return zero matches or reject valid input outright. The backend now parses
// and compares from/to at day precision (same "YYYY-MM-DD" format
// event_date is actually stored in), so this screen formats dates the same
// way AddOperationScreen does when creating an operation - reading the
// picker's own calendar day directly, never round-tripping through
// toISOString()/UTC, which can silently shift the day depending on the time
// of day and the phone's time zone.
const toBackendDate = (d: Date) => dateToEventDateString(d);

const MetricTile = ({
  label, value, color, theme,
}: { label: string; value: number; color: string; theme: AppTheme }) => {
  const s = useMemo(() => styles(theme), [theme]);
  return (
    <View style={[s.metricTile, { borderTopColor: color }]}>
      <Text style={[s.metricValue, { color }]}>{value}</Text>
      <Text style={s.metricLabel}>{label}</Text>
    </View>
  );
};

const AdminReportsScreen = () => {
  const theme = useAppTheme();
  const s = useMemo(() => styles(theme), [theme]);
  const { user, selectedRole } = useSelector((state: RootState) => state.auth);
  // C13c: this screen is now also reachable by M&E (Reports tab), who has
  // the same blacklist authority as Admin but not Admin/Gideon's other
  // report-management authority (adding a note, reassigning to a team,
  // closing a report - all genuinely Admin/Gideon-only on the backend).
  const canManageReport = selectedRole !== 'monitoring_evaluation';

  // Aggregate summary counts — one full fetch, same convention already used
  // by OperationReportsScreen for its own KPI cards. The browsable list
  // below does NOT use this data; it uses the paginated search endpoint.
  const { data: allOperations = [], isLoading: loadingStats, refetch: refetchStats } = useGetOperationsQuery();
  const stats = useMemo(() => ({
    total: allOperations.length,
    active: allOperations.filter(o => o.status_raw === 'active').length,
    completed: allOperations.filter(o => o.status_raw === 'completed').length,
    archived: allOperations.filter(o => o.status_raw === 'archived').length,
    cancelled: allOperations.filter(o => o.status_raw === 'cancelled').length,
  }), [allOperations]);

  // Search, filter, and pagination — server-side, same pattern as the
  // Admin Users / Workforce / Organizations lists built earlier.
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [fromDate, setFromDate] = useState<Date | null>(null);
  const [toDate, setToDate] = useState<Date | null>(null);
  const [showFromPicker, setShowFromPicker] = useState(false);
  const [showToPicker, setShowToPicker] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchText.trim()), 350);
    return () => clearTimeout(t);
  }, [searchText]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter, fromDate, toDate]);

  const { data: searchResult, isFetching: isFetchingList, refetch: refetchList } = useSearchOperationsQuery({
    name: debouncedSearch || undefined,
    status: statusFilter === 'all' ? undefined : statusFilter,
    from: fromDate ? toBackendDate(fromDate) : undefined,
    to: toDate ? toBackendDate(toDate) : undefined,
    page,
    limit: PAGE_SIZE,
  });
  const operations = searchResult?.operations || [];
  const totalCount = searchResult?.total || 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refetchStats(), refetchList()]);
    setRefreshing(false);
  };

  // Detail modal — real per-operation incident data, not the placeholder
  // incidentCount/checkinCount fields the older Operation Reports screen
  // relies on (those are never populated by the backend and always read 0).
  const [selectedOp, setSelectedOp] = useState<Operation | null>(null);
  // The incident list under one operation is drawn 20 at a time ("Load more" adds
  // 20), so a big event with hundreds of reports is never all on screen at once.
  const [incidentsShown, setIncidentsShown] = useState(PAGE_SIZE);
  useEffect(() => { setIncidentsShown(PAGE_SIZE); }, [selectedOp?.id]);
  const { data: incidentReports, isLoading: loadingIncidents, isError: incidentsError } = useGetOperationIncidentsOversightQuery(
    { operationId: selectedOp ? parseInt(selectedOp.id, 10) : 0 },
    { skip: !selectedOp }
  );

  // G10b: this screen had no visibility into who was actually on an
  // operation's roster at all - reusing the same roster query
  // OperationRosterScreen already uses, just to read who the lead is per
  // team, not to manage the roster from here.
  const { data: rosterEntries = [] } = useGetSpecialRoleAssignmentsQuery(
    selectedOp ? parseInt(selectedOp.id, 10) : 0,
    { skip: !selectedOp }
  );
  const teamLeadFor = (reportType?: string) => {
    if (!reportType) return null;
    const entry = (rosterEntries as any[]).find(r => r.role === reportType && r.is_lead);
    if (!entry?.user) return null;
    return [entry.user.firstname, entry.user.lastname].filter(Boolean).join(' ') || entry.user.user_name || null;
  };

  const incidentSummary = useMemo(() => {
    const list = incidentReports || [];
    const byStatus: Record<string, number> = {};
    const bySeverity: Record<string, number> = {};
    let escalatedToQRF = 0;
    const byQRFStatus: Record<string, number> = {};
    for (const inc of list) {
      byStatus[inc.status] = (byStatus[inc.status] || 0) + 1;
      bySeverity[inc.severity] = (bySeverity[inc.severity] || 0) + 1;
      if (inc.escalated_to_qrf) escalatedToQRF += 1;
      if (inc.qrf_status) byQRFStatus[inc.qrf_status] = (byQRFStatus[inc.qrf_status] || 0) + 1;
    }
    return { total: list.length, byStatus, bySeverity, escalatedToQRF, byQRFStatus };
  }, [incidentReports]);

  // Operation.gideon is a shared field also compared literally as
  // 'Not Assigned' by OperationControlScreen/OperationHistoryScreen — that
  // string can't change without breaking those screens, so this is a
  // display-only relabel scoped to this screen, not a change to the shared
  // field's value.
  const gideonDisplay = (gideon: string) => (gideon === 'Not Assigned' ? 'Unassigned' : gideon);

  // Report detail — opened by tapping a report card inside the operation modal.
  // Refetch keeps this in step with the list underneath after Add note /
  // Reassign / Close, without a second round trip: those mutations already
  // invalidate the Incident/QRFIncident cache tags this same query reads.
  const [selectedIncident, setSelectedIncident] = useState<OperationReport | null>(null);
  useEffect(() => {
    if (selectedIncident && incidentReports) {
      const fresh = incidentReports.find(r => r.id === selectedIncident.id);
      // The reference-equality check is what stops this from looping: once
      // `fresh` is the very object already in state, setState is skipped.
      if (fresh && fresh !== selectedIncident) setSelectedIncident(fresh);
    }
  }, [incidentReports, selectedIncident]);

  // B13b: a notification tap for an incident lands here with just the
  // incident's own id (?id=) - this screen otherwise only shows an
  // incident's detail once its OPERATION has already been picked, so the
  // deep-link has to look the incident up on its own first (to learn which
  // operation it's on) before the normal selectedOp/selectedIncident flow
  // can open it. `consumedDeepLink` stops it from reopening the modal every
  // time the user closes it and comes back to this screen with the same URL.
  const { id: deepLinkIncidentIdParam } = useLocalSearchParams<{ id?: string }>();
  const [consumedDeepLink, setConsumedDeepLink] = useState(false);
  const deepLinkIncidentId = deepLinkIncidentIdParam ? Number(deepLinkIncidentIdParam) : undefined;
  const { data: deepLinkIncident } = useGetIncidentByIdQuery(
    { incidentId: deepLinkIncidentId as number },
    { skip: !deepLinkIncidentId || consumedDeepLink }
  );
  useEffect(() => {
    if (!deepLinkIncident || consumedDeepLink || !allOperations.length) return;
    const op = allOperations.find(o => Number(o.id) === deepLinkIncident.operation_id);
    if (op) {
      setSelectedOp(op);
      setSelectedIncident(deepLinkIncident);
    }
    setConsumedDeepLink(true);
  }, [deepLinkIncident, consumedDeepLink, allOperations]);

  const [addIncidentNote, { isLoading: isAddingNote }] = useAddIncidentNoteMutation();
  const [closeIncident, { isLoading: isClosing }] = useCloseIncidentMutation();
  const [reassignIncident, { isLoading: isReassigning }] = useReassignIncidentMutation();
  const [noteText, setNoteText] = useState('');
  const [showCloseForm, setShowCloseForm] = useState(false);
  const [resolutionType, setResolutionType] = useState<ResolutionType>('Resolved');
  const [closeNotes, setCloseNotes] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [outcome, setOutcome] = useState('');

  // C13b: link a report to the real person a blacklist entry is about, so
  // that entry's own history has something real to find. Admin/M&E only -
  // matches who can already write to the blacklist itself.
  const { data: blacklistEntries = [] } = useGetBlacklistQuery();
  const [linkIncidentToBlacklist, { isLoading: isLinkingBlacklist }] = useLinkIncidentToBlacklistMutation();
  const [blacklistSearch, setBlacklistSearch] = useState('');
  const [showBlacklistPicker, setShowBlacklistPicker] = useState(false);

  const openIncident = (report: OperationReport) => {
    setSelectedIncident(report);
    setNoteText('');
    setShowCloseForm(false);
    setResolutionType('Resolved');
    setCloseNotes('');
    setActionTaken('');
    setOutcome('');
    setBlacklistSearch('');
    setShowBlacklistPicker(false);
  };

  const filteredBlacklistEntries = useMemo(
    () => blacklistEntries.filter(e => (e.name || '').toLowerCase().includes(blacklistSearch.toLowerCase())),
    [blacklistEntries, blacklistSearch]
  );

  const handleLinkBlacklist = async (blacklistEntryId: number) => {
    if (!selectedIncident || !selectedOp) return;
    try {
      await linkIncidentToBlacklist({
        incidentId: selectedIncident.id,
        blacklistEntryId,
        operationId: parseInt(selectedOp.id, 10),
      }).unwrap();
      setShowBlacklistPicker(false);
      setBlacklistSearch('');
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Could not link this report to the blacklist entry.');
    }
  };

  const handleUnlinkBlacklist = async () => {
    if (!selectedIncident || !selectedOp) return;
    try {
      await linkIncidentToBlacklist({
        incidentId: selectedIncident.id,
        blacklistEntryId: 0,
        operationId: parseInt(selectedOp.id, 10),
      }).unwrap();
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Could not remove the blacklist link.');
    }
  };

  const handleAddNote = async () => {
    if (!selectedIncident || !noteText.trim()) return;
    try {
      await addIncidentNote({ incidentId: selectedIncident.id, note: noteText.trim() }).unwrap();
      setNoteText('');
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Could not add the note.');
    }
  };

  const reassignTargets: { role: string; label: string }[] = [
    { role: 'qrf', label: 'QRF' },
    { role: 'access_control', label: 'Access Control' },
    { role: 'crowd_control', label: 'Crowd Control' },
    { role: 'surveillance', label: 'Surveillance' },
    { role: 'traffic', label: 'Traffic' },
  ];
  const handleReassign = async (role: string) => {
    if (!selectedIncident) return;
    try {
      await reassignIncident({ incidentId: selectedIncident.id, role }).unwrap();
      Alert.alert('Sent', `Report sent to the ${reassignTargets.find(t => t.role === role)?.label} queue.`);
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Could not reassign the report.');
    }
  };

  const handleCloseReport = async () => {
    if (!selectedIncident) return;
    if (!resolutionType) return Alert.alert('Error', 'Choose how it was resolved.');
    try {
      await closeIncident({
        id: selectedIncident.id,
        payload: { resolution_type: resolutionType, notes: closeNotes, action_taken: actionTaken, outcome },
      }).unwrap();
      Alert.alert('Closed', 'The report is closed.');
      setSelectedIncident(null);
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Could not close the report.');
    }
  };

  const hasDateFilter = !!fromDate || !!toDate;
  const clearDateFilter = () => { setFromDate(null); setToDate(null); };

  const statusChips: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'active', label: 'Active' },
    { key: 'completed', label: 'Completed' },
    { key: 'archived', label: 'Archived' },
    { key: 'cancelled', label: 'Cancelled' },
  ];

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader
        title="Reports"
        subtitle="Operations overview"
        icon="bar-chart"
        showBackButton
        userAvatar={user?.avatar}
        rightElement={
          // G10b: this screen had no export affordance at all, despite being
          // the obvious place to reach it from - the dedicated incident
          // export screen already existed, just never linked from here.
          <TouchableOpacity
            onPress={() => router.push('/(app)/exportIncidents' as any)}
            accessibilityLabel="Export incident data"
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="download-outline" size={22} color={theme.colors.text} />
          </TouchableOpacity>
        }
      />

      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={theme.colors.primary} />}
        keyboardShouldPersistTaps="handled"
      >
        {/* Summary */}
        <Text style={s.sectionTitle}>Operation Summary</Text>
        {loadingStats ? (
          <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 16 }} />
        ) : (
          <View style={s.metricGrid}>
            <MetricTile label="Total" value={stats.total} color={theme.colors.primary} theme={theme} />
            <MetricTile label="Active" value={stats.active} color={theme.colors.success} theme={theme} />
            {/* One-off decorative accent: cyan distinguishes this tile from the
                other four, which already use primary/success/textSecondary/error -
                no existing theme token fits a fifth distinct category color. */}
            <MetricTile label="Completed" value={stats.completed} color="#06B6D4" theme={theme} />
            <MetricTile label="Archived" value={stats.archived} color={theme.colors.textSecondary} theme={theme} />
            <MetricTile label="Cancelled" value={stats.cancelled} color={theme.colors.error} theme={theme} />
          </View>
        )}

        {/* Search & filters */}
        <Text style={s.sectionTitle}>Find an Operation</Text>
        <View style={s.searchBar}>
          <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
          <TextInput
            style={s.searchInput}
            placeholder="Search by operation name..."
            placeholderTextColor={theme.colors.textSecondary}
            value={searchText}
            onChangeText={setSearchText}
            autoCapitalize="none"
          />
          {searchText.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchText('')}
              accessibilityLabel="Clear search"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close-circle" size={18} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow} keyboardShouldPersistTaps="handled">
          {statusChips.map(c => (
            <TouchableOpacity
              key={c.key}
              style={[s.chip, statusFilter === c.key && s.chipActive]}
              onPress={() => setStatusFilter(c.key)}
              accessibilityLabel={c.label}
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={[s.chipText, statusFilter === c.key && s.chipTextActive]}>{c.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={s.dateRow}>
          <TouchableOpacity
            style={s.dateBtn}
            onPress={() => setShowFromPicker(true)}
            accessibilityLabel={fromDate ? `From date, ${toBackendDate(fromDate)}` : 'Set from date'}
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="calendar-outline" size={15} color={theme.colors.textSecondary} />
            <Text style={s.dateBtnText}>{fromDate ? toBackendDate(fromDate) : 'From Date'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={s.dateBtn}
            onPress={() => setShowToPicker(true)}
            accessibilityLabel={toDate ? `To date, ${toBackendDate(toDate)}` : 'Set to date'}
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="calendar-outline" size={15} color={theme.colors.textSecondary} />
            <Text style={s.dateBtnText}>{toDate ? toBackendDate(toDate) : 'To Date'}</Text>
          </TouchableOpacity>
          {hasDateFilter && (
            <TouchableOpacity
              style={s.dateClearBtn}
              onPress={clearDateFilter}
              accessibilityLabel="Clear date filter"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close-circle" size={15} color={theme.colors.error} />
              <Text style={s.dateClearText}>Clear</Text>
            </TouchableOpacity>
          )}
        </View>
        {showFromPicker && (
          <DateTimePicker
            value={fromDate ?? new Date()}
            mode="date"
            display="default"
            // Can't be after the "To" date already picked, if any - stops a
            // backwards range from being picked in the first place instead
            // of silently returning zero results.
            maximumDate={toDate ?? undefined}
            onChange={(e, d) => { setShowFromPicker(false); if (d) setFromDate(d); }}
          />
        )}
        {showToPicker && (
          <DateTimePicker
            value={toDate ?? new Date()}
            mode="date"
            display="default"
            minimumDate={fromDate ?? undefined}
            onChange={(e, d) => { setShowToPicker(false); if (d) setToDate(d); }}
          />
        )}

        {/* List */}
        <Text style={s.sectionTitle}>
          {isFetchingList ? 'Loading…' : `${totalCount} Operation${totalCount !== 1 ? 's' : ''}`}
        </Text>

        {isFetchingList && operations.length === 0 ? (
          <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 24 }} />
        ) : operations.length === 0 ? (
          <View style={s.emptyState}>
            <Ionicons name="document-text-outline" size={40} color={theme.colors.textSecondary} />
            <Text style={s.emptyText}>
              {debouncedSearch || statusFilter !== 'all'
                ? 'No operations match your search or filters.'
                : 'No operations found.'}
            </Text>
          </View>
        ) : (
          operations.map(op => (
            <TouchableOpacity
              key={op.id}
              style={s.opCard}
              onPress={() => setSelectedOp(op)}
              activeOpacity={0.85}
              accessibilityLabel={`View operation ${op.title}`}
              accessibilityRole="button"
            >
              <View style={{ flex: 1 }}>
                <Text style={s.opTitle} numberOfLines={1}>{op.title}</Text>
                <Text style={s.opSub} numberOfLines={1}>{op.venue || op.location} · {op.date}</Text>
                <Text style={s.opSub} numberOfLines={1}>{gideonDisplay(op.gideon)}</Text>
              </View>
              <StatusBadge label={op.status.toUpperCase()} type={op.status_raw === 'active' ? 'success' : op.status_raw === 'cancelled' ? 'error' : 'info'} />
            </TouchableOpacity>
          ))
        )}

        {totalCount > 0 && (
          <View style={s.pageRow}>
            <TouchableOpacity
              style={[s.pageBtn, page <= 1 && s.pageBtnDisabled]}
              onPress={() => setPage(p => Math.max(1, p - 1))}
              disabled={page <= 1}
              accessibilityLabel="Previous page"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="chevron-back" size={16} color={theme.colors.text} />
              <Text style={{ color: theme.colors.text }}>Prev</Text>
            </TouchableOpacity>
            <Text style={{ color: theme.colors.textSecondary }}>
              {isFetchingList ? 'Loading…' : `Page ${page} of ${totalPages}`}
            </Text>
            <TouchableOpacity
              style={[s.pageBtn, page >= totalPages && s.pageBtnDisabled]}
              onPress={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              accessibilityLabel="Next page"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={{ color: theme.colors.text }}>Next</Text>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* Detail modal */}
      <Modal visible={!!selectedOp} animationType="slide" onRequestClose={() => setSelectedOp(null)}>
        <View style={s.modalWrap}>
          <View style={s.modalHeader}>
            <Text style={s.modalTitle} numberOfLines={1}>{selectedOp?.title}</Text>
            <TouchableOpacity
              onPress={() => setSelectedOp(null)}
              accessibilityLabel="Close operation details"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={s.modalClose}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={s.modalBody} contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
            {selectedOp && (
              <>
                <DashboardSection title="Operation Details">
                  <Text style={s.detailLabel}>Venue</Text>
                  <Text style={s.detailValue}>{selectedOp.venue || selectedOp.location}</Text>
                  <Text style={s.detailLabel}>Event Date</Text>
                  <Text style={s.detailValue}>{selectedOp.date}</Text>
                  <Text style={s.detailLabel}>Status</Text>
                  <Text style={s.detailValue}>{selectedOp.status}</Text>
                  <Text style={s.detailLabel}>Assigned Gideon</Text>
                  <Text style={s.detailValue}>{gideonDisplay(selectedOp.gideon)}</Text>
                  <Text style={s.detailLabel}>Created</Text>
                  <Text style={s.detailValue}>
                    {selectedOp.created_at ? new Date(selectedOp.created_at).toLocaleString() : 'Not available'}
                  </Text>
                  {/* G10b: this modal had no way to see who was actually on
                      this operation's roster - links out to the existing
                      roster screen rather than duplicating it here. */}
                  <TouchableOpacity
                    style={s.rosterLinkBtn}
                    onPress={() => router.push({ pathname: '/(app)/operationRoster' as any, params: { opId: selectedOp.id, opTitle: selectedOp.title } })}
                    accessibilityLabel="View operation roster"
                    accessibilityRole="button"
                  >
                    <Ionicons name="people-outline" size={16} color={theme.colors.primary} />
                    <Text style={s.rosterLinkText}>View Roster</Text>
                    <Ionicons name="chevron-forward" size={16} color={theme.colors.primary} />
                  </TouchableOpacity>
                </DashboardSection>

                <DashboardSection title="Incident Summary">
                  {loadingIncidents ? (
                    <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 16 }} />
                  ) : incidentsError ? (
                    <Text style={s.emptyText}>Could not load incidents for this operation.</Text>
                  ) : incidentSummary.total === 0 ? (
                    <Text style={s.emptyText}>No incidents recorded for this operation.</Text>
                  ) : (
                    <>
                      <View style={s.summaryRow}>
                        <View style={s.summaryTile}>
                          <Text style={[s.summaryNum, { color: theme.colors.primary }]}>{incidentSummary.total}</Text>
                          <Text style={s.summaryLabel}>Total Incidents</Text>
                        </View>
                        <View style={s.summaryTile}>
                          <Text style={[s.summaryNum, { color: theme.colors.warning }]}>{incidentSummary.escalatedToQRF}</Text>
                          <Text style={s.summaryLabel}>Escalated to QRF</Text>
                        </View>
                      </View>

                      <Text style={s.detailLabel}>By Status</Text>
                      {Object.entries(incidentSummary.byStatus).map(([k, v]) => (
                        <View key={k} style={s.breakdownRow}>
                          <Text style={s.breakdownLabel}>{k}</Text>
                          <Text style={s.breakdownValue}>{v}</Text>
                        </View>
                      ))}

                      <Text style={s.detailLabel}>By Severity</Text>
                      {Object.entries(incidentSummary.bySeverity).map(([k, v]) => (
                        <View key={k} style={s.breakdownRow}>
                          <Text style={s.breakdownLabel}>{k}</Text>
                          <Text style={s.breakdownValue}>{v}</Text>
                        </View>
                      ))}

                      {Object.keys(incidentSummary.byQRFStatus).length > 0 && (
                        <>
                          <Text style={s.detailLabel}>QRF Status</Text>
                          {Object.entries(incidentSummary.byQRFStatus).map(([k, v]) => (
                            <View key={k} style={s.breakdownRow}>
                              <Text style={s.breakdownLabel}>{k}</Text>
                              <Text style={s.breakdownValue}>{v}</Text>
                            </View>
                          ))}
                        </>
                      )}
                    </>
                  )}
                </DashboardSection>

                {incidentReports && incidentReports.length > 0 && (
                  <DashboardSection title="Incidents">
                    {incidentReports.slice(0, incidentsShown).map(report => (
                      <TouchableOpacity
                        key={report.id}
                        style={s.reportCard}
                        activeOpacity={0.8}
                        onPress={() => openIncident(report)}
                        accessibilityLabel={`View report: ${report.type}`}
                        accessibilityRole="button"
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={s.opTitle}>{report.type}</Text>
                          {(() => {
                            // Real runtime values are 'minor'/'moderate'/'critical' (the
                            // backend Incident.Severity enum) — OperationReport's own
                            // 'critical'|'high'|'medium'|'low' typing is inaccurate and
                            // intentionally left alone (see the type's own comment), so
                            // this reads the raw string rather than trusting that union.
                            const sev = String(report.severity);
                            return (
                              <StatusBadge
                                label={sev.toUpperCase()}
                                type={sev === 'critical' ? 'error' : sev === 'moderate' ? 'warning' : 'neutral'}
                              />
                            );
                          })()}
                        </View>
                        <Text style={s.opSub}>
                          {report.creator?.firstname} {report.creator?.lastname} · {new Date(report.created_at).toLocaleString()}
                        </Text>
                        <Text style={[s.detailValue, { marginTop: 6 }]} numberOfLines={2}>{report.description}</Text>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                          <Text style={s.opSub}>Status: {report.status}</Text>
                          <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
                        </View>
                      </TouchableOpacity>
                    ))}
                    {incidentReports.length > incidentsShown && (
                      <TouchableOpacity
                        style={{ alignItems: 'center', paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border }}
                        onPress={() => setIncidentsShown((n) => n + PAGE_SIZE)}
                        accessibilityRole="button"
                        accessibilityLabel={"Load more incidents, " + (incidentReports.length - incidentsShown) + " more"}
                      >
                        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.primary }}>Load more ({incidentReports.length - incidentsShown} more)</Text>
                      </TouchableOpacity>
                    )}
                  </DashboardSection>
                )}
              </>
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Report detail: read the full report and act on it (note, send to a
          team's queue, close). What the Admin could only see a card of before. */}
      <Modal visible={!!selectedIncident} animationType="slide" onRequestClose={() => setSelectedIncident(null)}>
        <View style={s.modalWrap}>
          <View style={s.modalHeader}>
            <Text style={s.modalTitle} numberOfLines={1}>{selectedIncident?.type}</Text>
            <TouchableOpacity
              onPress={() => setSelectedIncident(null)}
              accessibilityLabel="Close report details"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={s.modalClose}>Close</Text>
            </TouchableOpacity>
          </View>
          {selectedIncident && (
            <ScrollView style={s.modalBody} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <StatusBadge
                  label={String(selectedIncident.severity).toUpperCase()}
                  type={String(selectedIncident.severity) === 'critical' ? 'error' : String(selectedIncident.severity) === 'moderate' ? 'warning' : 'neutral'}
                />
                <StatusBadge label={selectedIncident.status} type={selectedIncident.status === 'Closed' ? 'success' : 'info'} />
              </View>

              <DashboardSection title="Report">
                <Text style={s.detailLabel}>Filed By</Text>
                <Text style={s.detailValue}>{selectedIncident.creator?.firstname} {selectedIncident.creator?.lastname}</Text>
                {/* G10b: report detail had no way to see which team the
                    reporter belongs to, or who currently leads it on this
                    operation - a real gap when deciding who to reassign to. */}
                {!!selectedIncident.report_type && (
                  <>
                    <Text style={s.detailLabel}>Team Lead</Text>
                    <Text style={s.detailValue}>
                      {teamLeadFor(selectedIncident.report_type) || `No lead currently set for ${selectedIncident.report_type}`}
                    </Text>
                  </>
                )}
                <Text style={s.detailLabel}>When</Text>
                <Text style={s.detailValue}>{new Date(selectedIncident.created_at).toLocaleString()}</Text>
                <Text style={s.detailLabel}>Location</Text>
                <Text style={s.detailValue}>{selectedIncident.incident_location?.address || 'Not recorded'}</Text>
                <Text style={s.detailLabel}>Description</Text>
                <Text style={s.detailValue}>{selectedIncident.description || 'None given'}</Text>
                {!!selectedIncident.notes && (
                  <>
                    <Text style={s.detailLabel}>Notes</Text>
                    <Text style={s.detailValue}>{selectedIncident.notes}</Text>
                  </>
                )}
                {!!selectedIncident.media_urls && (
                  <>
                    <Text style={s.detailLabel}>Evidence</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }} keyboardShouldPersistTaps="handled">
                      {selectedIncident.media_urls.split(',').filter(Boolean).map((url) => (
                        <Image key={url} source={{ uri: url }} style={s.evidenceThumb} />
                      ))}
                    </ScrollView>
                  </>
                )}
              </DashboardSection>

              <DashboardSection title="Blacklist Link">
                {selectedIncident.suspect_name ? (
                  <>
                    <Text style={s.detailLabel}>Linked To</Text>
                    <Text style={s.detailValue}>{selectedIncident.suspect_name}</Text>
                    <TouchableOpacity
                      style={[s.actionBtn, { backgroundColor: theme.colors.error }, isLinkingBlacklist && s.actionBtnDisabled]}
                      onPress={handleUnlinkBlacklist}
                      disabled={isLinkingBlacklist}
                      accessibilityLabel="Remove blacklist link"
                      accessibilityRole="button"
                    >
                      {isLinkingBlacklist ? <ActivityIndicator color={theme.colors.white} /> : <Text style={s.actionBtnText}>Remove Link</Text>}
                    </TouchableOpacity>
                  </>
                ) : !showBlacklistPicker ? (
                  <TouchableOpacity
                    style={s.actionBtn}
                    onPress={() => setShowBlacklistPicker(true)}
                    accessibilityLabel="Link to a blacklist entry"
                    accessibilityRole="button"
                  >
                    <Text style={s.actionBtnText}>Link to a Blacklist Entry</Text>
                  </TouchableOpacity>
                ) : (
                  <>
                    <TextInput
                      style={s.searchInput}
                      value={blacklistSearch}
                      onChangeText={setBlacklistSearch}
                      placeholder="Search the blacklist by name..."
                      placeholderTextColor={theme.colors.textSecondary}
                    />
                    {filteredBlacklistEntries.slice(0, 8).map(entry => (
                      <TouchableOpacity
                        key={entry.id}
                        style={s.reportCard}
                        disabled={isLinkingBlacklist}
                        onPress={() => handleLinkBlacklist(entry.id)}
                        accessibilityLabel={`Link to ${entry.name}`}
                        accessibilityRole="button"
                      >
                        <Text style={s.opTitle}>{entry.name}</Text>
                        <Text style={s.opSub}>{entry.blacklist_type} · {entry.threat_level}</Text>
                      </TouchableOpacity>
                    ))}
                    {blacklistSearch.trim() !== '' && filteredBlacklistEntries.length === 0 && (
                      <Text style={s.opSub}>No matching blacklist entries.</Text>
                    )}
                  </>
                )}
              </DashboardSection>

              {canManageReport && selectedIncident.status !== 'Closed' && (
                <>
                  <DashboardSection title="Add a Note">
                    <TextInput
                      style={[s.searchInput, s.noteInput]}
                      value={noteText}
                      onChangeText={setNoteText}
                      placeholder="Type a note for the record..."
                      placeholderTextColor={theme.colors.textSecondary}
                      multiline
                    />
                    <TouchableOpacity
                      style={[s.actionBtn, (!noteText.trim() || isAddingNote) && s.actionBtnDisabled]}
                      onPress={handleAddNote}
                      disabled={!noteText.trim() || isAddingNote}
                      accessibilityLabel="Add note"
                      accessibilityRole="button"
                    >
                      {isAddingNote ? <ActivityIndicator color={theme.colors.white} /> : <Text style={s.actionBtnText}>Add Note</Text>}
                    </TouchableOpacity>
                  </DashboardSection>

                  <DashboardSection title="Send to a Team">
                    <View style={s.chipRow}>
                      {reassignTargets.map(t => (
                        <TouchableOpacity
                          key={t.role}
                          style={s.chip}
                          onPress={() => handleReassign(t.role)}
                          disabled={isReassigning}
                          accessibilityLabel={`Send to ${t.label}`}
                          accessibilityRole="button"
                          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        >
                          <Text style={s.chipText}>{t.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </DashboardSection>

                  <DashboardSection title="Close This Report">
                    {!showCloseForm ? (
                      <TouchableOpacity
                        style={[s.actionBtn, { backgroundColor: theme.colors.error }]}
                        onPress={() => setShowCloseForm(true)}
                        accessibilityLabel="Close report"
                        accessibilityRole="button"
                      >
                        <Text style={s.actionBtnText}>Close Report</Text>
                      </TouchableOpacity>
                    ) : (
                      <>
                        <Text style={s.detailLabel}>How Was It Resolved</Text>
                        <View style={s.chipRow}>
                          {(['Resolved', 'Transferred', 'False Alarm'] as ResolutionType[]).map(r => (
                            <TouchableOpacity
                              key={r}
                              style={[s.chip, resolutionType === r && s.chipActive]}
                              onPress={() => setResolutionType(r)}
                              accessibilityLabel={r}
                              accessibilityRole="button"
                              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                            >
                              <Text style={[s.chipText, resolutionType === r && s.chipTextActive]}>{r}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        <Text style={s.detailLabel}>Action Taken</Text>
                        <TextInput
                          style={[s.searchInput, s.noteInput]}
                          value={actionTaken}
                          onChangeText={setActionTaken}
                          placeholder="What was done..."
                          placeholderTextColor={theme.colors.textSecondary}
                          multiline
                        />
                        <Text style={s.detailLabel}>Outcome</Text>
                        <TextInput
                          style={[s.searchInput, s.noteInput]}
                          value={outcome}
                          onChangeText={setOutcome}
                          placeholder="What happened..."
                          placeholderTextColor={theme.colors.textSecondary}
                          multiline
                        />
                        <Text style={s.detailLabel}>Closing Notes</Text>
                        <TextInput
                          style={[s.searchInput, s.noteInput]}
                          value={closeNotes}
                          onChangeText={setCloseNotes}
                          placeholder="Anything else for the record..."
                          placeholderTextColor={theme.colors.textSecondary}
                          multiline
                        />
                        <TouchableOpacity
                          style={[s.actionBtn, { backgroundColor: theme.colors.error }, isClosing && s.actionBtnDisabled]}
                          onPress={handleCloseReport}
                          disabled={isClosing}
                          accessibilityLabel="Confirm close"
                          accessibilityRole="button"
                        >
                          {isClosing ? <ActivityIndicator color={theme.colors.white} /> : <Text style={s.actionBtnText}>Confirm Close</Text>}
                        </TouchableOpacity>
                      </>
                    )}
                  </DashboardSection>
                </>
              )}
            </ScrollView>
          )}
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const styles = (theme: AppTheme) => StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
  sectionTitle: {
    fontSize: 13, fontWeight: '700', color: theme.colors.text,
    textTransform: 'uppercase', letterSpacing: 0.6,
    marginBottom: 12, marginTop: 16,
  },

  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metricTile: {
    flex: 1, minWidth: '30%', backgroundColor: theme.colors.card,
    borderRadius: 12, padding: 14, borderWidth: 1, borderColor: theme.colors.border,
    borderTopWidth: 3, alignItems: 'flex-start',
  },
  metricValue: { fontSize: 24, fontWeight: '800' },
  metricLabel: { fontSize: 12, color: theme.colors.textSecondary, fontWeight: '600', marginTop: 2 },

  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: theme.colors.card, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 10,
    borderWidth: 1, borderColor: theme.colors.border, marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.text },

  chipRow: { gap: 8, paddingBottom: 10 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
    backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border,
  },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  chipTextActive: { color: theme.colors.white },

  dateRow: { flexDirection: 'row', gap: 8, marginBottom: 10, flexWrap: 'wrap' },
  dateBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: theme.colors.card, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 9,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  dateBtnText: { fontSize: 12, fontWeight: '600', color: theme.colors.text },
  dateClearBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8 },
  dateClearText: { fontSize: 12, fontWeight: '700', color: theme.colors.error },

  emptyState: { alignItems: 'center', paddingVertical: 40, gap: 10 },
  emptyText: { fontSize: 14, color: theme.colors.textSecondary, textAlign: 'center' },

  opCard: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: theme.colors.card, borderRadius: 12, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  opTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  opSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },

  pageRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  pageBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 8 },
  pageBtnDisabled: { opacity: 0.5 },

  modalWrap: { flex: 1, backgroundColor: theme.colors.background },
  modalHeader: { padding: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text, flex: 1, marginRight: 12 },
  modalClose: { color: theme.colors.primary, fontWeight: '700' },
  modalBody: { paddingHorizontal: 20 },

  detailLabel: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary, marginTop: 14, textTransform: 'uppercase', letterSpacing: 0.6 },
  detailValue: { fontSize: 15, color: theme.colors.text, marginTop: 6 },
  rosterLinkBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16, alignSelf: 'flex-start' },
  rosterLinkText: { fontSize: 14, fontWeight: '700', color: theme.colors.primary },

  summaryRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  summaryTile: {
    flex: 1, backgroundColor: theme.colors.card, borderRadius: 12, padding: 14,
    borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center',
  },
  summaryNum: { fontSize: 22, fontWeight: '800' },
  summaryLabel: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600', marginTop: 4, textAlign: 'center' },

  breakdownRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  breakdownLabel: { fontSize: 13, color: theme.colors.text, textTransform: 'capitalize' },
  breakdownValue: { fontSize: 13, fontWeight: '700', color: theme.colors.text },

  reportCard: { backgroundColor: theme.colors.card, padding: 14, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },

  evidenceThumb: { width: 90, height: 90, borderRadius: 10, marginRight: 8, backgroundColor: theme.colors.border },
  noteInput: { minHeight: 70, textAlignVertical: 'top', alignItems: 'flex-start', marginTop: 6 },
  actionBtn: { backgroundColor: theme.colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 12 },
  actionBtnDisabled: { opacity: 0.5 },
  actionBtnText: { color: theme.colors.white, fontWeight: '800', fontSize: 15 },
});

export default AdminReportsScreen;
