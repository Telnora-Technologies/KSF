import React, { useCallback, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    TouchableOpacity,
    RefreshControl,
    Alert,
    Share
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import {
    useGetIncidentsQuery,
    useCreateBroadcastMutation,
    useGetComplianceSummaryQuery,
} from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';

interface ComplianceMetric {
    id: string;
    title: string;
    value: string | number;
    subtitle: string;
    status: 'good' | 'warning' | 'critical';
    icon: keyof typeof Ionicons.glyphMap;
}

const MEComplianceScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const [refreshing, setRefreshing] = useState(false);

    const { refetch: refetchIncidents } = useGetIncidentsQuery();
    const {
        data: summary,
        isLoading: isLoadingSummary,
        refetch: refetchSummary,
    } = useGetComplianceSummaryQuery();
    const [createBroadcast, { isLoading: isSending }] = useCreateBroadcastMutation();

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        await Promise.all([refetchIncidents(), refetchSummary()]);
        setRefreshing(false);
    }, [refetchIncidents, refetchSummary]);

    // C2b: real, roster/operation-based numbers - across every currently
    // active operation, how many rostered people actually checked in and how
    // incidents on those operations are being handled. Replaces the old
    // units-based report this screen used to read from (G6/C2c: units were
    // fully retired, nothing was left to read). hasUnitData now reflects
    // whether there's genuinely any active operation to measure, not a
    // permanently-false placeholder.
    const hasUnitData = !!summary?.has_data;
    const resolutionRate = summary && summary.incident_count > 0
        ? (summary.resolved_incident_count / summary.incident_count) * 100
        : null;
    const statusFor = (rate: number): ComplianceMetric['status'] =>
        rate >= 90 ? 'good' : rate >= 70 ? 'warning' : 'critical';

    const metrics: ComplianceMetric[] = summary && hasUnitData
        ? [
            {
                id: 'compliance',
                title: 'Compliance',
                value: `${Math.round(summary.compliance_score)}%`,
                subtitle: `Blend of attendance and incident handling across ${summary.operation_count} active operation${summary.operation_count === 1 ? '' : 's'}`,
                status: statusFor(summary.compliance_score),
                icon: 'shield-checkmark',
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
                id: 'attendance',
                title: 'Attendance',
                value: `${Math.round(summary.attendance_rate)}%`,
                subtitle: `${summary.present_count} of ${summary.roster_count} rostered checked in`,
                status: statusFor(summary.attendance_rate),
                icon: 'checkmark-done',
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
        `M&E Compliance Report\n\n${hasUnitData
            ? metrics.map(m => `${m.title}: ${m.value} (${m.status.toUpperCase()})\n${m.subtitle}`).join('\n\n')
            : 'No data available yet.'}`;

    const handleExportReport = async () => {
        try {
            await Share.share({ title: 'compliance-report.txt', message: buildReportText() });
        } catch {
            Alert.alert('Error', 'Could not export the report.');
        }
    };

    const handleSendToAdmin = async () => {
        try {
            await createBroadcast({
                title: 'M&E Compliance Assessment',
                type: 'text',
                message: buildReportText(),
                targets: [{ role_name: 'admin' }],
            }).unwrap();
            Alert.alert('Sent', 'Compliance assessment sent to Admin.');
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to send assessment to Admin.');
        }
    };

    const getStatusColor = (status: 'good' | 'warning' | 'critical') => {
        switch (status) {
            case 'good': return theme.colors.success;
            case 'warning': return theme.colors.warning;
            case 'critical': return theme.colors.error;
        }
    };

    const renderMetricCard = ({ item }: { item: ComplianceMetric }) => (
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
                title="Compliance" 
                subtitle="Operational Metrics" 
                icon="shield-checkmark" 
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
                            <DashboardSection title="Compliance Metrics">
                                <View style={styles.emptyState}>
                                    <Ionicons name="hourglass-outline" size={48} color={theme.colors.textSecondary} />
                                    <Text style={styles.emptyStateText}>Loading real compliance data…</Text>
                                </View>
                            </DashboardSection>
                        ) : hasUnitData ? (
                            <>
                                {/* Stats Summary */}
                                <View style={styles.statsRow}>
                                    <StatCard
                                        count={`${metrics[0]?.value || '0%'}`}
                                        label="Compliance"
                                        color={theme.colors.success}
                                    />
                                    <StatCard
                                        count={metrics[1]?.value || 0}
                                        label="Missed"
                                        color={theme.colors.error}
                                    />
                                    <StatCard
                                        count={`${metrics[2]?.value || '0%'}`}
                                        label="Attendance"
                                        color={theme.colors.info}
                                    />
                                </View>

                                {/* Compliance Metrics Grid */}
                                <DashboardSection title="Compliance Metrics">
                                    <View style={styles.metricsGrid}>
                                        {metrics.map((metric) => (
                                            <View key={metric.id} style={styles.metricWrapper}>
                                                {renderMetricCard({ item: metric })}
                                            </View>
                                        ))}
                                    </View>
                                </DashboardSection>
                            </>
                        ) : (
                            // C2b: this is real now - genuinely no active operation exists
                            // to measure right now, not a permanent placeholder.
                            <DashboardSection title="Compliance Metrics">
                                <View style={styles.emptyState}>
                                    <Ionicons name="bar-chart-outline" size={48} color={theme.colors.textSecondary} />
                                    <Text style={styles.emptyStateText}>No data available yet</Text>
                                    <Text style={styles.emptyStateSubtext}>Compliance metrics appear here once there is an active operation with a roster</Text>
                                </View>
                            </DashboardSection>
                        )}

                        {/* SOP Visibility */}
                        <DashboardSection title="SOP Documents">
                            <View style={styles.emptyState}>
                                <Ionicons name="document-text-outline" size={48} color={theme.colors.textSecondary} />
                                <Text style={styles.emptyStateText}>No documents available</Text>
                                <Text style={styles.emptyStateSubtext}>SOP documents will appear here when added</Text>
                            </View>
                        </DashboardSection>

                        {/* Export Section */}
                        <DashboardSection title="Export Reports">
                            <View style={styles.exportRow}>
                                <TouchableOpacity
                                    style={styles.exportBtn}
                                    onPress={handleExportReport}
                                    accessibilityLabel="Export Report"
                                    accessibilityRole="button"
                                >
                                    <Ionicons name="download" size={20} color={theme.colors.white} />
                                    <Text style={styles.exportBtnText}>EXPORT REPORT</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.exportBtn, styles.sendBtn, isSending && { opacity: 0.6 }]}
                                    onPress={handleSendToAdmin}
                                    disabled={isSending}
                                    accessibilityLabel={isSending ? 'Sending compliance assessment to Admin' : 'Send to Admin'}
                                    accessibilityRole="button"
                                >
                                    <Ionicons name="send" size={20} color={theme.colors.white} />
                                    <Text style={styles.exportBtnText}>{isSending ? 'SENDING...' : 'SEND TO ADMIN'}</Text>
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
        marginBottom: 16 
    },
    metricsGrid: { 
        flexDirection: 'row', 
        flexWrap: 'wrap', 
        gap: 12 
    },
    metricWrapper: { 
        width: '48%' 
    },
    metricCard: { 
        backgroundColor: theme.colors.card, 
        borderRadius: 16, 
        padding: 16, 
        borderWidth: 1, 
        borderColor: theme.colors.border,
        borderLeftWidth: 4 
    },
    metricHeader: { 
        flexDirection: 'row', 
        justifyContent: 'space-between', 
        alignItems: 'center', 
        marginBottom: 12 
    },
    statusDot: { 
        width: 8, 
        height: 8, 
        borderRadius: 4 
    },
    metricValue: { 
        fontSize: 28, 
        fontWeight: '800', 
        color: theme.colors.text, 
        marginBottom: 4 
    },
    metricTitle: { 
        fontSize: 14, 
        fontWeight: '700', 
        color: theme.colors.text, 
        marginBottom: 2 
    },
    metricSubtitle: { 
        fontSize: 11, 
        color: theme.colors.textSecondary 
    },
    emptyState: {
        alignItems: 'center',
        padding: 32,
        gap: 8
    },
    emptyStateText: {
        fontSize: 16,
        fontWeight: '600',
        color: theme.colors.text,
        marginTop: 8
    },
    emptyStateSubtext: {
        fontSize: 13,
        color: theme.colors.textSecondary,
        textAlign: 'center'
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
        borderRadius: 12
    },
    sendBtn: {
        backgroundColor: theme.colors.success,
    },
    exportBtnText: {
        color: theme.colors.white,
        fontSize: 12,
        fontWeight: '800', 
        letterSpacing: 0.5 
    },
});

export default MEComplianceScreen;
