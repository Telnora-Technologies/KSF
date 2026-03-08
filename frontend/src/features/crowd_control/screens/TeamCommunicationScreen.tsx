import React, { useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  ScrollView,
  TextInput,
  Image,
  ActivityIndicator,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User } from '../../../types';
import {
    useGetChatRoomsQuery,
    useCreateChatRoomMutation,
    useGetConversationsQuery,
    useGetUsersQuery,
    useCreateBroadcastMutation
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionRow } from '../../shared/components/ActionRow';
import { StatusBadge } from '../../shared/components/StatusBadge';

const TeamCommunicationScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: chatRooms, isLoading: isLoadingRooms } = useGetChatRoomsQuery();
    const { data: broadcasts, isLoading: isLoadingBroadcasts } = useGetBroadcastsQuery();
    const { data: unitUsers } = useGetUsersByUnitQuery(user?.unit?.id || 0);

    const broadcastCount = broadcasts?.length || 0;

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Team Comms" subtitle="Voice & Text Channels" icon="chatbubbles" showBackButton userAvatar={user?.avatar} notificationCount={broadcastCount} />

            <View style={styles.actionButtons}>
                <TouchableOpacity style={styles.actionBtn} onPress={() => {}}>
                    <Ionicons name="add-circle" size={20} color="#FFFFFF" />
                    <Text style={styles.actionBtnText}>NEW CHANNEL</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.actionBtn, { backgroundColor: theme.colors.primary }]} onPress={() => router.push('/(app)/broadcast')}>
                    <Ionicons name="megaphone" size={20} color="#FFFFFF" />
                    <Text style={styles.actionBtnText}>FORCE ALERT</Text>
                </TouchableOpacity>
            </View>

            <DashboardSection title="Active Force Channels">
                {isLoadingRooms ? <ActivityIndicator color={theme.colors.primary} /> :
                 chatRooms?.slice(0, 5).map(room => (
                    <ActionRow 
                        key={room.id}
                        icon="people" 
                        iconColor="#3B82F6" 
                        title={room.name} 
                        subtitle={room.description || 'Sector communication active'}
                        href="#"
                    />
                 ))
                }
            </DashboardSection>

            <DashboardSection title="Personnel in Sector">
                {unitUsers?.slice(0, 5).map(u => (
                    <View key={u.id} style={styles.memberCard}>
                        <Image source={{ uri: u.avatar }} style={styles.avatar} />
                        <View style={styles.info}>
                            <Text style={styles.name}>{u.name}</Text>
                            <Text style={styles.meta}>{u.role.replace(/_/g, ' ')}</Text>
                        </View>
                        <StatusBadge label="ONLINE" type="success" />
                    </View>
                ))}
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  actionButtons: { flexDirection: 'row', padding: 20, gap: 12, marginTop: -30, marginBottom: 12 },
  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#111827', paddingVertical: 14, borderRadius: 12 },
  actionBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12, letterSpacing: 0.5 },
  memberCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 12, borderRadius: 16, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  avatar: { width: 40, height: 40, borderRadius: 20, marginRight: 12 },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  meta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2, textTransform: 'capitalize' },
});

import { useGetBroadcastsQuery, useGetUsersByUnitQuery } from '../../../state/features/apiSlice';
export default TeamCommunicationScreen;
