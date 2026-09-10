import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useGetBroadcastsQuery } from '@/src/state/features/apiSlice';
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
    const { data: broadcasts } = useGetBroadcastsQuery();
    const broadcastCount = broadcasts?.length || 0;

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Crowd Analytics" subtitle="Force Flow Intelligence" icon="analytics" showBackButton notificationCount={broadcastCount} />

            <View style={styles.statsRow}>
                <StatCard count="3.2k" label="Current Flow" color="#3B82F6" />
                <StatCard count="HIGH" label="Density Alert" color="#EF4444" />
                <StatCard count="92%" label="Coverage" color="#10B981" />
            </View>

            <DashboardSection title="Real-time Predictions">
                <View style={styles.alertBox}>
                    <Ionicons name="warning" size={24} color="#FFFFFF" />
                    <View style={{ flex: 1 }}>
                        <Text style={styles.alertTitle}>Congestion Predicted</Text>
                        <Text style={styles.alertText}>Expected surge in Sector B entrance within 8 minutes.</Text>
                    </View>
                </View>
            </DashboardSection>

            <DashboardSection title="Sector Heatmap">
                <View style={styles.placeholderBox}>
                    <Ionicons name="map-outline" size={48} color="#D1D5DB" />
                    <Text style={styles.placeholderText}>LIVE HEATMAP STREAMING</Text>
                </View>
            </DashboardSection>

            <DashboardSection title="AI Directives">
                {[
                    { t: 'Staff Deployment', d: 'Redirect 3 units from Sector A to B.', c: '#3B82F6' },
                    { t: 'Entry Regulation', d: 'Slow down throughput at North Gate.', c: '#F59E0B' },
                ].map((item, idx) => (
                    <View key={idx} style={[styles.insightCard, { borderLeftColor: item.c }]}>
                        <View style={styles.insightInfo}>
                            <Text style={styles.insightTitle}>{item.t}</Text>
                            <Text style={styles.insightDesc}>{item.d}</Text>
                        </View>
                        <StatusBadge label="ACTIVE" type="info" />
                    </View>
                ))}
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  alertBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#EF4444', padding: 16, borderRadius: 16, gap: 12 },
  alertTitle: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  alertText: { color: '#FFFFFF', fontSize: 12, opacity: 0.9 },
  placeholderBox: { height: 180, backgroundColor: theme.colors.card, borderRadius: 16, justifyContent: 'center', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: theme.colors.border },
  placeholderText: { fontSize: 10, fontWeight: '900', color: theme.colors.textSecondary, letterSpacing: 1 },
  insightCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border, borderLeftWidth: 4 },
  insightInfo: { flex: 1 },
  insightTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  insightDesc: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
});
export default CrowdAnalyticsScreen;
