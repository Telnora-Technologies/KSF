import React from 'react'
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'

import { RootState } from '../../../state/store'
import { useGetMyTransportTeamQuery } from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'

type Person = { id?: number | string; firstname?: string; lastname?: string; contact?: string }

const PersonRow = ({ person, theme, styles }: { person: Person; theme: any; styles: any }) => (
  <View style={styles.personRow}>
    <Ionicons name="person-circle" size={22} color={theme.colors.textSecondary} />
    <View style={{ flex: 1 }}>
      <Text style={styles.personName}>{`${person.firstname || ''} ${person.lastname || ''}`.trim() || `User #${person.id}`}</Text>
      {person.contact ? <Text style={styles.personContact}>{person.contact}</Text> : null}
    </View>
  </View>
)

const RoleGroup = ({ title, people, theme, styles }: { title: string; people: Person[]; theme: any; styles: any }) => (
  <View style={styles.groupCard}>
    <Text style={styles.groupTitle}>{title} ({people.length})</Text>
    {people.length === 0 ? (
      <Text style={styles.emptyText}>No one rostered in this role yet.</Text>
    ) : (
      people.map((p, i) => <PersonRow key={p.id ?? i} person={p} theme={theme} styles={styles} />)
    )}
  </View>
)

const TransportMyTeamScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)
  const { data: team = [], isLoading } = useGetMyTransportTeamQuery()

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
          <Text style={styles.emptyStateText}>You aren&apos;t the transport lead of any active operation right now.</Text>
        </View>
      ) : (
        <View style={styles.content}>
          {team.map((group) => (
            <View key={group.operation_id} style={styles.operationBlock}>
              <Text style={styles.operationTitle}>{group.operation_name}</Text>
              <RoleGroup title="Dispatchers" people={group.dispatchers} theme={theme} styles={styles} />
              <RoleGroup title="Coordinators" people={group.coordinators} theme={theme} styles={styles} />
              <RoleGroup title="Conductors" people={group.conductors} theme={theme} styles={styles} />
            </View>
          ))}
        </View>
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
    groupCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      gap: 10,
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
  })

export default TransportMyTeamScreen
