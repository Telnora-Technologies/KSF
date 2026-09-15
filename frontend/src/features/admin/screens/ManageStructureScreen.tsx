import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  FlatList
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import {
  useGetBroadcastsQuery,
  useGetOrganizationsQuery,
  useGetRegionsQuery,
  useGetDepartmentsQuery,
  useGetWorkforceQuery
} from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const ManageStructureScreen = () => {
    const theme = useAppTheme();
    const [activeTab, setActiveTab] = useState('Organizations');
    const { data: broadcasts } = useGetBroadcastsQuery();

    const { data: organizations, isLoading: loadingOrganizations } = useGetOrganizationsQuery(undefined, { skip: activeTab !== 'Organizations' });
    const { data: locations, isLoading: loadingLocations } = useGetRegionsQuery(undefined, { skip: activeTab !== 'Locations' });
    const { data: departments, isLoading: loadingDepartments } = useGetDepartmentsQuery(undefined, { skip: activeTab !== 'Departments' });
    const { data: workforce, isLoading: loadingWorkforce } = useGetWorkforceQuery(undefined, { skip: activeTab !== 'Members' });

    const loading = activeTab === 'Organizations' ? loadingOrganizations
        : activeTab === 'Locations' ? loadingLocations
        : activeTab === 'Departments' ? loadingDepartments
        : loadingWorkforce;

    // Flatten COUNTRY -> STATE -> CITY -> OPERATIONAL_REGION into a
    // depth-first order with a `depth` on each row, so the flat FlatList
    // below can render it as an indented tree instead of an unordered list.
    const locationTree = useMemo(() => {
        if (!locations) return [];
        const byParent = new Map<number | null, typeof locations>();
        for (const loc of locations) {
            const key = loc.parent_id ?? null;
            if (!byParent.has(key)) byParent.set(key, []);
            byParent.get(key)!.push(loc);
        }
        const result: Array<(typeof locations)[number] & { depth: number }> = [];
        const visit = (parentId: number | null, depth: number) => {
            const children = byParent.get(parentId) || [];
            for (const child of children) {
                result.push({ ...child, depth });
                visit(child.id, depth + 1);
            }
        };
        visit(null, 0);
        return result;
    }, [locations]);

    const displayData = activeTab === 'Organizations' ? organizations
        : activeTab === 'Locations' ? locationTree
        : activeTab === 'Departments' ? departments
        : workforce;

    const handleAddPress = () => {
        if (activeTab === 'Organizations') router.push('/(app)/addOrganization');
        else if (activeTab === 'Locations') router.push('/(app)/addRegion');
        else if (activeTab === 'Departments') router.push('/(app)/addDepartment');
        else router.push('/(app)/addWorkforce');
    };

    const handleOpenItem = (item: any) => {
        if (activeTab === 'Organizations') {
            // Route file is still named "regionDepartments" (kept to avoid a
            // wider expo-router file rename) but now lists departments by
            // organization instead of by region.
            router.push({ pathname: '/(app)/regionDepartments', params: { organizationId: String(item.id), organizationName: item.name } });
        } else if (activeTab === 'Departments') {
            router.push({ pathname: '/(app)/departmentMembers', params: { departmentId: String(item.id), departmentName: item.name } });
        }
    };

    return (
        <ScreenContainer edges={['top']} scrollable={false}>
            <AppHeader title="Force Structure" subtitle="Regional & Dept Control" icon="business" showBackButton userAvatar={undefined} notificationCount={broadcasts?.length} />

            <View style={styles.tabBar}>
                {['Organizations', 'Locations', 'Departments', 'Members'].map(tab => (
                    <TouchableOpacity key={tab} style={[styles.tab, activeTab === tab && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }, { backgroundColor: activeTab === tab ? theme.colors.primary : theme.colors.card }]} onPress={() => setActiveTab(tab)}>
                        <Text style={[styles.tabText, activeTab === tab && { color: '#FFFFFF' }, { color: activeTab === tab ? '#FFFFFF' : theme.colors.textSecondary }]}>{tab}</Text>
                    </TouchableOpacity>
                ))}
            </View>

            <View style={styles.addSection}>
                <TouchableOpacity style={[styles.addCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]} onPress={handleAddPress}>
                    <View style={styles.addInfo}>
                        <Text style={[styles.addTitle, { color: theme.colors.text }]}>Register New {activeTab.slice(0, -1)}</Text>
                        <Text style={[styles.addSubtitle, { color: theme.colors.textSecondary }]}>Expand the force structure</Text>
                    </View>
                    <View style={[styles.addIcon, { backgroundColor: theme.colors.primary }]}><Ionicons name="add" size={24} color="#FFFFFF" /></View>
                </TouchableOpacity>
            </View>

            {loading ? <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.primary} /> :
                <FlatList
                    data={displayData}
                    keyExtractor={(item, index) => index.toString()}
                    contentContainerStyle={styles.list}
                    renderItem={({ item }: { item: any }) => (
                        <TouchableOpacity
                            style={[styles.itemCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border, marginLeft: activeTab === 'Locations' ? (item.depth || 0) * 20 : 0 }]}
                            onPress={() => handleOpenItem(item)}
                            activeOpacity={activeTab === 'Members' ? 1 : 0.85}
                            disabled={activeTab === 'Members'}
                        >
                            <View style={styles.itemMain}>
                                <Ionicons name={activeTab === 'Members' ? "person" : activeTab === 'Locations' ? "location" : "business"} size={22} color={theme.colors.textSecondary} />
                                <View style={styles.itemInfo}>
                                    <Text style={[styles.itemTitle, { color: theme.colors.text }]}>{item.name || (item.user ? `${item.user.firstname} ${item.user.lastname}` : 'Unnamed')}</Text>
                                    <Text style={[styles.itemSub, { color: theme.colors.textSecondary }]}>
                                        {activeTab === 'Locations' ? `${item.type?.replace('_', ' ') || ''} · ${item.expression}` : (item.expression || item.code || item.label || 'Standard force unit')}
                                    </Text>
                                </View>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <TouchableOpacity onPress={() => {
                                    if (activeTab === 'Locations') router.push({ pathname: '/editRegion', params: { id: String(item.id), title: item.name, subtitle: item.expression } });
                                    else if (activeTab === 'Departments') router.push({ pathname: '/editDepartment', params: { id: String(item.id), title: item.name, subtitle: item.label } });
                                    else if (activeTab === 'Members') router.push({ pathname: '/editWorkforce', params: { id: String(item.id), name: item.user ? `${item.user.firstname} ${item.user.lastname}` : 'Unnamed' } });
                                }}>
                                    <Ionicons name="create" size={20} color={theme.colors.primary} />
                                </TouchableOpacity>
                                <StatusBadge label={activeTab === 'Members' ? (item.is_active ? 'ACTIVE' : 'IDLE') : 'OPERATIONAL'} type="info" />
                            </View>
                        </TouchableOpacity>
                    )}
                />
            }
        </ScreenContainer>
    );
};

const styles = StyleSheet.create({
    tabBar: { flexDirection: 'row', padding: 20, gap: 8, marginTop: -30 },
    tab: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#E5E7EB' },
    tabActive: {},
    tabText: { fontSize: 13, fontWeight: '700' },
    tabTextActive: {},
    addSection: { paddingHorizontal: 20, marginBottom: 12 },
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
});

export default ManageStructureScreen;
