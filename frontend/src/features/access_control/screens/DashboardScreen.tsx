import React from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import {
  useGetVipMembersQuery,
  useGetVipVehiclesQuery,
  useGetIncidentsQuery,
  useCreateBroadcastMutation,
  useGetBroadcastsQuery
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ShiftCheckInCard } from '../../shared/components/ShiftCheckInCard';
import { AttendanceCard } from '../../shared/components/AttendanceCard';
import { RoleEscalationQueueSection } from '../../shared/components/RoleEscalationQueueSection';
import { TourTarget } from '../../tutor/TourTarget';

const DashboardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)

  // API hooks
  const { data: broadcasts } = useGetBroadcastsQuery()
  const { data: vipMembers } = useGetVipMembersQuery()
  // VIP vehicles (the traffic vehicle list is refused for Access Control, so this
  // counter was always 0)
  const { data: vehicles } = useGetVipVehiclesQuery()
  const { data: incidents } = useGetIncidentsQuery()
  const [createBroadcast] = useCreateBroadcastMutation()

  const broadcastCount = broadcasts?.length || 0;
  const vipsPresent = (vipMembers || []).filter((v) => v.present).length
  const totalVehicles = vehicles?.length || 0
  const totalIncidents = incidents?.length || 0

  const handleEmergencyContact = async () => {
    try {
      await createBroadcast({
        title: 'Emergency: Access Control Assistance',
        type: 'text',
        message: 'Access officer requesting assistance.',
        targets: [{ role_name: 'admin' }, { role_name: 'gideon' }],
      }).unwrap()
      Alert.alert('Sent', 'Command center notified.')
    } catch {
      Alert.alert('Error', 'Failed to alert.')
    }
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="VIP & Access" subtitle="Security Perimeter" icon="star" notificationCount={broadcastCount} userAvatar={user?.avatar} />

      <View style={styles.statsContainer}>
        <StatCard count={vipsPresent} label="VIPs On Site" color={theme.colors.warning} />
        <StatCard count={totalVehicles} label="Vehicles" color={theme.colors.success} />
        <StatCard count={totalIncidents} label="Incidents" color={theme.colors.error} />
      </View>

      <AttendanceCard />

      <ShiftCheckInCard />

      <DashboardSection title="Core Functions">
        <ActionGrid items={[
          { icon: "star", iconColor: theme.colors.warning, title: "Manage VIPs", subtitle: "Directory & Vehicles", href: "/(app)/badgePass", tourId: "ac.vip_tile" },
          { icon: "car", iconColor: theme.colors.success, title: "Vehicle Log", subtitle: "Entry/Exit", href: "/(app)/vehicles", tourId: "ac.vehicle_log_tile" },
          { icon: "document-text", iconColor: theme.colors.info, title: "Report Incident", subtitle: "Create New", href: "/(app)/reports" },
          { icon: "alert-circle", iconColor: theme.colors.error, title: "Escalate", subtitle: "Alert QRF", href: "/(app)/emergencyPush" },
          // '#8B5CF6' is a deliberate violet accent with no matching theme token — left as a literal
          { icon: "list", iconColor: "#8B5CF6", title: "Incident History", subtitle: "View Logs", href: "/(app)/accessControlIncidents" },
          { icon: "star", iconColor: theme.colors.warning, title: "My Team", subtitle: "Lead duties", href: "/(app)/myLeadership", tourId: "team.my_team" },
          // Owner decision 2026-09-29: Access Control and Admin are the only
          // two roles with real control of Lost & Found.
          // '#64748B' is a decorative slate accent, no matching theme token - same as Admin's own tile
          { icon: "search", iconColor: "#64748B", title: "Lost & Found", subtitle: "Item Registry", href: "/(app)/lost_and_found" },
        ]} />
      </DashboardSection>

      <RoleEscalationQueueSection role="access_control" />

      <DashboardSection title="Entry Guidelines">
        <View style={styles.guidelineCard}>
          <Text style={styles.guidelineText}>• Verify VIP identity using registry photo</Text>
          <Text style={styles.guidelineText}>• Capture vehicle plate for all VIP arrivals</Text>
          <Text style={styles.guidelineText}>• Escalate any unauthorized entry attempts</Text>
        </View>
      </DashboardSection>

      <View style={{ padding: 20 }}>
        <TourTarget id="ac.contact_command">
        <TouchableOpacity
          style={styles.emergencyButton}
          onPress={handleEmergencyContact}
          accessibilityLabel="Contact command center"
          accessibilityRole="button"
        >
          <Ionicons name="warning" size={24} color={theme.colors.white} />
          <Text style={styles.emergencyButtonText}>CONTACT COMMAND</Text>
        </TouchableOpacity>
        </TourTarget>
      </View>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  guidelineCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: theme.colors.border },
  guidelineText: { color: theme.colors.textSecondary, fontSize: 14, marginBottom: 8, fontWeight: '600' },
  emergencyButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.error, padding: 18, borderRadius: 16, gap: 12 },
  emergencyButtonText: { color: theme.colors.white, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
})

export default DashboardScreen;
