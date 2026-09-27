import React, { useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { useFocusEffect } from 'expo-router';
import { RootState } from '../../../state/store';
import { TrainingMaterial } from '../../../types';
import { useGetUnitTrainingsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import { openTrainingItem } from '../../../utils/trainingFile';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatusBadge } from '../../shared/components/StatusBadge';

/**
 * Read-only training materials view for any non-Admin role granted the
 * `trainingCenter` screen - currently unreachable by any real role (Unit
 * Head, the only one that had it, was retired in C2c), kept ready for
 * whenever a role does get it. Unlike the Admin `TrainingCenterScreen`, this
 * never calls an Admin-only endpoint — it only uses
 * `useGetUnitTrainingsQuery` (`GET training`), which any authenticated user
 * can reach.
 */
const UnitTrainingViewScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const { data: broadcasts } = useGetBroadcastsQuery();
  const { data: trainings = [], isLoading, refetch } = useGetUnitTrainingsQuery();

  useFocusEffect(useCallback(() => { refetch(); }, [refetch]));

  const renderItem = ({ item }: { item: TrainingMaterial }) => (
    <View style={[styles.materialCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
      <View style={styles.materialMain}>
        <Ionicons name={item.type === 'text' ? 'reader' : 'document-text'} size={24} color={theme.colors.textSecondary} />
        <View style={styles.materialInfo}>
          <Text style={[styles.materialTitle, { color: theme.colors.text }]}>{item.title}</Text>
          <Text style={[styles.materialMeta, { color: theme.colors.textSecondary }]}>By {item.creator.firstname} • {new Date(item.created_at).toLocaleDateString()}</Text>
        </View>
      </View>
      <StatusBadge label={item.type} type="info" />
      <TouchableOpacity
        style={styles.downloadBtn}
        onPress={() => openTrainingItem(item)}
        accessibilityLabel={item.type === 'text' ? `View ${item.title}` : `Download ${item.title}`}
        accessibilityRole="button"
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Ionicons name={item.type === 'text' ? 'eye' : 'download'} size={20} color={theme.colors.primary} />
      </TouchableOpacity>
    </View>
  );

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Training Center" subtitle="Force Intelligence" icon="school" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />
      <FlatList
        data={trainings}
        renderItem={renderItem}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={styles.list}
        refreshing={isLoading}
        onRefresh={refetch}
        ListEmptyComponent={() => <Text style={[styles.empty, { color: theme.colors.textSecondary }]}>No training materials found.</Text>}
      />
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  list: { padding: 20 },
  materialCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, marginBottom: 12, borderWidth: 1 },
  materialMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  materialInfo: { flex: 1 },
  materialTitle: { fontSize: 15, fontWeight: '700' },
  materialMeta: { fontSize: 12, marginTop: 2 },
  downloadBtn: { padding: 8, marginLeft: 8 },
  empty: { textAlign: 'center', marginTop: 40, fontWeight: '600' },
});

export default UnitTrainingViewScreen;
