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
    const [createBroadcast, { isLoading: isSending }] = useCreateBroadcastMutation();

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        await refetchIncidents();
        setRefreshing(false);
    }, [refetchIncidents]);

    // G6/C2c: this screen used to read per-unit performance data from the
    // old units system, which the whole app has now fully retired (see
    // C2c) - there is no longer any backend endpoint to read from at all,
    // not just an empty one. A real rebuild onto today's roster/operation
    // data is its own separate, not-yet-scoped project (tracked as C2b).
    // hasUnitData stays permanently false until that rebuild exists, so this
    // says "no data" plainly instead of showing a misleading flat 0%/red
    // that looks like every metric is failing.
    const hasUnitData = false;
    const metrics: ComplianceMetric[] = [];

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
                        {hasUnitData ? (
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
                            </>
                        ) : (
                            // G6: no real unit data to compute performance/attendance from
                            // anymore (units were removed elsewhere in the app) - say so
                            // plainly instead of showing a misleading flat 0%/red that
                            // looks like every metric is failing.
                            <DashboardSection title="Compliance Metrics">
                                <View style={styles.emptyState}>
                                    <Ionicons name="bar-chart-outline" size={48} color={theme.colors.textSecondary} />
                                    <Text style={styles.emptyStateText}>No data available yet</Text>
                                    <Text style={styles.emptyStateSubtext}>Compliance metrics will appear here once real activity data is available</Text>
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
