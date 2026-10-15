import React, { useState, useMemo } from 'react';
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
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useCreateBroadcastMutation, NewBroadcastPayload } from '../../../state/features/apiSlice';
import { alertErrorReason, emergencyReach, reachedText } from '../../../utils/reportFlow';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { TourTarget } from '../../tutor/TourTarget';

const EmergencyPushScreen = () => {
  const [title, setTitle] = useState('EMERGENCY ALERT');
  const [message, setMessage] = useState('');
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [createBroadcast, { isLoading: isSending }] = useCreateBroadcastMutation();
  // Admin's alert goes to everyone; everybody else's goes to their own team and
  // command (the server decides), so the words must match who is pressing it.
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);
  const reach = emergencyReach(selectedRole);

  const handleSendEmergency = async () => {
    Alert.alert(
      'CONFIRM EMERGENCY PUSH',
      `This will send an emergency alert to ${reach} immediately. Are you sure?`,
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
      const sent = await createBroadcast(payload).unwrap();
      // In-app notification records were created for every recipient — this
      // system has no APNs/FCM device push, so "sent to devices" would
      // overclaim what actually happened.
      const detail = selectedRole === 'admin' ? 'Emergency alert created and notifications recorded for all units.' : reachedText(sent);
      Alert.alert('SUCCESS', detail, [
        { text: 'OK', onPress: () => router.back() },
      ]);
      setMessage('');
    } catch (error: any) {
      Alert.alert('Alert NOT sent', `Nobody has been told. ${alertErrorReason(error)}`);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            accessibilityRole="button"
          >
            <Ionicons name="chevron-back" size={24} color={theme.colors.white} />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Emergency Push</Text>
            <Text style={styles.headerSubtitle}>{selectedRole === 'admin' ? 'One-tap alert to all units' : 'One-tap alert to your team and command'}</Text>
          </View>
        </View>

        <View style={styles.content}>
          <TourTarget id="emergency.reach">
          <View style={styles.warningCard}>
            <Ionicons name="warning" size={32} color={theme.colors.error} />
            <Text style={styles.warningText}>
              This will send an emergency alert to {reach} instantly.
            </Text>
          </View>
          </TourTarget>

          <View style={styles.formSection}>
            <Text style={styles.label}>Emergency Title</Text>
            <TextInput
              style={styles.titleInput}
              value={title}
              onChangeText={setTitle}
              placeholder="Enter emergency title"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          <View style={styles.formSection}>
            <Text style={styles.label}>Additional Message (Optional)</Text>
            <TextInput
              style={styles.messageInput}
              value={message}
              onChangeText={setMessage}
              placeholder="Add details about the emergency..."
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              numberOfLines={4}
            />
          </View>

          <TourTarget id="emergency.send_button">
          <TouchableOpacity
            style={[styles.emergencyButton, isSending && styles.emergencyButtonDisabled]}
            onPress={handleSendEmergency}
            disabled={isSending}
            accessibilityLabel={isSending ? 'Sending emergency alert' : 'Send emergency alert'}
            accessibilityRole="button"
          >
            {isSending ? (
              <ActivityIndicator color={theme.colors.white} size="large" />
            ) : (
              <>
                <Ionicons name="warning" size={28} color={theme.colors.white} />
                <Text style={styles.emergencyButtonText}>SEND EMERGENCY ALERT</Text>
              </>
            )}
          </TouchableOpacity>
          </TourTarget>
        </View>
      </View>
    </SafeAreaView>
  );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    // '#DC2626' is this screen's deliberate "emergency red" branding — used
    // consistently for the header and the send button below regardless of
    // app theme, matching the same danger-red pattern established elsewhere
    // in the app (e.g. BlacklistScreen's threat badges) — left as a literal.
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
    color: theme.colors.white,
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
    // '#FEF2F2'/'#FECACA'/'#991B1B' (below) are a fixed pastel danger-badge
    // pairing, the same established pattern as BlacklistScreen's threat
    // badges — deliberately not tied to app theme, left as literals.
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
    color: theme.colors.text,
    marginBottom: 8,
  },
  titleInput: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: theme.colors.text,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  messageInput: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: theme.colors.text,
    borderWidth: 1,
    borderColor: theme.colors.border,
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
    backgroundColor: theme.colors.inactive,
    shadowOpacity: 0.2,
  },
  emergencyButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.white,
    marginLeft: 12,
  },
});

export default EmergencyPushScreen;
