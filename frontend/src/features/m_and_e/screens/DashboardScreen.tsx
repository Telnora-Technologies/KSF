import React from 'react';
import {
    View,
    Text,
    StyleSheet
} from 'react-native';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import { 
    useGetBroadcastsQuery,
    useGetBlacklistQuery,
    useGetTriggerLogsQuery,
    useGetIncidentsQuery 
} from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { TourTarget } from '../../tutor/TourTarget';
import { GuideCard } from '../../shared/components/AttendanceCard';
import { SecretariatForYouCard } from '../../shared/components/SecretariatForYouCard';

const MEDashboardScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: blacklist } = useGetBlacklistQuery();
    const { data: triggerLogs } = useGetTriggerLogsQuery();
    const { data: incidents } = useGetIncidentsQuery();

    const broadcastCount = broadcasts?.length || 0;
    const activeAlerts = incidents?.filter((i: any) => i.status !== 'Resolved' && i.status !== 'Closed').length || 0;
    const blacklistCount = blacklist?.length || 0;
    const firedLogsCount = triggerLogs?.length || 0;
  
    return (
        <ScreenContainer edges={['top']}>
            <AppHeader 
                title="M&E Dashboard" 
                subtitle="Monitoring & Evaluation" 
                icon="analytics"
                notificationCount={broadcastCount}
                userAvatar={user?.avatar}
            />

            <TourTarget id="me.stats"><View style={styles.statsContainer}>
                <StatCard count={activeAlerts} label="Alerts" color={theme.colors.error} />
                <StatCard count={blacklistCount} label="Blacklist" color={theme.colors.warning} />
                <StatCard count={firedLogsCount} label="Events" color={theme.colors.info} />
            </View></TourTarget>

            <GuideCard />
            <SecretariatForYouCard />

            <TourTarget id="me.controls"><DashboardSection title="M&E Controls">
                <ActionGrid items={[
                    { icon: "close-circle", iconColor: theme.colors.error, title: "Blacklist", subtitle: "Threat Intel", href: "/(app)/blacklist" },
                    { icon: "flash", iconColor: "#8B5CF6", title: "Rule Engine", subtitle: "Detections", href: "/(app)/rule_engine" }, // #8B5CF6 (violet) has no matching theme token and isn't a status color - left as a deliberate decorative accent
                    { icon: "shield-checkmark", iconColor: theme.colors.success, title: "Compliance", subtitle: "Metrics", href: "/(app)/compliance" },
                    { icon: "bar-chart", iconColor: theme.colors.info, title: "Analytics", subtitle: "Efficiency", href: "/(app)/analytics", tourId: "analytics.tile" },
                    { icon: "layers", iconColor: theme.colors.warning, title: "Operations", subtitle: "For Assessment", href: "/(app)/operationHistory" },
                    { icon: "star", iconColor: theme.colors.warning, title: "My Team", subtitle: "Lead duties", href: "/(app)/myLeadership", tourId: "team.my_team" },
                    { icon: "log-in", iconColor: theme.colors.success, title: "Check-ins", subtitle: "Who checked in, and where", href: "/(app)/attendance", tourId: "attendance.see_who_button" },
                    { icon: "map", iconColor: theme.colors.info, title: "Operation Map", subtitle: "Venue, people and incidents", href: "/(app)/operationMap" },
                    { icon: "clipboard", iconColor: theme.colors.info, title: "Routine Checks", subtitle: "Status reports from the field", href: "/(app)/routineCheck", tourId: "me.routine_tile" },
                ]} />
            </DashboardSection></TourTarget>

            <TourTarget id="me.recent_events"><DashboardSection title="Recent Trigger Events">
                {triggerLogs && triggerLogs.slice(0, 4).map((log: any, index: number) => (
                    <View key={index} style={styles.eventCard}>
                        <View style={styles.eventInfo}>
                            <Text style={styles.eventTitle}>{log.trigger?.name || 'System Alert'}</Text>
                            <Text style={styles.eventSubtitle} numberOfLines={1}>{log.details}</Text>
                        </View>
                        <StatusBadge label={log.trigger?.escalation_target || 'INFO'} type="warning" />
                    </View>
                ))}
                {(!triggerLogs || triggerLogs.length === 0) && (
                    <Text style={styles.emptyText}>No recent trigger events</Text>
                )}
            </DashboardSection></TourTarget>

            <TourTarget id="me.quick_actions"><DashboardSection title="Quick Actions">
                <ActionRow icon="list" iconColor={theme.colors.warning} title="View Trigger Logs" subtitle="Full history of fired rules" href="/(app)/rule_engine/logs" />
                <ActionRow icon="download" iconColor={theme.colors.success} title="Export Compliance" subtitle="Download audit reports" href="/(app)/compliance" />
                <ActionRow icon="car-sport" iconColor={theme.colors.info} title="Transport Reports" subtitle="Routes, vehicles & alert activity log" href="/(app)/transportReports" tourId="me.transport_reports_row" />
                <ActionRow icon="time" iconColor={theme.colors.error} title="Incident History" subtitle="Past Incidents" href="/(app)/incidentHistory" tourId="me.incident_history_row" />
                <ActionRow icon="star" iconColor={theme.colors.warning} title="VIP Report" subtitle="Visit frequency & attendance" href="/(app)/vipReport" tourId="me.vip_report_row" />
            </DashboardSection></TourTarget>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  eventCard: {
    backgroundColor: theme.colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  eventInfo: { flex: 1, marginRight: 12 },
  eventTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  eventSubtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
});

export default MEDashboardScreen;
