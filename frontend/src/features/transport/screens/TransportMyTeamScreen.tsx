import React, { useMemo, useState } from 'react'
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, Modal, FlatList, Alert } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'

import { RootState } from '../../../state/store'
import {
  useGetMyTransportTeamQuery,
  useGetTransportStaffPoolQuery,
  useAddProgramStaffMutation,
  useRemoveProgramStaffMutation,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { TourTarget } from '../../tutor/TourTarget'
import { AppHeader } from '../../shared/components/AppHeader'

type Person = { id?: number | string; firstname?: string; lastname?: string; contact?: string; name?: string }

const personName = (p: Person) => `${p.firstname || ''} ${p.lastname || ''}`.trim() || p.name || `User #${p.id}`

// Each transport program has its own staff list. A Lead (or Admin) adds people
// who hold a transport role on their account to a program, and removes them
// again here. A person can be on several programs.
const ROLE_GROUPS: { key: 'dispatchers' | 'coordinators' | 'conductors'; title: string; role: string }[] = [
  { key: 'dispatchers', title: 'Dispatchers', role: 'transport_dispatcher' },
  { key: 'coordinators', title: 'Coordinators', role: 'transport_coordinator' },
  { key: 'conductors', title: 'Conductors', role: 'transport_conductor' },
]

const AddStaffModal = ({
  visible,
  role,
  roleTitle,
  programId,
  alreadyIds,
  onClose,
  theme,
  styles,
}: {
  visible: boolean
  role: string
  roleTitle: string
  programId: number
  alreadyIds: Set<number>
  onClose: () => void
  theme: ReturnType<typeof useAppTheme>
  styles: ReturnType<typeof createStyles>
}) => {
  const { data: pool = [], isLoading } = useGetTransportStaffPoolQuery(role, { skip: !visible })
  const [addStaff, { isLoading: adding }] = useAddProgramStaffMutation()
  const options = pool.filter((u: any) => !alreadyIds.has(Number(u.id)))

  const add = async (userId: number) => {
    try {
      await addStaff({ programId, user_id: userId, role }).unwrap()
      onClose()
    } catch (e: any) {
      Alert.alert('Could not add', e?.data?.message || 'Something went wrong, please try again.')
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Add {roleTitle}</Text>
          <Text style={styles.modalSub}>People who hold this transport role. Ask an Admin to give someone the role first if they are not listed.</Text>
          {isLoading ? (
            <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 20 }} />
          ) : options.length === 0 ? (
            <Text style={styles.emptyText}>Nobody else to add.</Text>
          ) : (
            <FlatList
              data={options}
              keyExtractor={(u: any) => String(u.id)}
              style={{ maxHeight: 320 }}
              renderItem={({ item }: { item: any }) => (
                <TouchableOpacity
                  style={styles.poolRow}
                  disabled={adding}
                  onPress={() => add(Number(item.id))}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${personName(item)}`}
                >
                  <Ionicons name="person-add-outline" size={20} color={theme.colors.primary} />
                  <Text style={styles.personName}>{personName(item)}</Text>
                </TouchableOpacity>
              )}
            />
          )}
          <TouchableOpacity style={styles.closeButton} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
            <Text style={styles.closeButtonText}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  )
}

const TransportMyTeamScreen = () => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const { user, selectedRole } = useSelector((state: RootState) => state.auth)
  const { data: team = [], isLoading } = useGetMyTransportTeamQuery()
  const [removeStaff] = useRemoveProgramStaffMutation()
  const [adding, setAdding] = useState<{ programId: number; role: string; title: string; already: Set<number> } | null>(null)

  const canManage = selectedRole === 'transport_lead' || selectedRole === 'admin'

  const confirmRemove = (programId: number, role: string, p: Person) => {
    Alert.alert('Remove from program', `Take ${personName(p)} off this program's team?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await removeStaff({ programId, user_id: Number(p.id), role }).unwrap()
          } catch (e: any) {
            Alert.alert('Could not remove', e?.data?.message || 'Something went wrong, please try again.')
          }
        },
      },
    ])
  }

  return (
    <ScreenContainer edges={['top']} scrollable={team.length > 0}>
      <AppHeader title="My Team" subtitle="Transport Command" icon="people" showBackButton userAvatar={user?.avatar} />
      {isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : team.length === 0 ? (
        <View style={styles.centerState}>
          <Ionicons name="star-outline" size={28} color={theme.colors.textSecondary} />
          <Text style={styles.emptyStateText}>
            You are not on any transport program yet. Create a program and add its team here.
          </Text>
        </View>
      ) : (
        <View style={styles.content}>
          {team.map((group) => (
            <TourTarget key={`${group.program_id}-${group.operation_id}`} id="trn.team_groups"><View style={styles.operationBlock}>
              <Text style={styles.operationTitle}>{group.program_name || group.operation_name}</Text>
              {group.program_id && group.operation_name ? (
                <Text style={styles.operationSub}>Operation: {group.operation_name}</Text>
              ) : null}
              {ROLE_GROUPS.map((rg) => {
                const people = group[rg.key] as Person[]
                const manageHere = canManage && !!group.program_id
                return (
                  <View key={rg.key} style={styles.groupCard}>
                    <View style={styles.groupHeader}>
                      <Text style={styles.groupTitle}>
                        {rg.title} ({people.length})
                      </Text>
                      {manageHere && (
                        <TourTarget id="trn.team_add"><TouchableOpacity
                          onPress={() =>
                            setAdding({
                              programId: group.program_id,
                              role: rg.role,
                              title: rg.title.replace(/s$/, ''),
                              already: new Set(people.map((p) => Number(p.id))),
                            })
                          }
                          accessibilityRole="button"
                          accessibilityLabel={`Add to ${rg.title}`}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        >
                          <Ionicons name="add-circle-outline" size={24} color={theme.colors.primary} />
                        </TouchableOpacity></TourTarget>
                      )}
                    </View>
                    {people.length === 0 ? (
                      <Text style={styles.emptyText}>No one in this role yet.</Text>
                    ) : (
                      people.map((p, i) => (
                        <View key={p.id ?? i} style={styles.personRow}>
                          <Ionicons name="person-circle" size={22} color={theme.colors.textSecondary} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.personName}>{personName(p)}</Text>
                            {p.contact ? <Text style={styles.personContact}>{p.contact}</Text> : null}
                          </View>
                          {manageHere && (
                            <TouchableOpacity
                              onPress={() => confirmRemove(group.program_id, rg.role, p)}
                              accessibilityRole="button"
                              accessibilityLabel={`Remove ${personName(p)}`}
                              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            >
                              <Ionicons name="close-circle-outline" size={22} color={theme.colors.error} />
                            </TouchableOpacity>
                          )}
                        </View>
                      ))
                    )}
                  </View>
                )
              })}
            </View></TourTarget>
          ))}
        </View>
      )}
      {adding && (
        <AddStaffModal
          visible
          role={adding.role}
          roleTitle={adding.title}
          programId={adding.programId}
          alreadyIds={adding.already}
          onClose={() => setAdding(null)}
          theme={theme}
          styles={styles}
        />
      )}
    </ScreenContainer>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    centerState: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 32,
      backgroundColor: theme.colors.background,
    },
    emptyStateText: {
      fontSize: 13,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    content: {
      padding: 16,
      gap: 20,
    },
    operationBlock: { gap: 12 },
    operationTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: theme.colors.text,
    },
    operationSub: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      marginTop: -8,
    },
    groupCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      gap: 10,
    },
    groupHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    groupTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.colors.primary,
    },
    personRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    personName: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.text,
    },
    personContact: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    emptyText: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'center',
      padding: 20,
    },
    modalCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      padding: 18,
      gap: 10,
    },
    modalTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
    modalSub: { fontSize: 12, color: theme.colors.textSecondary },
    poolRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 12,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    closeButton: {
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
      marginTop: 6,
    },
    closeButtonText: { color: theme.colors.text, fontWeight: '700' },
  })

export default TransportMyTeamScreen
