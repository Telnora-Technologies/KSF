import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  TextInput,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { TourTarget } from '../../tutor/TourTarget';
import {
  useGetVipVehiclesQuery,
  useMarkVipVehicleEntryMutation,
  useMarkVipVehicleExitMutation,
  useBlockVipVehicleMutation,
  useUnblockVipVehicleMutation,
  useDeleteVipVehicleMutation,
  VipVehicle,
} from '../../../state/features/apiSlice';

type FilterType = 'all' | 'on_premises' | 'active' | 'blacklisted';

const FilterButton = React.memo(
  ({
    type,
    label,
    isActive,
    onPress,
    styles,
  }: {
    type: FilterType;
    label: string;
    isActive: boolean;
    onPress: () => void;
    styles: any;
  }) => (
    <TouchableOpacity
      style={[styles.filterBtn, isActive && styles.filterBtnActive]}
      onPress={onPress}
      accessibilityLabel={`Filter: ${label}`}
      accessibilityRole="button"
    >
      <Text style={[styles.filterBtnText, isActive && styles.filterBtnTextActive]}>{label}</Text>
    </TouchableOpacity>
  ),
);

FilterButton.displayName = 'FilterButton';

const getVipLevelColor = (level: string, theme: ReturnType<typeof useAppTheme>) => {
  switch (level) {
    case 'vvip':
      return '#9333EA'; // no theme token for purple - left literal
    case 'priority':
      return theme.colors.warning;
    default:
      return theme.colors.info;
  }
};

const VIPVehiclesScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');

  const { data: vehicles, isLoading, refetch, isFetching } = useGetVipVehiclesQuery();
  const [markEntry, { isLoading: isMarkingEntry }] = useMarkVipVehicleEntryMutation();
  const [markExit, { isLoading: isMarkingExit }] = useMarkVipVehicleExitMutation();
  const [blockVehicle] = useBlockVipVehicleMutation();
  const [unblockVehicle] = useUnblockVipVehicleMutation();
  const [deleteVehicle] = useDeleteVipVehicleMutation();

  const filteredVehicles = useMemo(() => {
    let result = vehicles || [];

    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        (v) =>
          v.plate_number.toLowerCase().includes(query) ||
          v.owner_name.toLowerCase().includes(query) ||
          v.vehicle_make?.toLowerCase().includes(query) ||
          v.vehicle_model?.toLowerCase().includes(query)
      );
    }

    // Apply status filter
    switch (filter) {
      case 'on_premises':
        result = result.filter((v) => v.is_on_premises);
        break;
      case 'active':
        result = result.filter((v) => v.status === 'active');
        break;
      case 'blacklisted':
        result = result.filter((v) => v.status === 'blacklisted');
        break;
    }

    return result;
  }, [vehicles, searchQuery, filter]);

  const stats = useMemo(() => {
    const all = vehicles || [];
    return {
      total: all.length,
      onPremises: all.filter((v) => v.is_on_premises).length,
      active: all.filter((v) => v.status === 'active').length,
      blocked: all.filter((v) => v.status === 'blacklisted').length,
    };
  }, [vehicles]);

  const handleMarkEntry = useCallback(async (vehicle: VipVehicle) => {
    if (vehicle.status === 'blacklisted') {
      Alert.alert('Blocked Vehicle', 'This vehicle is blacklisted and cannot enter.');
      return;
    }
    if (vehicle.is_on_premises) {
      Alert.alert('Already Inside', 'This vehicle is already on premises.');
      return;
    }
    try {
      await markEntry({ id: vehicle.id }).unwrap();
      Alert.alert('Success', `${vehicle.plate_number} marked as entered.`);
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to mark entry.');
    }
  }, [markEntry]);

  const handleMarkExit = useCallback(async (vehicle: VipVehicle) => {
    if (!vehicle.is_on_premises) {
      Alert.alert('Not On Premises', 'This vehicle is not currently on premises.');
      return;
    }
    try {
      await markExit({ id: vehicle.id }).unwrap();
      Alert.alert('Success', `${vehicle.plate_number} marked as exited.`);
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to mark exit.');
    }
  }, [markExit]);

  const handleToggleBlock = useCallback(async (vehicle: VipVehicle) => {
    const isBlocked = vehicle.status === 'blacklisted';
    Alert.alert(
      isBlocked ? 'Unblock Vehicle' : 'Block Vehicle',
      isBlocked
        ? `Are you sure you want to unblock ${vehicle.plate_number}?`
        : `Are you sure you want to block ${vehicle.plate_number}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isBlocked ? 'Unblock' : 'Block',
          style: isBlocked ? 'default' : 'destructive',
          onPress: async () => {
            try {
              if (isBlocked) {
                await unblockVehicle(vehicle.id).unwrap();
                Alert.alert('Success', 'Vehicle unblocked.');
              } else {
                await blockVehicle({ id: vehicle.id, reason: 'Blocked by traffic unit' }).unwrap();
                Alert.alert('Success', 'Vehicle blocked.');
              }
            } catch (error: any) {
              Alert.alert('Error', error?.data?.message || 'Operation failed.');
            }
          },
        },
      ]
    );
  }, [blockVehicle, unblockVehicle]);

  const handleDelete = useCallback((vehicle: VipVehicle) => {
    Alert.alert(
      'Delete VIP Vehicle',
      `Are you sure you want to delete ${vehicle.plate_number}? This action cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteVehicle(vehicle.id).unwrap();
              Alert.alert('Success', 'Vehicle deleted.');
            } catch (error: any) {
              Alert.alert('Error', error?.data?.message || 'Failed to delete vehicle.');
            }
          },
        },
      ]
    );
  }, [deleteVehicle]);

  const getStatusBadge = (vehicle: VipVehicle) => {
    if (vehicle.status === 'blacklisted') {
      return <StatusBadge label="BLOCKED" type="error" />;
    }
    if (vehicle.is_on_premises) {
      return <StatusBadge label="ON SITE" type="success" />;
    }
    return <StatusBadge label="OFF SITE" type="warning" />;
  };

  const renderVehicleItem = useCallback(
    ({ item }: { item: VipVehicle }) => (
    <View style={styles.vehicleCard}>
      <View style={styles.vehicleHeader}>
        <View style={styles.plateContainer}>
          <Text style={styles.plateNumber}>{item.plate_number}</Text>
          <View style={[styles.vipBadge, { backgroundColor: getVipLevelColor(item.vip_level, theme) }]}>
            <Text style={styles.vipBadgeText}>{item.vip_level.toUpperCase()}</Text>
          </View>
        </View>
        {getStatusBadge(item)}
      </View>

      <View style={styles.vehicleInfo}>
        <Text style={styles.ownerName}>{item.owner_name}</Text>
        {item.owner_title && <Text style={styles.ownerTitle}>{item.owner_title}</Text>}
        <Text style={styles.vehicleDetails}>
          {[item.vehicle_color, item.vehicle_make, item.vehicle_model].filter(Boolean).join(' ')}
        </Text>
        {item.parking_slot && (
          <Text style={styles.parkingSlot}>Reserved: {item.parking_slot}</Text>
        )}
      </View>

      <View style={styles.actionButtons}>
        <TouchableOpacity
          style={[styles.actionBtn, styles.entryBtn, item.is_on_premises && styles.disabledBtn]}
          onPress={() => handleMarkEntry(item)}
          disabled={item.is_on_premises || isMarkingEntry}
          accessibilityLabel={`Mark Entry for ${item.plate_number}`}
          accessibilityRole="button"
        >
          <Ionicons name="arrow-down-circle" size={18} color={theme.colors.white} />
          <Text style={styles.actionBtnText}>Entry</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, styles.exitBtn, !item.is_on_premises && styles.disabledBtn]}
          onPress={() => handleMarkExit(item)}
          disabled={!item.is_on_premises || isMarkingExit}
          accessibilityLabel={`Mark Exit for ${item.plate_number}`}
          accessibilityRole="button"
        >
          <Ionicons name="arrow-up-circle" size={18} color={theme.colors.white} />
          <Text style={styles.actionBtnText}>Exit</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, item.status === 'blacklisted' ? styles.unblockBtn : styles.blockBtn]}
          onPress={() => handleToggleBlock(item)}
          accessibilityLabel={`${item.status === 'blacklisted' ? 'Unblock' : 'Block'} ${item.plate_number}`}
          accessibilityRole="button"
        >
          <Ionicons
            name={item.status === 'blacklisted' ? 'checkmark-circle' : 'ban'}
            size={18}
            color={theme.colors.white}
          />
          <Text style={styles.actionBtnText}>{item.status === 'blacklisted' ? 'Unblock' : 'Block'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, styles.editBtn]}
          onPress={() => router.push({
            pathname: '/(app)/addVipVehicle',
            params: { id: item.id }
          })}
          accessibilityLabel={`Edit ${item.plate_number}`}
          accessibilityRole="button"
        >
          <Ionicons name="create" size={18} color={theme.colors.white} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, styles.deleteBtn]}
          onPress={() => handleDelete(item)}
          accessibilityLabel={`Delete ${item.plate_number}`}
          accessibilityRole="button"
        >
          <Ionicons name="trash" size={18} color={theme.colors.white} />
        </TouchableOpacity>
      </View>
    </View>
    ),
    [styles, theme, handleMarkEntry, handleMarkExit, handleToggleBlock, handleDelete, isMarkingEntry, isMarkingExit],
  );

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="VIP Vehicles" subtitle="Entry & Exit Tracking" icon="car-sport" />

      <View style={styles.statsContainer}>
        <StatCard count={stats.total} label="Total" color={theme.colors.info} />
        <StatCard count={stats.onPremises} label="On Site" color={theme.colors.success} />
        <StatCard count={stats.blocked} label="Blocked" color={theme.colors.error} />
      </View>

      <View style={styles.searchContainer}>
        <TourTarget id="traffic.vip_search" style={{ flex: 1 }}>
        <View style={styles.searchInputContainer}>
          <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search plate, owner, make..."
            placeholderTextColor={theme.colors.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchQuery('')}
              accessibilityLabel="Clear search"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close-circle" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
        </TourTarget>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => router.push('/(app)/addVipVehicle')}
          accessibilityLabel="Add VIP Vehicle"
          accessibilityRole="button"
        >
          <Ionicons name="add" size={24} color={theme.colors.white} />
        </TouchableOpacity>
      </View>

      <View style={styles.filterContainer}>
        <FilterButton type="all" label="All" isActive={filter === 'all'} onPress={() => setFilter('all')} styles={styles} />
        <FilterButton type="on_premises" label="On Site" isActive={filter === 'on_premises'} onPress={() => setFilter('on_premises')} styles={styles} />
        <FilterButton type="active" label="Active" isActive={filter === 'active'} onPress={() => setFilter('active')} styles={styles} />
        <FilterButton type="blacklisted" label="Blocked" isActive={filter === 'blacklisted'} onPress={() => setFilter('blacklisted')} styles={styles} />
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredVehicles}
          renderItem={renderVehicleItem}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={isFetching} onRefresh={refetch} />}
          style={{ flex: 1 }}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="car-outline" size={48} color={theme.colors.textSecondary} />
              <Text style={styles.emptyText}>No vehicles found</Text>
            </View>
          }
        />
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: any) =>
  StyleSheet.create({
    statsContainer: {
      flexDirection: 'row',
      gap: 12,
      paddingHorizontal: 20,
      marginTop: -24,
      marginBottom: 16,
    },
    searchContainer: {
      flexDirection: 'row',
      paddingHorizontal: 20,
      gap: 10,
      marginBottom: 12,
    },
    searchInputContainer: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    searchInput: {
      flex: 1,
      paddingVertical: 12,
      marginLeft: 8,
      color: theme.colors.text,
      fontSize: 15,
    },
    addBtn: {
      backgroundColor: theme.colors.primary,
      borderRadius: 12,
      width: 48,
      height: 48,
      justifyContent: 'center',
      alignItems: 'center',
    },
    filterContainer: {
      flexDirection: 'row',
      paddingHorizontal: 20,
      gap: 8,
      marginBottom: 16,
    },
    filterBtn: {
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 20,
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    filterBtnActive: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    filterBtnText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    filterBtnTextActive: {
      color: theme.colors.white,
    },
    listContainer: {
      paddingHorizontal: 20,
      paddingBottom: 100,
    },
    vehicleCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      padding: 16,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    vehicleHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    plateContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    plateNumber: {
      fontSize: 18,
      fontWeight: '800',
      color: theme.colors.text,
      letterSpacing: 1,
    },
    vipBadge: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
    },
    vipBadgeText: {
      fontSize: 10,
      fontWeight: '700',
      color: theme.colors.white,
    },
    vehicleInfo: {
      marginBottom: 12,
    },
    ownerName: {
      fontSize: 16,
      fontWeight: '700',
      color: theme.colors.text,
    },
    ownerTitle: {
      fontSize: 13,
      color: theme.colors.primary,
      fontWeight: '600',
    },
    vehicleDetails: {
      fontSize: 13,
      color: theme.colors.textSecondary,
      marginTop: 4,
    },
    parkingSlot: {
      fontSize: 12,
      color: theme.colors.success,
      fontWeight: '600',
      marginTop: 4,
    },
    actionButtons: {
      flexDirection: 'row',
      gap: 8,
    },
    actionBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 10,
      borderRadius: 10,
      gap: 6,
    },
    actionBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.colors.white,
    },
    entryBtn: {
      backgroundColor: theme.colors.success,
    },
    exitBtn: {
      backgroundColor: theme.colors.info,
    },
    blockBtn: {
      backgroundColor: theme.colors.error,
    },
    unblockBtn: {
      backgroundColor: theme.colors.warning,
    },
    editBtn: {
      backgroundColor: '#6366F1', // one-off indigo accent, not a near-duplicate of an existing token - left literal
      flex: 0.3,
    },
    deleteBtn: {
      backgroundColor: theme.colors.error,
      flex: 0.3,
    },
    disabledBtn: {
      opacity: 0.5,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    emptyContainer: {
      alignItems: 'center',
      paddingVertical: 60,
    },
    emptyText: {
      fontSize: 16,
      color: theme.colors.textSecondary,
      marginTop: 12,
    },
  });

export default VIPVehiclesScreen;
