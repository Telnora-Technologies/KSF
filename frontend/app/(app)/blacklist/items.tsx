import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../src/state/store';
import { useGetBlacklistQuery, useRemoveFromBlacklistMutation } from '../../../src/state/features/apiSlice';
import { useAppTheme } from '../../../src/theme/useAppTheme';
import { canManageBlacklist } from '../../../src/utils/rolePermissions';

const typeIcons: Record<string, string> = {
  person: 'person-circle',
  vehicle: 'car-sport',
  company: 'business',
};

const threatColors: Record<string, { bg: string; text: string }> = {
  High: { bg: '#FEE2E2', text: '#DC2626' },
  Critical: { bg: '#FEE2E2', text: '#DC2626' },
  Medium: { bg: '#FFFBEB', text: '#D97706' },
  Med: { bg: '#FFFBEB', text: '#D97706' },
  Low: { bg: '#EFF6FF', text: '#2563EB' },
};

const BlacklistCard = ({
  item,
  theme,
  styles,
  canManage,
  onEdit,
  onDelete,
  onView,
}: {
  item: any;
  theme: any;
  styles: any;
  canManage: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onView: () => void;
}) => {
  const threat = threatColors[item.threat_level] || threatColors.Low;
  const typeIcon = typeIcons[item.blacklist_type] || 'person-circle';
  const displayName = item.name || item.other_user?.name || 'Unknown';
  const date = item.created_at ? new Date(item.created_at).toLocaleDateString() : '';

  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.7} onPress={onView}>
      <View style={styles.cardHeader}>
        <View style={styles.cardHeaderLeft}>
          <View style={[styles.typeIcon, { backgroundColor: threat.bg }]}>
            <Ionicons name={typeIcon as any} size={22} color={threat.text} />
          </View>
          <View style={styles.cardMainInfo}>
            <Text style={styles.cardName} numberOfLines={1}>{displayName}</Text>
            <Text style={styles.cardType}>{item.blacklist_type || 'person'}</Text>
          </View>
        </View>
        <View style={styles.badgeStack}>
          <View style={[styles.threatBadge, { backgroundColor: threat.bg }]}>
            <Text style={[styles.threatText, { color: threat.text }]}>
              {item.threat_level || 'Low'}
            </Text>
          </View>
          <View style={[styles.statusBadge, item.is_active === false ? styles.statusBadgeInactive : styles.statusBadgeActive]}>
            <Text style={[styles.statusBadgeText, item.is_active === false ? styles.statusBadgeTextInactive : styles.statusBadgeTextActive]}>
              {item.is_active === false ? 'Inactive' : 'Active'}
            </Text>
          </View>
        </View>
      </View>

      <Text style={styles.cardReason} numberOfLines={2}>{item.reason || 'No reason provided'}</Text>

      <View style={styles.cardMeta}>
        {item.identification ? (
          <View style={styles.metaItem}>
            <Ionicons name="id-card-outline" size={14} color={theme.colors.textSecondary} />
            <Text style={styles.metaText} numberOfLines={1}>{item.identification}</Text>
          </View>
        ) : null}
        {item.contact ? (
          <View style={styles.metaItem}>
            <Ionicons name="call-outline" size={14} color={theme.colors.textSecondary} />
            <Text style={styles.metaText} numberOfLines={1}>{item.contact}</Text>
          </View>
        ) : null}
        {date ? (
          <View style={styles.metaItem}>
            <Ionicons name="time-outline" size={14} color={theme.colors.textSecondary} />
            <Text style={styles.metaText}>{date}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.cardActions}>
        {canManage && (
          <>
            <TouchableOpacity style={styles.actionBtn} onPress={onEdit}>
              <Ionicons name="create-outline" size={18} color={theme.colors.primary} />
              <Text style={[styles.actionText, { color: theme.colors.primary }]}>Edit</Text>
            </TouchableOpacity>
            <View style={styles.actionDivider} />
            <TouchableOpacity style={styles.actionBtn} onPress={onDelete}>
              <Ionicons name="trash-outline" size={18} color={theme.colors.error} />
              <Text style={[styles.actionText, { color: theme.colors.error }]}>Delete</Text>
            </TouchableOpacity>
          </>
        )}
        <View style={styles.spacer} />
        <TouchableOpacity onPress={onView}>
          <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
};

const BlacklistItemsScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    // Everyone may SEE the blacklist; only Admin and M&E may add, edit or remove.
    const canManage = canManageBlacklist(useSelector((state: RootState) => state.auth.user?.roles));
    const { data: blacklistData, isLoading } = useGetBlacklistQuery();
    const [removeFromBlacklist] = useRemoveFromBlacklistMutation();
    const [searchText, setSearchText] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

    const handleRemove = (id: number, name: string) => {
        Alert.alert(
            'Remove from Blacklist',
            `Are you sure you want to remove "${name}" from the blacklist?`,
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

    const filteredItems = blacklistData?.filter((item: any) => {
        if (statusFilter === 'active' && item.is_active === false) return false;
        if (statusFilter === 'inactive' && item.is_active !== false) return false;
        const search = searchText.toLowerCase();
        return (
            item.name?.toLowerCase().includes(search) ||
            item.reason?.toLowerCase().includes(search) ||
            item.identification?.toLowerCase().includes(search) ||
            item.contact?.toLowerCase().includes(search)
        );
    }) || [];

    const highCount = filteredItems.filter((i: any) => i.threat_level === 'High' || i.threat_level === 'Critical').length;
    const medCount = filteredItems.filter((i: any) => i.threat_level === 'Medium' || i.threat_level === 'Med').length;

    if (isLoading) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color={theme.colors.primary} />
                    <Text style={styles.loadingText}>Loading blacklist...</Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.header}>
                <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
                    <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Blacklist</Text>
                {canManage ? (
                    <TouchableOpacity onPress={() => router.push('/(app)/blacklist/add' as any)} style={styles.headerAddBtn}>
                        <Ionicons name="add" size={24} color={theme.colors.primary} />
                    </TouchableOpacity>
                ) : (
                    <View style={styles.headerAddBtn} />
                )}
            </View>

            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.statsRow}>
                    <View style={styles.statCard}>
                        <Text style={[styles.statCount, { color: theme.colors.text }]}>{filteredItems.length}</Text>
                        <Text style={styles.statLabel}>Total</Text>
                    </View>
                    <View style={styles.statCard}>
                        <Text style={[styles.statCount, { color: '#EF4444' }]}>{highCount}</Text>
                        <Text style={styles.statLabel}>High Risk</Text>
                    </View>
                    <View style={styles.statCard}>
                        <Text style={[styles.statCount, { color: '#F97316' }]}>{medCount}</Text>
                        <Text style={styles.statLabel}>Medium</Text>
                    </View>
                </View>

                <View style={styles.searchBar}>
                    <Ionicons name="search-outline" size={20} color={theme.colors.textSecondary} />
                    <TextInput
                        placeholder="Search by name, ID, contact..."
                        placeholderTextColor={theme.colors.textSecondary}
                        style={styles.searchInput}
                        value={searchText}
                        onChangeText={setSearchText}
                    />
                    {searchText.length > 0 && (
                        <TouchableOpacity onPress={() => setSearchText('')}>
                            <Ionicons name="close-circle" size={20} color={theme.colors.textSecondary} />
                        </TouchableOpacity>
                    )}
                </View>

                <View style={styles.filterRow}>
                    {(['all', 'active', 'inactive'] as const).map((f) => (
                        <TouchableOpacity
                            key={f}
                            style={[styles.filterChip, statusFilter === f && styles.filterChipActive]}
                            onPress={() => setStatusFilter(f)}
                        >
                            <Text style={[styles.filterChipText, statusFilter === f && styles.filterChipTextActive]}>
                                {f === 'all' ? 'All' : f === 'active' ? 'Active' : 'Inactive'}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>

                {filteredItems.length === 0 ? (
                    <View style={styles.emptyState}>
                        <Ionicons name="shield-checkmark-outline" size={56} color={theme.colors.textSecondary} />
                        <Text style={styles.emptyTitle}>No entries found</Text>
                        <Text style={styles.emptyText}>
                            {searchText ? 'Try a different search term' : (canManage ? 'Tap + to add someone to the blacklist' : 'Nobody has been added to the blacklist yet')}
                        </Text>
                    </View>
                ) : (
                    filteredItems.map((item: any) => (
                        <BlacklistCard
                            key={item.id}
                            item={item}
                            theme={theme}
                            styles={styles}
                            canManage={canManage}
                            onView={() => router.push(`/(app)/blacklist/details?id=${item.id}` as any)}
                            onEdit={() => router.push(`/(app)/blacklist/edit?id=${item.id}` as any)}
                            onDelete={() => handleRemove(item.id, item.name || 'Unknown')}
                        />
                    ))
                )}
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    loadingText: { color: theme.colors.text, marginTop: 16, fontSize: 16 },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 12,
    },
    backButton: { padding: 4, marginRight: 12 },
    headerTitle: { flex: 1, fontSize: 22, fontWeight: 'bold', color: theme.colors.text },
    headerAddBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: theme.colors.card,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: theme.colors.border,
    },
    container: { padding: 16, paddingBottom: 40 },
    statsRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
    statCard: {
        flex: 1,
        backgroundColor: theme.colors.card,
        padding: 14,
        borderRadius: 14,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: theme.colors.border,
    },
    statCount: { fontSize: 22, fontWeight: 'bold' },
    statLabel: { color: theme.colors.textSecondary, marginTop: 2, fontSize: 12 },
    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: theme.colors.card,
        borderRadius: 12,
        paddingHorizontal: 14,
        height: 48,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: theme.colors.border,
    },
    searchInput: { flex: 1, height: 48, color: theme.colors.text, marginLeft: 10, fontSize: 15 },
    emptyState: { alignItems: 'center', paddingVertical: 60 },
    emptyTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '600', marginTop: 16 },
    emptyText: { color: theme.colors.textSecondary, fontSize: 14, marginTop: 6, textAlign: 'center' },

    // Card styles
    card: {
        backgroundColor: theme.colors.card,
        borderRadius: 16,
        padding: 16,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: theme.colors.border,
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
    },
    cardHeaderLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    typeIcon: {
        width: 44,
        height: 44,
        borderRadius: 22,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    cardMainInfo: { flex: 1 },
    cardName: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
    cardType: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2, textTransform: 'capitalize' },
    badgeStack: { alignItems: 'flex-end', gap: 4 },
    threatBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
    threatText: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
    statusBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },
    statusBadgeActive: { backgroundColor: '#DCFCE7' },
    statusBadgeInactive: { backgroundColor: theme.colors.background },
    statusBadgeText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
    statusBadgeTextActive: { color: '#16A34A' },
    statusBadgeTextInactive: { color: theme.colors.textSecondary },
    filterRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
    filterChip: {
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 20,
        backgroundColor: theme.colors.card,
        borderWidth: 1,
        borderColor: theme.colors.border,
    },
    filterChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
    filterChipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
    filterChipTextActive: { color: theme.colors.white },
    cardReason: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 18, marginBottom: 10 },
    cardMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 12 },
    metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    metaText: { fontSize: 12, color: theme.colors.textSecondary },
    cardActions: {
        flexDirection: 'row',
        alignItems: 'center',
        borderTopWidth: 1,
        borderTopColor: theme.colors.border,
        paddingTop: 12,
    },
    actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
    actionText: { fontSize: 13, fontWeight: '600' },
    actionDivider: { width: 1, height: 20, backgroundColor: theme.colors.border, marginHorizontal: 16 },
    spacer: { flex: 1 },
});

export default BlacklistItemsScreen;
