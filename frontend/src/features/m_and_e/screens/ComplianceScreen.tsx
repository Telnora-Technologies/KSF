import React, { useMemo, useCallback, useState } from 'react';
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
    useGetAllUnitsPerformanceQuery,
    useGetIncidentsQuery,
    useCreateBroadcastMutation,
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

    const { data: performance, refetch: refetchPerformance } = useGetAllUnitsPerformanceQuery();
    const { data: incidents, refetch: refetchIncidents } = useGetIncidentsQuery();
    const [createBroadcast, { isLoading: isSending }] = useCreateBroadcastMutation();

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        await Promise.all([refetchPerformance(), refetchIncidents()]);
        setRefreshing(false);
    }, [refetchPerformance, refetchIncidents]);

    // Calculate compliance metrics from real per-unit data — attendance_rate
    // and completed/total shifts are genuine fields the backend computes
    // from actual shift records, not derived guesses off performance_score.
    const metrics = useMemo((): ComplianceMetric[] => {
        const units = performance?.units || [];
        const totalUnits = units.length || 1;

        const avgPerformance = units.reduce((sum: number, u: any) => sum + (u.performance_score || 0), 0) / totalUnits;
        const avgAttendance = units.reduce((sum: number, u: any) => sum + (u.attendance_rate || 0), 0) / totalUnits;

        // Missed check-ins: units with real attendance below threshold
        const missedCheckIns = units.filter((u: any) => (u.attendance_rate || 0) < 70).length;

        // Shift completion: real completed/total shift ratio, not a fabricated multiplier
        const totalShifts = units.reduce((sum: number, u: any) => sum + (u.total_shifts || 0), 0);
        const completedShifts = units.reduce((sum: number, u: any) => sum + (u.completed_shifts || 0), 0);
        const shiftCompletionRate = totalShifts > 0 ? Math.round((completedShifts / totalShifts) * 100) : 0;

        const overallPerformance = Math.round(avgPerformance);
        const attendanceRate = Math.round(avgAttendance);

        return [
            {
                id: 'overall-performance',
                title: 'Overall Performance',
                value: `${overallPerformance}%`,
                subtitle: 'Composite score across all units',
                status: overallPerformance >= 85 ? 'good' : overallPerformance >= 70 ? 'warning' : 'critical',
                icon: 'checkmark-circle'
            },
            {
                id: 'missed-checkins',
                title: 'Missed Check-ins',
                value: missedCheckIns,
                subtitle: 'Units with attendance below 70%',
                status: missedCheckIns === 0 ? 'good' : missedCheckIns <= 2 ? 'warning' : 'critical',
                icon: 'alert-circle'
            },
            {
                id: 'attendance',
                title: 'Attendance Rate',
                value: `${attendanceRate}%`,
                subtitle: 'Average real attendance across units',
                status: attendanceRate >= 90 ? 'good' : attendanceRate >= 75 ? 'warning' : 'critical',
                icon: 'people'
            },
            {
                id: 'shift-completion',
                title: 'Shift Completion',
                value: `${shiftCompletionRate}%`,
                subtitle: 'Completed vs. scheduled shifts',
                status: shiftCompletionRate >= 85 ? 'good' : shiftCompletionRate >= 70 ? 'warning' : 'critical',
                icon: 'navigate'
            }
        ];
    }, [performance]);

    const buildReportText = () =>
        `M&E Compliance Report\n\n${metrics.map(m => `${m.title}: ${m.value} (${m.status.toUpperCase()})\n${m.subtitle}`).join('\n\n')}`;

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
            case 'good': return '#10B981';
            case 'warning': return '#F59E0B';
            case 'critical': return '#EF4444';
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
                        {/* Stats Summary */}
                        <View style={styles.statsRow}>
                            <StatCard 
                                count={`${metrics[0]?.value || '0%'}`} 
                                label="Compliance" 
                                color="#10B981" 
                            />
                            <StatCard 
                                count={metrics[1]?.value || 0} 
                                label="Missed" 
                                color="#EF4444" 
                            />
                            <StatCard 
                                count={`${metrics[2]?.value || '0%'}`} 
                                label="Attendance" 
                                color="#3B82F6" 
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
                                >
                                    <Ionicons name="download" size={20} color="#FFFFFF" />
                                    <Text style={styles.exportBtnText}>EXPORT REPORT</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.exportBtn, styles.sendBtn, isSending && { opacity: 0.6 }]}
                                    onPress={handleSendToAdmin}
                                    disabled={isSending}
                                >
                                    <Ionicons name="send" size={20} color="#FFFFFF" />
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
        backgroundColor: '#10B981',
    },
    exportBtnText: { 
        color: '#FFFFFF', 
        fontSize: 12, 
        fontWeight: '800', 
        letterSpacing: 0.5 
    },
});

export default MEComplianceScreen;
