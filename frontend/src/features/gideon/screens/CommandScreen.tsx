import React, { useMemo, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
  Platform
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import { User, Unit, Incident } from '../../../types';
import { Link, router } from 'expo-router';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { 
  useGetBroadcastsQuery, 
  useGetUnitsQuery, 
  useGetIncidentsQuery, 
  useGetUsersLocationsQuery, 
  useGetEscalationsQuery, 
  useGetUserInfoQuery 
} from '../../../state/features/apiSlice';
import { apiGetAllUsers } from '../../../api';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionRow } from '../../shared/components/ActionRow';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const GideonCommandScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [isLoadingAllUsers, setIsLoadingAllUsers] = useState(false);

  // API Hooks
  const { data: broadcasts, isLoading: isLoadingBroadcasts } = useGetBroadcastsQuery();
  const { data: units, isLoading: isLoadingUnits } = useGetUnitsQuery();
  const { data: incidents, isLoading: isLoadingIncidents } = useGetIncidentsQuery();
  const { data: users, isLoading: isLoadingUsers, refetch: refetchUsers } = useGetUsersLocationsQuery();
  const { data: escalationsData, isLoading: isLoadingEscalations } = useGetEscalationsQuery();
  const { data: userInfo, refetch: refetchUserInfo } = useGetUserInfoQuery();

  useEffect(() => {
    if (user?.id) {
      refetchUserInfo();
      refetchUsers();
    }
  }, [user?.id, refetchUserInfo, refetchUsers]);

  useEffect(() => {
    const fetchAllUsers = async () => {
      setIsLoadingAllUsers(true);
      try {
        const usersData = await apiGetAllUsers();
        setAllUsers(usersData);
      } catch (error) {
        console.error('Error fetching all users:', error);
      } finally {
        setIsLoadingAllUsers(false);
      }
    };
    fetchAllUsers();
  }, []);

  const broadcastCount = broadcasts?.length || 0;

  const unitStatuses = units?.map((unit: Unit) => ({
      name: unit.name,
      details: unit.description,
      status: 'Optimal',
      type: 'success' as const
  })).slice(0, 4) || [];

  const activeIncidents = incidents
      ?.filter((incident: Incident) => incident.status === 'Open')
      .map((incident: Incident) => ({
          title: incident.type,
          details: `By: ${incident.creator?.firstname || 'System'} • ${incident.description}`,
          severity: incident.severity === 'critical' ? 'error' as const : incident.severity === 'moderate' ? 'warning' as const : 'success' as const,
          tag: incident.severity.toUpperCase(),
      })) || [];

  const teamMembers = useMemo(() => {
    if (!users || users.length === 0) return [];
    return users.map((user: User) => {
      const fullUserInfo = allUsers.find(u => u.id === user.id);
      return {
        id: user.id,
        name: user.name,
        role: fullUserInfo?.unit?.name || fullUserInfo?.subUnit?.name || user.unit?.name || user.subUnit?.name || 'No Unit',
        avatar: user.avatar,
      };
    });
  }, [users, allUsers]);

  const teamLocations = useMemo(() => {
    if (!users) return [];
    return users
      .filter(user => user.current_location)
      .map((user, index) => ({
        id: `${index}`,
        lat: user.current_location!.latitude,
        lon: user.current_location!.longitude,
        name: user.name,
      }));
  }, [users]);

  const initialRegion = useMemo(() => {
    const userLocation = userInfo?.current_location;
    return {
      latitude: userLocation?.latitude || 9.029,
      longitude: userLocation?.longitude || 38.76,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };
  }, [userInfo]);

  const handleDownloadBrief = async (briefName: string, briefUrl: string) => {
    try {
      const filename = briefUrl.split('/').pop() || `${briefName.replace(/\s+/g, '_')}.pdf`;
      const fileUri = `${FileSystem.documentDirectory}${filename}`;
      
      Alert.alert('Downloading', `Downloading ${briefName}...`);
      
      const downloadResult = await FileSystem.downloadAsync(briefUrl, fileUri);
      
      if (downloadResult.status === 200) {
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(downloadResult.uri, {
            mimeType: briefUrl.endsWith('.mp3') ? 'audio/mpeg' : 'application/pdf',
            dialogTitle: `Share ${briefName}`,
          });
        } else {
          Alert.alert('Success', `${briefName} downloaded to ${downloadResult.uri}`);
        }
      } else {
        Alert.alert('Error', 'Failed to download the brief. Please try again.');
      }
    } catch (error) {
      console.error('Download error:', error);
      Alert.alert('Error', 'An error occurred while downloading. Please check your connection and try again.');
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader 
        title="Gideon Command" 
        subtitle="Operational Center" 
        icon="diamond"
        notificationCount={broadcastCount}
        userAvatar={user?.avatar}
      />

      <View style={styles.statsContainer}>
        <StatCard count={teamMembers.length} label="Personnel" color="#3B82F6" />
        <StatCard count={activeIncidents.length} label="Incidents" color="#EF4444" />
        <StatCard count={unitStatuses.length} label="Units Active" color="#10B981" />
      </View>

      <DashboardSection title="Quick Actions">
        <ActionRow 
          icon="calendar" 
          iconColor="#3B82F6" 
          title="Operational Shifts" 
          subtitle="Manage team schedules & rotations" 
          href="/(app)/shiftScheduler" 
        />
      </DashboardSection>

      <DashboardSection title="Live Operations Map">
        <View style={styles.mapCard}>
          <MapView
            provider={PROVIDER_GOOGLE}
            style={styles.map}
            initialRegion={initialRegion}
            mapType="hybrid"
          >
            {teamLocations.map(member => (
              <Marker
                key={member.id}
                coordinate={{ latitude: member.lat, longitude: member.lon }}
                title={member.name}
              />
            ))}
          </MapView>
          <View style={styles.mapFooter}>
            <View style={styles.liveIndicator}>
                <View style={styles.liveDot} />
                <Text style={styles.liveText}>LIVE SYNC ACTIVE</Text>
            </View>
            <TouchableOpacity onPress={() => router.push('/(app)/tracking')}>
                <Text style={styles.mapLink}>FULL MAP</Text>
            </TouchableOpacity>
          </View>
        </View>
      </DashboardSection>

      <DashboardSection title="Operation Brief">
        <TouchableOpacity 
          style={styles.briefRow}
          onPress={() => handleDownloadBrief('Brief Alpha-7', 'https://api.koinoniaspecialforces.com/briefs/alpha-7.pdf')}
        >
          <View style={styles.briefIcon}>
            <Ionicons name="document-text" size={20} color="#EF4444" />
          </View>
          <View style={styles.briefInfo}>
            <Text style={styles.briefTitle}>Brief Alpha-7</Text>
            <Text style={styles.briefSubtitle}>PDF • 1.2 MB</Text>
          </View>
          <Ionicons name="download-outline" size={22} color={theme.colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity 
          style={styles.briefRow}
          onPress={() => handleDownloadBrief('Command Briefing', 'https://api.koinoniaspecialforces.com/briefs/command-briefing.mp3')}
        >
          <View style={styles.briefIcon}>
            <Ionicons name="musical-notes" size={20} color="#3B82F6" />
          </View>
          <View style={styles.briefInfo}>
            <Text style={styles.briefTitle}>Command Briefing</Text>
            <Text style={styles.briefSubtitle}>MP3 • 4:20</Text>
          </View>
          <Ionicons name="download-outline" size={22} color={theme.colors.primary} />
        </TouchableOpacity>
      </DashboardSection>

      <DashboardSection title="Active Incidents" actionText="Full History" onActionPress={() => router.push('/(app)/incidentHistory')}>
        {isLoadingIncidents ? <ActivityIndicator color={theme.colors.primary} /> :
         activeIncidents.length > 0 ?
         activeIncidents.map((inc, index) => (
           <TouchableOpacity key={index} style={styles.incidentCard} onPress={() => router.push('/(app)/incidentHistory')}>
             <View style={styles.incidentContent}>
                <Text style={styles.incidentTitle}>{inc.title}</Text>
                <Text style={styles.incidentDetails}>{inc.details}</Text>
             </View>
             <StatusBadge label={inc.tag} type={inc.severity} />
           </TouchableOpacity>
         )) :
         <Text style={styles.emptyText}>No active incidents.</Text>
        }
      </DashboardSection>

      <DashboardSection title="Unit Status">
        {isLoadingUnits ? <ActivityIndicator color={theme.colors.primary} /> :
         unitStatuses.length > 0 ?
         unitStatuses.map((unit, index) => (
            <View key={index} style={styles.unitRow}>
                <View style={styles.unitInfo}>
                    <Text style={styles.unitName}>{unit.name}</Text>
                    <Text style={styles.unitDetails} numberOfLines={1}>{unit.details}</Text>
                </View>
                <StatusBadge label={unit.status} type={unit.type} />
            </View>
         )) :
         <Text style={styles.emptyText}>No units to display.</Text>}
      </DashboardSection>

      <DashboardSection title="Team Coordination">
        {(isLoadingUsers || isLoadingAllUsers) ? <ActivityIndicator color={theme.colors.primary} /> :
         teamMembers.slice(0, 5).map((member, index) => (
           <View key={index} style={styles.memberRow}>
             <Image source={{ uri: member.avatar }} style={styles.memberAvatar} />
             <View style={styles.memberInfo}>
               <Text style={styles.memberName}>{member.name}</Text>
               <Text style={styles.memberRole}>{member.role}</Text>
             </View>
             <TouchableOpacity style={styles.contactButton}>
                <Ionicons name="chatbubble-ellipses-outline" size={20} color={theme.colors.primary} />
             </TouchableOpacity>
           </View>
         ))
        }
        {teamMembers.length > 5 && (
            <TouchableOpacity style={styles.seeAllButton} onPress={() => router.push('/(app)/team')}>
                <Text style={styles.seeAllText}>See All {teamMembers.length} Members</Text>
            </TouchableOpacity>
        )}
      </DashboardSection>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    marginTop: -24,
    gap: 12,
    marginBottom: 24,
  },
  mapCard: { 
    height: 220, 
    borderRadius: theme.borderRadius.m, 
    overflow: 'hidden', 
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  map: { ...StyleSheet.absoluteFillObject },
  mapFooter: { 
    position: 'absolute', 
    bottom: 0, 
    left: 0, 
    right: 0, 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center',
    padding: 12, 
    backgroundColor: theme.isDark ? 'rgba(28, 31, 36, 0.9)' : 'rgba(255,255,255,0.9)' 
  },
  liveIndicator: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.success },
  liveText: { fontSize: 10, color: theme.colors.text, fontWeight: '800' },
  mapLink: { fontSize: 12, color: theme.colors.primary, fontWeight: '700' },
  
  briefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    padding: 14,
    borderRadius: theme.borderRadius.m,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  briefIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  briefInfo: { flex: 1 },
  briefTitle: { fontSize: 15, fontWeight: '600', color: theme.colors.text },
  briefSubtitle: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  
  incidentCard: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.borderRadius.m,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  incidentContent: { flex: 1, marginRight: 12 },
  incidentTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  incidentDetails: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
  
  unitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  unitInfo: { flex: 1, marginRight: 12 },
  unitName: { fontSize: 15, fontWeight: '600', color: theme.colors.text },
  unitDetails: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  memberAvatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 15, fontWeight: '600', color: theme.colors.text },
  memberRole: { fontSize: 12, color: theme.colors.textSecondary },
  contactButton: { padding: 8 },
  
  seeAllButton: { paddingVertical: 12, alignItems: 'center' },
  seeAllText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
  
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, fontStyle: 'italic', paddingVertical: 16 },
});

export default GideonCommandScreen;
