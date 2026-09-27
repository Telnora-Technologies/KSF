import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useAppTheme } from '../../../theme/useAppTheme';

interface DashboardSectionProps {
  title: string;
  children: React.ReactNode;
  actionText?: string;
  onActionPress?: () => void;
  containerStyle?: any;
}

export const DashboardSection: React.FC<DashboardSectionProps> = ({
  title,
  children,
  actionText,
  onActionPress,
  containerStyle,
}) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);

  return (
    <View style={[styles.section, containerStyle]}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {actionText && (
          <TouchableOpacity
            onPress={onActionPress}
            accessibilityLabel={actionText}
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.actionText}>{actionText}</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.content}>
        {children}
      </View>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  section: {
    marginHorizontal: 20,
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  actionText: {
    fontSize: 14,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  content: {
    // Optional spacing or styling for section content
  },
});
