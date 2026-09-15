import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User, AuditLog } from '../../../types';
import { useGetAuditLogsQuery, useGetAllAuditLogsQuery, useGetUsersQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const LogItem = ({ item, styles, showUser }: { item: AuditLog, styles: any, showUser?: boolean }) => {
    const actionMap: { [key: string]: { title: string; icon: keyof typeof Ionicons.glyphMap; type: any; } } = {
        login: { title: 'Logged In', icon: 'log-in', type: 'success' },
        edit_unit: { title: 'Unit Edited', icon: 'create', type: 'warning' },
        view: { title: 'Viewed Data', icon: 'eye', type: 'info' },
        login_failed: { title: 'Login Failed', icon: 'alert-circle', type: 'error' },
        default: { title: 'System Action', icon: 'settings', type: 'neutral' }
    };
    const logStyle = actionMap[item.action] || actionMap.default;
    const userName = item.user ? [item.user.firstname, item.user.lastname].filter(Boolean).join(' ') : null;

    return (
        <View style={[styles.logCard, item.action.includes('failed') && { borderColor: '#EF4444' }]}>
            <View style={styles.logHeader}>
                <View style={styles.logMain}>
                    <Ionicons name={logStyle.icon} size={20} color="#6B7280" />
                    <Text style={styles.logTitle}>{logStyle.title}</Text>
                </View>
                <Text style={styles.logTime}>{new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
            </View>
            {showUser && userName && <Text style={styles.logUser}>{userName}</Text>}
            <Text style={styles.logDetails}>{item.details}</Text>
            <View style={styles.logFooter}>
                <StatusBadge label={item.action.replace(/_/g, ' ')} type={logStyle.type} />
            </View>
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

    const { data: users = [], isLoading: isLoadingUsers } = useGetUsersQuery();
    const { data: userLogs = [], isLoading: isLoadingUserLogs, refetch: refetchUserLogs } = useGetAuditLogsQuery(selectedUserId!, {
      skip: selectedUserId === null,
    });
    // "All Activity" is the only feed the backend can actually page through —
    // per-user history (above) has no pagination endpoint, so it stays a
    // single fetch. Resetting to page 1 whenever the selection changes keeps
    // the page number from silently pointing past the end of a shorter,
    // newly-selected result set.
    const { data: allLogsData, isLoading: isLoadingAllLogs, refetch: refetchAllLogs } = useGetAllAuditLogsQuery({ page, limit: PAGE_SIZE }, {
      skip: selectedUserId !== null,
    });

    const logs = selectedUserId === null ? (allLogsData?.audits ?? []) : userLogs;
    const isLoadingLogs = selectedUserId === null ? isLoadingAllLogs : isLoadingUserLogs;
    const refetch = selectedUserId === null ? refetchAllLogs : refetchUserLogs;
    const totalLogs = allLogsData?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalLogs / PAGE_SIZE));

    useEffect(() => { setPage(1); }, [selectedUserId]);

    useFocusEffect(useCallback(() => { refetch(); }, [selectedUserId, page, refetch]));

    const onRefresh = useCallback(() => {
        setRefreshing(true);
        refetch().finally(() => setRefreshing(false));
    }, [refetch]);

    const stats = useMemo(() => ({
        total: selectedUserId === null ? totalLogs : logs.length,
        failed: logs.filter((l: AuditLog) => l.action.includes('failed')).length,
    }), [logs, totalLogs, selectedUserId]);

    return (
        <ScreenContainer edges={['top']} scrollable={false}>
            <AppHeader title="Audit & Logs" subtitle="Force Activity Trail" icon="server" showBackButton userAvatar={user?.avatar} />

            <View style={styles.statsContainer}>
                <StatCard count={stats.total} label="Total Actions" color="#3B82F6" />
                <StatCard count={stats.failed} label="Failures" color="#EF4444" />
                <StatCard count={logs.length} label="On This Page" color="#10B981" />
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
                renderItem={({ item }) => <LogItem item={item} styles={styles} showUser={selectedUserId === null} />}
                keyExtractor={(item) => item.id.toString()}
                contentContainerStyle={{ padding: 20, paddingBottom: 100 }}
                ListEmptyComponent={() => (
                    <View style={styles.empty}>
                        <Ionicons name="document-text-outline" size={48} color="#9CA3AF" />
                        <Text style={styles.emptyText}>No activity found</Text>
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
                    >
                        <Ionicons name="chevron-back" size={18} color={page <= 1 ? theme.colors.textSecondary : theme.colors.primary} />
                        <Text style={[styles.pageBtnText, page <= 1 && { color: theme.colors.textSecondary }]}>Previous</Text>
                    </TouchableOpacity>
                    <Text style={styles.pageIndicator}>Page {page} of {totalPages} ({totalLogs} total)</Text>
                    <TouchableOpacity
                        style={[styles.pageBtn, page >= totalPages && styles.pageBtnDisabled]}
                        onPress={() => setPage(p => Math.min(totalPages, p + 1))}
                        disabled={page >= totalPages}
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
    userCardSelected: { borderColor: theme.colors.primary, backgroundColor: theme.isDark ? 'rgba(74, 92, 255, 0.1)' : '#F0F2FF' },
    userAvatar: { width: 44, height: 44, borderRadius: 22, marginBottom: 8 },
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
