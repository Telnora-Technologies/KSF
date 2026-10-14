import React, { useCallback, useState } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect } from 'expo-router'
import { useAppTheme } from '../../theme/useAppTheme'
import { confirmItIsYou } from '../../utils/secureCheckIn'
import { financeApi, FinMyAdvance, FinMyAdvances } from './financeApi'
import { formatKobo } from './money'
import { ReportSheet } from './advanceParts'
import { plainDay } from './ui'
import { sharePdf } from './documents'

// "My advances": money Finance has given this person for the work. They confirm they received it with their
// fingerprint (or the phone's PIN), exactly like equipment, then report what they spent. Works for every signed-in
// person and only ever reads their OWN advances from /finance-me. It draws nothing when there are none, and shows no
// error if the list cannot be read (so a person who never had an advance never sees anything about money).
// `showEmpty` is for the full screen: it then says there is nothing instead of drawing nothing.
export const MyAdvancesCard: React.FC<{ showEmpty?: boolean }> = ({ showEmpty }) => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const [data, setData] = useState<FinMyAdvances>({ advances: [], expense_categories: [] })
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState<number | null>(null)
  const [message, setMessage] = useState<{ text: string; warn?: boolean } | null>(null)
  const [reporting, setReporting] = useState<FinMyAdvance | null>(null)
  const [slipBusy, setSlipBusy] = useState<number | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await financeApi.myAdvances()
      setData({ advances: Array.isArray(r?.advances) ? r.advances : [], expense_categories: Array.isArray(r?.expense_categories) ? r.expense_categories : [] })
    } catch {
      setData({ advances: [], expense_categories: [] })
    } finally {
      setLoaded(true)
    }
  }, [])
  useFocusEffect(useCallback(() => { load() }, [load]))

  const confirm = async (a: FinMyAdvance) => {
    setBusy(a.id); setMessage(null)
    try {
      const method = await confirmItIsYou('Confirm you received your advance')
      const res = await financeApi.confirmMyAdvance(a.id, method)
      setMessage({ text: res.message || 'Thank you. Your receipt is confirmed.' })
      await load()
    } catch (e: any) {
      setMessage({ text: e?.message || 'Could not confirm. Please try again.', warn: true })
    } finally {
      setBusy(null)
    }
  }

  // The person's own advance slip: downloaded with their sign-in header into the cache, then the share sheet opens.
  const downloadSlip = async (a: FinMyAdvance) => {
    if (slipBusy !== null) return
    setSlipBusy(a.id); setMessage(null)
    try {
      const uri = await financeApi.downloadMyAdvanceSlip(a.id)
      await sharePdf(uri, 'My advance slip')
    } catch (e: any) {
      setMessage({ text: e?.message || 'Could not get your slip. Please try again.', warn: true })
    } finally {
      setSlipBusy(null)
    }
  }

  if (data.advances.length === 0 && !message) {
    if (showEmpty && loaded) return <Text style={styles.empty}>You have no advances right now.</Text>
    return null
  }
  return (
    <View style={[styles.card, showEmpty && { marginHorizontal: 0 }]}>
      <View style={styles.head}>
        <View style={styles.icon}><Ionicons name="cash" size={24} color="#FFFFFF" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>My advances</Text>
          <Text style={styles.sub}>Money Finance gave you for the work. Confirm you got it, then report what you spent.</Text>
        </View>
      </View>
      {data.advances.map((a) => (
        <View key={a.id} style={styles.row}>
          {a.status === 'waiting_confirm' ? <Text style={styles.rowText}>Finance has given you {a.amount} for {a.purpose} - confirm that you received it.</Text> : null}
          {a.status === 'open' ? <Text style={styles.rowText}>You hold {a.amount} for {a.purpose}. Please report what you spent by {plainDay(a.due_on)}.</Text> : null}
          {a.status === 'retirement_pending' ? <Text style={styles.rowText}>You sent your report for {a.amount} ({a.purpose}). Finance will look at it.</Text> : null}
          {a.overdue && a.status !== 'retirement_pending' ? <Text style={[styles.rowText, { color: '#B91C1C' }]}>This is {a.days_overdue ? `${a.days_overdue} day${a.days_overdue === 1 ? '' : 's'} ` : ''}late.</Text> : null}
          {a.send_back_note && a.status === 'open' ? <Text style={[styles.rowText, { color: '#92400E' }]}>Finance sent your report back: {a.send_back_note}</Text> : null}
          {a.report_sent && a.report_adds_up !== undefined ? (
            a.report_adds_up
              ? <Text style={[styles.rowText, { color: '#047857' }]}>Your report adds up.</Text>
              : <Text style={[styles.rowText, { color: '#B91C1C' }]}>Your report does not add up{a.report_difference_kobo ? ` (${formatKobo(Math.abs(a.report_difference_kobo))} ${a.report_difference_kobo > 0 ? 'not accounted for' : 'more than was given'})` : ''}. Finance may send it back with a question.</Text>
          ) : null}
          {a.can_confirm ? (
            <TouchableOpacity style={[styles.btn, busy === a.id && { opacity: 0.6 }]} onPress={() => confirm(a)} disabled={busy === a.id} accessibilityRole="button" accessibilityLabel="Confirm I received it">
              {busy === a.id ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.btnText}>Confirm I received it</Text>}
            </TouchableOpacity>
          ) : null}
          {a.can_retire ? (
            <TouchableOpacity style={[styles.btn, { backgroundColor: theme.colors.primary }]} onPress={() => { setMessage(null); setReporting(a) }} accessibilityRole="button" accessibilityLabel="Report what you spent">
              <Text style={styles.btnText}>Report what you spent</Text>
            </TouchableOpacity>
          ) : null}
          {a.status !== 'waiting_confirm' && a.status !== 'cancelled' ? (
            <TouchableOpacity style={[styles.btn, { backgroundColor: theme.colors.primary }, slipBusy !== null && { opacity: 0.6 }]} onPress={() => downloadSlip(a)} disabled={slipBusy !== null} accessibilityRole="button" accessibilityLabel="Download my slip">
              {slipBusy === a.id ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.btnText}>Download my slip</Text>}
            </TouchableOpacity>
          ) : null}
        </View>
      ))}
      {message ? <Text style={[styles.msg, message.warn && { color: theme.colors.error }]}>{message.text}</Text> : null}
      {reporting ? (
        <ReportSheet title="Report what you spent" categories={data.expense_categories} advanceKobo={reporting.amount_kobo}
          confirmTitle="Send your report?" submitLabel="Review and send"
          confirmSentence={(spent, back) => `Send your report to Finance? You spent ${spent} and are handing back ${back} of the ${reporting.amount} you were given for ${reporting.purpose}.`}
          onSubmit={async (b) => {
            const r = await financeApi.reportMyAdvance(reporting.id, b)
            setMessage(r.report_adds_up === false
              ? { text: 'Your report was sent, but it does not add up. Finance may send it back with a question.', warn: true }
              : { text: 'Your report was sent and it adds up. Thank you.' })
            await load()
          }}
          onClose={() => setReporting(null)} />
      ) : null}
    </View>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, marginHorizontal: 20, marginBottom: 24, borderWidth: 2, borderColor: '#F59E0B', gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#F59E0B', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '900', color: theme.colors.text },
  sub: { fontSize: 13, color: theme.colors.textSecondary },
  row: { gap: 8, backgroundColor: '#FEF3C7', borderRadius: 12, padding: 12 },
  rowText: { fontSize: 14, fontWeight: '700', color: '#1F2937' },
  btn: { backgroundColor: '#D97706', minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnText: { color: '#FFFFFF', fontWeight: '800' },
  msg: { fontSize: 13, fontWeight: '700', color: theme.colors.success },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, paddingVertical: 28, paddingHorizontal: 24 },
})

export default MyAdvancesCard
