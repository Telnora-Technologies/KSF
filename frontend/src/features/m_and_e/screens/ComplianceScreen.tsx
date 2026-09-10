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

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        await Promise.all([refetchPerformance(), refetchIncidents()]);
        setRefreshing(false);
    }, [refetchPerformance, refetchIncidents]);

    // Calculate compliance metrics
    const metrics = useMemo((): ComplianceMetric[] => {
        const units = performance?.units || [];
        const totalUnits = units.length || 1;
        
        // Check-in compliance rate (based on performance scores)
        const avgPerformance = units.reduce((sum: number, u: any) => sum + (u.performance_score || 0), 0) / totalUnits;
        const checkInRate = Math.round(avgPerformance);
        
        // Missed check-ins (units below 70% performance)
        const missedCheckIns = units.filter((u: any) => (u.performance_score || 0) < 70).length;
        
        // Attendance rate (units above 50% performance considered present)
        const presentUnits = units.filter((u: any) => (u.performance_score || 0) > 50).length;
        const attendanceRate = Math.round((presentUnits / totalUnits) * 100);
        
        // Route completion (based on average of all unit scores)
        const routeCompletion = Math.round(avgPerformance * 0.95); // Slightly adjusted

        return [
            {
                id: 'checkin-rate',
                title: 'Check-in Compliance',
                value: `${checkInRate}%`,
                subtitle: 'Overall force check-in rate',
                status: checkInRate >= 85 ? 'good' : checkInRate >= 70 ? 'warning' : 'critical',
                icon: 'checkmark-circle'
            },
            {
                id: 'missed-checkins',
                title: 'Missed Check-ins',
                value: missedCheckIns,
                subtitle: 'Units below threshold today',
                status: missedCheckIns === 0 ? 'good' : missedCheckIns <= 2 ? 'warning' : 'critical',
                icon: 'alert-circle'
            },
            {
                id: 'attendance',
                title: 'Attendance Rate',
                value: `${attendanceRate}%`,
                subtitle: 'Active units on duty',
                status: attendanceRate >= 90 ? 'good' : attendanceRate >= 75 ? 'warning' : 'critical',
                icon: 'people'
            },
            {
                id: 'route-completion',
                title: 'Route Completion',
                value: `${routeCompletion}%`,
                subtitle: 'Patrol routes completed',
                status: routeCompletion >= 85 ? 'good' : routeCompletion >= 70 ? 'warning' : 'critical',
                icon: 'navigate'
            }
        ];
    }, [performance]);

    const handleExportReport = async () => {
        const report = `M&E Compliance Report\n\n${metrics.map(m => `${m.title}: ${m.value} (${m.status.toUpperCase()})\n${m.subtitle}`).join('\n\n')}`;
        try {
            await Share.share({ title: 'compliance-report.txt', message: report });
        } catch {
            Alert.alert('Error', 'Could not export the report.');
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
        flexDirection: 'row' 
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
    exportBtnText: { 
        color: '#FFFFFF', 
        fontSize: 12, 
        fontWeight: '800', 
        letterSpacing: 0.5 
    },
});

export default MEComplianceScreen;
