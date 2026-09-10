import React, { useState , useMemo} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import {
  useGetBroadcastsQuery,
  useGetUsersByUnitQuery,
  useGetUsersLocationsQuery,
  useGetIncidentsByUnitQuery,
  useGetUserInfoQuery
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const UnitHeadStatusScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    
    const { data: broadcasts } = useGetBroadcastsQuery();
    const unitId = user?.unit?.id || 0;
    const { data: unitUsers, isLoading: isLoadingUsers } = useGetUsersByUnitQuery(unitId);
    const { data: usersLocations } = useGetUsersLocationsQuery();
    const { data: unitIncidents } = useGetIncidentsByUnitQuery(unitId, {
        skip: !unitId, // Skip query if no unit ID
    });
    const { data: userInfo } = useGetUserInfoQuery();
    
    const teamMembers = (unitUsers || []).map(u => {
        const loc = usersLocations?.find(l => l.id === u.id);
        const lastUpd = loc?.current_location?.updated_at ? new Date(loc.current_location.updated_at) : null;
        const mins = lastUpd ? (new Date().getTime() - lastUpd.getTime()) / (1000 * 60) : Infinity;
        let status = mins <= 5 ? 'Online' : mins <= 30 ? 'Idle' : 'Offline';
        return { ...u, status, lastSeen: mins < 60 ? `${Math.round(mins)}m` : 'Off', loc };
    });

    const activeCount = teamMembers.filter(m => m.status === 'Online').length;
    const incidentCount = unitIncidents?.filter(i => i.status === 'Open').length || 0;

    const initialRegion = {
        latitude: userInfo?.current_location?.latitude || 9.0596301,
        longitude: userInfo?.current_location?.longitude || 7.4855197,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
    };

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Force Status" subtitle="Live Operational Review" icon="pulse" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

            <View style={styles.statsRow}>
                <StatCard count={activeCount} label="Active Units" color="#10B981" />
                <StatCard count={incidentCount} label="Force Alerts" color="#EF4444" />
                <StatCard count={teamMembers.length} label="Total Force" color="#3B82F6" />
            </View>

            <DashboardSection title="Live Tracking">
                <View style={styles.mapCard}>
                    <MapView provider={PROVIDER_GOOGLE} style={styles.map} initialRegion={initialRegion} mapType="hybrid">
                        {teamMembers.map(m => m.loc?.current_location && (
                            <Marker key={m.id} coordinate={{ latitude: m.loc.current_location.latitude, longitude: m.loc.current_location.longitude }} title={m.name}>
                                <Image source={{ uri: m.avatar }} style={styles.markerImg} />
                            </Marker>
                        ))}
                    </MapView>
                </View>
            </DashboardSection>

            <DashboardSection title="Personnel Readiness">
                {isLoadingUsers ? <ActivityIndicator color={theme.colors.primary} /> :
                 teamMembers.map(m => (
                    <View key={m.id} style={styles.memberCard}>
                        <Image source={{ uri: m.avatar }} style={styles.avatar} />
                        <View style={styles.info}>
                            <Text style={styles.name}>{m.name}</Text>
                            <Text style={styles.meta}>{m.role.replace(/_/g, ' ')} • {m.lastSeen}</Text>
                        </View>
                        <StatusBadge label={m.status.toUpperCase()} type={m.status === 'Online' ? 'success' : m.status === 'Idle' ? 'warning' : 'neutral'} />
                    </View>
                 ))
                }
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  mapCard: { height: 200, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border },
  map: { ...StyleSheet.absoluteFillObject },
  markerImg: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#FFFFFF' },
  memberCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 12, borderRadius: 16, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  avatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  info: { flex: 1 },
  name: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  meta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
});

export default UnitHeadStatusScreen;
