import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../../../theme/useAppTheme';
import { EffectiveSeen, TickState, formatSeenWhen } from '../../../utils/chatSeen';

// Small white chip so the ticks read clearly on the coloured own-message bubble.
// Meaning never relies on colour alone: one tick = sent, two ticks = seen
// (grey = by some, blue = by everyone), plus the spoken label and the sheet's words.
const TICK_GREY = '#6B7280';
const TICK_BLUE = '#1565C0';

export const TickBadge: React.FC<{ state: TickState; label: string }> = ({ state, label }) => (
  <View
    accessible
    accessibilityRole="image"
    accessibilityLabel={label}
    style={tickStyles.chip}
  >
    <Ionicons
      name={state === 'sent' ? 'checkmark' : 'checkmark-done'}
      size={14}
      color={state === 'all' ? TICK_BLUE : TICK_GREY}
    />
  </View>
);

const tickStyles = StyleSheet.create({
  chip: {
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 4,
    paddingVertical: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

// "Who has seen this message" - opened from "Seen by 3 of 5" in a group chat.
export const SeenSheet: React.FC<{ seen: EffectiveSeen | null; onClose: () => void }> = ({ seen, onClose }) => {
  const theme = useAppTheme();
  if (!seen) return null;
  const hiddenSeen = Math.max(0, seen.count - seen.seenBy.length);
  const hiddenNot = Math.max(0, seen.total - seen.count - seen.notSeenBy.length);

  const heading = { color: theme.colors.textSecondary, fontSize: 12, fontWeight: '700' as const, marginBottom: 4, marginTop: 12 };
  const row = { flexDirection: 'row' as const, justifyContent: 'space-between' as const, paddingVertical: 8, gap: 12 };
  const name = { color: theme.colors.text, fontSize: 15, fontWeight: '600' as const, flexShrink: 1 };
  const when = { color: theme.colors.textSecondary, fontSize: 14 };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={sheetStyles.overlay} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button">
        <Pressable
          style={[sheetStyles.card, { backgroundColor: theme.colors.background }]}
          onPress={() => undefined}
          accessible={false}
        >
          <View style={sheetStyles.header}>
            <Text style={{ color: theme.colors.text, fontSize: 18, fontWeight: '700' }}>
              Seen by {seen.count} of {seen.total}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityLabel="Close"
              accessibilityRole="button"
              style={sheetStyles.closeButton}
            >
              <Ionicons name="close" size={24} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView>
            {seen.seenBy.length > 0 && (
              <View>
                <Text style={heading}>SEEN</Text>
                {seen.seenBy.map((p) => (
                  <View key={p.user_id} style={row}>
                    <Text style={name} numberOfLines={1}>{p.name}</Text>
                    <Text style={when}>Seen {formatSeenWhen(p.seen_at)}</Text>
                  </View>
                ))}
                {hiddenSeen > 0 && <Text style={when}>and {hiddenSeen} more</Text>}
              </View>
            )}
            {(seen.notSeenBy.length > 0 || hiddenNot > 0) && (
              <View>
                <Text style={heading}>NOT YET</Text>
                {seen.notSeenBy.map((p) => (
                  <View key={p.user_id} style={row}>
                    <Text style={name} numberOfLines={1}>{p.name}</Text>
                  </View>
                ))}
                {hiddenNot > 0 && <Text style={when}>and {hiddenNot} more</Text>}
              </View>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const sheetStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  card: {
    maxHeight: '70%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 28,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
});
