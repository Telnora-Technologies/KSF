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
    
    // success/warning/error/info below are a deliberate fixed-contrast
    // pairing (dark text on a light chip) that stays identical in light and
    // dark mode for legibility - an established pattern, not a theme gap.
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
        // '#F3F4F6' (light mode) isn't a theme token - it's a softer neutral
        // than theme.colors.card (white in light mode) so the "neutral" badge
        // still reads as a subtle chip rather than blending into cards; left
        // as a literal. The dark-mode side is exactly theme.colors.card.
        return { text: theme.colors.textSecondary, bg: theme.isDark ? theme.colors.card : '#F3F4F6' };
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
