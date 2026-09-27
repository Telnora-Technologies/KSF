import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  TextInput,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import {
  useGetBroadcastsQuery,
  useGetRegionsQuery,
  useSearchOrganizationsQuery,
  useSearchDepartmentsQuery,
  useSearchWorkforceQuery,
  useDeleteOrganizationMutation,
  useDeleteDepartmentMutation,
  useDeleteRegionMutation,
} from '../../../state/features/apiSlice';

const PAGE_SIZE = 20;

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatusBadge } from '../../shared/components/StatusBadge';

const ManageStructureScreen = () => {
    const theme = useAppTheme();
    const [activeTab, setActiveTab] = useState('Organizations');
    const { data: broadcasts } = useGetBroadcastsQuery();
    const [deleteOrganization] = useDeleteOrganizationMutation();
    const [deleteDepartment] = useDeleteDepartmentMutation();
    const [deleteRegion] = useDeleteRegionMutation();

    // Organizations, Departments, and Members are searched and paginated
    // server-side (same pattern as the Admin Users list). Locations stays on
    // its existing full-fetch query — it renders as a parent/child tree, not
    // a flat browsable list, and the reference-data hierarchy (countries →
    // states → cities → operational regions) is bounded in size, so paging
    // it would break the tree and buys nothing.
    const [searchText, setSearchText] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [page, setPage] = useState(1);

    useEffect(() => {
        const t = setTimeout(() => setDebouncedSearch(searchText.trim()), 350);
        return () => clearTimeout(t);
    }, [searchText]);

    useEffect(() => {
        setPage(1);
    }, [debouncedSearch, activeTab]);

    const { data: locations, isLoading: loadingLocations, error: locationsError } = useGetRegionsQuery(undefined, { skip: activeTab !== 'Locations' });

    const { data: orgResult, isLoading: loadingOrganizations, isFetching: fetchingOrganizations, error: orgError } = useSearchOrganizationsQuery(
        { page, limit: PAGE_SIZE, search: debouncedSearch || undefined },
        { skip: activeTab !== 'Organizations' }
    );
    const { data: deptResult, isLoading: loadingDepartments, isFetching: fetchingDepartments, error: deptError } = useSearchDepartmentsQuery(
        { page, limit: PAGE_SIZE, search: debouncedSearch || undefined },
        { skip: activeTab !== 'Departments' }
    );
    const { data: workforceResult, isLoading: loadingWorkforce, isFetching: fetchingWorkforce, error: workforceError } = useSearchWorkforceQuery(
        { page, limit: PAGE_SIZE, search: debouncedSearch || undefined },
        { skip: activeTab !== 'Members' }
    );

    const loadError = activeTab === 'Organizations' ? orgError
        : activeTab === 'Locations' ? locationsError
        : activeTab === 'Departments' ? deptError
        : workforceError;

    const organizations = orgResult?.organizations;
    const departments = deptResult?.departments;
    const workforce = workforceResult?.workforce;

    const totalCount = activeTab === 'Organizations' ? (orgResult?.total || 0)
        : activeTab === 'Departments' ? (deptResult?.total || 0)
        : activeTab === 'Members' ? (workforceResult?.total || 0)
        : 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
    const isFetchingPage = activeTab === 'Organizations' ? fetchingOrganizations
        : activeTab === 'Departments' ? fetchingDepartments
        : activeTab === 'Members' ? fetchingWorkforce
        : false;

    const loading = activeTab === 'Organizations' ? loadingOrganizations
        : activeTab === 'Locations' ? loadingLocations
        : activeTab === 'Departments' ? loadingDepartments
        : loadingWorkforce;

    const isSearchableTab = activeTab !== 'Locations';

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

    // Mirrors DepartmentMembersScreen.handleDeleteMember's confirm-then-call
    // shape: the backend blocks (never cascades) a delete that would orphan
    // dependent rows and returns a clear "cannot delete: N ... still ..."
    // message, which is surfaced here in the error alert.
    const handleDelete = (tab: string, item: any) => {
        const kind = tab === 'Organizations' ? 'organization' : tab === 'Departments' ? 'department' : 'location';
        const mutation = tab === 'Organizations' ? deleteOrganization : tab === 'Departments' ? deleteDepartment : deleteRegion;
        Alert.alert(
            `Delete ${kind}`,
            `Delete ${item.name || 'this ' + kind}? This cannot be undone.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await mutation(item.id).unwrap();
                        } catch (e: any) {
                            Alert.alert('Error', e?.data?.message || `Failed to delete this ${kind}.`);
                        }
                    },
                },
            ]
        );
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
                    <TouchableOpacity
                        key={tab}
                        style={[styles.tab, { borderColor: theme.colors.border }, activeTab === tab && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }, { backgroundColor: activeTab === tab ? theme.colors.primary : theme.colors.card }]}
                        onPress={() => { setActiveTab(tab); setSearchText(''); }}
                        accessibilityLabel={`${tab} tab`}
                        accessibilityRole="button"
                    >
                        {/* H7: "Organizations"/"Departments" used to spill past their
                            own pill on a narrow phone - numberOfLines + shrink-to-fit
                            keeps the whole word inside it instead of clipping. */}
                        <Text
                            style={[styles.tabText, activeTab === tab && { color: theme.colors.white }, { color: activeTab === tab ? theme.colors.white : theme.colors.textSecondary }]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.75}
                        >{tab}</Text>
                    </TouchableOpacity>
                ))}
            </View>

            <View style={styles.addSection}>
                <TouchableOpacity
                    style={[styles.addCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
                    onPress={handleAddPress}
                    accessibilityLabel={`Register new ${activeTab.slice(0, -1)}`}
                    accessibilityRole="button"
                >
                    <View style={styles.addInfo}>
                        <Text style={[styles.addTitle, { color: theme.colors.text }]}>Register New {activeTab.slice(0, -1)}</Text>
                        <Text style={[styles.addSubtitle, { color: theme.colors.textSecondary }]}>Expand the force structure</Text>
                    </View>
                    <View style={[styles.addIcon, { backgroundColor: theme.colors.primary }]}><Ionicons name="add" size={24} color={theme.colors.white} /></View>
                </TouchableOpacity>
            </View>

            {isSearchableTab && (
                <View style={styles.searchSection}>
                    <View style={[styles.searchBar, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                        <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
                        <TextInput
                            style={[styles.searchInput, { color: theme.colors.text }]}
                            placeholder={`Search ${activeTab.toLowerCase()}...`}
                            placeholderTextColor={theme.colors.textSecondary}
                            value={searchText}
                            onChangeText={setSearchText}
                            autoCapitalize="none"
                        />
                        {searchText.length > 0 && (
                            <TouchableOpacity
                                onPress={() => setSearchText('')}
                                accessibilityLabel="Clear search"
                                accessibilityRole="button"
                                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                            >
                                <Ionicons name="close-circle" size={18} color={theme.colors.textSecondary} />
                            </TouchableOpacity>
                        )}
                    </View>
                </View>
            )}

            {loading ? <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.primary} /> :
                <FlatList
                    data={displayData}
                    keyExtractor={(item, index) => index.toString()}
                    contentContainerStyle={styles.list}
                    ListEmptyComponent={
                        <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>
                            {loadError
                                ? `Failed to load ${activeTab.toLowerCase()}. Please try again shortly.`
                                : debouncedSearch ? `No ${activeTab.toLowerCase()} match "${debouncedSearch}"` : `No ${activeTab.toLowerCase()} found`}
                        </Text>
                    }
                    renderItem={({ item }: { item: any }) => {
                        const itemLabel = item.name || (item.user ? `${item.user.firstname} ${item.user.lastname}` : 'Unnamed');
                        return (
                        <TouchableOpacity
                            style={[styles.itemCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border, marginLeft: activeTab === 'Locations' ? (item.depth || 0) * 20 : 0 }]}
                            onPress={() => handleOpenItem(item)}
                            activeOpacity={activeTab === 'Members' ? 1 : 0.85}
                            disabled={activeTab === 'Members'}
                            accessibilityLabel={activeTab === 'Members' ? undefined : `Open ${itemLabel}`}
                            accessibilityRole={activeTab === 'Members' ? undefined : 'button'}
                        >
                            <View style={styles.itemMain}>
                                <Ionicons name={activeTab === 'Members' ? "person" : activeTab === 'Locations' ? "location" : "business"} size={22} color={theme.colors.textSecondary} />
                                <View style={styles.itemInfo}>
                                    <Text style={[styles.itemTitle, { color: theme.colors.text }]}>{item.name || (item.user ? `${item.user.firstname} ${item.user.lastname}` : 'Unnamed')}</Text>
                                    <Text style={[styles.itemSub, { color: theme.colors.textSecondary }]}>
                                        {activeTab === 'Locations' ? `${item.type?.replace('_', ' ') || ''} · ${item.expression}` : activeTab === 'Members' ? `${item.label || ''}${item.phone_number ? ' · ' + item.phone_number : ''}` : (item.expression || item.code || item.label || 'Standard force unit')}
                                    </Text>
                                </View>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                                <TouchableOpacity
                                    onPress={() => {
                                    if (activeTab === 'Organizations') router.push({ pathname: '/editOrganization', params: { id: String(item.id), title: item.name, subtitle: item.code, issuedCount: String(item.issued_count || 0) } });
                                    else if (activeTab === 'Locations') router.push({ pathname: '/editRegion', params: { id: String(item.id), title: item.name, subtitle: item.expression, issuedCount: String(item.issued_count || 0) } });
                                    else if (activeTab === 'Departments') router.push({ pathname: '/editDepartment', params: { id: String(item.id), title: item.name, subtitle: item.expression, issuedCount: String(item.issued_count || 0) } });
                                    else if (activeTab === 'Members') router.push({ pathname: '/editWorkforce', params: { id: String(item.id), name: item.name || (item.user ? `${item.user.firstname} ${item.user.lastname}` : ''), age: item.age ? String(item.age) : '', phone: item.phone_number || '', label: item.label || '' } });
                                    }}
                                    accessibilityLabel={`Edit ${itemLabel}`}
                                    accessibilityRole="button"
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                >
                                    <Ionicons name="create" size={20} color={theme.colors.primary} />
                                </TouchableOpacity>
                                {activeTab !== 'Members' && (
                                    <TouchableOpacity
                                        onPress={() => handleDelete(activeTab, item)}
                                        accessibilityLabel={`Delete ${itemLabel}`}
                                        accessibilityRole="button"
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    >
                                        <Ionicons name="trash-outline" size={20} color={theme.colors.error} />
                                    </TouchableOpacity>
                                )}
                                <StatusBadge label={activeTab === 'Members' ? (item.is_active ? 'ACTIVE' : 'IDLE') : 'OPERATIONAL'} type="info" />
                            </View>
                        </TouchableOpacity>
                        );
                    }}
                />
            }

            {isSearchableTab && totalCount > 0 && (
                <View style={styles.pageRow}>
                    <TouchableOpacity
                        style={[styles.pageBtn, page <= 1 && styles.pageBtnDisabled]}
                        onPress={() => setPage(p => Math.max(1, p - 1))}
                        disabled={page <= 1}
                        accessibilityLabel="Previous page"
                        accessibilityRole="button"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                        <Ionicons name="chevron-back" size={16} color={theme.colors.text} />
                        <Text style={{ color: theme.colors.text }}>Prev</Text>
                    </TouchableOpacity>
                    <Text style={{ color: theme.colors.textSecondary }}>
                        {isFetchingPage ? 'Loading…' : `Page ${page} of ${totalPages}`}
                    </Text>
                    <TouchableOpacity
                        style={[styles.pageBtn, page >= totalPages && styles.pageBtnDisabled]}
                        onPress={() => setPage(p => Math.min(totalPages, p + 1))}
                        disabled={page >= totalPages}
                        accessibilityLabel="Next page"
                        accessibilityRole="button"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                        <Text style={{ color: theme.colors.text }}>Next</Text>
                        <Ionicons name="chevron-forward" size={16} color={theme.colors.text} />
                    </TouchableOpacity>
                </View>
            )}
        </ScreenContainer>
    );
};

const styles = StyleSheet.create({
    tabBar: { flexDirection: 'row', padding: 20, gap: 8, marginTop: -30 },
    tab: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', borderWidth: 1 },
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
    searchSection: { paddingHorizontal: 20, marginBottom: 12 },
    searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
    searchInput: { flex: 1, fontSize: 15, padding: 0 },
    emptyText: { textAlign: 'center', fontSize: 14, marginTop: 40, fontStyle: 'italic' },
    pageRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 20 },
    pageBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 8 },
    pageBtnDisabled: { opacity: 0.5 },
});

export default ManageStructureScreen;
