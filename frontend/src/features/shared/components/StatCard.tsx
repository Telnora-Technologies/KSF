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
      <Text style={styles.statCount}>{count}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statCard: {
    flex: 1,
    padding: 16,
    borderRadius: theme.borderRadius.m,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 6,
  },
  statCount: {
    fontSize: 22,
    fontWeight: 'bold',
    color: theme.colors.white,
  },
  statLabel: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.9)',
    marginTop: 4,
    fontWeight: '600',
    textAlign: 'center',
  },
});
