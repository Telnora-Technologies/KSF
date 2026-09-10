import React, { useState, useEffect, useCallback, useMemo} from 'react';
import { useFocusEffect } from 'expo-router';
import { 
  View, 
  Text, 
  StyleSheet, 
  ActivityIndicator, 
  Alert,
  TouchableOpacity,
  Modal,
  TextInput,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { Operation, Zone } from '../../../types';
import {
  useGetUnitsQuery,

  useGetIncidentsQuery,
  useGetBroadcastsQuery,
  useGetOperationsQuery,
  useGetZonesQuery,
  useUpdateOperationMutation,
  useDeleteOperationMutation,
  useSearchOperationsQuery,
  useArchiveOperationMutation,
  useGetOperationReportsQuery,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const OperationsScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  
  const { data: operations = [], isLoading: loading, refetch: fetchOperations } = useGetOperationsQuery();
  const { data: zones = [], isLoading: zonesLoading } = useGetZonesQuery();

  const [updateOperation, { isLoading: saving }] = useUpdateOperationMutation();
  const [deleteOperation] = useDeleteOperationMutation();
  const [archiveOperation, { isLoading: isArchiving }] = useArchiveOperationMutation();

  const [searchTerm, setSearchTerm] = useState('');
  const { data: searchResults } = useSearchOperationsQuery({ name: searchTerm }, { skip: !searchTerm.trim() });
  const displayedOperations = searchTerm.trim() ? (searchResults || []) : operations;

  const [selectedOp, setSelectedOp] = useState<Operation | null>(null);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showReportsModal, setShowReportsModal] = useState(false);
  const { data: operationReports, isLoading: loadingReports } = useGetOperationReportsQuery(
    { operationId: selectedOp ? parseInt(selectedOp.id, 10) : 0 },
    { skip: !showReportsModal || !selectedOp }
  );
  const [editName, setEditName] = useState('');
  const [editVenue, setEditVenue] = useState('');
  const [editDate, setEditDate] = useState<Date>(new Date());
  const [editZoneId, setEditZoneId] = useState<number | null>(null);
  const [editStatus, setEditStatus] = useState<'active' | 'pending'>('active');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const { token, user } = useSelector((state: RootState) => state.auth);
  
  const { data: units } = useGetUnitsQuery();
  const { data: incidents } = useGetIncidentsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const activeOperations = operations.filter(op => op.status === 'Active');
  const broadcastCount = broadcasts?.length || 0;

  const openView = (op: Operation) => {
    setSelectedOp(op);
    setShowViewModal(true);
  };

  const openReports = (op: Operation) => {
    setSelectedOp(op);
    setShowReportsModal(true);
  };

  const handleArchive = (op: Operation) => {
    Alert.alert('Archive Operation', `Archive "${op.title}"? It will move out of the active list.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Archive',
        onPress: async () => {
          try {
            await archiveOperation(parseInt(op.id, 10)).unwrap();
            Alert.alert('Archived', 'Operation archived successfully.');
          } catch (error) {
            Alert.alert('Error', (error as any).data?.message || 'Failed to archive operation.');
          }
        },
      },
    ]);
  };

  const openEdit = (op: Operation) => {
    setSelectedOp(op);
    setEditName(op.title || '');
    setEditVenue(op.venue || op.location || '');
    const dateVal = op.event_date_raw ? new Date(op.event_date_raw) : new Date();
    setEditDate(dateVal);
    setEditZoneId(op.operational_zone_id ?? null);
    setEditStatus(op.status_raw === 'pending' ? 'pending' : 'active');
    setShowEditModal(true);
  };

  const handleDelete = (op: Operation) => {
    Alert.alert('Delete Operation', `Delete "${op.title}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteOperation(parseInt(op.id, 10)).unwrap();
            Alert.alert('Deleted', 'Operation removed successfully.');
          } catch (error) {
            Alert.alert('Error', (error as any).data?.message || 'Failed to delete operation.');
          }
        },
      },
    ]);
  };

  const handleUpdate = async () => {
    if (!selectedOp) return;
    if (!editName.trim() || !editVenue.trim() || !editZoneId) {
      Alert.alert('Missing Info', 'Please fill all fields.');
      return;
    }
    try {
      await updateOperation({
        id: parseInt(selectedOp.id, 10),
        data: {
          title: editName.trim(),
          venue: editVenue.trim(),
          date: editDate.toISOString().split('T')[0],
          operational_zone_id: editZoneId,
          status_raw: (editStatus.toLowerCase() === 'active' ? 'active' : 'pending') as any,
        } as any
      }).unwrap();
      setShowEditModal(false);
      Alert.alert('Updated', 'Operation updated successfully.');
    } catch (error) {
      Alert.alert('Error', (error as any).data?.message || 'Failed to update operation.');
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader 
        title="Operations Control" 
        subtitle="Force-wide Oversight" 
        icon="layers" 
        showBackButton
        notificationCount={broadcastCount}
        userAvatar={user?.avatar}
      />

      <View style={styles.statsContainer}>
          <StatCard count={activeOperations.length} label="Live Ops" color="#10B981" />
          <StatCard count={operations.length} label="Total Ops" color="#3B82F6" />
          <StatCard count={incidents?.length || 0} label="Active Alerts" color="#EF4444" />
      </View>

      <DashboardSection title="Core Command">
          <ActionGrid items={[
              { icon: "add", iconColor: "#EF4444", title: "New Operation", subtitle: "Create & Setup", href: "/(app)/addOperation" },
              { icon: "diamond", iconColor: "#F59E0B", title: "Assign Gideon", subtitle: "Appoint Leader", href: "/(app)/assignGideon" },
              { icon: "navigate", iconColor: "#3B82F6", title: "Tracking", subtitle: "Live Positions", href: "/(app)/tracking" },
              { icon: "shield", iconColor: "#10B981", title: "Security", subtitle: "Force Rules", href: "/(app)/rule_engine" },
          ]} />
      </DashboardSection>

      <DashboardSection title="Active Operations">
          <TextInput
            style={styles.searchInput}
            placeholder="Search operations by name..."
            placeholderTextColor={theme.colors.textSecondary}
            value={searchTerm}
            onChangeText={setSearchTerm}
          />
          {loading ? (
              <ActivityIndicator color={theme.colors.primary} />
          ) : displayedOperations.length > 0 ? (
              displayedOperations.map(op => (
                  <View key={op.id} style={styles.opCard}>
                      <View style={styles.opInfo}>
                          <Text style={styles.opId}>OP-{op.id}</Text>
                          <Text style={styles.opTitle}>{op.title}</Text>
                          <Text style={styles.opDetails}>{op.personnel} Personnel Assigned</Text>
                          <View style={styles.opActions}>
                            <TouchableOpacity style={styles.actionBtn} onPress={() => openView(op)}>
                              <Text style={styles.actionText}>View</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.actionBtn} onPress={() => openReports(op)}>
                              <Text style={styles.actionText}>Reports</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.actionBtn} onPress={() => openEdit(op)}>
                              <Text style={styles.actionText}>Edit</Text>
                            </TouchableOpacity>
                            {op.status !== 'Archived' && (
                              <TouchableOpacity style={styles.actionBtn} disabled={isArchiving} onPress={() => handleArchive(op)}>
                                <Text style={styles.actionText}>Archive</Text>
                              </TouchableOpacity>
                            )}
                            <TouchableOpacity style={styles.deleteActionBtn} onPress={() => handleDelete(op)}>
                              <Text style={styles.deleteActionText}>Delete</Text>
                            </TouchableOpacity>
                          </View>
                      </View>
                      <StatusBadge label={op.status.toUpperCase()} type={op.status === 'Active' ? 'success' : 'info'} />
                  </View>
              ))
          ) : (
              <Text style={styles.emptyText}>No operations found</Text>
          )}
      </DashboardSection>

      <DashboardSection title="Resource Management">
          <ActionRow icon="albums" iconColor="#3B82F6" title="Templates" subtitle="Pre-configured force setups" href="/(app)/bulkOperations" />
          <ActionRow icon="people" iconColor="#10B981" title="Unit Deployment" subtitle="Assigned force zones" href="/(app)/manageStructure" />
          <ActionRow icon="map" iconColor="#3B82F6" title="Zones" subtitle="Create & manage operational zones" href="/(app)/manageZones" />
          <ActionRow icon="star" iconColor="#8B5CF6" title="Special Roles" subtitle="Expert assignments" href="/(app)/roleAssignment" />
      </DashboardSection>

      <DashboardSection title="Safety & Systems">
          <ActionRow icon="location" iconColor="#8B5CF6" title="Geofencing" subtitle="Perimeter management" href="/(app)/geofencing" />
          <ActionRow icon="megaphone" iconColor="#EF4444" title="Emergency Push" subtitle="Instant force-wide alert" href="/(app)/emergencyPush" />
          <ActionRow icon="lock-closed" iconColor="#6B7280" title="System Lockdown" subtitle="Global access control" href="/(app)/lockdown" />
      </DashboardSection>

      <Modal visible={showViewModal} animationType="slide">
        <View style={styles.modalWrap}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Operation Details</Text>
            <TouchableOpacity onPress={() => setShowViewModal(false)}>
              <Text style={styles.modalClose}>Close</Text>
            </TouchableOpacity>
          </View>
          {selectedOp && (
            <View style={styles.modalBody}>
              <Text style={styles.detailLabel}>Title</Text>
              <Text style={styles.detailValue}>{selectedOp.title}</Text>

              <Text style={styles.detailLabel}>Venue</Text>
              <Text style={styles.detailValue}>{selectedOp.venue || selectedOp.location}</Text>

              <Text style={styles.detailLabel}>Date</Text>
              <Text style={styles.detailValue}>{selectedOp.date}</Text>

              <Text style={styles.detailLabel}>Status</Text>
              <Text style={styles.detailValue}>{selectedOp.status}</Text>

              <Text style={styles.detailLabel}>Zone</Text>
              <Text style={styles.detailValue}>
                {zones.find(z => z.id === selectedOp.operational_zone_id)?.name || 'Unknown'}
              </Text>
            </View>
          )}
        </View>
      </Modal>

      <Modal visible={showEditModal} animationType="slide">
        <View style={styles.modalWrap}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Edit Operation</Text>
            <TouchableOpacity onPress={() => setShowEditModal(false)}>
              <Text style={styles.modalClose}>Close</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.modalBody}>
            <Text style={styles.detailLabel}>Title</Text>
            <TextInput style={styles.input} value={editName} onChangeText={setEditName} placeholder="Operation title" placeholderTextColor={theme.colors.textSecondary} />

            <Text style={styles.detailLabel}>Venue</Text>
            <TextInput style={styles.input} value={editVenue} onChangeText={setEditVenue} placeholder="Venue" placeholderTextColor={theme.colors.textSecondary} />

            <Text style={styles.detailLabel}>Date</Text>
            <TouchableOpacity style={styles.input} onPress={() => setShowDatePicker(true)}>
              <Text style={{ color: editDate ? theme.colors.text : theme.colors.textSecondary }}>
                {editDate ? editDate.toDateString() : 'Select date'}
              </Text>
            </TouchableOpacity>

            <Text style={styles.detailLabel}>Status</Text>
            <View style={styles.pickerWrap}>
              <Picker selectedValue={editStatus} onValueChange={(v) => setEditStatus(v)} mode="dropdown" dropdownIconColor={theme.colors.text} style={{ color: theme.colors.text, backgroundColor: theme.isDark ? '#2A2D32' : '#FFFFFF' }} itemStyle={{ color: theme.colors.text }}>
                <Picker.Item label="Active" value="active" color={theme.colors.text} />
                <Picker.Item label="Standby" value="pending" color={theme.colors.text} />
              </Picker>
            </View>

            <Text style={styles.detailLabel}>Zone</Text>
            <View style={styles.pickerWrap}>
              <Picker
                selectedValue={editZoneId}
                onValueChange={(v) => setEditZoneId(v)}
                mode="dropdown"
                dropdownIconColor={theme.colors.text}
                style={{ color: theme.colors.text, backgroundColor: theme.isDark ? '#2A2D32' : '#FFFFFF' }}
                itemStyle={{ color: theme.colors.text }}
              >
                <Picker.Item label={zonesLoading ? 'Loading zones…' : '-- Select Zone --'} value={null} color={theme.colors.textSecondary} />
                {zones.map(z => (
                  <Picker.Item key={z.id} label={z.name} value={z.id} color={theme.colors.text} />
                ))}
              </Picker>
            </View>

            <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.6 }]} onPress={handleUpdate} disabled={saving}>
              {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveBtnText}>SAVE CHANGES</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={showReportsModal} animationType="slide">
        <View style={styles.modalWrap}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Reports — {selectedOp?.title}</Text>
            <TouchableOpacity onPress={() => setShowReportsModal(false)}>
              <Text style={styles.modalClose}>Close</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.modalBody}>
            {loadingReports ? (
              <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 20 }} />
            ) : operationReports && operationReports.length > 0 ? (
              operationReports.map(report => (
                <View key={report.id} style={styles.reportCard}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={styles.opTitle}>{report.type}</Text>
                    <StatusBadge
                      label={report.severity.toUpperCase()}
                      type={report.severity === 'critical' || report.severity === 'high' ? 'error' : report.severity === 'medium' ? 'warning' : 'neutral'}
                    />
                  </View>
                  <Text style={styles.opDetails}>
                    {report.creator?.firstname} {report.creator?.lastname} · {new Date(report.created_at).toLocaleString()}
                  </Text>
                  <Text style={[styles.detailValue, { marginTop: 6 }]}>{report.description}</Text>
                  <Text style={[styles.opDetails, { marginTop: 6 }]}>Status: {report.status}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.emptyText}>No reports submitted for this operation yet.</Text>
            )}
          </View>
        </View>
      </Modal>

      {showDatePicker && (
        <DateTimePicker
          value={editDate ?? new Date()}
          mode="date"
          display="default"
          onChange={(e, d) => {
            setShowDatePicker(false);
            if (d) setEditDate(d);
          }}
        />
      )}

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  searchInput: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: theme.colors.border, color: theme.colors.text, marginBottom: 12 },
  reportCard: { backgroundColor: theme.colors.card, padding: 14, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  opCard: { backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border, flexDirection: 'row', alignItems: 'flex-start' },
  opInfo: { flex: 1, marginRight: 12 },
  opId: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary, marginBottom: 2 },
  opTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  opDetails: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
  opActions: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  actionBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border },
  actionText: { fontSize: 12, fontWeight: '700', color: theme.colors.text },
  deleteActionBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#EF4444' },
  deleteActionText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
  modalWrap: { flex: 1, backgroundColor: theme.colors.background },
  modalHeader: { padding: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  modalClose: { color: theme.colors.primary, fontWeight: '700' },
  modalBody: { paddingHorizontal: 20 },
  detailLabel: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary, marginTop: 14, textTransform: 'uppercase', letterSpacing: 0.6 },
  detailValue: { fontSize: 15, color: theme.colors.text, marginTop: 6 },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: theme.colors.border, marginTop: 8, color: theme.colors.text },
  pickerWrap: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginTop: 8 },
  saveBtn: { marginTop: 20, backgroundColor: theme.colors.primary, padding: 16, borderRadius: 14, alignItems: 'center' },
  saveBtnText: { color: '#FFFFFF', fontWeight: '800', letterSpacing: 0.6 },
});


export default OperationsScreen;
