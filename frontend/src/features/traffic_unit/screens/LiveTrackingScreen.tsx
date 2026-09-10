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
import type { AppTheme } from '../../../theme/theme';


// --- Reusable Components ---

const VehicleTracker = ({ 
  plateNumber, 
  status, 
  position,
  styles
}: { 
  plateNumber: string;
  status: 'vip' | 'general' | 'alert';
  position: { top?: number; bottom?: number; left?: number; right?: number };
  styles: ReturnType<typeof createStyles>;
}) => (
  <View style={[styles.vehicleTracker, position]}>
    <View style={[
      styles.vehicleIcon,
      { backgroundColor: 
        status === 'vip' ? '#8E24AA' : 
        status === 'general' ? '#2196F3' : '#DC3545'
      }
    ]}>
      <Ionicons name="car" size={16} color="#FFFFFF" />
    </View>
    <Text style={styles.vehicleLabel}>{plateNumber}</Text>
    {status === 'alert' && (
      <View style={styles.alertIndicator}>
        <Ionicons name="warning" size={12} color="#DC3545" />
      </View>
    )}
  </View>
);

const VehicleCard = ({ 
  vehicle,
  styles
}: { 
  vehicle: {
    plateNumber: string;
    make: string;
    driver: string;
    destination: string;
    eta: string;
    speed: string;
    distance: string;
    status: 'En Route' | 'Parked' | 'Searching' | 'Alert/Issue';
    statusColor: string;
  };
  styles: ReturnType<typeof createStyles>;
}) => (
  <View style={styles.vehicleCard}>
    <View style={styles.vehicleCardHeader}>
      <View style={styles.vehicleCardLeft}>
        <View style={styles.vehicleCardIcon}>
          <Ionicons name="car" size={24} color="#2196F3" />
        </View>
        <View style={styles.vehicleCardInfo}>
          <Text style={styles.vehicleCardPlate}>{vehicle.plateNumber}</Text>
          <Text style={styles.vehicleCardDetails}>{vehicle.make} � {vehicle.driver}</Text>
        </View>
      </View>
      <View style={[styles.vehicleCardStatus, { backgroundColor: vehicle.statusColor }]}>
        <Text style={styles.vehicleCardStatusText}>{vehicle.status}</Text>
      </View>
    </View>
    
    <View style={styles.vehicleCardMeta}>
      <View style={styles.vehicleCardMetaRow}>
        <Text style={styles.vehicleCardMetaLabel}>Destination: {vehicle.destination}</Text>
        <Text style={styles.vehicleCardMetaValue}>ETA: {vehicle.eta}</Text>
      </View>
      <View style={styles.vehicleCardMetaRow}>
        <Text style={styles.vehicleCardMetaLabel}>Speed: {vehicle.speed}</Text>
        <Text style={styles.vehicleCardMetaValue}>Distance: {vehicle.distance}</Text>
      </View>
    </View>

    <View style={styles.vehicleCardActions}>
      <TouchableOpacity style={styles.guideRouteButton}>
        <Text style={styles.guideRouteButtonText}>Guide Route</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.contactDriverButton}>
        <Text style={styles.contactDriverButtonText}>Contact Driver</Text>
      </TouchableOpacity>
    </View>
  </View>
);

// --- NEW Quick Action Card Component ---
const QuickActionCard = ({ action, styles, ...props }: { action: any; styles: ReturnType<typeof createStyles> } & React.ComponentProps<typeof TouchableOpacity>) => (
    <TouchableOpacity
      {...props}
      style={[styles.quickActionCard, { backgroundColor: action.color + '20'}]}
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
  const activeIncidentsCount = incidentsData?.filter(inc => inc.status.toLowerCase() === 'open').length || 0;
  const blacklistedCount = blacklistData?.length || 0;

  // Mocked status legend
  const statusLegend = [
    { status: 'En Route to Parking', color: '#2196F3' },
    { status: 'Parked', color: '#4CAF50' },
    { status: 'Searching', color: '#FF8C00' },
    { status: 'Alert/Issue', color: '#DC3545' },
  ];

  // --- NEW Quick Actions ---
  const quickActions = [
    { 
        text: 'Take Photo', 
        icon: 'camera-outline' as const, 
        color: '#3B82F6', 
        onPress: () => router.push({ pathname: '/(app)/reports', params: { useCamera: 'photo' } })
    },
    { 
        text: 'Record Video', 
        icon: 'videocam-outline' as const, 
        color: '#EF4444', 
        onPress: () => router.push({ pathname: '/(app)/reports', params: { useCamera: 'video' } })
    },
  ];

  const renderVehicleList = () => {
    if (isLoadingVehicles) {
        return <ActivityIndicator size="large" color="#2C3E50" style={{ marginTop: 20 }} />;
    }
    if (!vehiclesData || vehiclesData.length === 0) {
        return <Text style={styles.emptyText}>No active vehicles found.</Text>
    }
    
    // Map API data to card props
    return vehiclesData.map((vehicle: Vehicle) => (
      <VehicleCard 
        key={vehicle.id}
        styles={styles}
        vehicle={{
          plateNumber: vehicle.plate_number,
          make: `${vehicle.make} ${vehicle.model}`,
          driver: vehicle.owner?.name || 'Unknown Driver',
          destination: 'N/A',
          eta: 'N/A',
          speed: 'N/A',
          distance: 'N/A',
          status: 'En Route', // Mock status
          statusColor: '#2196F3', // Mock status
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
            <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
              <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
            </TouchableOpacity>
            <View>
              <Text style={styles.headerTitle}>Live Tracking</Text>
              <Text style={styles.headerSubtitle}>Real-time vehicle movement</Text>
            </View>
          </View>
          <View style={styles.headerIcons}>
            <TouchableOpacity style={styles.headerIconButton}>
              <Ionicons name="refresh" size={20} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.headerIconButton}>
              <Ionicons name="expand" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Map Section */}
        <View style={styles.mapSection}>
          <View style={styles.mapContainer}>
            <View style={styles.mapBackground}>
              {/* Status Indicators */}
              <View style={styles.statusIndicators}>
                <View style={[styles.statusBox, { backgroundColor: '#DC3545' }]} />
                <View style={[styles.statusBox, { backgroundColor: '#2196F3' }]} />
              </View>

              {/* Vehicle Trackers (Dynamic) */}
              {isLoadingVehicles ? (
                <ActivityIndicator size="small" color="#2196F3" style={{ position: 'absolute', top: '50%', left: '50%' }} />
              ) : (
                vehiclesData?.slice(0, 8).map((vehicle: Vehicle, index: number) => {
                  // Generate positions in a circular pattern
                  const angle = (index * Math.PI * 2) / Math.min(vehiclesData.length, 8);
                  const radius = 80;
                  const centerX = 50;
                  const centerY = 50;
                  
                  const left = centerX + radius * Math.cos(angle);
                  const top = centerY + radius * Math.sin(angle);
                  
                  // Determine status based on vehicle data
                  const status = vehicle.owner?.name?.includes('VIP') ? 'vip' : 'general';
                  
                  return (
                    <VehicleTracker 
                      key={vehicle.id}
                      plateNumber={vehicle.plate_number} 
                      status={status} 
                      position={{ 
                        top: top, 
                        left: left 
                      }}
                      styles={styles}
                    />
                  );
                })
              )}

              {/* Route Lines (Static) */}
              <View style={styles.routeLine} />
              <View style={styles.routeLineDotted} />

              <View style={styles.venueCenter}>
                <Text style={styles.venueLabel}>Live Vehicle Tracking</Text>
              </View>
              <View style={styles.generalZoneLabel}>
                <Text style={styles.zoneLabelText}>General</Text>
              </View>
              <View style={styles.mainEntry}>
                <Ionicons name="log-in" size={16} color="#FFFFFF" />
                <Text style={styles.mainEntryText}>Main Entry</Text>
              </View>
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
                  <View style={[styles.statusDot, { backgroundColor: '#2196F3' }]} />
                  <Text style={styles.statusLabel}>Active Vehicles</Text>
                  {isLoadingVehicles ? <ActivityIndicator size="small" /> : <Text style={styles.statusCount}>{activeVehiclesCount}</Text>}
              </View>
              <View style={styles.statusItem}>
                  <View style={[styles.statusDot, { backgroundColor: '#F59E0B' }]} />
                  <Text style={styles.statusLabel}>Active Incidents</Text>
                  {isLoadingIncidents ? <ActivityIndicator size="small" /> : <Text style={styles.statusCount}>{activeIncidentsCount}</Text>}
              </View>
              <View style={styles.statusItem}>
                  <View style={[styles.statusDot, { backgroundColor: '#DC3545' }]} />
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
    backgroundColor: '#2C3E50',
  },
  container: {
    flexGrow: 1,
    backgroundColor: theme.colors.background, // Changed container BG
  },
  header: {
    backgroundColor: '#2C3E50',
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
    backgroundColor: '#34495E',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  headerSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  headerIcons: {
    flexDirection: 'row',
    gap: 12,
  },
  headerIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#34495E',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapSection: {
    backgroundColor: theme.colors.background,
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  mapContainer: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  mapBackground: {
    height: 250,
    backgroundColor: '#F5F5F5',
    position: 'relative',
  },
  statusIndicators: {
    position: 'absolute',
    top: 20,
    right: 20,
    gap: 8,
  },
  statusBox: {
    width: 20,
    height: 20,
    borderRadius: 4,
  },
  vehicleTracker: {
    position: 'absolute',
    alignItems: 'center',
  },
  vehicleIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  vehicleLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#2C3E50',
    textAlign: 'center',
  },
  alertIndicator: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  routeLine: {
    position: 'absolute',
    top: 120,
    left: 60,
    width: 100,
    height: 2,
    backgroundColor: '#2196F3',
  },
  routeLineDotted: {
    position: 'absolute',
    top: 140,
    right: 80,
    width: 80,
    height: 2,
    backgroundColor: '#4CAF50',
    opacity: 0.7,
  },
  venueCenter: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -50 }, { translateY: -50 }],
    alignItems: 'center',
  },
  venueLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#7F8C8D',
  },
  generalZoneLabel: {
    position: 'absolute',
    bottom: 80,
    left: 20,
    backgroundColor: '#4CAF50',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  zoneLabelText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  mainEntry: {
    position: 'absolute',
    bottom: 20,
    left: '50%',
    transform: [{ translateX: -50 }],
    backgroundColor: '#4CAF50',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 4,
  },
  mainEntryText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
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
    color: '#2C3E50',
  },
  refreshButton: {
    backgroundColor: '#2196F3',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 4,
  },
  refreshButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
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
    color: '#2C3E50',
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
    color: '#2C3E50',
    marginBottom: 16,
  },
  vehicleCard: {
    backgroundColor: theme.colors.card,
    padding: 20,
    borderRadius: 12,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#2196F3',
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
    backgroundColor: '#E3F2FD',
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
    color: '#2C3E50',
    marginBottom: 4,
  },
  vehicleCardDetails: {
    fontSize: 14,
    color: '#7F8C8D',
  },
  vehicleCardStatus: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  vehicleCardStatusText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  vehicleCardMeta: {
    marginBottom: 16,
  },
  vehicleCardMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  vehicleCardMetaLabel: {
    fontSize: 14,
    color: '#7F8C8D',
  },
  vehicleCardMetaValue: {
    fontSize: 14,
    color: '#2C3E50',
    fontWeight: '500',
  },
  vehicleCardActions: {
    flexDirection: 'row',
    gap: 12,
  },
  guideRouteButton: {
    backgroundColor: '#2196F3',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  guideRouteButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  contactDriverButton: {
    backgroundColor: theme.colors.card,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  contactDriverButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#7F8C8D',
  },
  emptyText: {
    textAlign: 'center',
    color: '#7F8C8D',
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
