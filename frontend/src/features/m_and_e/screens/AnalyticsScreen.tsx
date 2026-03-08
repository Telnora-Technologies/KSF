import React from 'react';
import { 
    View, 
    Text, 
    StyleSheet, 
    TouchableOpacity, 
    ScrollView,
    ActivityIndicator,
    Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import { 
    useGetBroadcastsQuery, 
    useGetIncidentsQuery, 
    useGetAllUnitsPerformanceQuery,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const MEAnalyticsScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: incidents } = useGetIncidentsQuery();
    const { data: perf } = useGetAllUnitsPerformanceQuery();

    const stats = React.useMemo(() => {
        if (!incidents) return { rate: '0%', avg: '0m', total: 0, escalationRate: '0%' };
        const resolved = incidents.filter(i => i.status === 'Closed').length;
        const escalated = incidents.filter(i => i.severity === 'critical').length;
        return {
            rate: incidents.length > 0 ? `${Math.round((resolved / incidents.length) * 100)}%` : '0%',
            avg: '4.2m',
            total: incidents.length,
            escalationRate: incidents.length > 0 ? `${Math.round((escalated / incidents.length) * 100)}%` : '0%',
        };
    }, [incidents]);

    const zoneFrequency = React.useMemo(() => {
        if (!incidents) return [];
        const zoneMap: Record<string, number> = {};
        incidents.forEach((i: any) => {
            const zone = i.zone || i.location || 'Unknown';
            zoneMap[zone] = (zoneMap[zone] || 0) + 1;
        });
        return Object.entries(zoneMap)
            .map(([zone, count]) => ({ zone, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 8);
    }, [incidents]);

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Analytics" subtitle="Force Efficiency Metrics" icon="analytics" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

            <View style={styles.statsRow}>
                <StatCard count={stats.rate} label="Resolution" color="#10B981" />
                <StatCard count={stats.avg} label="Avg Response" color="#3B82F6" />
                <StatCard count={stats.total} label="Total Incidents" color="#F59E0B" />
                <StatCard count={stats.escalationRate} label="Escalation Rate" color="#EF4444" />
            </View>

            <DashboardSection title="Zone-Based Incident Frequency">
                <View style={styles.chartCard}>
                    <Text style={styles.chartTitle}>INCIDENT HOTSPOTS</Text>
                    {zoneFrequency.length > 0 ? zoneFrequency.map((z, i) => {
                        const maxCount = zoneFrequency[0]?.count || 1;
                        return (
                            <View key={i} style={styles.unitRow}>
                                <Text style={styles.unitName} numberOfLines={1}>{z.zone}</Text>
                                <View style={styles.barBg}>
                                    <View style={[styles.barFill, { width: `${(z.count / maxCount) * 100}%`, backgroundColor: '#EF4444' }]} />
                                </View>
                                <Text style={styles.unitVal}>{z.count}</Text>
                            </View>
                        );
                    }) : (
                        <Text style={[styles.chartTitle, { marginBottom: 0 }]}>No zone data available</Text>
                    )}
                </View>
            </DashboardSection>

            <DashboardSection title="Performance Distribution">
                <View style={styles.chartCard}>
                    <Text style={styles.chartTitle}>UNIT READINESS SCORE</Text>
                    {perf?.units?.map((u: any, i: number) => (
                        <View key={i} style={styles.unitRow}>
                            <Text style={styles.unitName}>{u.unit_name}</Text>
                            <View style={styles.barBg}>
                                <View style={[styles.barFill, { width: `${u.performance_score}%`, backgroundColor: theme.colors.primary }]} />
                            </View>
                            <Text style={styles.unitVal}>{Math.round(u.performance_score)}%</Text>
                        </View>
                    ))}
                </View>
            </DashboardSection>

            <DashboardSection title="Export Insights">
                <View style={styles.exportGrid}>
                    <TouchableOpacity style={styles.exportBtn} onPress={() => Alert.alert('Export', 'Generating PDF...')}>
                        <Ionicons name="document-text" size={24} color="#EF4444" />
                        <Text style={styles.exportText}>PDF REPORT</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.exportBtn} onPress={() => Alert.alert('Export', 'Generating CSV...')}>
                        <Ionicons name="stats-chart" size={24} color="#10B981" />
                        <Text style={styles.exportText}>DATA EXCEL</Text>
                    </TouchableOpacity>
                </View>
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  chartCard: { backgroundColor: theme.colors.card, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border },
  chartTitle: { fontSize: 10, fontWeight: '900', color: theme.colors.textSecondary, letterSpacing: 1, marginBottom: 20 },
  unitRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, gap: 12 },
  unitName: { width: 80, fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary },
  barBg: { flex: 1, height: 6, backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  unitVal: { width: 35, fontSize: 11, fontWeight: '800', color: theme.colors.text, textAlign: 'right' },
  exportGrid: { flexDirection: 'row', gap: 12 },
  exportBtn: { flex: 1, backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, alignItems: 'center', gap: 8, borderWidth: 1, borderColor: theme.colors.border },
  exportText: { fontSize: 10, fontWeight: '800', color: theme.colors.textSecondary },
});

export default MEAnalyticsScreen;
