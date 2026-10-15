import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import { useGetBlacklistQuery, useRemoveFromBlacklistMutation, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import { canManageBlacklist } from '../../../utils/rolePermissions';

import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { TourTarget } from '../../tutor/TourTarget';

// Fixed-contrast pastel badge colors (light background + matching saturated
// text), defined at module scope with no access to the theme. Like the
// Active/Inactive pill below, these are a deliberate always-light chip
// pairing, not tied to app theme, so they are left as literals.
const threatColors: Record<string, { bg: string; text: string }> = {
  High: { bg: '#FEE2E2', text: '#DC2626' },
  Critical: { bg: '#FEE2E2', text: '#DC2626' },
  Medium: { bg: '#FFFBEB', text: '#D97706' },
  Med: { bg: '#FFFBEB', text: '#D97706' },
  Low: { bg: '#EFF6FF', text: '#2563EB' },
};

const BlacklistScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    // Everyone may SEE the blacklist; only Admin and M&E may add, edit or remove.
    const canManage = canManageBlacklist(user?.roles);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: blacklistData, isLoading } = useGetBlacklistQuery();
    const [removeFromBlacklist] = useRemoveFromBlacklistMutation();
    const [searchText, setSearchText] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

    const broadcastCount = broadcasts?.length || 0;
    const filteredData = blacklistData?.filter((item: any) => {
        if (statusFilter === 'active' && item.is_active === false) return false;
        if (statusFilter === 'inactive' && item.is_active !== false) return false;
        const search = searchText.toLowerCase();
        return (
            item.name?.toLowerCase().includes(search) ||
            item.reason?.toLowerCase().includes(search) ||
            item.identification?.toLowerCase().includes(search)
        );
    }) || [];
    const highRiskCount = filteredData.filter((item: any) => item.threat_level === 'High' || item.threat_level === 'Critical').length;

    const handleDelete = (id: number, name: string) => {
        Alert.alert(
            'Remove from Blacklist',
            `Remove "${name}" from the blacklist?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await removeFromBlacklist(id).unwrap();
                            Alert.alert('Success', 'Removed from blacklist');
                        } catch {
                            Alert.alert('Error', 'Failed to remove');
                        }
                    }
                }
            ]
        );
    };

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Blacklist" subtitle="Force Intelligence" icon="close-circle" showBackButton userAvatar={user?.avatar} notificationCount={broadcastCount} />

            <View style={styles.statsRow}>
                <View style={styles.statCard}>
                    <Text style={[styles.statCount, { color: theme.colors.text }]}>{filteredData.length}</Text>
                    <Text style={styles.statLabel}>Total</Text>
                </View>
                <View style={styles.statCard}>
                    <Text style={[styles.statCount, { color: theme.colors.error }]}>{highRiskCount}</Text>
                    <Text style={styles.statLabel}>High Risk</Text>
                </View>
                <View style={styles.statCard}>
                    <Text style={[styles.statCount, { color: theme.colors.success }]}>LIVE</Text>
                    <Text style={styles.statLabel}>Status</Text>
                </View>
            </View>

            <TourTarget id="blacklist.search">
            <View style={styles.searchBar}>
                <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
                <TextInput
                    placeholder="Search individuals..."
                    placeholderTextColor={theme.colors.textSecondary}
                    style={styles.searchInput}
                    value={searchText}
                    onChangeText={setSearchText}
                />
                {searchText.length > 0 && (
                    <TouchableOpacity
                        onPress={() => setSearchText('')}
                        accessibilityLabel="Clear search"
                        accessibilityRole="button"
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    >
                        <Ionicons name="close-circle" size={20} color={theme.colors.textSecondary} />
                    </TouchableOpacity>
                )}
            </View>
            </TourTarget>

            <View style={styles.filterRow}>
                {(['all', 'active', 'inactive'] as const).map((f) => (
                    <TouchableOpacity
                        key={f}
                        style={[styles.filterChip, statusFilter === f && styles.filterChipActive]}
                        onPress={() => setStatusFilter(f)}
                        accessibilityLabel={`Filter: ${f === 'all' ? 'All' : f === 'active' ? 'Active' : 'Inactive'}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: statusFilter === f }}
                    >
                        <Text style={[styles.filterChipText, statusFilter === f && styles.filterChipTextActive]}>
                            {f === 'all' ? 'All' : f === 'active' ? 'Active' : 'Inactive'}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>

            {isLoading ? (
                <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 40 }} />
            ) : filteredData.length === 0 ? (
                <View style={styles.emptyState}>
                    <Ionicons name="shield-checkmark-outline" size={56} color={theme.colors.textSecondary} />
                    <Text style={styles.emptyTitle}>No entries found</Text>
                    <Text style={styles.emptyText}>
                        {searchText ? 'Try a different search term' : (canManage ? 'Tap + to add someone to the blacklist' : 'Nobody has been added to the blacklist yet')}
                    </Text>
                </View>
            ) : (
                <ScrollView style={styles.listContainer} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
                    {filteredData.map((person: any, pi: number) => {
                        const threat = threatColors[person.threat_level] || threatColors.Low;
                        const displayName = person.name || person.other_user?.name || 'Unknown';
                        const card = (
                            <TouchableOpacity
                                key={person.id}
                                style={styles.personCard}
                                activeOpacity={0.7}
                                onPress={() => router.push(`/(app)/blacklist/details?id=${person.id}` as any)}
                                accessibilityLabel={`View blacklist details for ${displayName}`}
                                accessibilityRole="button"
                            >
                                <Image
                                    source={{ uri: person.other_user?.photo || person.photo || 'https://via.placeholder.com/44' }}
                                    style={styles.avatar}
                                />
                                <View style={styles.info}>
                                    <View style={styles.nameRow}>
                                        <Text style={styles.name} numberOfLines={1}>{displayName}</Text>
                                        <View style={{ flexDirection: 'row', gap: 6 }}>
                                            <View style={[styles.threatBadge, { backgroundColor: threat.bg }]}>
                                                <Text style={[styles.threatText, { color: threat.text }]}>
                                                    {person.threat_level || 'Low'}
                                                </Text>
                                            </View>
                                            {/* '#DCFCE7'/'#16A34A' are a fixed-contrast "Active" pill pairing (same
                                                reasoning as threatColors above) — left as literals, not theme tokens */}
                                            <View style={[styles.threatBadge, person.is_active === false ? { backgroundColor: theme.colors.background } : { backgroundColor: '#DCFCE7' }]}>
                                                <Text style={[styles.threatText, { color: person.is_active === false ? theme.colors.textSecondary : '#16A34A' }]}>
                                                    {person.is_active === false ? 'Inactive' : 'Active'}
                                                </Text>
                                            </View>
                                        </View>
                                    </View>
                                    <Text style={styles.reason} numberOfLines={1}>{person.reason || 'No reason'}</Text>
                                    <View style={styles.metaRow}>
                                        {person.identification ? (
                                            <View style={styles.metaItem}>
                                                <Ionicons name="id-card-outline" size={12} color={theme.colors.textSecondary} />
                                                <Text style={styles.metaText} numberOfLines={1}>{person.identification}</Text>
                                            </View>
                                        ) : null}
                                        {person.blacklist_type ? (
                                            <Text style={styles.typeText}>{person.blacklist_type}</Text>
                                        ) : null}
                                    </View>
                                </View>
                                {canManage && (
                                <View style={styles.cardActions}>
                                    <TouchableOpacity
                                        style={styles.editBtn}
                                        onPress={() => router.push(`/(app)/blacklist/edit?id=${person.id}` as any)}
                                        accessibilityLabel={`Edit ${displayName}`}
                                        accessibilityRole="button"
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    >
                                        <Ionicons name="create-outline" size={18} color={theme.colors.primary} />
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={styles.removeBtn}
                                        onPress={() => handleDelete(person.id, displayName)}
                                        accessibilityLabel={`Remove ${displayName} from blacklist`}
                                        accessibilityRole="button"
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    >
                                        <Ionicons name="trash-outline" size={18} color={theme.colors.error} />
                                    </TouchableOpacity>
                                </View>
                                )}
                            </TouchableOpacity>
                        );
                        return pi === 0 ? <TourTarget key={person.id} id="blacklist.entry">{card}</TourTarget> : card;
                    })}
                </ScrollView>
            )}

            <View style={styles.bottomBar}>
                {canManage && (
                <TouchableOpacity
                    style={styles.addBtn}
                    onPress={() => router.push('/(app)/blacklist/add' as any)}
                    accessibilityLabel="Add to blacklist"
                    accessibilityRole="button"
                >
                    <Ionicons name="add" size={24} color={theme.colors.white} />
                    <Text style={styles.addText}>ADD TO BLACKLIST</Text>
                </TouchableOpacity>
                )}
                <TouchableOpacity
                    style={styles.viewAllBtn}
                    onPress={() => router.push('/blacklist/items' as any)}
                    accessibilityLabel="View all blacklist entries"
                    accessibilityRole="button"
                >
                    <Ionicons name="list-outline" size={20} color={theme.colors.primary} />
                    <Text style={styles.viewAllText}>View All</Text>
                </TouchableOpacity>
                {canManage && (
                <TouchableOpacity
                    style={styles.viewAllBtn}
                    onPress={() => router.push('/(app)/blacklist/bulk' as any)}
                    accessibilityLabel="Bulk import blacklist entries from a spreadsheet"
                    accessibilityRole="button"
                >
                    <Ionicons name="cloud-upload-outline" size={20} color={theme.colors.primary} />
                    <Text style={styles.viewAllText}>Bulk Import</Text>
                </TouchableOpacity>
                )}
            </View>
        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
    statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
    statCard: {
        flex: 1,
        backgroundColor: theme.colors.card,
        padding: 14,
        borderRadius: 14,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: theme.colors.border,
    },
    statCount: { fontSize: 20, fontWeight: 'bold' },
    statLabel: { color: theme.colors.textSecondary, marginTop: 2, fontSize: 11 },
    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: theme.colors.card,
        paddingHorizontal: 16,
        height: 48,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: theme.colors.border,
        marginHorizontal: 20,
        marginBottom: 12,
    },
    searchInput: { flex: 1, marginLeft: 12, fontSize: 15, color: theme.colors.text },
    filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginBottom: 12 },
    filterChip: {
        paddingHorizontal: 14,
        paddingVertical: 7,
        borderRadius: 20,
        backgroundColor: theme.colors.card,
        borderWidth: 1,
        borderColor: theme.colors.border,
    },
    filterChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
    filterChipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
    filterChipTextActive: { color: theme.colors.white },
    listContainer: { flex: 1 },
    listContent: { paddingHorizontal: 20, paddingBottom: 8 },
    emptyState: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 20 },
    emptyTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '600', marginTop: 16 },
    emptyText: { color: theme.colors.textSecondary, fontSize: 14, marginTop: 6, textAlign: 'center' },
    personCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: theme.colors.card,
        padding: 14,
        borderRadius: 16,
        marginBottom: 10,
        borderWidth: 1,
        borderColor: theme.colors.border,
    },
    avatar: { width: 48, height: 48, borderRadius: 24, marginRight: 12 },
    info: { flex: 1 },
    nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    name: { fontSize: 15, fontWeight: '700', color: theme.colors.text, flex: 1, marginRight: 8 },
    threatBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
    threatText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
    reason: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 3 },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
    metaItem: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    metaText: { fontSize: 11, color: theme.colors.textSecondary },
    typeText: { fontSize: 10, color: theme.colors.textSecondary, textTransform: 'capitalize', backgroundColor: theme.colors.background, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    cardActions: { flexDirection: 'row', gap: 6, marginLeft: 8 },
    editBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: theme.colors.background,
    },
    removeBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: theme.colors.background,
    },
    bottomBar: { padding: 20, gap: 10 },
    addBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        // '#111827' is a deliberate near-black CTA background for light mode
        // specifically (distinct from theme.colors.black, which is a light
        // surface color in light mode) — no matching token, left as a literal.
        backgroundColor: theme.isDark ? theme.colors.primary : '#111827',
        padding: 18,
        borderRadius: 16,
    },
    addText: { color: theme.colors.white, fontWeight: '900', fontSize: 15, letterSpacing: 1 },
    viewAllBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        padding: 14,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: theme.colors.border,
    },
    viewAllText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
});

export default BlacklistScreen;
