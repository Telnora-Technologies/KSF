import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import { useGetIncidentsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';
import { ShiftCheckInCard } from '../../shared/components/ShiftCheckInCard';
import { RoleEscalationQueueSection } from '../../shared/components/RoleEscalationQueueSection';

const SurveillanceLogScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: incidents = [], isLoading } = useGetIncidentsQuery();

    const broadcastCount = broadcasts?.length || 0;
    const criticalIncidents = incidents.filter((i: any) => i.severity === 'critical').length;

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader 
                title="Surveillance Log" 
                subtitle="Eyes on the Field" 
                icon="eye"
                notificationCount={broadcastCount}
                userAvatar={user?.avatar}
            />

            <View style={styles.statsContainer}>
                <StatCard count={incidents.length} label="My Reports" color="#3B82F6" />
                <StatCard count={criticalIncidents} label="Critical" color="#EF4444" />
            </View>

            {/* ShiftCheckInCard is the real source of duty status now — a
                hardcoded "ACTIVE / On Duty" stat here would contradict it
                whenever the guard hasn't actually checked in. */}
            <ShiftCheckInCard />

            <DashboardSection title="Report & Escalate">
                <ActionGrid items={[
                    { icon: "add-circle", iconColor: "#3B82F6", title: "Report", subtitle: "Log Incident", href: "/(app)/reports" },
                    { icon: "alert-circle", iconColor: "#EF4444", title: "Alert QRF", subtitle: "Escalate Now", href: "/(app)/emergencyPush" },
                    { icon: "time", iconColor: "#8B5CF6", title: "My Reports", subtitle: "Track Status", href: "/(app)/incidentHistory" },
                    { icon: "notifications", iconColor: "#F59E0B", title: "Broadcasts", subtitle: "Updates", href: "/(app)/notifications" },
                    { icon: "star", iconColor: "#F59E0B", title: "My Team", subtitle: "Lead duties", href: "/(app)/myLeadership" },
                ]} />
            </DashboardSection>

            <RoleEscalationQueueSection role="surveillance" />

            <DashboardSection title="Recent Observations">
                {isLoading ? <ActivityIndicator color={theme.colors.primary} /> : 
                 incidents.slice(0, 5).map((incident: any, index: number) => (
                    <ActionRow 
                        key={index}
                        icon={incident.severity === 'critical' ? "alert-circle" : "checkmark-circle"}
                        iconColor={incident.severity === 'critical' ? "#EF4444" : "#10B981"}
                        title={incident.type || 'Field Observation'}
                        subtitle={`${new Date(incident.created_at).toLocaleTimeString()} • ${incident.description}`}
                        href="/(app)/incidentHistory"
                    />
                ))}
                {incidents.length === 0 && !isLoading && (
                    <Text style={styles.emptyText}>No recent observations logged</Text>
                )}
            </DashboardSection>

            <View style={{ padding: 20 }}>
                <TouchableOpacity style={styles.historyBtn} onPress={() => router.push('/(app)/incidentHistory')}>
                    <Text style={styles.historyBtnText}>VIEW REPORT HISTORY</Text>
                </TouchableOpacity>
            </View>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  historyBtn: { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', padding: 18, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border },
  historyBtnText: { color: theme.colors.primary, fontWeight: '800', fontSize: 14, letterSpacing: 1 },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
});

export default SurveillanceLogScreen;
