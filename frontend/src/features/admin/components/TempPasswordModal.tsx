import React from 'react';
import { Modal, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../../../theme/useAppTheme';
import { TempPasswordInfo, tempPasswordMessage } from '../../../utils/tempPasswordShare';

// Shows a temporary password in a real window, where it can be copied (press and hold the
// password) or sent from the app of the Admin's choice with Share. It is shown only once:
// the caller keeps the password in memory only while this is open and drops it on close.
export default function TempPasswordModal({
  visible,
  personName,
  info,
  onClose,
}: {
  visible: boolean;
  personName: string;
  info: TempPasswordInfo | null;
  onClose: () => void;
}) {
  const theme = useAppTheme();

  const share = async () => {
    if (!info) return;
    try {
      await Share.share({ message: tempPasswordMessage(info) });
    } catch {
      // The person closed the share sheet or no app took it: nothing to do.
    }
  };

  return (
    <Modal visible={visible && !!info} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: theme.colors.card }]}>
          <Ionicons name="key-outline" size={32} color={theme.colors.primary} />
          <Text style={[styles.title, { color: theme.colors.text }]}>Temporary password</Text>
          <Text style={[styles.person, { color: theme.colors.textSecondary }]}>for {personName}</Text>

          <View style={[styles.passwordBox, { borderColor: theme.colors.border, backgroundColor: theme.colors.background }]}>
            <Text selectable style={[styles.password, { color: theme.colors.text }]}>
              {info?.password}
            </Text>
          </View>
          <Text style={[styles.hint, { color: theme.colors.textSecondary }]}>Press and hold the password to copy it.</Text>

          <TouchableOpacity
            style={[styles.shareButton, { backgroundColor: theme.colors.primary }]}
            onPress={share}
            accessibilityLabel={`Share temporary password for ${personName}`}
            accessibilityRole="button"
          >
            <Ionicons name="share-outline" size={20} color={theme.colors.white} />
            <Text style={[styles.shareText, { color: theme.colors.white }]}>Share</Text>
          </TouchableOpacity>

          <Text style={[styles.once, { color: theme.colors.textSecondary }]}>
            It is shown only once. Give it to {personName} privately; they choose their own password when they sign in.
          </Text>

          <TouchableOpacity
            style={styles.done}
            onPress={onClose}
            accessibilityLabel="Done, close temporary password"
            accessibilityRole="button"
          >
            <Text style={[styles.doneText, { color: theme.colors.primary }]}>Done</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 420, borderRadius: 20, padding: 24, alignItems: 'center', gap: 8 },
  title: { fontSize: 20, fontWeight: '800', marginTop: 4 },
  person: { fontSize: 14, marginBottom: 8 },
  passwordBox: { width: '100%', borderWidth: 1, borderRadius: 14, paddingVertical: 18, paddingHorizontal: 12, alignItems: 'center' },
  password: { fontSize: 26, fontWeight: '800', letterSpacing: 1, fontFamily: 'monospace', textAlign: 'center' },
  hint: { fontSize: 13, marginTop: 4 },
  shareButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, paddingHorizontal: 32, borderRadius: 14, marginTop: 12, minWidth: 180 },
  shareText: { fontSize: 16, fontWeight: '800' },
  once: { fontSize: 12, textAlign: 'center', marginTop: 12, lineHeight: 18 },
  done: { paddingVertical: 12, paddingHorizontal: 32, marginTop: 4 },
  doneText: { fontSize: 16, fontWeight: '800' },
});
