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
import { useGetRegionsQuery, useGetOrganizationsQuery, useGetBroadcastsQuery, useGetWorkforceQuery } from '../../../state/features/apiSlice';
import { shareWorkforceCsv } from '../../../utils/workforceExport';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatusBadge } from '../../shared/components/StatusBadge';

// Route file is still named "regionDepartments" (kept to avoid a wider
// expo-router file rename) but now lists an organization's Locations
// instead of its Departments — departments are gone from the UI.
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

  const { data: locationsData = [], isLoading, error: locationsError } = useGetRegionsQuery();
  const { data: organizationsData = [] } = useGetOrganizationsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const { data: allWorkforce = [] } = useGetWorkforceQuery();
  // Everyone in this organization who currently holds an ID (revoked people are not members any more).
  const orgMembers = useMemo(
    () => allWorkforce.filter((m: any) => m.organization_id === organizationId && m.is_active),
    [allWorkforce, organizationId],
  );
  const organizationName = useMemo(() => {
    if (organizationNameParam) return organizationNameParam;
    const match = organizationsData.find(o => o.id === organizationId);
    return match?.name || 'Organization';
  }, [organizationNameParam, organizationsData, organizationId]);

  const locations = useMemo(() => {
    if (!organizationId) return [];
    return locationsData.filter(l => l.organization_id === organizationId);
  }, [locationsData, organizationId]);

  const handleAddLocation = () => {
    if (!organizationId) return;
    router.push({ pathname: '/(app)/addRegion', params: { organizationId: String(organizationId) } });
  };

  const handleOpenLocation = (location: { id: number; name: string }) => {
    router.push({
      pathname: '/(app)/departmentMembers',
      params: {
        organizationId: String(organizationId),
        locationId: String(location.id),
        locationName: location.name,
      },
    });
  };

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader
        title={organizationName}
        subtitle="Locations"
        icon="business"
        showBackButton
        userAvatar={undefined}
        notificationCount={broadcasts?.length}
      />

      <View style={styles.addSection}>
        <TouchableOpacity
          style={[styles.addCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
          onPress={handleAddLocation}
          accessibilityLabel="Register New Location"
          accessibilityRole="button"
        >
          <View style={styles.addInfo}>
            <Text style={[styles.addTitle, { color: theme.colors.text }]}>Register New Location</Text>
            <Text style={[styles.addSubtitle, { color: theme.colors.textSecondary }]}>Add a branch under this organization</Text>
          </View>
          <View style={[styles.addIcon, { backgroundColor: theme.colors.primary }]}><Ionicons name="add" size={24} color={theme.colors.white} /></View>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.addCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border, marginTop: 10 }]}
          onPress={() => shareWorkforceCsv(orgMembers, () => organizationName, organizationName || 'organization')}
          accessibilityLabel="Export all IDs of this organization"
          accessibilityRole="button"
        >
          <View style={styles.addInfo}>
            <Text style={[styles.addTitle, { color: theme.colors.text }]}>Export IDs</Text>
            <Text style={[styles.addSubtitle, { color: theme.colors.textSecondary }]}>All {orgMembers.length} member{orgMembers.length === 1 ? '' : 's'} of this organization as a CSV file</Text>
          </View>
          <View style={[styles.addIcon, { backgroundColor: theme.colors.primary }]}><Ionicons name="download-outline" size={22} color={theme.colors.white} /></View>
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.primary} />
      ) : (
        <FlatList
          data={locations}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            locationsError ? (
              <View style={styles.emptyState}>
                <Ionicons name="cloud-offline-outline" size={32} color={theme.colors.textSecondary} />
                <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>Failed to load locations</Text>
                <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Please try again shortly.</Text>
              </View>
            ) : (
              <View style={styles.emptyState}>
                <Ionicons name="location-outline" size={32} color={theme.colors.textSecondary} />
                <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>No locations yet</Text>
                <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Create the first location for this organization.</Text>
              </View>
            )
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.itemCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
              onPress={() => handleOpenLocation(item)}
              activeOpacity={0.85}
              accessibilityLabel={`${item.name}, ${item.expression || 'Location'}`}
              accessibilityRole="button"
            >
              <View style={styles.itemMain}>
                <Ionicons name="location" size={22} color={theme.colors.textSecondary} />
                <View style={styles.itemInfo}>
                  <Text style={[styles.itemTitle, { color: theme.colors.text }]}>{item.name}</Text>
                  <Text style={[styles.itemSub, { color: theme.colors.textSecondary }]}>{item.expression}</Text>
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
