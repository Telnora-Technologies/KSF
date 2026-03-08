import React, { useMemo } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  ScrollView,
  Image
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

const QRFAnalyticsScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const broadcastCount = broadcasts?.length || 0;

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Force Analytics" subtitle="Predictive Crowd Logic" icon="analytics" showBackButton userAvatar={undefined} notificationCount={broadcastCount} />

            <View style={styles.statsRow}>
                <StatCard count="2.4k" label="Predicted Peak" color="#3B82F6" />
                <StatCard count="82%" label="Accuracy" color="#10B981" />
                <StatCard count="3" label="Hotspots" color="#EF4444" />
            </View>

            <DashboardSection title="Density Forecast">
                <View style={styles.chartCard}>
                    <Text style={styles.chartTitle}>CROWD ACCUMULATION (NEXT 60M)</Text>
                    <Image source={{ uri: 'https://i.imgur.com/w9v2A3v.png' }} style={styles.chartImg} />
                </View>
            </DashboardSection>

            <DashboardSection title="AI Strategic Insights">
                {[
                    { t: 'Deploy Support', d: 'Add 2 units to Sector B gate.', i: 'bulb', c: '#3B82F6' },
                    { t: 'Flow Redirect', d: 'Open Sector C emergency exit.', i: 'git-compare', c: '#8B5CF6' },
                ].map((item, idx) => (
                    <View key={idx} style={[styles.insightCard, { borderLeftColor: item.c }]}>
                        <Ionicons name={item.i as any} size={22} color={item.c} />
                        <View style={{ flex: 1, marginLeft: 12 }}>
                            <Text style={styles.insightTitle}>{item.t.toUpperCase()}</Text>
                            <Text style={styles.insightDesc}>{item.d}</Text>
                        </View>
                    </View>
                ))}
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  chartCard: { backgroundColor: theme.colors.card, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border },
  chartTitle: { fontSize: 10, fontWeight: '900', color: theme.colors.textSecondary, letterSpacing: 1, marginBottom: 16 },
  chartImg: { width: '100%', height: 180, borderRadius: 8 },
  insightCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 10, borderLeftWidth: 4, borderWidth: 1, borderColor: theme.colors.border },
  insightTitle: { fontSize: 13, fontWeight: '800', color: theme.colors.text },
  insightDesc: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
});

export default QRFAnalyticsScreen;
