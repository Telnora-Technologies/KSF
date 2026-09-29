import React, { useState } from 'react'
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, Alert } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'

import { RootState } from '../../../state/store'
import {
  useGetParkingZonesQuery,
  useGetEligibleZoneOfficersQuery,
  useGetZoneOfficersQuery,
  useAssignZoneOfficerMutation,
  useRemoveZoneOfficerMutation,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'

const AssignZoneOfficersScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)
  const [selectedZoneId, setSelectedZoneId] = useState<number | null>(null)

  const { data: zones = [], isLoading: isLoadingZones } = useGetParkingZonesQuery()
  const { data: eligibleOfficers = [] } = useGetEligibleZoneOfficersQuery()
  const {
    data: zoneOfficers = [],
    refetch: refetchZoneOfficers,
  } = useGetZoneOfficersQuery(selectedZoneId as number, { skip: !selectedZoneId })

  const [assignOfficer, { isLoading: isAssigning }] = useAssignZoneOfficerMutation()
  const [removeOfficer] = useRemoveZoneOfficerMutation()

  const assignedOfficerIds = new Set(zoneOfficers.map((zo) => zo.officer_id))

  const handleAssign = async (officerId: number) => {
    if (!selectedZoneId) return
    try {
      await assignOfficer({ zoneId: selectedZoneId, officerId }).unwrap()
      refetchZoneOfficers()
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Could not assign this officer. Please try again.')
    }
  }

  const handleRemove = async (officerId: number) => {
    if (!selectedZoneId) return
    try {
      await removeOfficer({ zoneId: selectedZoneId, officerId }).unwrap()
      refetchZoneOfficers()
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Could not remove this officer. Please try again.')
    }
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Assign Team to Zones" subtitle="Traffic Team" icon="people" showBackButton userAvatar={user?.avatar} />

      <Text style={styles.sectionTitle}>Choose a Zone</Text>
      {isLoadingZones ? (
        <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 12 }} />
      ) : zones.length === 0 ? (
        <Text style={styles.emptyText}>No parking zones exist yet.</Text>
      ) : (
        <View style={styles.zoneChipsRow}>
          {zones.map((z) => (
            <TouchableOpacity
              key={z.id}
              style={[styles.zoneChip, selectedZoneId === z.id && styles.zoneChipActive]}
              onPress={() => setSelectedZoneId(z.id)}
              accessibilityLabel={`Select zone ${z.name}`}
              accessibilityRole="button"
            >
              <Text style={[styles.zoneChipText, selectedZoneId === z.id && styles.zoneChipTextActive]}>{z.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {selectedZoneId ? (
        <>
          <Text style={styles.sectionTitle}>Team</Text>
          {eligibleOfficers.length === 0 ? (
            <Text style={styles.emptyText}>No one holds the Traffic Unit role yet.</Text>
          ) : (
            eligibleOfficers.map((officer) => {
              const isAssignedHere = assignedOfficerIds.has(Number(officer.id))
              return (
                <View key={officer.id} style={styles.officerRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.officerName}>{officer.firstname} {officer.lastname}</Text>
                    {isAssignedHere ? <Text style={styles.officerMeta}>Assigned to this zone</Text> : null}
                  </View>
                  {isAssignedHere ? (
                    <TouchableOpacity
                      style={styles.removeBtn}
                      onPress={() => handleRemove(Number(officer.id))}
                      accessibilityLabel={`Remove ${officer.firstname} from this zone`}
                      accessibilityRole="button"
                    >
                      <Text style={styles.removeBtnText}>Remove</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={styles.assignBtn}
                      onPress={() => handleAssign(Number(officer.id))}
                      disabled={isAssigning}
                      accessibilityLabel={`Assign ${officer.firstname} to this zone`}
                      accessibilityRole="button"
                    >
                      <Ionicons name="add" size={16} color={theme.colors.white} />
                      <Text style={styles.assignBtnText}>Assign</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )
            })
          )}
        </>
      ) : (
        <Text style={styles.emptyText}>Pick a zone above to manage its team.</Text>
      )}
    </ScreenContainer>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    sectionTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text, marginHorizontal: 16, marginTop: 16, marginBottom: 8 },
    emptyText: { fontSize: 13, color: theme.colors.textSecondary, marginHorizontal: 16, marginBottom: 12 },
    zoneChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 },
    zoneChip: {
      paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card,
    },
    zoneChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
    zoneChipText: { fontSize: 13, fontWeight: '600', color: theme.colors.text },
    zoneChipTextActive: { color: theme.colors.white },
    officerRow: {
      flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, borderRadius: 12,
      borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginHorizontal: 16, marginBottom: 8,
    },
    officerName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
    officerMeta: { fontSize: 12, color: theme.colors.success, marginTop: 2 },
    assignBtn: {
      flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.primary, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8,
    },
    assignBtnText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
    removeBtn: { backgroundColor: theme.colors.error, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
    removeBtnText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  })

export default AssignZoneOfficersScreen
