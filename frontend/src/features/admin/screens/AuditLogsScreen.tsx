import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  FlatList,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { AuditLog } from '../../../types';
import { useGetAuditLogsQuery, useGetAllAuditLogsQuery, useGetUsersQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatCard } from '../../shared/components/StatCard';
import { auditActionInfo, auditPersonName, formatAuditWhen, isAuditFailure } from '../auditLabels';

const LogItem = ({ item, styles }: { item: AuditLog, styles: any }) => {
    const theme = useAppTheme();
    const logStyle = auditActionInfo(item.action);
    const actorName = auditPersonName(item.user);
    const targetName = auditPersonName(item.target_user);

    return (
        <View style={[styles.logCard, isAuditFailure(item.action) && { borderColor: theme.colors.error }]}>
            <View style={styles.logHeader}>
                <View style={styles.logMain}>
                    <Ionicons name={logStyle.icon as keyof typeof Ionicons.glyphMap} size={20} color={theme.colors.textSecondary} />
                    <Text style={styles.logTitle}>{logStyle.title}</Text>
                </View>
                <Text style={styles.logTime}>{formatAuditWhen(item.created_at)}</Text>
            </View>
            {actorName && (
                <Text style={styles.logUser}>
                    {actorName}{targetName && item.target_user_id !== item.user_id ? `  ->  ${targetName}` : ''}
                </Text>
            )}
            <Text style={styles.logDetails}>{item.details}</Text>
        </View>
    );
};

const AuditLogsScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);

    // null selectedUserId now means "All Activity" (system-wide feed),
    // rather than an empty/unselected state — previously this screen could
    // only look up one user's history at a time.
    const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const PAGE_SIZE = 25;
    const [page, setPage] = useState(1);

    const { data: users = [] } = useGetUsersQuery();
    const { data: userLogs = [], error: userLogsError, refetch: refetchUserLogs } = useGetAuditLogsQuery(selectedUserId!, {
      skip: selectedUserId === null,
    });
    // "All Activity" is the only feed the backend can actually page through —
    // per-user history (above) has no pagination endpoint, so it stays a
    // single fetch. Resetting to page 1 whenever the selection changes keeps
    // the page number from silently pointing past the end of a shorter,
    // newly-selected result set.
    const { data: allLogsData, error: allLogsError, refetch: refetchAllLogs } = useGetAllAuditLogsQuery({ page, limit: PAGE_SIZE }, {
      skip: selectedUserId !== null,
    });

    const logs = selectedUserId === null ? (allLogsData?.audits ?? []) : userLogs;
    const logsError = selectedUserId === null ? allLogsError : userLogsError;
    const refetch = selectedUserId === null ? refetchAllLogs : refetchUserLogs;
    const totalLogs = allLogsData?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalLogs / PAGE_SIZE));

    useEffect(() => { setPage(1); }, [selectedUserId]);

    useFocusEffect(useCallback(() => { refetch(); }, [selectedUserId, page, refetch]));

    const onRefresh = useCallback(() => {
        setRefreshing(true);
        refetch().finally(() => setRefreshing(false));
    }, [refetch]);

    // A17c: "Failures" used to count only the current page's loaded rows -
    // misleading right next to "Total Actions", which already used the real
    // system-wide number. The single-user feed (below) has no pagination at
    // all, so counting its own loaded rows is still the real total there.
    const stats = useMemo(() => ({
        total: selectedUserId === null ? totalLogs : logs.length,
        failed: selectedUserId === null
            ? (allLogsData?.failed_total ?? 0)
            : logs.filter((l: AuditLog) => isAuditFailure(l.action)).length,
    }), [logs, totalLogs, selectedUserId, allLogsData]);

    return (
        <ScreenContainer edges={['top']} scrollable={false}>
            <AppHeader title="Audit & Logs" subtitle="Force Activity Trail" icon="server" showBackButton userAvatar={user?.avatar} />

            <View style={styles.statsContainer}>
                <StatCard count={stats.total} label="Total Actions" color={theme.colors.info} />
                <StatCard count={stats.failed} label="Failures" color={theme.colors.error} />
                <StatCard count={logs.length} label="On This Page" color={theme.colors.success} />
            </View>

            <View style={styles.userSelector}>
                <Text style={styles.selectorTitle}>Select Personnel</Text>
                <FlatList
                    data={users}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    keyExtractor={(item) => item.id.toString()}
                    ListHeaderComponent={
                        <TouchableOpacity
                            style={[styles.userCard, selectedUserId === null && styles.userCardSelected]}
                            onPress={() => setSelectedUserId(null)}
                            accessibilityLabel="Show all activity"
                            accessibilityRole="button"
                        >
                            <View style={styles.allActivityIcon}>
                                <Ionicons name="globe-outline" size={22} color={theme.colors.primary} />
                            </View>
                            <Text style={styles.userName} numberOfLines={1}>All Activity</Text>
                        </TouchableOpacity>
                    }
                    renderItem={({ item }) => (
                        <TouchableOpacity
                            style={[styles.userCard, selectedUserId === parseInt(item.id, 10) && styles.userCardSelected]}
                            onPress={() => setSelectedUserId(parseInt(item.id, 10))}
                            accessibilityLabel={`Show activity for ${item.name}`}
                            accessibilityRole="button"
                        >
                            <Image source={{ uri: item.avatar }} style={styles.userAvatar} />
                            <Text style={styles.userName} numberOfLines={1}>{item.name}</Text>
                        </TouchableOpacity>
                    )}
                    contentContainerStyle={{ paddingHorizontal: 20 }}
                />
            </View>

            <FlatList
                data={logs}
                renderItem={({ item }) => <LogItem item={item} styles={styles} />}
                keyExtractor={(item) => item.id.toString()}
                contentContainerStyle={{ padding: 20, paddingBottom: 100 }}
                ListEmptyComponent={() => (
                    <View style={styles.empty}>
                        <Ionicons name={logsError ? "cloud-offline-outline" : "document-text-outline"} size={48} color={theme.colors.textSecondary} />
                        <Text style={styles.emptyText}>{logsError ? "Failed to load activity. Pull down to retry." : "No activity found"}</Text>
                    </View>
                )}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            />

            {selectedUserId === null && totalLogs > 0 && (
                <View style={styles.paginationRow}>
                    <TouchableOpacity
                        style={[styles.pageBtn, page <= 1 && styles.pageBtnDisabled]}
                        onPress={() => setPage(p => Math.max(1, p - 1))}
                        disabled={page <= 1}
                        accessibilityLabel="Previous page"
                        accessibilityRole="button"
                    >
                        <Ionicons name="chevron-back" size={18} color={page <= 1 ? theme.colors.textSecondary : theme.colors.primary} />
                        <Text style={[styles.pageBtnText, page <= 1 && { color: theme.colors.textSecondary }]}>Previous</Text>
                    </TouchableOpacity>
                    <Text style={styles.pageIndicator}>Page {page} of {totalPages} ({totalLogs} total)</Text>
                    <TouchableOpacity
                        style={[styles.pageBtn, page >= totalPages && styles.pageBtnDisabled]}
                        onPress={() => setPage(p => Math.min(totalPages, p + 1))}
                        disabled={page >= totalPages}
                        accessibilityLabel="Next page"
                        accessibilityRole="button"
                    >
                        <Text style={[styles.pageBtnText, page >= totalPages && { color: theme.colors.textSecondary }]}>Next</Text>
                        <Ionicons name="chevron-forward" size={18} color={page >= totalPages ? theme.colors.textSecondary : theme.colors.primary} />
                    </TouchableOpacity>
                </View>
            )}
        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
    statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
    userSelector: { marginBottom: 10 },
    selectorTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.text, marginHorizontal: 20, marginBottom: 12, textTransform: 'uppercase', letterSpacing: 1 },
    userCard: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 12, alignItems: 'center', marginRight: 12, borderWidth: 1, borderColor: theme.colors.border, width: 90 },
    // Primary-tinted selection wash - no semantic token for a translucent tint exists,
    // so this stays a literal already branched on theme.isDark for both modes.
    userCardSelected: { borderColor: theme.colors.primary, backgroundColor: theme.isDark ? 'rgba(74, 92, 255, 0.1)' : '#F0F2FF' },
    userAvatar: { width: 44, height: 44, borderRadius: 22, marginBottom: 8 },
    // Same primary-tint pairing as userCardSelected above, just a stronger tint for the icon chip.
    allActivityIcon: { width: 44, height: 44, borderRadius: 22, marginBottom: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.isDark ? 'rgba(74, 92, 255, 0.15)' : '#EEF0FF' },
    userName: { fontSize: 11, fontWeight: '700', color: theme.colors.text, textAlign: 'center' },
    logCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border },
    logHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    logMain: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    logTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
    logTime: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600' },
    logUser: { fontSize: 12, fontWeight: '700', color: theme.colors.primary, marginBottom: 4 },
    logDetails: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 18 },
    logFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.colors.border },
    detailBtn: { fontSize: 11, fontWeight: '800', color: theme.colors.primary, letterSpacing: 0.5 },
    empty: { alignItems: 'center', marginTop: 40, gap: 12 },
    emptyText: { color: theme.colors.textSecondary, fontWeight: '600' },
    paginationRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: 1, borderTopColor: theme.colors.border },
    pageBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 8 },
    pageBtnDisabled: { opacity: 0.5 },
    pageBtnText: { color: theme.colors.primary, fontWeight: '700', fontSize: 13 },
    pageIndicator: { color: theme.colors.textSecondary, fontSize: 12, fontWeight: '600' },
});
export default AuditLogsScreen;
