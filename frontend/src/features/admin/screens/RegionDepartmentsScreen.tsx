import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import { useGetDepartmentsQuery, useGetRegionsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatusBadge } from '../../shared/components/StatusBadge';

const RegionDepartmentsScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const params = useLocalSearchParams<{ regionId?: string | string[]; regionName?: string | string[] }>();
  const parseNumberParam = (value?: string | string[]) => {
    if (!value) return null;
    const rawValue = Array.isArray(value) ? value[0] : value;
    const parsed = parseInt(rawValue, 10);
    return Number.isNaN(parsed) ? null : parsed;
  };
  const regionId = parseNumberParam(params.regionId);
  const regionNameParam = Array.isArray(params.regionName) ? params.regionName[0] : params.regionName;

  const { data: departmentsData = [], isLoading } = useGetDepartmentsQuery();
  const { data: regionsData = [] } = useGetRegionsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const regionName = useMemo(() => {
    if (regionNameParam) return regionNameParam;
    const match = regionsData.find(r => r.id === regionId);
    return match?.name || 'Region';
  }, [regionNameParam, regionsData, regionId]);

  const departments = useMemo(() => {
    if (!regionId) return [];
    return departmentsData.filter(d => d.region_id === regionId);
  }, [departmentsData, regionId]);

  const handleAddDepartment = () => {
    if (!regionId) return;
    router.push({ pathname: '/(app)/addDepartment', params: { regionId: String(regionId) } });
  };

  const handleOpenDepartment = (department: { id: number; name: string; region_id: number; expression: string }) => {
    router.push({
      pathname: '/(app)/departmentMembers',
      params: {
        departmentId: String(department.id),
        departmentName: department.name,
        regionId: String(department.region_id),
      },
    });
  };

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader
        title={regionName}
        subtitle="Departments"
        icon="business"
        showBackButton
        userAvatar={undefined}
        notificationCount={broadcasts?.length}
      />

      <View style={styles.addSection}>
        <TouchableOpacity style={[styles.addCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]} onPress={handleAddDepartment}>
          <View style={styles.addInfo}>
            <Text style={[styles.addTitle, { color: theme.colors.text }]}>Register New Department</Text>
            <Text style={[styles.addSubtitle, { color: theme.colors.textSecondary }]}>Add units under this region</Text>
          </View>
          <View style={[styles.addIcon, { backgroundColor: theme.colors.primary }]}><Ionicons name="add" size={24} color="#FFFFFF" /></View>
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.primary} />
      ) : (
        <FlatList
          data={departments}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="layers-outline" size={32} color={theme.colors.textSecondary} />
              <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>No departments yet</Text>
              <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Create the first department for this region.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.itemCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
              onPress={() => handleOpenDepartment(item)}
              activeOpacity={0.85}
            >
              <View style={styles.itemMain}>
                <Ionicons name="business" size={22} color={theme.colors.textSecondary} />
                <View style={styles.itemInfo}>
                  <Text style={[styles.itemTitle, { color: theme.colors.text }]}>{item.name}</Text>
                  <Text style={[styles.itemSub, { color: theme.colors.textSecondary }]}>{item.expression || 'Department unit'}</Text>
                </View>
              </View>
              <StatusBadge label="OPERATIONAL" type="info" />
            </TouchableOpacity>
          )}
        />
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  addSection: { paddingHorizontal: 20, marginTop: -20, marginBottom: 12 },
  addCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, gap: 12 },
  addInfo: { flex: 1 },
  addTitle: { fontSize: 15, fontWeight: '800' },
  addSubtitle: { fontSize: 12, marginTop: 2 },
  addIcon: { width: 40, height: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  list: { padding: 20, paddingBottom: 100 },
  itemCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1 },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemInfo: { flex: 1 },
  itemTitle: { fontSize: 15, fontWeight: '700' },
  itemSub: { fontSize: 12, marginTop: 2 },
  emptyState: { alignItems: 'center', padding: 32, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptySubtitle: { fontSize: 12, textAlign: 'center' },
});

export default RegionDepartmentsScreen;
