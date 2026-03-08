import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  TextInput,
  Modal,
  Alert,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { router } from 'expo-router';
import { RootState } from '../../../state/store';
import {
  useGetAvailableChatRoomsQuery,
  useGetUserUnitRoomsQuery,
  useCreateChatRoomMutation,
  useGetOrCreateUnitChatMutation,
  useGetBroadcastsQuery,
  useGetConversationsQuery,
  ChatRoom,
  ChatRoomType,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionRow } from '../../shared/components/ActionRow';

const UnitHeadCommunicationScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const unitId = user?.unit?.id || 0;
  
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomDesc, setNewRoomDesc] = useState('');
  const [roomType, setRoomType] = useState<ChatRoomType>('group');

  // Enhanced API hooks
  const { data: availableRooms, isLoading: isLoadingRooms } = useGetAvailableChatRoomsQuery();
  const { data: unitRooms } = useGetUserUnitRoomsQuery();
  const { data: broadcasts, isLoading: isLoadingBroadcasts } = useGetBroadcastsQuery();
  const { data: conversations } = useGetConversationsQuery();
  const [createChatRoom] = useCreateChatRoomMutation();
  const [getOrCreateUnitChat] = useGetOrCreateUnitChatMutation();

  // Combine all chat rooms
  const chatRooms = [...(availableRooms || []), ...(unitRooms || [])].filter(
    (room, idx, arr) => arr.findIndex(r => r.id === room.id) === idx
  );

  const handleCreateRoom = async () => {
    if (!newRoomName.trim()) return Alert.alert('Error', 'Room name required');
    try {
      await createChatRoom({
        name: newRoomName,
        description: newRoomDesc,
        is_private: false,
        room_type: roomType,
        unit_id: unitId || undefined,
      }).unwrap();
      setShowCreateModal(false); setNewRoomName(''); setNewRoomDesc('');
      Alert.alert('Success', 'Room created');
    } catch (error) { Alert.alert('Error', 'Failed to create room'); }
  };

  const handleOpenUnitChat = async () => {
    if (!unitId) return Alert.alert('Error', 'No unit assigned');
    try {
      const room = await getOrCreateUnitChat({ unit_id: unitId }).unwrap();
      router.push({ pathname: '/(app)/chatRoom', params: { roomId: room.id.toString() } });
    } catch (error) {
      Alert.alert('Error', 'Failed to open unit chat');
    }
  };

  const handleOpenChatRoom = (room: ChatRoom) => {
    router.push({ pathname: '/(app)/chatRoom', params: { roomId: room.id.toString() } });
  };

  const broadcastCount = broadcasts?.length || 0;
  const unreadDMs = conversations?.conversations?.filter(c => c.unread_count > 0).length || 0;

  const getRoomTypeIcon = (type: ChatRoomType) => {
    switch (type) {
      case 'unit': return 'shield';
      case 'role_based': return 'people-circle';
      case 'department': return 'business';
      default: return 'people';
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Team Comms" subtitle="Chat & Broadcasts" icon="chatbubbles" showBackButton userAvatar={user?.avatar} notificationCount={broadcastCount + unreadDMs} />

      <View style={styles.actionButtons}>
          <TouchableOpacity style={styles.actionBtn} onPress={() => setShowCreateModal(true)}>
              <Ionicons name="add-circle" size={20} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>NEW CHAT ROOM</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#3B82F6' }]} onPress={() => router.push('/(app)/directMessages')}>
              <Ionicons name="chatbubble-ellipses" size={20} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>DIRECT MESSAGES</Text>
              {unreadDMs > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{unreadDMs}</Text></View>}
          </TouchableOpacity>
      </View>

      <View style={styles.actionButtons}>
          <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#10B981' }]} onPress={handleOpenUnitChat}>
              <Ionicons name="shield" size={20} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>UNIT CHAT</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionBtn, { backgroundColor: theme.colors.primary }]} onPress={() => router.push('/(app)/broadcast')}>
              <Ionicons name="megaphone" size={20} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>SEND BROADCAST</Text>
          </TouchableOpacity>
      </View>

      <DashboardSection title="Active Channels">
          {isLoadingRooms ? <ActivityIndicator color={theme.colors.primary} /> :
           chatRooms?.slice(0, 5).map(room => (
               <TouchableOpacity key={room.id} onPress={() => handleOpenChatRoom(room)}>
                 <ActionRow 
                    icon={getRoomTypeIcon(room.room_type || 'group')} 
                    iconColor="#3B82F6" 
                    title={room.name} 
                    subtitle={room.description || `${room.room_type || 'group'} chat • ${room.member_count || 0} members`}
                    showChevron
                 />
               </TouchableOpacity>
           ))}
           {!isLoadingRooms && chatRooms?.length === 0 && (
             <View style={styles.emptyState}>
               <Text style={styles.emptyText}>No chat rooms available</Text>
               <Text style={styles.emptySubtext}>Create a new room to start chatting</Text>
             </View>
           )}
      </DashboardSection>

      <DashboardSection title="Recent Force Alerts">
          {isLoadingBroadcasts ? <ActivityIndicator color={theme.colors.primary} /> :
           broadcasts?.slice(0, 5).map((bc: any) => (
               <ActionRow 
                  key={bc.id}
                  icon="notifications" 
                  iconColor={bc.type === 'emergency' ? "#EF4444" : "#F59E0B"} 
                  title={bc.title} 
                  subtitle={bc.message}
                  href="/(app)/notifications"
               />
           ))}
      </DashboardSection>

      <Modal visible={showCreateModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Chat Room</Text>
              <TouchableOpacity onPress={() => setShowCreateModal(false)}><Ionicons name="close" size={24} color={theme.colors.text} /></TouchableOpacity>
            </View>
            <TextInput style={styles.input} placeholder="Room Name" value={newRoomName} onChangeText={setNewRoomName} placeholderTextColor={theme.colors.textSecondary} />
            <TextInput style={[styles.input, styles.textArea]} placeholder="Description" value={newRoomDesc} onChangeText={setNewRoomDesc} multiline placeholderTextColor={theme.colors.textSecondary} />
            
            <Text style={styles.inputLabel}>Room Type</Text>
            <View style={styles.typeSelector}>
              {(['group', 'unit', 'department'] as ChatRoomType[]).map(type => (
                <TouchableOpacity 
                  key={type} 
                  style={[styles.typeBtn, roomType === type && styles.typeBtnActive]}
                  onPress={() => setRoomType(type)}
                >
                  <Text style={[styles.typeBtnText, roomType === type && styles.typeBtnTextActive]}>
                    {type.charAt(0).toUpperCase() + type.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={styles.submitBtn} onPress={handleCreateRoom}>
              <Text style={styles.submitBtnText}>CREATE CHANNEL</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  actionButtons: { flexDirection: 'row', paddingHorizontal: 20, gap: 12, marginBottom: 12 },
  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#111827', paddingVertical: 14, borderRadius: 12, position: 'relative' },
  actionBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 11, letterSpacing: 0.5 },
  badge: { position: 'absolute', top: -6, right: -6, backgroundColor: '#EF4444', borderRadius: 10, minWidth: 20, height: 20, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: 'bold' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 30 },
  modalContent: { backgroundColor: theme.colors.card, borderRadius: 24, padding: 24, borderWidth: 1, borderColor: theme.colors.border },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  input: { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', borderRadius: 12, padding: 16, marginBottom: 12, color: theme.colors.text, fontSize: 15 },
  textArea: { height: 100, textAlignVertical: 'top' },
  inputLabel: { fontSize: 14, fontWeight: '600', color: theme.colors.text, marginBottom: 8, marginTop: 4 },
  typeSelector: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  typeBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', alignItems: 'center' },
  typeBtnActive: { backgroundColor: theme.colors.primary },
  typeBtnText: { fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary },
  typeBtnTextActive: { color: '#FFFFFF' },
  submitBtn: { backgroundColor: theme.colors.primary, paddingVertical: 16, borderRadius: 12, alignItems: 'center', marginTop: 12 },
  submitBtnText: { color: '#FFFFFF', fontWeight: '800', letterSpacing: 1 },
  emptyState: { padding: 24, alignItems: 'center' },
  emptyText: { fontSize: 14, fontWeight: '600', color: theme.colors.text },
  emptySubtext: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
});

export default UnitHeadCommunicationScreen;
