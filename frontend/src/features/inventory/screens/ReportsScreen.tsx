import React, { useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native'
import { useAppTheme } from '../../../theme/useAppTheme'
import {
  useGetInventoryHoldersQuery, useGetInventoryPatternsQuery, useGetInventoryReadinessQuery, useGetOperationsQuery,
} from '../../../state/features/apiSlice'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { itemSentence } from '../../../utils/inventoryLabel'

// Reports for the Guardian: who holds what, whether an operation is ready, and patterns worth a look. All worked
// out from the real records. (The Assistant also answers these by typing: "is Rising Sun ready", "who has radio 14".)
const ReportsScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { data: holders = [], isLoading: loadingHolders } = useGetInventoryHoldersQuery()
  const { data: patterns = [] } = useGetInventoryPatternsQuery()
  const { data: ops = [] } = useGetOperationsQuery()
  const [opId, setOpId] = useState(0)
  const { data: ready, isFetching: checking } = useGetInventoryReadinessQuery(opId, { skip: !opId })

  const card = (title: string, children: React.ReactNode) => (
    <View style={styles.card}><Text style={styles.cardTitle}>{title}</Text>{children}</View>
  )

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Reports" subtitle="Who holds what, readiness, patterns" icon="bar-chart" showBackButton />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 14 }}>
        {card('Is an operation ready?', (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {[...ops].slice(0, 20).map((o: any) => (
                <TouchableOpacity key={o.id} style={[styles.chip, opId === Number(o.id) && styles.chipOn]} onPress={() => setOpId(Number(o.id))} accessibilityRole="button" accessibilityLabel={`Check ${o.title || o.name}`}>
                  <Text style={[styles.chipText, opId === Number(o.id) && { color: '#FFFFFF' }]}>{o.title || o.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            {checking && <ActivityIndicator color={theme.colors.primary} />}
            {ready && !checking && (
              <View style={{ gap: 4 }}>
                <Text style={[styles.strong, { color: ready.ready ? theme.colors.success : theme.colors.warning }]}>{ready.summary}</Text>
                {ready.lines.map((l, i) => (
                  <Text key={i} style={styles.line}>• {l.name}: needs {l.need}, {l.out} out, {l.have} in the store{l.short > 0 ? `  · SHORT by ${l.short}` : ''}</Text>
                ))}
                {ready.service_due.length > 0 && <Text style={[styles.line, { color: theme.colors.info }]}>Due for service (not issued): {ready.service_due.join(', ')}</Text>}
              </View>
            )}
          </>
        ))}

        {card('Who holds what', loadingHolders ? <ActivityIndicator color={theme.colors.primary} /> : holders.length === 0 ? (
          <Text style={styles.muted}>Nothing is out right now.</Text>
        ) : (
          <View style={{ gap: 6 }}>
            {holders.slice(0, 40).map((h, i) => (
              <Text key={i} style={styles.line}>• {h.holder_name} has {h.quantity} {itemSentence(h.item_name, h.item_code, h.item_renamed)}{h.overdue ? '  · OVERDUE' : ''}{h.confirmed ? '' : '  · not confirmed'}</Text>
            ))}
          </View>
        ))}

        {card('Patterns worth a look', patterns.length === 0 ? <Text style={styles.muted}>Nothing worrying in the last 90 days.</Text> : (
          <View style={{ gap: 6 }}>{patterns.map((p, i) => <Text key={i} style={styles.line}>• {p}</Text>)}</View>
        ))}
      </ScrollView>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 16, gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  chip: { paddingHorizontal: 14, height: 38, borderRadius: 19, borderWidth: 1, borderColor: theme.colors.border, justifyContent: 'center', backgroundColor: theme.colors.card },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  strong: { fontSize: 14, fontWeight: '800' },
  line: { fontSize: 13, color: theme.colors.text },
  muted: { fontSize: 13, color: theme.colors.textSecondary },
})

export default ReportsScreen
