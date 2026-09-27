import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { useGetBroadcastsQuery, useGetIncidentsQuery, useGetUserInfoQuery } from '@/src/state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const QRFMapScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: incidents } = useGetIncidentsQuery();
    const { data: userInfo } = useGetUserInfoQuery();
    const broadcastCount = broadcasts?.length || 0;

    const initialRegion = {
        latitude: userInfo?.current_location?.latitude || 9.0596301,
        longitude: userInfo?.current_location?.longitude || 7.4855197,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
    };

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Tactical Map" subtitle="QRF Real-time Overlay" icon="navigate" showBackButton userAvatar={undefined} notificationCount={broadcastCount} />

            <View style={styles.statsRow}>
                <StatCard count={incidents?.length || 0} label="Sector Alerts" color={theme.colors.error} />
                <StatCard count="LIVE" label="Force Link" color={theme.colors.success} />
                <StatCard count="A" label="Response" color={theme.colors.info} />
            </View>

            <View style={styles.mapCard}>
                <MapView provider={PROVIDER_GOOGLE} style={styles.map} initialRegion={initialRegion} mapType="hybrid">
                    {incidents?.map(inc => inc.incident_location && (
                        <Marker key={inc.id} coordinate={{ latitude: inc.incident_location.latitude, longitude: inc.incident_location.longitude }} title={inc.type} pinColor="red" />
                    ))}
                </MapView>
            </View>

            <DashboardSection title="Live Incident Feed">
                {incidents?.slice(0, 5).map(inc => (
                    <View key={inc.id} style={styles.incRow}>
                        <View style={styles.incInfo}>
                            <Text style={styles.incTitle}>{inc.type}</Text>
                            <Text style={styles.incMeta}>{inc.incident_location?.region || 'Sector Active'}</Text>
                        </View>
                        <StatusBadge label={inc.severity.toUpperCase()} type={inc.severity === 'critical' ? 'error' : 'warning'} />
                    </View>
                ))}
            </DashboardSection>

            <View style={{ padding: 20 }}>
                <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => router.push('/(app)/emergencyPush')}
                    accessibilityLabel="Request urgent backup"
                    accessibilityRole="button"
                >
                    <Ionicons name="warning" size={24} color={theme.colors.white} />
                    <Text style={styles.actionText}>URGENT BACKUP REQUEST</Text>
                </TouchableOpacity>
            </View>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  mapCard: { height: 300, marginHorizontal: 20, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border, marginBottom: 20 },
  map: { ...StyleSheet.absoluteFillObject },
  incRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  incInfo: { flex: 1 },
  incTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  incMeta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: theme.colors.error, padding: 18, borderRadius: 16 },
  actionText: { color: theme.colors.white, fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});

export default QRFMapScreen;
