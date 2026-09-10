import React, { useState, useMemo, useCallback } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  RefreshControl,
  ListRenderItem,
  Alert
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { router } from 'expo-router'
import {
  useGetShiftsQuery,
  useGetUsersByUnitQuery,
  useGetBroadcastsQuery,
  useBatchCompleteShiftsMutation,
  useBatchDeleteShiftsMutation,
  useGetOnDutyPersonnelQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { FlatListSection } from '../../shared/components/FlatListSection';

const UnitHeadScheduleScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)
  const [activeTab, setActiveTab] = useState('All')
  const [selectedShiftIds, setSelectedShiftIds] = useState<number[]>([])
  const [isSelectionMode, setIsSelectionMode] = useState(false)

  const { data: broadcasts } = useGetBroadcastsQuery()
  const { data: unitMembers } = useGetUsersByUnitQuery(user?.unit?.id || 0)
  const { data: allShifts, isLoading, refetch } = useGetShiftsQuery()
  const { data: onDutyShifts, isLoading: isLoadingOnDuty, refetch: refetchOnDuty } = useGetOnDutyPersonnelQuery()

  const [batchCompleteShifts, { isLoading: isCompleting }] = useBatchCompleteShiftsMutation()
  const [batchDeleteShifts, { isLoading: isDeleting }] = useBatchDeleteShiftsMutation()

  const unitMemberIds = useMemo(() => unitMembers?.map(m => m.id) || [], [unitMembers]);

  const filteredShifts = useMemo(() => {
    if (activeTab === 'On Duty') {
      if (!onDutyShifts) return [];
      return onDutyShifts.filter(s => s.assigned_personnel_id && unitMemberIds.includes(s.assigned_personnel_id.toString()));
    }

    if (!allShifts) return [];

    // If unit head, filter by their unit members
    const unitShifts = allShifts.filter(s => s.assigned_personnel_id && unitMemberIds.includes(s.assigned_personnel_id.toString()));

    const now = new Date();
    return unitShifts.filter(s => {
        const start = new Date(s.start_time);
        const end = new Date(s.end_time);
        if (activeTab === 'Current') return start <= now && end >= now;
        if (activeTab === 'Upcoming') return start > now;
        if (activeTab === 'Completed') return end < now || s.status === 'Completed';
        return true;
    });
  }, [allShifts, onDutyShifts, activeTab, unitMemberIds]);

  const toggleShiftSelection = (id: number) => {
    if (selectedShiftIds.includes(id)) {
      setSelectedShiftIds(selectedShiftIds.filter(sid => sid !== id));
    } else {
      setSelectedShiftIds([...selectedShiftIds, id]);
    }
  };

  const handleBulkAction = async (action: 'Complete' | 'Remove') => {
    if (selectedShiftIds.length === 0) return;

    Alert.alert(
      'Confirm Action',
      `Are you sure you want to ${action.toLowerCase()} ${selectedShiftIds.length} shifts?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Proceed', 
          onPress: async () => {
            try {
              if (action === 'Complete') {
                await batchCompleteShifts(selectedShiftIds).unwrap();
              } else {
                await batchDeleteShifts(selectedShiftIds).unwrap();
              }
              Alert.alert('Success', `Successfully updated ${selectedShiftIds.length} shifts.`);
              setSelectedShiftIds([]);
              setIsSelectionMode(false);
              refetch();
            } catch (error: any) {
              Alert.alert('Error', error?.data?.message || `Failed to ${action.toLowerCase()} shifts.`);
            }
          }
        }
      ]
    );
  };

  const renderShiftItem: ListRenderItem<any> = useCallback(({ item: s }) => {
    const isSelected = selectedShiftIds.includes(s.id);
    return (
      <TouchableOpacity 
        key={s.id} 
        style={[styles.shiftCard, isSelected && styles.shiftCardSelected]}
        onLongPress={() => {
          setIsSelectionMode(true);
          toggleShiftSelection(s.id);
        }}
        onPress={() => {
          if (isSelectionMode) {
            toggleShiftSelection(s.id);
          }
        }}
        activeOpacity={0.7}
      >
          <View style={styles.cardHeader}>
              <View style={styles.userBox}>
                  {isSelectionMode && (
                    <Ionicons 
                      name={isSelected ? "checkbox" : "square-outline"} 
                      size={20} 
                      color={isSelected ? theme.colors.primary : theme.colors.textSecondary} 
                      style={{ marginRight: 8 }}
                    />
                  )}
                  <Image source={{ uri: (s.assigned_to || s.assigned_personnel)?.avatar }} style={styles.avatar} />
                  <View>
                      <Text style={styles.userName}>{(s.assigned_to || s.assigned_personnel)?.firstname} {(s.assigned_to || s.assigned_personnel)?.lastname}</Text>
                      <Text style={styles.userDuty}>{s.special_duty_tag || s.duty_location || 'General Patrol'}</Text>
                  </View>
              </View>
              <StatusBadge label={s.status || 'Active'} type={s.status === 'Completed' ? 'neutral' : (s.status === 'Active' ? 'success' : 'info')} />
          </View>
          <View style={styles.cardFooter}>
              <View style={styles.meta}>
                  <Ionicons name="time-outline" size={14} color={theme.colors.textSecondary} />
                  <Text style={styles.metaText}>
                    {new Date(s.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - {new Date(s.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
              </View>
              {!isSelectionMode && s.status !== 'Completed' && (
                <TouchableOpacity style={styles.editBtn} onPress={() => {}}>
                  <Ionicons name="pencil" size={16} color={theme.colors.primary} />
                </TouchableOpacity>
              )}
          </View>
      </TouchableOpacity>
    )
  }, [styles, theme.colors, isSelectionMode, selectedShiftIds]);

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <FlatListSection
        title={isSelectionMode ? `${selectedShiftIds.length} Selected` : "Deployments"}
        actionText={isSelectionMode ? "Cancel" : "Create Shift"}
        onActionPress={() => {
          if (isSelectionMode) {
            setIsSelectionMode(false);
            setSelectedShiftIds([]);
          } else {
            router.push('/(app)/createShift');
          }
        }}
        data={filteredShifts}
        renderItem={renderShiftItem}
        keyExtractor={item => item.id.toString()}
        refreshControl={<RefreshControl refreshing={isLoading || isLoadingOnDuty || isCompleting || isDeleting} onRefresh={() => { refetch(); refetchOnDuty(); }} />}
        ListEmptyComponent={(isLoading || isLoadingOnDuty) ? <ActivityIndicator color={theme.colors.primary} /> : <Text style={styles.emptyText}>No shifts found</Text>}
        ListHeaderComponent={
          <>
            <AppHeader 
              title="Shift Schedule" 
              subtitle="Force Rostering" 
              icon="calendar" 
              showBackButton 
              userAvatar={user?.avatar} 
              notificationCount={broadcasts?.length} 
            />

            <View style={styles.statsRow}>
                <StatCard count={filteredShifts.length} label="Filtered" color={theme.colors.info} />
                <StatCard count={unitMembers?.length || 0} label="Unit Size" color={theme.colors.success} />
                <StatCard count={selectedShiftIds.length} label="Selected" color={theme.colors.warning} />
            </View>

            {isSelectionMode && (
              <View style={styles.bulkActionBar}>
                <TouchableOpacity 
                  style={styles.bulkActionBtn} 
                  onPress={() => handleBulkAction('Complete')}
                  disabled={isCompleting || isDeleting}
                >
                  {isCompleting ? <ActivityIndicator color="#FFFFFF" size="small" /> : (
                    <>
                      <Ionicons name="checkmark-done" size={18} color="#FFFFFF" />
                      <Text style={styles.bulkActionText}>Complete</Text>
                    </>
                  )}
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.bulkActionBtn, { backgroundColor: theme.colors.error }]} 
                  onPress={() => handleBulkAction('Remove')}
                  disabled={isCompleting || isDeleting}
                >
                  {isDeleting ? <ActivityIndicator color="#FFFFFF" size="small" /> : (
                    <>
                      <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
                      <Text style={styles.bulkActionText}>Remove</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.tabBar}>
                {['All', 'On Duty', 'Current', 'Upcoming', 'Completed'].map(tab => (
                    <TouchableOpacity key={tab} style={[styles.tab, activeTab === tab && styles.tabActive]} onPress={() => setActiveTab(tab)}>
                        <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>{tab}</Text>
                    </TouchableOpacity>
                ))}
            </View>
          </>
        }
      />
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  tabBar: { flexDirection: 'row', paddingHorizontal: 20, gap: 8, marginBottom: 20 },
  tab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  tabActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  tabText: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary },
  tabTextActive: { color: theme.colors.white },
  shiftCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginBottom: 12, marginHorizontal: 20, borderWidth: 1, borderColor: theme.colors.border },
  shiftCardSelected: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary + '10' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  userBox: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  avatar: { width: 36, height: 36, borderRadius: 18 },
  userName: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  userDuty: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.colors.border },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  editBtn: { padding: 4 },
  emptyText: { textAlign: 'center', marginTop: 20, color: theme.colors.textSecondary },
  bulkActionBar: { 
    flexDirection: 'row', 
    paddingHorizontal: 20, 
    gap: 12, 
    marginBottom: 20,
    marginTop: -8
  },
  bulkActionBtn: { 
    flex: 1, 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center', 
    backgroundColor: theme.colors.success, 
    padding: 12, 
    borderRadius: 12,
    gap: 8
  },
  bulkActionText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 14 },
});

export default UnitHeadScheduleScreen;
