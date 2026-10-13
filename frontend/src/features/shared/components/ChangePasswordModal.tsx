import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StyleSheet,
} from 'react-native';
import { useAppTheme } from '../../../theme/useAppTheme';
import { useChangePasswordMutation } from '../../../state/features/apiSlice';
import { passwordProblem } from '../../../utils/passwordRules';
import { PasswordInput } from './PasswordInput';
import { TourTarget } from '../../tutor/TourTarget';
import { TutorModalHost } from '../../tutor/TutorModalHost';
import { markScreenPresent } from '../../tutor/targetRegistry';

interface ChangePasswordModalProps {
  visible: boolean;
  onClose: () => void;
  // After an Admin reset the person cannot skip this: no Cancel, no back-out.
  required?: boolean;
  onChanged?: () => void;
}

// The "change my own password" form. Shared by Settings, the role selector (so
// a person with no active role can still use it) and the forced change after
// an Admin reset.
export default function ChangePasswordModal({ visible, onClose, required = false, onChanged }: ChangePasswordModalProps) {
  const theme = useAppTheme();
  const [changePassword, { isLoading }] = useChangePasswordMutation();
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const close = () => {
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    onClose();
  };

  const submit = async () => {
    if (!oldPassword || !newPassword) {
      Alert.alert('Error', 'Please fill in both password fields.');
      return;
    }
    const problem = passwordProblem(newPassword);
    if (problem) {
      Alert.alert('Error', problem);
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Error', 'New password and confirmation do not match.');
      return;
    }
    try {
      await changePassword({ old_password: oldPassword, new_password: newPassword }).unwrap();
      Alert.alert('Success', 'Password changed successfully.');
      close();
      onChanged?.();
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to change password.');
    }
  };

  // The interactive tutor treats this form as the "change_password" screen while it is open.
  useEffect(() => {
    if (!visible || required) return;
    return markScreenPresent('change_password');
  }, [visible, required]);

  // The tutor is only drawn inside the form when it is the voluntary one (never the forced first-login form).
  const Host = required ? React.Fragment : TutorModalHost;

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={required ? () => {} : close}>
      <Host>
      <View style={styles.overlay}>
        <View style={[styles.content, { backgroundColor: theme.colors.card }]}>
          <Text style={[styles.title, { color: theme.colors.text }]}>Change Password</Text>
          {required && (
            <Text style={[styles.notice, { color: theme.colors.textSecondary }]}>
              An administrator reset your password. Enter the temporary password you were given as your current password, then choose your own.
            </Text>
          )}

          <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Current Password</Text>
          <PasswordInput
            containerStyle={[styles.input, { borderColor: theme.colors.border }]}
            style={{ color: theme.colors.text, fontSize: 15 }}
            value={oldPassword}
            onChangeText={setOldPassword}
            placeholder="Current password"
            placeholderTextColor={theme.colors.textSecondary}
          />

          <Text style={[styles.label, { color: theme.colors.textSecondary }]}>New Password</Text>
          <PasswordInput
            containerStyle={[styles.input, { borderColor: theme.colors.border }]}
            style={{ color: theme.colors.text, fontSize: 15 }}
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="New password (8 or more characters)"
            placeholderTextColor={theme.colors.textSecondary}
          />

          <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Confirm New Password</Text>
          <PasswordInput
            containerStyle={[styles.input, { borderColor: theme.colors.border }]}
            style={{ color: theme.colors.text, fontSize: 15 }}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Confirm new password"
            placeholderTextColor={theme.colors.textSecondary}
          />

          <View style={styles.buttonRow}>
            {!required && (
              <TouchableOpacity
                style={[styles.cancelBtn, { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : theme.colors.border }]}
                onPress={close}
                accessibilityLabel="Cancel password change"
                accessibilityRole="button"
              >
                <Text style={{ color: theme.colors.textSecondary, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
            )}
            <TourTarget id="password.save_button" style={{ flex: 1 }}>
            <TouchableOpacity
              style={[styles.saveBtn, { flex: 0, alignSelf: 'stretch', backgroundColor: theme.colors.primary }, isLoading && { opacity: 0.6 }]}
              onPress={submit}
              disabled={isLoading}
              accessibilityLabel={isLoading ? 'Saving new password' : 'Save new password'}
              accessibilityRole="button"
            >
              {isLoading ? <ActivityIndicator color={theme.colors.white} /> : <Text style={{ color: theme.colors.white, fontWeight: '700' }}>Save</Text>}
            </TouchableOpacity>
            </TourTarget>
          </View>
        </View>
      </View>
      </Host>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  content: { borderRadius: 20, padding: 24 },
  title: { fontSize: 18, fontWeight: '800', marginBottom: 16, textAlign: 'center' },
  notice: { fontSize: 13, textAlign: 'center', marginBottom: 4 },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 12, textTransform: 'uppercase' },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 15 },
  buttonRow: { flexDirection: 'row', gap: 12, marginTop: 24 },
  cancelBtn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  saveBtn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
});
