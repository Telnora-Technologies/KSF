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
import { useGetDepartmentsQuery, useGetOrganizationsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatusBadge } from '../../shared/components/StatusBadge';

const RegionDepartmentsScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const params = useLocalSearchParams<{ organizationId?: string | string[]; organizationName?: string | string[] }>();
  const parseNumberParam = (value?: string | string[]) => {
    if (!value) return null;
    const rawValue = Array.isArray(value) ? value[0] : value;
    const parsed = parseInt(rawValue, 10);
    return Number.isNaN(parsed) ? null : parsed;
  };
  const organizationId = parseNumberParam(params.organizationId);
  const organizationNameParam = Array.isArray(params.organizationName) ? params.organizationName[0] : params.organizationName;

  const { data: departmentsData = [], isLoading, error: departmentsError } = useGetDepartmentsQuery();
  const { data: organizationsData = [] } = useGetOrganizationsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const organizationName = useMemo(() => {
    if (organizationNameParam) return organizationNameParam;
    const match = organizationsData.find(o => o.id === organizationId);
    return match?.name || 'Organization';
  }, [organizationNameParam, organizationsData, organizationId]);

  const departments = useMemo(() => {
    if (!organizationId) return [];
    return departmentsData.filter(d => d.organization_id === organizationId);
  }, [departmentsData, organizationId]);

  const handleAddDepartment = () => {
    if (!organizationId) return;
    router.push({ pathname: '/(app)/addDepartment', params: { organizationId: String(organizationId) } });
  };

  const handleOpenDepartment = (department: { id: number; name: string; expression: string }) => {
    router.push({
      pathname: '/(app)/departmentMembers',
      params: {
        departmentId: String(department.id),
        departmentName: department.name,
      },
    });
  };

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader
        title={organizationName}
        subtitle="Departments"
        icon="business"
        showBackButton
        userAvatar={undefined}
        notificationCount={broadcasts?.length}
      />

      <View style={styles.addSection}>
        <TouchableOpacity
          style={[styles.addCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
          onPress={handleAddDepartment}
          accessibilityLabel="Register New Department"
          accessibilityRole="button"
        >
          <View style={styles.addInfo}>
            <Text style={[styles.addTitle, { color: theme.colors.text }]}>Register New Department</Text>
            <Text style={[styles.addSubtitle, { color: theme.colors.textSecondary }]}>Add units under this organization</Text>
          </View>
          <View style={[styles.addIcon, { backgroundColor: theme.colors.primary }]}><Ionicons name="add" size={24} color={theme.colors.white} /></View>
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
            departmentsError ? (
              <View style={styles.emptyState}>
                <Ionicons name="cloud-offline-outline" size={32} color={theme.colors.textSecondary} />
                <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>Failed to load departments</Text>
                <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Please try again shortly.</Text>
              </View>
            ) : (
              <View style={styles.emptyState}>
                <Ionicons name="layers-outline" size={32} color={theme.colors.textSecondary} />
                <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>No departments yet</Text>
                <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Create the first department for this region.</Text>
              </View>
            )
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.itemCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
              onPress={() => handleOpenDepartment(item)}
              activeOpacity={0.85}
              accessibilityLabel={`${item.name}, ${item.expression || 'Department unit'}`}
              accessibilityRole="button"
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
