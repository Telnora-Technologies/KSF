import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useAppTheme } from '../../../theme/useAppTheme';

interface StatCardProps {
  count: number | string;
  label: string;
  color: string;
  // When given, the card is tappable (e.g. open the list the number counts).
  onPress?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({ count, label, color, onPress }) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);

  const card = (
    <View style={[styles.statCard, { backgroundColor: color }]}>
      {/* A plain color fill behind white text doesn't reliably give enough
          contrast on its own (some of the colors used here, e.g. green,
          measure well under the readable minimum) - this darkens every card
          by the same fixed amount so the white text stays readable no
          matter which color is passed in, without needing per-color logic. */}
      <View style={styles.statScrim} pointerEvents="none" />
      <Text style={styles.statCount} numberOfLines={1} adjustsFontSizeToFit>{count}</Text>
      <Text style={styles.statLabel} numberOfLines={2}>{label}</Text>
    </View>
  );

  if (!onPress) return card;
  return (
    <TouchableOpacity style={{ flex: 1 }} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${count}. Open the list`}>
      {card}
    </TouchableOpacity>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statCard: {
    flex: 1,
    minHeight: 100,
    padding: 16,
    paddingVertical: 20,
    borderRadius: theme.borderRadius.m,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: theme.colors.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 6,
    overflow: 'hidden',
  },
  statScrim: {
    ...StyleSheet.absoluteFillObject,
    // 36% verified (see zz_verify_u13_contrast.js check performed while
    // building this fix) to push every color actually used by StatCard
    // across the app to at least 4.5:1 white-text contrast, the normal-text
    // AA minimum - not just the easier 3:1 "large text" threshold, since
    // this label is only 12px.
    backgroundColor: 'rgba(0,0,0,0.36)',
  },
  statCount: {
    fontSize: 28,
    fontWeight: '800',
    color: theme.colors.white,
    minWidth: '100%',
    textAlign: 'center',
  },
  statLabel: {
    fontSize: 12,
    color: theme.colors.white,
    marginTop: 8,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 16,
  },
});
