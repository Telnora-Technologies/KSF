import React, { useCallback, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    TouchableOpacity,
    RefreshControl,
    Alert,
    Share,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import { useGetComplianceSummaryQuery } from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';

interface SummaryMetric {
    id: string;
    title: string;
    value: string | number;
    subtitle: string;
    status: 'good' | 'warning' | 'critical';
    icon: keyof typeof Ionicons.glyphMap;
}

// C2b: Admin's own org-wide daily summary, reusing the same real
// roster/attendance/incident data M&E's Compliance screen already shows -
// same backend endpoint, same numbers, framed for Admin instead of M&E.
const AdminDailySummaryScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const [refreshing, setRefreshing] = useState(false);

    const {
        data: summary,
        isLoading: isLoadingSummary,
        refetch: refetchSummary,
    } = useGetComplianceSummaryQuery();

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        await refetchSummary();
        setRefreshing(false);
    }, [refetchSummary]);

    const hasData = !!summary?.has_data;
    const resolutionRate = summary && summary.incident_count > 0
        ? (summary.resolved_incident_count / summary.incident_count) * 100
        : null;
    const statusFor = (rate: number): SummaryMetric['status'] =>
        rate >= 90 ? 'good' : rate >= 70 ? 'warning' : 'critical';

    const metrics: SummaryMetric[] = summary && hasData
        ? [
            {
                id: 'deployed',
                title: 'Personnel Deployed',
                value: summary.roster_count,
                subtitle: `Rostered across ${summary.operation_count} active operation${summary.operation_count === 1 ? '' : 's'}`,
                status: 'good',
                icon: 'people',
            },
            {
                id: 'attendance',
                title: 'Attendance',
                value: `${Math.round(summary.attendance_rate)}%`,
                subtitle: `${summary.present_count} of ${summary.roster_count} rostered checked in`,
                status: statusFor(summary.attendance_rate),
                icon: 'checkmark-done',
            },
            {
                id: 'missed',
                title: 'Missed',
                value: summary.missed_count,
                subtitle: `${summary.missed_count} rostered ${summary.missed_count === 1 ? 'person' : 'people'} never checked in`,
                status: summary.missed_count === 0 ? 'good' : summary.missed_count <= 2 ? 'warning' : 'critical',
                icon: 'person-remove',
            },
            {
                id: 'incidents',
                title: 'Incident Resolution',
                value: resolutionRate === null ? 'N/A' : `${Math.round(resolutionRate)}%`,
                subtitle: resolutionRate === null
                    ? 'No incidents reported'
                    : `${summary.resolved_incident_count} of ${summary.incident_count} incidents resolved`,
                status: resolutionRate === null ? 'good' : statusFor(resolutionRate),
                icon: 'alert-circle',
            },
        ]
        : [];

    const buildReportText = () =>
        `Daily Summary\n\n${hasData
            ? metrics.map(m => `${m.title}: ${m.value} (${m.status.toUpperCase()})\n${m.subtitle}`).join('\n\n')
            : 'No data available yet.'}`;

    const handleExportReport = async () => {
        try {
            await Share.share({ title: 'daily-summary.txt', message: buildReportText() });
        } catch {
            Alert.alert('Error', 'Could not export the report.');
        }
    };

    const getStatusColor = (status: SummaryMetric['status']) => {
        switch (status) {
            case 'good': return theme.colors.success;
            case 'warning': return theme.colors.warning;
            case 'critical': return theme.colors.error;
        }
    };

    const renderMetricCard = (item: SummaryMetric) => (
        <View style={[styles.metricCard, { borderLeftColor: getStatusColor(item.status) }]}>
            <View style={styles.metricHeader}>
                <Ionicons name={item.icon} size={24} color={getStatusColor(item.status)} />
                <View style={[styles.statusDot, { backgroundColor: getStatusColor(item.status) }]} />
            </View>
            <Text style={styles.metricValue}>{item.value}</Text>
            <Text style={styles.metricTitle}>{item.title}</Text>
            <Text style={styles.metricSubtitle}>{item.subtitle}</Text>
        </View>
    );

    return (
        <ScreenContainer edges={['top']} scrollable={false}>
            <AppHeader
                title="Daily Summary"
                subtitle="Org-Wide Roster & Attendance"
                icon="bar-chart"
                showBackButton
                userAvatar={user?.avatar}
            />

            <FlatList
                data={[]}
                renderItem={null}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
                style={{ flex: 1 }}
                ListHeaderComponent={
                    <>
                        {isLoadingSummary ? (
                            <DashboardSection title="Today's Numbers">
                                <View style={styles.emptyState}>
                                    <Ionicons name="hourglass-outline" size={48} color={theme.colors.textSecondary} />
                                    <Text style={styles.emptyStateText}>Loading real summary data…</Text>
                                </View>
                            </DashboardSection>
                        ) : hasData ? (
                            <>
                                <View style={styles.statsRow}>
                                    <StatCard
                                        count={metrics[0]?.value ?? 0}
                                        label="Deployed"
                                        color={theme.colors.info}
                                    />
                                    <StatCard
                                        count={`${metrics[1]?.value || '0%'}`}
                                        label="Attendance"
                                        color={theme.colors.success}
                                    />
                                    <StatCard
                                        count={metrics[2]?.value ?? 0}
                                        label="Missed"
                                        color={theme.colors.error}
                                    />
                                </View>

                                <DashboardSection title="Today's Numbers">
                                    <View style={styles.metricsGrid}>
                                        {metrics.map((metric) => (
                                            <View key={metric.id} style={styles.metricWrapper}>
                                                {renderMetricCard(metric)}
                                            </View>
                                        ))}
                                    </View>
                                </DashboardSection>
                            </>
                        ) : (
                            <DashboardSection title="Today's Numbers">
                                <View style={styles.emptyState}>
                                    <Ionicons name="bar-chart-outline" size={48} color={theme.colors.textSecondary} />
                                    <Text style={styles.emptyStateText}>No data available yet</Text>
                                    <Text style={styles.emptyStateSubtext}>This summary appears once there is an active operation with a roster</Text>
                                </View>
                            </DashboardSection>
                        )}

                        <DashboardSection title="Export">
                            <View style={styles.exportRow}>
                                <TouchableOpacity
                                    style={styles.exportBtn}
                                    onPress={handleExportReport}
                                    accessibilityLabel="Export report"
                                    accessibilityRole="button"
                                >
                                    <Ionicons name="download" size={20} color={theme.colors.white} />
                                    <Text style={styles.exportBtnText}>EXPORT REPORT</Text>
                                </TouchableOpacity>
                            </View>
                        </DashboardSection>
                    </>
                }
                contentContainerStyle={{ paddingBottom: 100 }}
            />
        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
    statsRow: {
        flexDirection: 'row',
        gap: 12,
        paddingHorizontal: 20,
        marginTop: -24,
        marginBottom: 16,
    },
    metricsGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 12,
    },
    metricWrapper: {
        width: '48%',
    },
    metricCard: {
        backgroundColor: theme.colors.card,
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderLeftWidth: 4,
    },
    metricHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    statusDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
    },
    metricValue: {
        fontSize: 28,
        fontWeight: '800',
        color: theme.colors.text,
        marginBottom: 4,
    },
    metricTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: theme.colors.text,
        marginBottom: 2,
    },
    metricSubtitle: {
        fontSize: 11,
        color: theme.colors.textSecondary,
    },
    emptyState: {
        alignItems: 'center',
        padding: 32,
        gap: 8,
    },
    emptyStateText: {
        fontSize: 16,
        fontWeight: '600',
        color: theme.colors.text,
        marginTop: 8,
    },
    emptyStateSubtext: {
        fontSize: 13,
        color: theme.colors.textSecondary,
        textAlign: 'center',
    },
    exportRow: {
        flexDirection: 'row',
        gap: 12,
    },
    exportBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: theme.colors.primary,
        padding: 14,
        borderRadius: 12,
    },
    exportBtnText: {
        color: theme.colors.white,
        fontSize: 12,
        fontWeight: '800',
        letterSpacing: 0.5,
    },
});

export default AdminDailySummaryScreen;
