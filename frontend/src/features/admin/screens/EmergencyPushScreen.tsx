import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCreateBroadcastMutation, NewBroadcastPayload } from '../../../state/features/apiSlice';

const EmergencyPushScreen = () => {
  const [title, setTitle] = useState('EMERGENCY ALERT');
  const [message, setMessage] = useState('');

  const [createBroadcast, { isLoading: isSending }] = useCreateBroadcastMutation();

  const handleSendEmergency = async () => {
    Alert.alert(
      'CONFIRM EMERGENCY PUSH',
      'This will send an emergency alert to ALL units immediately. Are you sure?',
      [
        { text: 'CANCEL', style: 'cancel' },
        {
          text: 'SEND EMERGENCY',
          style: 'destructive',
          onPress: async () => sendEmergency(),
        },
      ]
    );
  };

  const sendEmergency = async () => {
    if (!title.trim()) {
      Alert.alert('Error', 'Title is required');
      return;
    }

    const payload: NewBroadcastPayload = {
      title: title.trim(),
      message: message.trim() || 'URGENT: Immediate attention required. Check your command center for details.',
      type: 'emergency',
    };

    try {
      await createBroadcast(payload).unwrap();
      Alert.alert('SUCCESS', 'Emergency alert has been sent to all units.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
      setMessage('');
    } catch (error: any) {
      Alert.alert('Failed', error?.data?.message || 'Could not send emergency alert.');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Emergency Push</Text>
            <Text style={styles.headerSubtitle}>One-tap alert to all units</Text>
          </View>
        </View>

        <View style={styles.content}>
          <View style={styles.warningCard}>
            <Ionicons name="warning" size={32} color="#EF4444" />
            <Text style={styles.warningText}>
              This will broadcast an emergency alert to ALL active units instantly.
            </Text>
          </View>

          <View style={styles.formSection}>
            <Text style={styles.label}>Emergency Title</Text>
            <TextInput
              style={styles.titleInput}
              value={title}
              onChangeText={setTitle}
              placeholder="Enter emergency title"
              placeholderTextColor="#9CA3AF"
            />
          </View>

          <View style={styles.formSection}>
            <Text style={styles.label}>Additional Message (Optional)</Text>
            <TextInput
              style={styles.messageInput}
              value={message}
              onChangeText={setMessage}
              placeholder="Add details about the emergency..."
              placeholderTextColor="#9CA3AF"
              multiline
              numberOfLines={4}
            />
          </View>

          <TouchableOpacity
            style={[styles.emergencyButton, isSending && styles.emergencyButtonDisabled]}
            onPress={handleSendEmergency}
            disabled={isSending}
          >
            {isSending ? (
              <ActivityIndicator color="#FFFFFF" size="large" />
            ) : (
              <>
                <Ionicons name="warning" size={28} color="#FFFFFF" />
                <Text style={styles.emergencyButtonText}>SEND EMERGENCY ALERT</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#1C1F24',
  },
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  header: {
    backgroundColor: '#DC2626',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 20,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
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
    color: 'rgba(255,255,255,0.8)',
    marginTop: 2,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  warningCard: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  warningText: {
    flex: 1,
    marginLeft: 12,
    fontSize: 14,
    color: '#991B1B',
  },
  formSection: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },
  titleInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: '#1F2937',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  messageInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: '#1F2937',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    minHeight: 100,
    textAlignVertical: 'top',
  },
  emergencyButton: {
    backgroundColor: '#DC2626',
    paddingVertical: 20,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 'auto',
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  emergencyButtonDisabled: {
    backgroundColor: '#9CA3AF',
    shadowOpacity: 0.2,
  },
  emergencyButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginLeft: 12,
  },
});

export default EmergencyPushScreen;
