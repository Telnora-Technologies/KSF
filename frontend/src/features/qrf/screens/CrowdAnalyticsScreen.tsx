import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import {
  useGetBroadcastsQuery,
  useGetQRFAssignedIncidentsQuery,
  useGetQRFEscalationQueueQuery,
} from '@/src/state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const CrowdAnalyticsScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const STATUS_COLORS: Record<string, string> = {
      Pending: theme.colors.textSecondary,
      Accepted: theme.colors.info,
      EnRoute: theme.colors.warning,
      OnScene: theme.colors.error,
    };
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: assigned, isLoading } = useGetQRFAssignedIncidentsQuery();
    const { data: queue } = useGetQRFEscalationQueueQuery();
    const broadcastCount = broadcasts?.length || 0;

    // Crowd-related incidents only — this screen is specifically about
    // crowd-control response, not every QRF assignment.
    const crowdIncidents = useMemo(
        () => (assigned || []).filter(inc => inc.report_type === 'crowd_control'),
        [assigned]
    );
    const crowdQueue = useMemo(
        () => (queue || []).filter(inc => inc.report_type === 'crowd_control'),
        [queue]
    );

    const statusCounts = useMemo(() => {
        const counts: Record<string, number> = { Pending: crowdQueue.length, Accepted: 0, EnRoute: 0, OnScene: 0 };
        crowdIncidents.forEach(inc => {
            const status = inc.qrf_status || '';
            if (counts[status] !== undefined) counts[status]++;
        });
        return counts;
    }, [crowdIncidents, crowdQueue]);

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Crowd Analytics" subtitle="Crowd Control Response Status" icon="analytics" showBackButton notificationCount={broadcastCount} />

            <View style={styles.statsRow}>
                <StatCard count={crowdIncidents.length} label="Active" color={theme.colors.info} />
                <StatCard count={crowdQueue.length} label="Awaiting Response" color={theme.colors.error} />
                <StatCard count={crowdIncidents.filter(i => i.severity === 'critical').length} label="Critical" color={theme.colors.warning} />
            </View>

            <DashboardSection title="Response Status">
                <View style={styles.chartCard}>
                    {isLoading ? (
                        <ActivityIndicator color={theme.colors.primary} />
                    ) : (
                        Object.entries(statusCounts).map(([status, count]) => (
                            <View key={status} style={styles.statusRow}>
                                <View style={[styles.statusDot, { backgroundColor: STATUS_COLORS[status] }]} />
                                <Text style={styles.statusLabel}>{status}</Text>
                                <Text style={styles.statusCount}>{count}</Text>
                            </View>
                        ))
                    )}
                </View>
            </DashboardSection>

            <DashboardSection title="Active Crowd Incidents">
                {isLoading ? (
                    <ActivityIndicator color={theme.colors.primary} />
                ) : crowdIncidents.length === 0 ? (
                    <Text style={styles.emptyText}>No active crowd-control incidents</Text>
                ) : (
                    crowdIncidents.map(inc => (
                        <View key={inc.id} style={styles.insightCard}>
                            <View style={styles.insightInfo}>
                                <Text style={styles.insightTitle}>{inc.type}</Text>
                                <Text style={styles.insightDesc}>{inc.incident_location?.address || 'Location unknown'}</Text>
                            </View>
                            <StatusBadge label={inc.qrf_status || 'Pending'} type={inc.severity === 'critical' ? 'error' : 'warning'} />
                        </View>
                    ))
                )}
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  chartCard: { backgroundColor: theme.colors.card, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, gap: 14 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  statusLabel: { flex: 1, fontSize: 13, fontWeight: '600', color: theme.colors.text },
  statusCount: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, paddingVertical: 12 },
  insightCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  insightInfo: { flex: 1 },
  insightTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  insightDesc: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
});
export default CrowdAnalyticsScreen;
