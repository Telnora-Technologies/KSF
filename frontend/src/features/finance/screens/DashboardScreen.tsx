import { TourTarget } from '../../tutor/TourTarget'
import React from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useFocusEffect } from 'expo-router'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { financeApi } from '../financeApi'
import { Async, Btn, Card, Empty, EntryCard, Group, monthLabel, useFin, useLoad } from '../ui'
import { AdvancesSection, WarningsSection } from '../DashboardCards'
import { AssistantCard, GuideCard } from '../../shared/components/AttendanceCard'
import { FinanceGate } from '../FinanceGate'

// The Steward's home: the two big buttons (Add money in / Record a payment), balances per account, this month in and
// out, receipts to chase, and the latest ten ledger lines.
//
// EXTENSION POINT for the next helper (advances, warnings, the church report): write a section component and list it in
// EXTRA_SECTIONS below; nothing else in this file needs to change.
const EXTRA_SECTIONS: React.FC[] = [
  WarningsSection,
  AdvancesSection,
]

const go = (screen: string, params?: Record<string, string>) => router.push({ pathname: `/(app)/${screen}`, params } as any)

const FinanceDashboardInner = () => {
  const { theme, s } = useFin()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)
  const dash = useLoad(() => financeApi.dashboard(), [])
  const latest = useLoad(() => financeApi.ledger({ page: 1, limit: 10 }), [])
  const refresh = () => { dash.reload(); latest.reload() }
  // Coming back from another screen (a payment was just saved) shows fresh figures.
  useFocusEffect(React.useCallback(() => { dash.reload(); latest.reload() }, [])) // eslint-disable-line react-hooks/exhaustive-deps

  const stat = (text: string | number, label: string, color: string, onPress?: () => void) => {
    const el = (
    <TouchableOpacity style={[styles.stat, { backgroundColor: color }]} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${label}: ${text}`}>
      <Text style={styles.statN} adjustsFontSizeToFit numberOfLines={1}>{text}</Text>
      <Text style={styles.statL}>{label}</Text>
    </TouchableOpacity>
    )
    return label.startsWith('Receipts to chase') ? <TourTarget id="fin.receipts_card" style={{ flex: 1 }}>{el}</TourTarget> : el
  }

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Finance" subtitle="The Faithful Steward" icon="wallet" userAvatar={user?.avatar} />
      <ScrollView contentContainerStyle={{ paddingBottom: 100, gap: 14 }} refreshControl={<RefreshControl refreshing={dash.loading && !!dash.data} onRefresh={refresh} />}>
        <View style={styles.bigRow}>
          <TourTarget id="fin.add_money_button"><TouchableOpacity style={[styles.big, { backgroundColor: theme.colors.success }]} onPress={() => go('financeMoneyIn', { new: '1' })} accessibilityRole="button" accessibilityLabel="Add money in">
            <Ionicons name="arrow-down-circle" size={26} color="#FFFFFF" /><Text style={styles.bigText}>Add money in</Text>
          </TouchableOpacity></TourTarget>
          <TourTarget id="fin.record_payment_button"><TouchableOpacity style={[styles.big, { backgroundColor: theme.colors.primary }]} onPress={() => go('financePayments', { new: '1' })} accessibilityRole="button" accessibilityLabel="Record a payment">
            <Ionicons name="arrow-up-circle" size={26} color="#FFFFFF" /><Text style={styles.bigText}>Record a payment</Text>
          </TouchableOpacity></TourTarget>
          <TourTarget id="fin.give_advance_button"><TouchableOpacity style={[styles.big, { backgroundColor: theme.colors.warning }]} onPress={() => go('financeAdvances', { new: '1' })} accessibilityRole="button" accessibilityLabel="Give an advance">
            <Ionicons name="cash" size={26} color="#FFFFFF" /><Text style={styles.bigText}>Give an advance</Text>
          </TouchableOpacity></TourTarget>
        </View>

        {/* The Guide card opens the lessons; this home already has its own Assistant card, so no second Assistant button. */}
        <GuideCard withAssistant={false} />
        <AssistantCard />

        <View style={{ paddingHorizontal: 20, gap: 14 }}>
          <Async state={dash}>{(d) => (
            <>
              {d.past_months_still_open?.length > 0 && (
                <Card tone="amber">
                  <Text style={s.line}>{d.past_months_still_open.length === 1 ? `${monthLabel(d.past_months_still_open[0])} is over but not closed yet.` : `These months are over but not closed yet: ${d.past_months_still_open.map(monthLabel).join(', ')}.`}</Text>
                  <Btn label="Go to Reports to close a month" tone="plain" small onPress={() => go('financeReports')} />
                </Card>
              )}
              <View style={styles.stats}>
                {stat(d.month_in, `In, ${monthLabel(d.month)}`, theme.colors.success)}
                {stat(d.month_out, `Out, ${monthLabel(d.month)}`, theme.colors.info)}
                {stat(d.receipts_missing, d.receipts_overdue > 0 ? `Receipts to chase (${d.receipts_overdue} late)` : 'Receipts to chase', d.receipts_overdue > 0 ? theme.colors.error : theme.colors.warning, () => go('financeReceipts'))}
              </View>

              <View style={s.row}>
                <Text style={[s.group, { flex: 1 }]}>Balances</Text>
                <Text style={s.cardTitle}>All accounts: {d.total}</Text>
              </View>
              {d.accounts.length === 0 ? (
                <>
                  <Empty text="There are no accounts yet. Add your first account (for example Cash on hand) in Accounts, then you can record money in." />
                  <Btn label="Go to Accounts" onPress={() => go('financeAccounts')} />
                </>
              ) : <TourTarget id="fin.balances"><View style={{ gap: 14 }}>{d.accounts.filter((a) => a.active).map((a) => (
                <TouchableOpacity key={a.id} style={s.card} onPress={() => go('financeLedger', { account: String(a.id) })} accessibilityRole="button" accessibilityLabel={`${a.name}, balance ${a.balance}`}>
                  <Text style={s.label}>{a.name}</Text>
                  <Text style={[styles.balance, a.balance_kobo < 0 && { color: theme.colors.error }]}>{a.balance}</Text>
                </TouchableOpacity>
              ))}</View></TourTarget>}
            </>
          )}</Async>

          {EXTRA_SECTIONS.map((S, i) => <S key={i} />)}

          <Group text="Latest ten lines" />
          <Async state={latest}>{(p) => p.items.length === 0 ? <Empty text="Nothing has been recorded yet." /> : (
            <View style={{ gap: 10 }}>
              {p.items.map((e) => <EntryCard key={e.id} e={e} />)}
              <Btn label="See the whole ledger" tone="plain" onPress={() => go('financeLedger')} />
            </View>
          )}</Async>

          <Group text="Everything else" />
          <View style={styles.grid}>
            {tile(styles, 'wallet-outline', theme.colors.info, 'Accounts', 'Balances, move money', () => go('financeAccounts'))}
            {tile(styles, 'book-outline', theme.colors.primary, 'Ledger', 'Every line, reverse', () => go('financeLedger'))}
            {tile(styles, 'pie-chart-outline', theme.colors.warning, 'Budgets', 'And church releases', () => go('financeBudgets'))}
            {tile(styles, 'bar-chart-outline', theme.colors.success, 'Reports', 'Statement, church report, close a month', () => go('financeReports'))}
            {tile(styles, 'cash-outline', theme.colors.warning, 'Advances', 'Give, report, accept', () => go('financeAdvances'))}
            {tile(styles, 'scale-outline', theme.colors.info, 'Reconciliation', 'Count cash, bank check', () => go('financeReconcile'))}
            {tile(styles, 'shield-checkmark-outline', theme.colors.error, 'Warnings', 'What to look at, and why', () => go('financeWarnings'))}
            {tile(styles, 'key-outline', theme.colors.primary, 'Seat', 'Who holds it, seat code, hand over', () => go('financeSeat'))}
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  )
}

const tile = (styles: any, icon: keyof typeof Ionicons.glyphMap, color: string, title: string, sub: string, onPress: () => void) => (
  <TouchableOpacity style={styles.tile} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title} - ${sub}`}>
    <View style={[styles.tileIcon, { backgroundColor: color }]}><Ionicons name={icon} size={24} color="#FFFFFF" /></View>
    <Text style={styles.tileTitle}>{title}</Text>
    <Text style={styles.tileSub}>{sub}</Text>
  </TouchableOpacity>
)

const createStyles = (theme: any) => StyleSheet.create({
  bigRow: { gap: 12, paddingHorizontal: 20, marginTop: 16 },
  big: { minHeight: 64, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16 },
  bigText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', minHeight: 80 },
  statN: { fontSize: 18, fontWeight: '800', color: '#FFFFFF', width: '100%', textAlign: 'center' },
  statL: { fontSize: 11, fontWeight: '700', color: '#FFFFFF', marginTop: 4, textAlign: 'center' },
  balance: { fontSize: 24, fontWeight: '800', color: theme.colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  tile: { width: '47%', backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: theme.colors.border },
  tileIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  tileTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  tileSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
})

// The seat gate comes first: nothing is asked of the server until this phone is allowed to use Finance.
const FinanceDashboard = () => <FinanceGate><FinanceDashboardInner /></FinanceGate>

export default FinanceDashboard
