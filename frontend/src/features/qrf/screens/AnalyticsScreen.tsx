import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  useGetBroadcastsQuery,
  useGetQRFAssignedIncidentsQuery,
  useGetQRFEscalationQueueQuery,
  useGetClosedTodayIncidentsQuery,
} from '@/src/state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';

const QRFAnalyticsScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const SEVERITY_COLORS: Record<string, string> = {
      critical: theme.colors.error,
      moderate: theme.colors.warning,
      minor: theme.colors.success,
    };
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: assigned, isLoading: assignedLoading } = useGetQRFAssignedIncidentsQuery();
    const { data: queue } = useGetQRFEscalationQueueQuery();
    const { data: closedToday, isLoading: closedLoading } = useGetClosedTodayIncidentsQuery();
    const broadcastCount = broadcasts?.length || 0;

    const severityCounts = useMemo(() => {
        const counts: Record<string, number> = { critical: 0, moderate: 0, minor: 0 };
        (assigned || []).forEach(inc => {
            const key = (inc.severity || '').toLowerCase();
            if (counts[key] !== undefined) counts[key]++;
        });
        return counts;
    }, [assigned]);

    const totalActive = assigned?.length || 0;

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Force Analytics" subtitle="QRF Operational Overview" icon="analytics" showBackButton userAvatar={undefined} notificationCount={broadcastCount} />

            <View style={styles.statsRow}>
                <StatCard count={totalActive} label="Active Incidents" color={theme.colors.info} />
                <StatCard count={queue?.length || 0} label="Escalation Queue" color={theme.colors.error} />
                <StatCard count={closedToday?.length || 0} label="Closed Today" color={theme.colors.success} />
            </View>

            <DashboardSection title="Severity Breakdown">
                <View style={styles.chartCard}>
                    {assignedLoading ? (
                        <ActivityIndicator color={theme.colors.primary} />
                    ) : totalActive === 0 ? (
                        <Text style={styles.emptyText}>No active incidents right now</Text>
                    ) : (
                        (['critical', 'moderate', 'minor'] as const).map(sev => {
                            const count = severityCounts[sev];
                            const pct = totalActive > 0 ? (count / totalActive) * 100 : 0;
                            return (
                                <View key={sev} style={styles.barRow}>
                                    <Text style={styles.barLabel}>{sev.toUpperCase()}</Text>
                                    <View style={styles.barTrack}>
                                        <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: SEVERITY_COLORS[sev] }]} />
                                    </View>
                                    <Text style={styles.barCount}>{count}</Text>
                                </View>
                            );
                        })
                    )}
                </View>
            </DashboardSection>

            <DashboardSection title="Recent Closures">
                {closedLoading ? (
                    <ActivityIndicator color={theme.colors.primary} />
                ) : !closedToday || closedToday.length === 0 ? (
                    <Text style={styles.emptyText}>No incidents closed today yet</Text>
                ) : (
                    closedToday.slice(0, 5).map(({ incident, response_duration }) => (
                        <View key={incident.id} style={styles.insightCard}>
                            <Ionicons name="checkmark-done-circle" size={22} color={theme.colors.success} />
                            <View style={{ flex: 1, marginLeft: 12 }}>
                                <Text style={styles.insightTitle}>{incident.type}</Text>
                                <Text style={styles.insightDesc}>Response time: {response_duration}</Text>
                            </View>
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
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  barLabel: { width: 64, fontSize: 10, fontWeight: '800', color: theme.colors.textSecondary, letterSpacing: 0.5 },
  barTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: theme.colors.border, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 },
  barCount: { width: 20, textAlign: 'right', fontSize: 13, fontWeight: '700', color: theme.colors.text },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, paddingVertical: 12 },
  insightCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  insightTitle: { fontSize: 13, fontWeight: '800', color: theme.colors.text },
  insightDesc: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
});

export default QRFAnalyticsScreen;
