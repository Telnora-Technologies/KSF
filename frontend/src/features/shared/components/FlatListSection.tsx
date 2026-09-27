import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, FlatListProps } from 'react-native';
import { useAppTheme } from '../../../theme/useAppTheme';

interface FlatListSectionProps<T> extends Omit<FlatListProps<T>, 'ListHeaderComponent'> {
  title: string;
  actionText?: string;
  onActionPress?: () => void;
  containerStyle?: any;
  ListHeaderComponent?: React.ReactNode;
}

export function FlatListSection<T>({
  title,
  actionText,
  onActionPress,
  containerStyle,
  ListHeaderComponent,
  ...flatListProps
}: FlatListSectionProps<T>) {
  const theme = useAppTheme();
  const styles = createStyles(theme);

  return (
    <FlatList
      {...flatListProps}
      ListHeaderComponent={
        <View>
          {ListHeaderComponent}
          <View style={[styles.section, containerStyle]}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{title}</Text>
              {actionText && (
                <TouchableOpacity
                  onPress={onActionPress}
                  accessibilityLabel={actionText}
                  accessibilityRole="button"
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Text style={styles.actionText}>{actionText}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      }
      contentContainerStyle={[
        styles.listContent,
        flatListProps.contentContainerStyle,
      ]}
    />
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  section: {
    marginHorizontal: 20,
    marginBottom: 12,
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
  listContent: {
    paddingBottom: 40,
  },
});
