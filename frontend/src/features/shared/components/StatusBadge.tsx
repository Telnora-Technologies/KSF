import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useAppTheme } from '../../../theme/useAppTheme';

interface StatusBadgeProps {
  label: string;
  type?: 'success' | 'warning' | 'error' | 'info' | 'neutral';
  color?: string;
  backgroundColor?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  type = 'neutral',
  color,
  backgroundColor,
}) => {
  const theme = useAppTheme();
  
  const getColors = () => {
    if (color && backgroundColor) return { text: color, bg: backgroundColor };
    
    switch (type) {
      case 'success':
        return { text: '#166534', bg: '#DCFCE7' };
      case 'warning':
        return { text: '#9A7D0A', bg: '#FEF3C7' };
      case 'error':
        return { text: '#991B1B', bg: '#FEE2E2' };
      case 'info':
        return { text: '#1E40AF', bg: '#DBEAFE' };
      default:
        return { text: theme.colors.textSecondary, bg: theme.isDark ? '#2A2D34' : '#F3F4F6' };
    }
  };

  const { text: textColor, bg: bgColor } = getColors();

  return (
    <View style={[styles.badge, { backgroundColor: bgColor }]}>
      <Text style={[styles.badgeText, { color: textColor }]}>{label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: 'bold',
    textTransform: 'uppercase',
  },
});
