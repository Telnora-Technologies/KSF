import React from 'react'
import { Text, View } from 'react-native'
import { router } from 'expo-router'
import { financeApi } from './financeApi'
import { Async, Btn, Card, Group, Pill, useFin, useLoad } from './ui'
import { MyAdvancesCard } from './MyAdvancesCard'

// The Steward's extra dashboard sections (listed in DashboardScreen's EXTRA_SECTIONS): any advance the Steward has been
// given as a person, the private warnings, and the advances out with the "Give an advance" button.
const go = (screen: string, params?: Record<string, string>) => router.push({ pathname: `/(app)/${screen}`, params } as any)

/** The Steward may also be given an advance by the other holder. Draws nothing when there is none. */
export const MyAdvancesSection: React.FC = () => <View style={{ marginHorizontal: -20 }}><MyAdvancesCard /></View>

export const WarningsSection: React.FC = () => {
  const { s } = useFin()
  const summary = useLoad(() => financeApi.summary(), [])
  return (
    <>
      <Group text="Warnings" />
      <Async state={summary}>{(sm) => (
        <Card tone={sm.things_to_look_at > 0 ? 'amber' : 'green'}>
          <Text style={s.cardTitle}>{sm.morning_line}</Text>
          <View style={s.chipRow}>
            <Pill text={`${sm.warnings.serious} serious`} tone="red" />
            <Pill text={`${sm.warnings.warning} to look at`} tone="amber" />
            <Pill text={`${sm.warnings.info} for information`} tone="blue" />
            {sm.advances_overdue > 0 ? <Pill text={`${sm.advances_overdue} advance${sm.advances_overdue === 1 ? '' : 's'} late`} tone="red" /> : null}
            {sm.month_end_items > 0 ? <Pill text={`${sm.month_end_items} month-end item${sm.month_end_items === 1 ? '' : 's'}`} /> : null}
          </View>
          <Btn label="Open warnings" tone="plain" small onPress={() => go('financeWarnings')} />
        </Card>
      )}</Async>
    </>
  )
}

export const AdvancesSection: React.FC = () => {
  const { s } = useFin()
  const holdings = useLoad(() => financeApi.holdings(), [])
  const summary = useLoad(() => financeApi.summary(), [])
  return (
    <>
      <Group text="Advances" />
      <Card>
        <Async state={holdings}>{(rows) => {
          const open = rows.reduce((n, h) => n + h.count, 0)
          return (
            <View style={{ gap: 8 }}>
              <Text style={s.cardTitle}>{open === 0 ? 'No advances are out right now.' : `${open} advance${open === 1 ? ' is' : 's are'} out with ${rows.length} ${rows.length === 1 ? 'person' : 'people'}.`}</Text>
              {(summary.data?.advance_reports_waiting ?? 0) > 0 ? <View style={s.chipRow}><Pill text={`${summary.data?.advance_reports_waiting} report${summary.data?.advance_reports_waiting === 1 ? '' : 's'} waiting`} tone="amber" /></View> : null}
            </View>
          )
        }}</Async>
        <Btn label="Give an advance" onPress={() => go('financeAdvances', { new: '1' })} />
        <Btn label="See all advances" tone="plain" small onPress={() => go('financeAdvances')} />
      </Card>
    </>
  )
}
