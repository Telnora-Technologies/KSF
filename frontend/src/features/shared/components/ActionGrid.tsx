import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import { TourTarget } from '../../tutor/TourTarget';

const { width } = Dimensions.get('window');
const COLUMN_WIDTH = (width - 50) / 2; // 20 padding each side + 10 gap

interface ActionItem {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  title: string;
  href: string;
  subtitle?: string;
  onPress?: () => void;
  // marks this tile for the interactive tutor (see features/tutor/targets.ts)
  tourId?: string;
}

interface ActionGridProps {
  items: ActionItem[];
}

export const ActionGrid: React.FC<ActionGridProps> = ({ items }) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);

  return (
    <View style={styles.grid}>
      {items.map((item, index) => {
        const content = (
          <TouchableOpacity
            style={styles.gridItem}
            onPress={item.onPress}
            accessibilityLabel={item.subtitle ? `${item.title}, ${item.subtitle}` : item.title}
            accessibilityRole="button"
          >
            <View style={[styles.iconContainer, { backgroundColor: item.iconColor }]}>
              <Ionicons name={item.icon} size={24} color={theme.colors.white} />
            </View>
            <View style={styles.textContainer}>
              <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
              {item.subtitle && (
                <Text style={styles.subtitle} numberOfLines={1}>{item.subtitle}</Text>
              )}
            </View>
          </TouchableOpacity>
        );

        // If onPress is provided and href is '#', don't wrap in Link
        if (item.onPress && item.href === '#') {
          return <View key={index}>{content}</View>;
        }

        const link = (
          <Link href={item.href as any} asChild>
            {content}
          </Link>
        );
        return item.tourId ? <TourTarget key={index} id={item.tourId}>{link}</TourTarget> : <React.Fragment key={index}>{link}</React.Fragment>;
      })}
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  gridItem: {
    width: COLUMN_WIDTH,
    backgroundColor: theme.colors.card,
    borderRadius: theme.borderRadius.m,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'flex-start',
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
    marginBottom: 12,
  },
  textContainer: {
    width: '100%',
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.text,
  },
  subtitle: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
});
