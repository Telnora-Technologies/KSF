import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useAppTheme } from '../../../theme/useAppTheme';

interface StatCardProps {
  count: number | string;
  label: string;
  color: string;
}

export const StatCard: React.FC<StatCardProps> = ({ count, label, color }) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);

  return (
    <View style={[styles.statCard, { backgroundColor: color }]}>
      <Text style={styles.statCount} numberOfLines={1} adjustsFontSizeToFit>{count}</Text>
      <Text style={styles.statLabel} numberOfLines={2}>{label}</Text>
    </View>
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
    opacity: 0.95,
    marginTop: 8,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 16,
  },
});
