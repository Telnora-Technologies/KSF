import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { useGetBroadcastsQuery, useGetParkingZonesQuery, useGetIncidentsQuery, useGetUserInfoQuery } from '@/src/state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatusBadge } from '../../shared/components/StatusBadge';

const CentralMapScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: parkingZonesData, isLoading: isLoadingZones } = useGetParkingZonesQuery();
    const { data: incidents } = useGetIncidentsQuery();
    const { data: userInfo } = useGetUserInfoQuery();
    
    const broadcastCount = broadcasts?.length || 0;
    const userLocation = userInfo?.current_location;
    
    const initialRegion = {
        latitude: userLocation?.latitude || 9.0596301,
        longitude: userLocation?.longitude || 7.4855197,
        latitudeDelta: 0.005,
        longitudeDelta: 0.005,
    };

    const trafficMarkers = parkingZonesData?.map((zone, index) => {
        const occupied = zone.occupied || 0;
        const capacity = zone.capacity || 10;
        const fillPercentage = (occupied / capacity) * 100;
        
        let color = theme.colors.success; // green
        let label = 'Clear';
        let type: 'success' | 'warning' | 'error' = 'success';

        if (fillPercentage >= 90) {
            color = theme.colors.error; // red
            label = 'Full';
            type = 'error';
        } else if (fillPercentage >= 70) {
            color = theme.colors.warning; // orange
            label = 'Heavy';
            type = 'warning';
        }
        return {
            id: zone.id.toString(),
            lat: zone.location?.latitude || 9.0596301 + (index * 0.001),
            lon: zone.location?.longitude || 7.4855197 + (index * 0.001),
            title: zone.name,
            description: `${occupied}/${capacity} vehicles`,
            color,
            label,
            type,
        };
    }) || [];

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader 
                title="Live Traffic Map" 
                subtitle="Live Flow Monitoring" 
                icon="map"
                showBackButton
                notificationCount={broadcastCount}
                rightElement={
                    <View style={styles.liveIndicator}>
                        <View style={styles.liveDot} />
                        <Text style={styles.liveText}>LIVE</Text>
                    </View>
                }
            />

            <View style={styles.mapContainer}>
                {isLoadingZones ? (
                    <View style={styles.loadingContainer}>
                        <ActivityIndicator size="large" color={theme.colors.primary} />
                        <Text style={styles.loadingText}>Loading traffic data...</Text>
                    </View>
                ) : (
                    <MapView
                        provider={PROVIDER_GOOGLE}
                        style={styles.map}
                        initialRegion={initialRegion}
                        mapType="hybrid"
                    >
                        {trafficMarkers.map(marker => (
                            <Marker
                                key={marker.id}
                                coordinate={{ latitude: marker.lat, longitude: marker.lon }}
                                title={marker.title}
                                description={marker.description}
                                pinColor={marker.color}
                            />
                        ))}
                    </MapView>
                )}
                
                {/* Floating Map Controls could go here */}
            </View>

            <DashboardSection title="Traffic Alerts" actionText="Refresh">
                {incidents && incidents.length > 0 ? (
                    incidents.slice(0, 3).map((incident: any) => (
                        <View key={incident.id} style={styles.alertItem}>
                            <View style={[styles.severityLine, { backgroundColor: incident.severity === 'critical' ? theme.colors.error : theme.colors.warning }]} />
                            <View style={styles.alertContent}>
                                <Text style={styles.alertTitle}>{incident.type}</Text>
                                <Text style={styles.alertSubtitle} numberOfLines={1}>{incident.description}</Text>
                            </View>
                            <StatusBadge label={incident.severity} type={incident.severity === 'critical' ? 'error' : 'warning'} />
                        </View>
                    ))
                ) : (
                    <View style={styles.allClearCard}>
                        <Ionicons name="checkmark-circle" size={32} color={theme.colors.success} />
                        <Text style={styles.allClearText}>All routes are currently clear</Text>
                    </View>
                )}
            </DashboardSection>

            <DashboardSection title="Parking Zone Status">
                <View style={styles.zonesGrid}>
                    {trafficMarkers.map(marker => (
                        <View key={marker.id} style={styles.zoneCard}>
                            <Text style={styles.zoneName}>{marker.title}</Text>
                            <View style={styles.zoneStats}>
                                <Text style={styles.zoneDescription}>{marker.description}</Text>
                                <StatusBadge label={marker.label} type={marker.type} />
                            </View>
                        </View>
                    ))}
                </View>
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  // Dark scrim badge overlaid on the map header art - needs to read against
  // live map/satellite imagery regardless of app theme, so it stays a fixed literal.
  liveIndicator: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.3)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.success },
  liveText: { color: theme.colors.success, fontWeight: '800', fontSize: 10 },
  
  mapContainer: { 
    height: 350, 
    marginHorizontal: 20, 
    marginTop: -20,
    borderRadius: theme.borderRadius.l, 
    overflow: 'hidden', 
    borderWidth: 1, 
    borderColor: theme.colors.border,
    marginBottom: 24,
    backgroundColor: theme.colors.card,
  },
  map: { ...StyleSheet.absoluteFillObject },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 12, color: theme.colors.textSecondary, fontSize: 14 },
  
  alertItem: {
    backgroundColor: theme.colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: theme.borderRadius.m,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  severityLine: { width: 4, height: 30, borderRadius: 2, marginRight: 12 },
  alertContent: { flex: 1, marginRight: 12 },
  alertTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  alertSubtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  
  allClearCard: {
    backgroundColor: theme.colors.card,
    padding: 24,
    borderRadius: theme.borderRadius.m,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  allClearText: { color: theme.colors.textSecondary, fontWeight: '600' },
  
  zonesGrid: { gap: 12 },
  zoneCard: {
    backgroundColor: theme.colors.card,
    padding: 16,
    borderRadius: theme.borderRadius.m,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  zoneName: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  zoneStats: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  zoneDescription: { fontSize: 13, color: theme.colors.textSecondary },
});

export default CentralMapScreen;
