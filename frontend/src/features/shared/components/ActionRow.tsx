import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import { TourTarget } from '../../tutor/TourTarget';

const ROW_INSET = { bottom: 12 };

interface ActionRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  title: string;
  subtitle?: string;
  href?: string;
  showChevron?: boolean;
  // marks this row for the interactive tutor (see features/tutor/targets.ts)
  tourId?: string;
}

export const ActionRow: React.FC<ActionRowProps> = ({
  icon,
  iconColor,
  title,
  subtitle,
  href,
  showChevron = true,
  tourId,
}) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);

  const content = (
    <TouchableOpacity
      style={styles.row}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      accessibilityRole="button"
    >
      <View style={[styles.iconContainer, { backgroundColor: iconColor }]}>
        <Ionicons name={icon} size={22} color={theme.colors.white} />
      </View>
      <View style={styles.textContainer}>
        <Text style={styles.title}>{title}</Text>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      </View>
      {showChevron && <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />}
    </TouchableOpacity>
  );

  const node = href ? (
    <Link href={href as any} asChild>
      {content}
    </Link>
  ) : content;

  // the row has a 12 px margin under it inside the wrapper; the highlight leaves it out
  return tourId ? <TourTarget id={tourId} inset={ROW_INSET}>{node}</TourTarget> : node;
};

const createStyles = (theme: any) => StyleSheet.create({
  row: {
    backgroundColor: theme.colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: theme.borderRadius.m,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: theme.isDark ? 0.3 : 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  textContainer: {
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
});
