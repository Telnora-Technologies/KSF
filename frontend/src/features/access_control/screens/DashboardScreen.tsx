import React, { useMemo } from 'react'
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
import { router } from 'expo-router'
import {
  useGetVipMembersQuery,
  useGetVehiclesQuery,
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
import { ActionRow } from '../../shared/components/ActionRow';
import { ShiftCheckInCard } from '../../shared/components/ShiftCheckInCard';
import { RoleEscalationQueueSection } from '../../shared/components/RoleEscalationQueueSection';

const DashboardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)

  // API hooks
  const { data: broadcasts } = useGetBroadcastsQuery()
  const { data: vipMembers } = useGetVipMembersQuery()
  const { data: vehicles } = useGetVehiclesQuery()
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
    } catch (error) {
      Alert.alert('Error', 'Failed to alert.')
    }
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="VIP & Access" subtitle="Security Perimeter" icon="star" notificationCount={broadcastCount} userAvatar={user?.avatar} />

      <View style={styles.statsContainer}>
        <StatCard count={vipsPresent} label="VIPs On Site" color="#F59E0B" />
        <StatCard count={totalVehicles} label="Vehicles" color="#10B981" />
        <StatCard count={totalIncidents} label="Incidents" color="#EF4444" />
      </View>

      <ShiftCheckInCard />

      <DashboardSection title="Core Functions">
        <ActionGrid items={[
          { icon: "star", iconColor: "#F59E0B", title: "Manage VIPs", subtitle: "Registry", href: "/(app)/badgePass" },
          { icon: "car", iconColor: "#10B981", title: "Vehicle Log", subtitle: "Entry/Exit", href: "/(app)/vehicles" },
          { icon: "document-text", iconColor: "#3B82F6", title: "Report Incident", subtitle: "Create New", href: "/(app)/reports" },
          { icon: "alert-circle", iconColor: "#EF4444", title: "Escalate", subtitle: "Alert QRF", href: "/(app)/emergencyPush" },
          { icon: "list", iconColor: "#8B5CF6", title: "Incident History", subtitle: "View Logs", href: "/(app)/accessControlIncidents" },
          { icon: "star", iconColor: "#F59E0B", title: "My Team", subtitle: "Lead duties", href: "/(app)/myLeadership" },
          { icon: "person-add", iconColor: "#F59E0B", title: "Add VIP", subtitle: "New VIP Entry", href: "/(app)/addVip" },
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
        <TouchableOpacity style={styles.emergencyButton} onPress={handleEmergencyContact}>
          <Ionicons name="warning" size={24} color="#FFFFFF" />
          <Text style={styles.emergencyButtonText}>CONTACT COMMAND</Text>
        </TouchableOpacity>
      </View>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  guidelineCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: theme.colors.border },
  guidelineText: { color: theme.colors.textSecondary, fontSize: 14, marginBottom: 8, fontWeight: '600' },
  emergencyButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.error, padding: 18, borderRadius: 16, gap: 12 },
  emergencyButtonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
})

export default DashboardScreen;
