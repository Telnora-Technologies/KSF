import React, { useMemo } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  SafeAreaView, 
  TouchableOpacity, 
  ScrollView,
  ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
    useGetVehiclesQuery,
    useGetIncidentsQuery,
    useGetBlacklistQuery
} from '../../../state/features/apiSlice';
import { Vehicle } from '../../../types';
import { useAppTheme } from '../../../theme/useAppTheme';
import { theme as staticTheme } from '../../../theme/theme';
import type { AppTheme } from '../../../theme/theme';


// --- Reusable Components ---

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  cleared: 'Cleared',
  blocked: 'Blocked',
};
// Module-level constant (built once, not per-render), so it references
// `staticTheme` directly rather than useAppTheme() — safe here because
// warning/success/error are identical in light and dark mode.
const STATUS_COLORS: Record<string, string> = {
  pending: staticTheme.colors.warning,
  cleared: staticTheme.colors.success,
  blocked: staticTheme.colors.error,
};

const VehicleCard = ({
  vehicle,
  styles
}: {
  vehicle: {
    plateNumber: string;
    make: string;
    driver: string;
    status: string;
  };
  styles: ReturnType<typeof createStyles>;
}) => (
  <View style={styles.vehicleCard}>
    <View style={styles.vehicleCardHeader}>
      <View style={styles.vehicleCardLeft}>
        <View style={styles.vehicleCardIcon}>
          <Ionicons name="car" size={24} color={staticTheme.colors.info} />
        </View>
        <View style={styles.vehicleCardInfo}>
          <Text style={styles.vehicleCardPlate}>{vehicle.plateNumber}</Text>
          <Text style={styles.vehicleCardDetails}>{vehicle.make} • {vehicle.driver}</Text>
        </View>
      </View>
      <View style={[styles.vehicleCardStatus, { backgroundColor: STATUS_COLORS[vehicle.status] || STATUS_COLORS.pending }]}>
        <Text style={styles.vehicleCardStatusText}>{STATUS_LABELS[vehicle.status] || 'Pending'}</Text>
      </View>
    </View>
  </View>
);

// --- NEW Quick Action Card Component ---
const QuickActionCard = ({ action, styles, ...props }: { action: any; styles: ReturnType<typeof createStyles> } & React.ComponentProps<typeof TouchableOpacity>) => (
    <TouchableOpacity
      {...props}
      style={[styles.quickActionCard, { backgroundColor: action.color + '20'}]}
      accessibilityLabel={action.text}
      accessibilityRole="button"
    >
      <Ionicons name={action.icon} size={24} color={action.color} />
      <Text style={[styles.quickActionText, { color: action.color }]}>{action.text}</Text>
    </TouchableOpacity>
);

// --- Main Screen ---
const LiveTrackingScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // --- API DATA HOOKS ---
  const { data: vehiclesData, isLoading: isLoadingVehicles } = useGetVehiclesQuery();
  const { data: incidentsData, isLoading: isLoadingIncidents } = useGetIncidentsQuery();
  const { data: blacklistData, isLoading: isLoadingBlacklist } = useGetBlacklistQuery();

  // Calculate stats
  const activeVehiclesCount = vehiclesData?.length || 0;
  const activeIncidentsCount = incidentsData?.filter(inc => (inc.status || '').toLowerCase() === 'open').length || 0;
  const blacklistedCount = blacklistData?.length || 0;

  // --- NEW Quick Actions ---
  const quickActions = [
    {
        text: 'Take Photo',
        icon: 'camera-outline' as const,
        color: theme.colors.info,
        onPress: () => router.push({ pathname: '/(app)/reports', params: { useCamera: 'photo' } })
    },
    {
        text: 'Record Video',
        icon: 'videocam-outline' as const,
        color: theme.colors.error,
        onPress: () => router.push({ pathname: '/(app)/reports', params: { useCamera: 'video' } })
    },
  ];

  const renderVehicleList = () => {
    if (isLoadingVehicles) {
        return <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 20 }} />;
    }
    if (!vehiclesData || vehiclesData.length === 0) {
        return <Text style={styles.emptyText}>No active vehicles found.</Text>
    }
    
    // Map API data to card props — only real fields, no fabricated tracking data
    return vehiclesData.map((vehicle: Vehicle) => (
      <VehicleCard
        key={vehicle.id}
        styles={styles}
        vehicle={{
          plateNumber: vehicle.plate_number,
          make: `${vehicle.make} ${vehicle.model}`,
          driver: vehicle.owner?.name || 'Unknown Driver',
          status: vehicle.status || 'pending',
        }}
      />
    ));
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
              accessibilityLabel="Go back"
              accessibilityRole="button"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="chevron-back" size={24} color={theme.colors.text} />
            </TouchableOpacity>
            <View>
              <Text style={styles.headerTitle}>Live Tracking</Text>
              <Text style={styles.headerSubtitle}>Vehicle registry & status</Text>
            </View>
          </View>
        </View>

        {/* Vehicle Status -> Live Stats */}
        <View style={styles.statusSection}>
          <View style={styles.statusHeader}>
            <Text style={styles.statusTitle}>Live Stats</Text>
          </View>
          
          <View style={styles.statusGrid}>
              <View style={styles.statusItem}>
                  <View style={[styles.statusDot, { backgroundColor: theme.colors.info }]} />
                  <Text style={styles.statusLabel}>Active Vehicles</Text>
                  {isLoadingVehicles ? <ActivityIndicator size="small" /> : <Text style={styles.statusCount}>{activeVehiclesCount}</Text>}
              </View>
              <View style={styles.statusItem}>
                  <View style={[styles.statusDot, { backgroundColor: theme.colors.warning }]} />
                  <Text style={styles.statusLabel}>Active Incidents</Text>
                  {isLoadingIncidents ? <ActivityIndicator size="small" /> : <Text style={styles.statusCount}>{activeIncidentsCount}</Text>}
              </View>
              <View style={styles.statusItem}>
                  <View style={[styles.statusDot, { backgroundColor: theme.colors.error }]} />
                  <Text style={styles.statusLabel}>Blacklisted</Text>
                  {isLoadingBlacklist ? <ActivityIndicator size="small" /> : <Text style={styles.statusCount}>{blacklistedCount}</Text>}
              </View>
          </View>
        </View>

        {/* Active Vehicles */}
        <View style={styles.vehiclesSection}>
          <Text style={styles.sectionTitle}>Active Vehicles ({activeVehiclesCount})</Text>
          {renderVehicleList()}
        </View>

        {/* --- NEW Quick Actions Section --- */}
        <View style={styles.quickActionsSection}>
            <Text style={styles.sectionTitle}>Quick Actions</Text>
            <View style={styles.quickActionsGrid}>
                {quickActions.map((action, index) =>
                    <QuickActionCard key={index} action={action} styles={styles} {...action} />
                )}
            </View>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flexGrow: 1,
    backgroundColor: theme.colors.background, // Changed container BG
  },
  header: {
    backgroundColor: theme.colors.foreground,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  headerSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  statusSection: {
    backgroundColor: theme.colors.card, // Changed
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border
  },
  statusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  statusTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: theme.colors.text,
  },
  statusGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between', // Use space-between
    gap: 16,
  },
  statusItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1, // Make items flexible
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  statusLabel: {
    fontSize: 12,
    color: theme.colors.text,
    fontWeight: '500',
    flexShrink: 1,
  },
  statusCount: {
    fontSize: 12,
    color: theme.colors.text,
    fontWeight: 'bold',
    marginLeft: 'auto'
  },
  vehiclesSection: {
    backgroundColor: theme.colors.background,
    paddingHorizontal: 20,
    paddingBottom: 20,
    paddingTop: 20, // Add padding top
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 16,
  },
  vehicleCard: {
    backgroundColor: theme.colors.card,
    padding: 20,
    borderRadius: 12,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.info,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  vehicleCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  vehicleCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  vehicleCardIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: `${theme.colors.info}20`,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  vehicleCardInfo: {
    flex: 1,
  },
  vehicleCardPlate: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 4,
  },
  vehicleCardDetails: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  vehicleCardStatus: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  vehicleCardStatusText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.white,
  },
  emptyText: {
    textAlign: 'center',
    color: theme.colors.textSecondary,
    fontSize: 14,
    marginTop: 10,
  },
  // --- NEW Quick Action Styles ---
  quickActionsSection: {
    backgroundColor: theme.colors.card,
    paddingHorizontal: 20,
    paddingVertical: 20,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border
  },
  quickActionsGrid: { 
    flexDirection: 'row', 
    flexWrap: 'wrap', 
    justifyContent: 'space-between', 
    gap: 12 
  },
  quickActionCard: { 
    width: '48%', 
    borderRadius: 12, 
    padding: 16, 
    alignItems: 'center', 
    gap: 8,
    borderWidth: 1,
    borderColor: 'transparent'
  },
  quickActionText: { 
    fontSize: 14, 
    fontWeight: 'bold' 
  },
});

export default LiveTrackingScreen;
