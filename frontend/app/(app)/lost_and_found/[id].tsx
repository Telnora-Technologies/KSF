import React, { useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ScrollView, TouchableOpacity, Image, ActivityIndicator, TextInput, Modal, Alert } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useGetLostFoundItemByIdQuery, useClaimLostFoundItemMutation } from '../../../src/state/features/apiSlice';

export default function LostFoundDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const itemId = Number(id);
  const { data: item, isLoading, error } = useGetLostFoundItemByIdQuery(itemId, { skip: !itemId });
  const [claimItem, { isLoading: isClaiming }] = useClaimLostFoundItemMutation();
  const [claimModalVisible, setClaimModalVisible] = useState(false);
  const [claimerName, setClaimerName] = useState('');
  const [claimerPhone, setClaimerPhone] = useState('');

  const handleClaim = async () => {
    if (!claimerName.trim() || !claimerPhone.trim()) {
      Alert.alert('Error', 'Claimant name and phone are both required.');
      return;
    }
    try {
      await claimItem({ id: itemId, name: claimerName.trim(), phone: claimerPhone.trim() }).unwrap();
      Alert.alert('Success', 'Item marked as returned.');
      setClaimModalVisible(false);
      setClaimerName('');
      setClaimerPhone('');
    } catch (err: any) {
      Alert.alert('Error', err?.data?.message || 'Failed to mark item as returned.');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Item Details</Text>
        <View style={{ width: 32 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator color="#3B82F6" size="large" /></View>
      ) : error || !item ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={48} color="#9CA3AF" />
          <Text style={styles.errorText}>Could not load this item.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.container}>
          {item.photo ? (
            <Image source={{ uri: item.photo }} style={styles.photo} />
          ) : (
            <View style={styles.photoPlaceholder}>
              <Ionicons name="image-outline" size={40} color="#6B7280" />
            </View>
          )}

          <View style={styles.section}>
            <Text style={styles.typeChip}>{item.type}</Text>
            <Text style={styles.description}>{item.description}</Text>
          </View>

          <View style={styles.section}>
            <View style={styles.detailRow}>
              <Ionicons name="location" size={18} color="#9CA3AF" />
              <Text style={styles.detailText}>Found: {item.address?.name || 'Unknown location'}</Text>
            </View>
            <View style={styles.detailRow}>
              <Ionicons name="person" size={18} color="#9CA3AF" />
              <Text style={styles.detailText}>Tagged by: {item.creator ? `${item.creator.firstname} ${item.creator.lastname}` : `User #${item.creator_id}`}</Text>
            </View>
            <View style={styles.detailRow}>
              <Ionicons name="time" size={18} color="#9CA3AF" />
              <Text style={styles.detailText}>{item.created_at ? new Date(item.created_at).toLocaleString() : ''}</Text>
            </View>
            <View style={styles.detailRow}>
              <Ionicons name="pricetag" size={18} color="#9CA3AF" />
              <Text style={styles.detailText}>Item ID: {item.id}</Text>
            </View>
          </View>

          {item.claimer_name ? (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Claimed by</Text>
              <Text style={styles.detailText}>{item.claimer_name} — {item.claimer_phone}</Text>
            </View>
          ) : (
            <TouchableOpacity style={styles.claimButton} onPress={() => setClaimModalVisible(true)}>
              <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
              <Text style={styles.claimButtonText}>Mark Returned</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}

      <Modal visible={claimModalVisible} transparent animationType="fade" onRequestClose={() => setClaimModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Mark Item as Returned</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Claimant name"
              placeholderTextColor="#6B7280"
              value={claimerName}
              onChangeText={setClaimerName}
            />
            <TextInput
              style={styles.modalInput}
              placeholder="Claimant phone"
              placeholderTextColor="#6B7280"
              value={claimerPhone}
              onChangeText={setClaimerPhone}
              keyboardType="phone-pad"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelButton} onPress={() => setClaimModalVisible(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirmButton} onPress={handleClaim} disabled={isClaiming}>
                <Text style={styles.modalConfirmText}>{isClaiming ? 'Saving…' : 'Confirm'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#1C1F24' },
  header: {
    backgroundColor: '#1C1F24',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: { padding: 4 },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#FFFFFF' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  errorText: { color: '#9CA3AF', fontSize: 15 },
  container: { padding: 16, paddingBottom: 40 },
  photo: { width: '100%', height: 220, borderRadius: 12, backgroundColor: '#2D3139' },
  photoPlaceholder: {
    width: '100%', height: 220, borderRadius: 12, backgroundColor: '#2D3139',
    alignItems: 'center', justifyContent: 'center',
  },
  section: { marginTop: 20 },
  sectionLabel: { color: '#9CA3AF', fontSize: 13, fontWeight: '600', marginBottom: 6, textTransform: 'uppercase' },
  typeChip: {
    alignSelf: 'flex-start', color: '#3B82F6', backgroundColor: 'rgba(59,130,246,0.15)',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, fontSize: 12, fontWeight: '700',
    textTransform: 'capitalize', marginBottom: 10,
  },
  description: { color: '#FFFFFF', fontSize: 16, lineHeight: 22 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  detailText: { color: '#D1D5DB', fontSize: 14, flex: 1 },
  claimButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#10B981', padding: 16, borderRadius: 12, marginTop: 24,
  },
  claimButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', backgroundColor: '#1C1F24', borderRadius: 16, padding: 20 },
  modalTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700', marginBottom: 16 },
  modalInput: {
    backgroundColor: '#2D3139', borderRadius: 10, padding: 12, color: '#FFFFFF',
    fontSize: 15, marginBottom: 12, borderWidth: 1, borderColor: '#3D4149',
  },
  modalActions: { flexDirection: 'row', gap: 12, marginTop: 8 },
  modalCancelButton: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#3D4149' },
  modalCancelText: { color: '#FFFFFF', fontWeight: '600' },
  modalConfirmButton: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 10, backgroundColor: '#10B981' },
  modalConfirmText: { color: '#FFFFFF', fontWeight: '700' },
});
