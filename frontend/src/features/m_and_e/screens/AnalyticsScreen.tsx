import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    ActivityIndicator,
    Alert,
    Share
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import {
    useGetBroadcastsQuery,
    useGetIncidentsQuery,
    useGetRecurringRiskPatternsQuery,
    useCreateBroadcastMutation,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { TourTarget } from '../../tutor/TourTarget'

const MEAnalyticsScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user, selectedRole } = useSelector((state: RootState) => state.auth);
    // M&E sends their written assessment TO the Admin, so the Admin does not see that box.
    const isAdminView = selectedRole === 'admin';
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: incidents } = useGetIncidentsQuery();
    const { data: riskPatterns, isLoading: riskLoading } = useGetRecurringRiskPatternsQuery();
    const [createBroadcast, { isLoading: isSendingToAdmin }] = useCreateBroadcastMutation();
    const [assessmentNote, setAssessmentNote] = useState('');

    const stats = React.useMemo(() => {
        if (!incidents) return { rate: '0%', avg: 'N/A', total: 0, escalationRate: '0%' };
        const resolved = incidents.filter(i => ['closed', 'resolved'].includes(String(i.status).toLowerCase())).length;
        const escalated = incidents.filter(i => i.severity === 'critical').length;
        const responseTimes = incidents
            .filter(i => i.time_accepted)
            .map(i => (new Date(i.time_accepted!).getTime() - new Date(i.created_at).getTime()) / 60000)
            .filter(m => m >= 0);
        const avgMinutes = responseTimes.length > 0
            ? responseTimes.reduce((sum, m) => sum + m, 0) / responseTimes.length
            : null;
        return {
            rate: incidents.length > 0 ? `${Math.round((resolved / incidents.length) * 100)}%` : '0%',
            avg: avgMinutes !== null ? `${avgMinutes.toFixed(1)}m` : 'N/A',
            total: incidents.length,
            escalationRate: incidents.length > 0 ? `${Math.round((escalated / incidents.length) * 100)}%` : '0%',
        };
    }, [incidents]);

    const zoneFrequency = React.useMemo(() => {
        if (!incidents) return [];
        const zoneMap: Record<string, number> = {};
        incidents.forEach((i) => {
            // Unlike the backend's rising-zone grouping (risk_pattern_usecase.go),
            // which deliberately drops incidents with no region — an "Unknown is
            // rising" alert isn't actionable — this chart is meant to be a
            // complete breakdown of every incident, so it buckets the same
            // incidents under 'Unknown' instead of dropping them. That keeps this
            // chart's total reconciled with the "Total Incidents" stat above it.
            const zone = i.incident_location?.region || i.incident_location?.address || 'Unknown';
            zoneMap[zone] = (zoneMap[zone] || 0) + 1;
        });
        return Object.entries(zoneMap)
            .map(([zone, count]) => ({ zone, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 8);
    }, [incidents]);

    const escapeCsv = (val: unknown): string => {
        const s = String(val ?? '');
        return (s.includes(',') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const handleExportCsv = async () => {
        if (!incidents || incidents.length === 0) {
            Alert.alert('No Data', 'There are no incidents to export.');
            return;
        }
        const headers = ['ID', 'Type', 'Severity', 'Status', 'Created At', 'Zone'];
        const rows = incidents.map(i => [i.id, i.type, i.severity, i.status, i.created_at, i.incident_location?.region || i.incident_location?.address || 'Unknown']);
        const csv = [headers, ...rows].map(r => r.map(escapeCsv).join(',')).join('\n');
        try {
            await Share.share({ title: 'analytics-incidents.csv', message: csv });
        } catch {
            Alert.alert('Error', 'Could not export the data.');
        }
    };

    // C7d: the same real numbers this screen already shows, compiled into one
    // report - shared with the buildAssessmentReport below (which adds M&E's
    // own written note) rather than duplicating this text in two places.
    const buildStatsSummary = () =>
        `Resolution Rate: ${stats.rate}\nAvg Response Time: ${stats.avg}\nTotal Incidents: ${stats.total}\nEscalation Rate: ${stats.escalationRate}\n\nTop Zones:\n${zoneFrequency.map(z => `- ${z.zone}: ${z.count}`).join('\n') || 'No zone data available'}\n\nRising Zones (14 days):\n${(riskPatterns?.rising_zones || []).map(z => `- ${z.region}: ${z.current_week_count} this week vs ${z.previous_week_count} last week`).join('\n') || 'None'}\n\nRepeat Subjects (30 days):\n${(riskPatterns?.repeat_subjects || []).map(s => `- ${s.subject} (${s.subject_type}): ${s.count} incidents`).join('\n') || 'None'}`;

    const handleExportSummary = async () => {
        const summary = `M&E Analytics Summary\n\n${buildStatsSummary()}`;
        try {
            await Share.share({ title: 'analytics-summary.txt', message: summary });
        } catch {
            Alert.alert('Error', 'Could not export the summary.');
        }
    };

    // C7d: M&E's real "intelligence report to Admin" - the same real numbers
    // above, plus M&E's own written assessment, sent inside the app rather
    // than only ever exported out to an external share sheet. Matches
    // Gideon's own end-of-operation report: real data auto-pulled, a real
    // person's judgment required alongside it, sent as a scoped broadcast.
    const handleSendToAdmin = async () => {
        if (!assessmentNote.trim()) {
            Alert.alert('Assessment Required', 'Add a short written assessment before sending to Admin.');
            return;
        }
        const report = `M&E Intelligence Report\n\nAssessment:\n${assessmentNote.trim()}\n\n${buildStatsSummary()}`;
        try {
            await createBroadcast({
                title: 'M&E Intelligence Report',
                type: 'text',
                message: report,
                targets: [{ role_name: 'admin' }],
            }).unwrap();
            setAssessmentNote('');
            Alert.alert('Sent', 'Intelligence report sent to Admin.');
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to send the report to Admin.');
        }
    };

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Analytics" subtitle="Force Efficiency Metrics" icon="analytics" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

            <View style={styles.statsContainer}>
                <View style={styles.statsRow}>
                    <StatCard count={stats.rate} label="Resolved or closed" color={theme.colors.success} />
                    <StatCard count={stats.avg} label="Avg time to accept" color={theme.colors.info} />
                </View>
                <View style={styles.statsRow}>
                    <StatCard count={stats.total} label="Total Incidents" color={theme.colors.warning} />
                    <StatCard count={stats.escalationRate} label="Critical incidents" color={theme.colors.error} />
                </View>
            </View>

            <DashboardSection title="Zone-Based Incident Frequency">
                <View style={styles.chartCard}>
                    <TourTarget id="analytics.hotspots">
                    <Text style={styles.chartTitle}>INCIDENT HOTSPOTS</Text>
                    </TourTarget>
                    {zoneFrequency.length > 0 ? zoneFrequency.map((z, i) => {
                        const maxCount = zoneFrequency[0]?.count || 1;
                        return (
                            <View key={i} style={styles.unitRow}>
                                <Text style={styles.unitName} numberOfLines={1}>{z.zone}</Text>
                                <View style={styles.barBg}>
                                    <View style={[styles.barFill, { width: `${(z.count / maxCount) * 100}%`, backgroundColor: theme.colors.error }]} />
                                </View>
                                <Text style={styles.unitVal}>{z.count}</Text>
                            </View>
                        );
                    }) : (
                        <Text style={[styles.chartTitle, { marginBottom: 0 }]}>No zone data available</Text>
                    )}
                </View>
            </DashboardSection>

            <DashboardSection title="Recurring Risk Patterns">
                <View style={styles.chartCard}>
                    <Text style={styles.chartTitle}>RISING INCIDENT ZONES (LAST 14 DAYS)</Text>
                    {riskLoading ? (
                        <ActivityIndicator color={theme.colors.primary} />
                    ) : riskPatterns && riskPatterns.rising_zones.length > 0 ? (
                        riskPatterns.rising_zones.map((z, i) => (
                            <View key={i} style={styles.riskRow}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.riskSubject}>{z.region}</Text>
                                    <Text style={styles.riskDetail}>
                                        This week: {z.current_week_count} · Last week: {z.previous_week_count}
                                    </Text>
                                </View>
                                <StatusBadge label="RISING" type="error" />
                            </View>
                        ))
                    ) : (
                        <Text style={[styles.chartTitle, { marginBottom: 0 }]}>No zone is trending upward right now.</Text>
                    )}
                </View>

                <View style={[styles.chartCard, { marginTop: 12 }]}>
                    <Text style={styles.chartTitle}>REPEAT SUBJECTS (LAST 30 DAYS)</Text>
                    <Text style={styles.riskHint}>
                        Same person or vehicle appearing across 3+ separate incidents. Review before acting — this is a suggestion, not an automatic blacklist.
                    </Text>
                    {riskLoading ? (
                        <ActivityIndicator color={theme.colors.primary} />
                    ) : riskPatterns && riskPatterns.repeat_subjects.length > 0 ? (
                        riskPatterns.repeat_subjects.map((s, i) => (
                            <View key={i} style={styles.riskRow}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.riskSubject}>{s.subject}</Text>
                                    <Text style={styles.riskDetail}>
                                        {s.subject_type === 'vehicle' ? 'Vehicle' : 'Person'} · {s.count} incidents
                                    </Text>
                                </View>
                                <TouchableOpacity
                                    style={styles.reviewBtn}
                                    onPress={() => router.push('/(app)/blacklist/add')}
                                    accessibilityLabel={`Suggest review for ${s.subject}`}
                                    accessibilityRole="button"
                                >
                                    <Text style={styles.reviewBtnText}>Suggest Review</Text>
                                </TouchableOpacity>
                            </View>
                        ))
                    ) : (
                        <Text style={[styles.chartTitle, { marginBottom: 0 }]}>No repeat subjects found.</Text>
                    )}
                </View>
            </DashboardSection>

            {!isAdminView && (
            <DashboardSection title="Send Intelligence Report to Admin">
                <View style={styles.chartCard}>
                    <Text style={styles.riskHint}>
                        Add your own read on the numbers above - Admin sees this note alongside the real figures, not just the raw data.
                    </Text>
                    <TextInput
                        style={styles.assessmentInput}
                        value={assessmentNote}
                        onChangeText={setAssessmentNote}
                        placeholder="e.g. Zone 3 incidents are trending up - recommend extra patrols this week..."
                        placeholderTextColor={theme.colors.textSecondary}
                        multiline
                    />
                    <TouchableOpacity
                        style={[styles.exportBtn, { flexDirection: 'row', gap: 8 }, isSendingToAdmin && { opacity: 0.6 }]}
                        onPress={handleSendToAdmin}
                        disabled={isSendingToAdmin}
                        accessibilityLabel="Send intelligence report to Admin"
                        accessibilityRole="button"
                    >
                        {isSendingToAdmin ? (
                            <ActivityIndicator color={theme.colors.primary} />
                        ) : (
                            <>
                                <Ionicons name="send" size={18} color={theme.colors.primary} />
                                <Text style={styles.exportText}>SEND TO ADMIN</Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>
            </DashboardSection>
            )}

            <DashboardSection title="Export Insights">
                <View style={styles.exportGrid}>
                    <TouchableOpacity
                        style={styles.exportBtn}
                        onPress={handleExportSummary}
                        accessibilityLabel="Export summary"
                        accessibilityRole="button"
                    >
                        <Ionicons name="document-text" size={24} color={theme.colors.error} />
                        <Text style={styles.exportText}>SUMMARY</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.exportBtn}
                        onPress={handleExportCsv}
                        accessibilityLabel="Export raw CSV"
                        accessibilityRole="button"
                    >
                        <Ionicons name="stats-chart" size={24} color={theme.colors.success} />
                        <Text style={styles.exportText}>RAW CSV</Text>
                    </TouchableOpacity>
                </View>
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { paddingHorizontal: 20, marginTop: -24, marginBottom: 20, gap: 12 },
  statsRow: { flexDirection: 'row', gap: 12 },
  chartCard: { backgroundColor: theme.colors.card, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border },
  chartTitle: { fontSize: 10, fontWeight: '900', color: theme.colors.textSecondary, letterSpacing: 1, marginBottom: 20 },
  unitRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, gap: 12 },
  unitName: { width: 80, fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary },
  barBg: { flex: 1, height: 6, backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : theme.colors.border, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  unitVal: { width: 35, fontSize: 11, fontWeight: '800', color: theme.colors.text, textAlign: 'right' },
  exportGrid: { flexDirection: 'row', gap: 12 },
  exportBtn: { flex: 1, backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, alignItems: 'center', gap: 8, borderWidth: 1, borderColor: theme.colors.border },
  exportText: { fontSize: 10, fontWeight: '800', color: theme.colors.textSecondary },
  riskHint: { fontSize: 11, color: theme.colors.textSecondary, marginBottom: 14, lineHeight: 16 },
  assessmentInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: theme.colors.text,
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: 12,
  },
  riskRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: theme.colors.border, gap: 10 },
  riskSubject: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  riskDetail: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  reviewBtn: { backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.primary, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  reviewBtnText: { fontSize: 11, fontWeight: '700', color: theme.colors.primary },
});

export default MEAnalyticsScreen;
