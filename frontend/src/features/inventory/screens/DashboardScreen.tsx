import React from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import { useGetInventoryAttentionQuery } from '../../../state/features/apiSlice'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { itemSentence } from '../../../utils/inventoryLabel'
import { GuideCard } from '../../shared/components/AttendanceCard'
import { PendingEquipmentCard } from '../../shared/components/PendingEquipmentCard'
import { SecretariatForYouCard } from '../../shared/components/SecretariatForYouCard'

// The Guardian's home: what needs attention in the store, the Assistant (type "issue 10 vests to Mia",
// "where is radio 14", "what is low"), and the way in to items, requests and reports.
const InventoryDashboard = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)
  const { data: a, refetch } = useGetInventoryAttentionQuery(undefined, { pollingInterval: 60000, skipPollingIfUnfocused: true })

  const stat = (n: number, label: string, color: string) => (
    <View style={[styles.stat, { backgroundColor: color }]}>
      <Text style={styles.statN}>{n}</Text>
      <Text style={styles.statL}>{label}</Text>
    </View>
  )
  const tile = (icon: keyof typeof Ionicons.glyphMap, color: string, title: string, sub: string, href: string) => (
    <TouchableOpacity style={styles.tile} onPress={() => router.push(href as any)} accessibilityRole="button" accessibilityLabel={`${title} - ${sub}`}>
      <View style={[styles.tileIcon, { backgroundColor: color }]}><Ionicons name={icon} size={24} color="#FFFFFF" /></View>
      <Text style={styles.tileTitle}>{title}</Text>
      <Text style={styles.tileSub}>{sub}</Text>
    </TouchableOpacity>
  )

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Inventory" subtitle="Guardian" icon="cube" userAvatar={user?.avatar} />
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }} onScrollEndDrag={() => refetch()}>
        <View style={styles.stats}>
          {stat(a?.low?.length ?? 0, 'Running low', theme.colors.warning)}
          {stat(a?.overdue?.length ?? 0, 'Overdue', theme.colors.error)}
          {stat(a?.requests_waiting ?? 0, 'Requests', theme.colors.info)}
        </View>

        <PendingEquipmentCard />
        <SecretariatForYouCard />
        <GuideCard />

        {a && ((a.low?.length ?? 0) > 0 || (a.overdue?.length ?? 0) > 0 || (a.service?.length ?? 0) > 0) && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Needs your attention</Text>
            {a.low.map((l) => <Text key={`l${l.item_id}`} style={styles.line}>• {l.name} is low: {l.reason}</Text>)}
            {a.overdue.map((h, i) => <Text key={`o${i}`} style={styles.line}>• {h.holder_name} has {h.quantity} {itemSentence(h.item_name, h.item_code, h.item_renamed)} overdue</Text>)}
            {a.service.map((s) => <Text key={`s${s.item_id}`} style={styles.line}>• {s.name} is {s.reason}</Text>)}
          </View>
        )}

        <View style={styles.grid}>
          {tile('cube-outline', theme.colors.info, 'Items & stock', 'Search, issue, take back', '/(app)/inventoryItems')}
          {tile('people-outline', theme.colors.primary, 'Hand-out desk', 'Start from a person', '/(app)/inventoryPeople')}
          {tile('clipboard-outline', theme.colors.warning, 'Requests', 'From operations', '/(app)/inventoryRequests')}
          {tile('bar-chart-outline', theme.colors.success, 'Reports', 'Who holds what, readiness', '/(app)/inventoryReports')}
        </View>
      </ScrollView>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  stats: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: 16, marginBottom: 20 },
  stat: { flex: 1, borderRadius: 14, paddingVertical: 18, alignItems: 'center' },
  statN: { fontSize: 28, fontWeight: '800', color: '#FFFFFF' },
  statL: { fontSize: 12, fontWeight: '700', color: '#FFFFFF', marginTop: 4 },
  card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginHorizontal: 20, marginBottom: 20, borderWidth: 1, borderColor: theme.colors.border, gap: 6 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.text, marginBottom: 4 },
  line: { fontSize: 13, color: theme.colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: 20 },
  tile: { width: '47%', backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: theme.colors.border },
  tileIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  tileTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  tileSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
})

export default InventoryDashboard
