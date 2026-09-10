import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  ScrollView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { router } from 'expo-router';
import { RootState } from '../../../state/store';
import { User, Unit } from '../../../types';
import { useAppTheme } from '../../../theme/useAppTheme';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { 
  useGetUsersLocationsQuery, 
  useGetUserInfoQuery, 
  useGetUsersByUnitQuery,
  useGetBroadcastsQuery
} from '../../../state/features/apiSlice';


// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const UnitHeadMapScreen = () => {
  const theme = useAppTheme();
  const { user } = useSelector((state: RootState) => state.auth);
  
  const { data: broadcasts } = useGetBroadcastsQuery();
  const { data: usersData, isLoading: isLoadingUsers } = useGetUsersLocationsQuery();
  const { data: userInfo } = useGetUserInfoQuery();
  const { data: unitUsers } = useGetUsersByUnitQuery(user?.unit?.id || 0);

  const filteredPersonnel = useMemo(() => {
    if (!usersData || !unitUsers) return [];
    const unitUserIds = new Set(unitUsers.map(u => u.id));
    return usersData.filter(u => unitUserIds.has(u.id));
  }, [usersData, unitUsers]);

  const initialRegion = useMemo(() => {
    const userLoc = userInfo?.current_location;
    return { latitude: userLoc?.latitude || 9.0596301, longitude: userLoc?.longitude || 7.4855197, latitudeDelta: 0.1, longitudeDelta: 0.1 };
  }, [userInfo]);

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Tactical Map" subtitle={user?.unit?.name || 'Force Tracking'} icon="navigate" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.statsRow}>
          <StatCard count={filteredPersonnel.length} label="Units Tracked" color="#3B82F6" />
          <StatCard count={unitUsers?.length || 0} label="Total Force" color="#10B981" />
          <StatCard count="LIVE" label="GPS Active" color="#F59E0B" />
      </View>

      <View style={styles.mapCard}>
        <MapView provider={PROVIDER_GOOGLE} style={styles.map} initialRegion={initialRegion} mapType="hybrid">
            {filteredPersonnel.map(p => p.current_location && (
                <Marker key={p.id} coordinate={{ latitude: p.current_location.latitude, longitude: p.current_location.longitude }} title={p.name}>
                    <Image source={{ uri: p.avatar }} style={styles.markerImg} />
                </Marker>
            ))}
        </MapView>
      </View>

      <DashboardSection title="Personnel in Field">
        {isLoadingUsers ? <ActivityIndicator color={theme.colors.primary} /> :
         filteredPersonnel.slice(0, 5).map(p => (
            <View key={p.id} style={styles.personRow}>
                <Image source={{ uri: p.avatar }} style={styles.personAvatar} />
                <View style={styles.personInfo}>
                    <Text style={styles.personName}>{p.name}</Text>
                    <Text style={styles.personMeta}>{p.current_location?.address || 'Locating...'}</Text>
                </View>
                <StatusBadge label="ACTIVE" type="success" />
            </View>
         ))
        }
      </DashboardSection>

      <View style={{ padding: 20 }}>
        <TouchableOpacity style={styles.alertBtn} onPress={() => router.push('/(app)/broadcast')}>
            <Ionicons name="megaphone" size={24} color="#FFFFFF" />
            <Text style={styles.alertText}>BROADCAST TO FIELD</Text>
        </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  mapCard: { height: 300, marginHorizontal: 20, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#E5E7EB', marginBottom: 20 },
  map: { ...StyleSheet.absoluteFillObject },
  markerImg: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#FFFFFF' },
  personRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  personAvatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  personInfo: { flex: 1 },
  personName: { fontSize: 15, fontWeight: '700', color: '#111827' },
  personMeta: { fontSize: 11, color: '#6B7280', marginTop: 2 },
  alertBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#4A5CFF', padding: 18, borderRadius: 16, gap: 12 },
  alertText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});

export default UnitHeadMapScreen;
