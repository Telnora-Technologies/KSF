import React, { useEffect, useMemo, useRef, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Alert, ActivityIndicator, Modal, TextInput, Pressable, Switch } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useLocalSearchParams } from 'expo-router'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import type { AppTheme } from '../../../theme/useAppTheme'
import {
  useGetFindingsQuery,
  useGetFindingsSummaryQuery,
  useGetFindingQuery,
  useAcknowledgeFindingMutation,
  useResolveFindingMutation,
  useRunFindingsNowMutation,
  useGetFindingChecksQuery,
  useSetFindingCheckMutation,
  useResetFindingCheckMutation,
  useGetFindingsMorningQuery,
  useGetFindingsDigestQuery,
  useSetFindingsDigestMutation,
  useSendFindingsDigestTestMutation,
} from '../../../state/features/apiSlice'
import type { CheckState, DigestState, Finding, FindingJob, FindingSeverity, MorningSummary } from '../../../types'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { TourTarget } from '../../tutor/TourTarget'

// Problems (Admin only): things the system noticed by itself, worst first.
// Nothing here is typed in by a person; the server writes every sentence. See FINDINGS_CONTRACT.md.

type Tab = 'open' | 'acknowledged' | 'resolved' | 'settings'

// The interactive tutor's names for the four tabs.
const TAB_TARGETS: Record<Tab, string> = {
  open: 'problems.tab_open',
  acknowledged: 'problems.tab_seen',
  resolved: 'problems.tab_closed',
  settings: 'problems.tab_settings',
}

const TABS: { key: Tab; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'acknowledged', label: 'Seen' },
  { key: 'resolved', label: 'Closed' },
  { key: 'settings', label: 'What I watch for' },
]

const KIND_LABEL: Record<string, string> = {
  op_no_gideon: 'Operation without a Gideon',
  op_thin_roster: 'Operation with nobody on its roster',
  open_checkin_old: 'Check-ins never closed',
  incident_unassigned: 'Incident nobody has taken',
  incident_stale: 'Incident not updated for hours',
  equipment_overdue: 'Equipment overdue',
  letters_no_owner: 'Letters nobody holds',
  actions_no_owner: 'Actions nobody owns',
  checkin_refusals: 'Repeated refused check-ins',
  routine_unanswered: 'Routine check not answered',
  op_stuck: 'Operation stuck',
  job_stale: 'Background job stopped',
  no_push_token_admin: 'Admins who cannot get phone alerts',
}

const kindLabel = (k: string) => KIND_LABEL[k] ?? k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

const SEVERITY_LABEL: Record<FindingSeverity, string> = { critical: 'Critical', warning: 'Warning', info: 'For your information' }
const SEVERITY_ICON: Record<FindingSeverity, keyof typeof Ionicons.glyphMap> = {
  critical: 'alert-circle',
  warning: 'warning',
  info: 'information-circle',
}

const JOB_STATUS_TEXT: Record<FindingJob['status'], string> = {
  ok: 'Running normally',
  stale: 'Has stopped running',
  failing: 'Keeps failing',
  waiting: 'Waiting for its first run',
}

const jobName = (n: string) => n.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase())

const agoText = (hours: number) => {
  if (hours < 1) return 'Opened less than an hour ago'
  if (hours < 48) return `Opened ${hours} h ago`
  return `Opened ${Math.round(hours / 24)} days ago`
}

const lastRunText = (iso?: string | null) => {
  if (!iso) return 'Has not finished a run yet'
  const t = new Date(iso).getTime()
  if (isNaN(t)) return ''
  const mins = Math.max(0, Math.round((Date.now() - t) / 60000))
  if (mins < 1) return 'Last ran just now'
  if (mins < 60) return `Last ran ${mins} min ago`
  const h = Math.round(mins / 60)
  if (h < 48) return `Last ran ${h} h ago`
  return `Last ran ${Math.round(h / 24)} days ago`
}

const errorText = (e: any) => e?.data?.message || e?.error || e?.message || 'Something went wrong. Please try again.'

type Styles = ReturnType<typeof createStyles>

const hourLabel = (h: number) => `${h <= 12 ? h : h - 12}:00 ${h < 12 ? 'am' : 'pm'}`
const DIGEST_HOURS = [4, 5, 6, 7, 8, 9, 10, 11, 12]

const unitWord = (unit: string, n?: number) => {
  if (unit === 'count') return n === 1 ? 'time' : 'times'
  return unit
}
const rangeText = (p: { min: number; max: number; unit: string }) => `${p.min} to ${p.max} ${unitWord(p.unit, p.max)}`

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

// ---- Today: the morning summary, shown at the top ----
const TodaySection = ({ q, theme, styles }: { q: ReturnType<typeof useGetFindingsMorningQuery>; theme: AppTheme; styles: Styles }) => {
  const [open, setOpen] = useState(true)
  const m: MorningSummary | undefined = q.data
  const nothing = !!m && m.lines.some((l) => l.toLowerCase().includes('nothing needs you today')) && m.starting_today.length === 0
  return (
    <View style={styles.todayBox}>
      <TouchableOpacity
        style={styles.todayHead}
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Today, ${open ? 'tap to hide' : 'tap to show'}`}
      >
        <Ionicons name="sunny" size={22} color={theme.colors.primary} />
        <Text style={styles.todayTitle}>Today</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={22} color={theme.colors.textSecondary} />
      </TouchableOpacity>
      {open ? (
        q.isLoading ? (
          <View style={styles.center}><ActivityIndicator color={theme.colors.primary} /><Text style={styles.muted}>Getting the summary for today...</Text></View>
        ) : q.isError || !m ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={20} color={theme.colors.error} />
            <Text style={styles.errorText}>Could not load the summary for today. {errorText(q.error)}</Text>
            <TouchableOpacity style={styles.linkBtn} onPress={() => q.refetch()} accessibilityRole="button" accessibilityLabel="Try again"><Text style={styles.retry}>Try again</Text></TouchableOpacity>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {m.lines.map((l, i) => <Text key={i} style={styles.body}>{l}</Text>)}
            {nothing ? <Text style={[styles.body, { fontWeight: '800' }]}>Nothing needs you today.</Text> : null}

            {m.starting_today.length > 0 ? <Text style={styles.subHead}>Operations today</Text> : null}
            {m.starting_today.map((o) => {
              const noGideon = !o.gideon
              return (
                <View key={o.id} style={styles.opRow}>
                  <Text style={styles.cardTitle}>{o.name}</Text>
                  <Text style={styles.meta}>{o.start_time ? `Starts at ${o.start_time}` : 'No start time'} - {o.status}{o.venue ? ` - ${o.venue}` : ''}</Text>
                  {noGideon ? (
                    <View style={styles.inlineRow}>
                      <Ionicons name="warning" size={16} color={theme.colors.warning} />
                      <Text style={[styles.body, { color: theme.colors.warning, fontWeight: '800' }]}>No Gideon yet</Text>
                    </View>
                  ) : (
                    <Text style={styles.body}>Gideon: {o.gideon}</Text>
                  )}
                  <Text style={styles.body}>{plural(o.roster_count, 'person', 'people')} on the roster</Text>
                  {o.needs ? <Text style={[styles.muted, { color: theme.colors.warning }]}>Needs: {o.needs}</Text> : null}
                </View>
              )
            })}

            {m.overdue.lines.length > 0 ? <Text style={styles.subHead}>Overdue</Text> : null}
            {m.overdue.lines.map((l, i) => <Text key={i} style={styles.body}>{l}</Text>)}

            <Text style={styles.subHead}>Yesterday</Text>
            <View style={styles.countRow}>
              {[
                { label: 'Incidents', value: m.yesterday.incidents },
                { label: 'Critical', value: m.yesterday.critical_incidents },
                { label: 'Check-ins', value: m.yesterday.check_ins },
                { label: 'Refused', value: m.yesterday.refused_check_ins },
              ].map((c) => (
                <View key={c.label} style={styles.countBox} accessible accessibilityLabel={`${c.label} yesterday: ${c.value}`}>
                  <Text style={[styles.countNum, { color: theme.colors.text }]}>{c.value}</Text>
                  <Text style={styles.countLabel}>{c.label}</Text>
                </View>
              ))}
            </View>
          </View>
        )
      ) : null}
    </View>
  )
}

// ---- One problem check: on/off + limits ----
const CheckCard = ({ check, theme, styles }: { check: CheckState; theme: AppTheme; styles: Styles }) => {
  const [setCheck, { isLoading: saving }] = useSetFindingCheckMutation()
  const [resetCheck, { isLoading: resetting }] = useResetFindingCheckMutation()
  const [enabled, setEnabled] = useState(check.enabled)
  const [vals, setVals] = useState<Record<string, string>>({})
  const [err, setErr] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  // Start again from the server's numbers whenever they change (after a save, reset or refresh).
  const serverKey = JSON.stringify([check.enabled, check.values])
  useEffect(() => {
    const v: Record<string, string> = {}
    check.params.forEach((p) => { v[p.key] = String(check.values[p.key] ?? p.default) })
    setVals(v)
    setEnabled(check.enabled)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey])

  const changedParams: Record<string, number> = {}
  let badInput: string | null = null
  check.params.forEach((p) => {
    const raw = (vals[p.key] ?? '').trim()
    const n = Number(raw)
    if (raw === '' || !Number.isInteger(n)) {
      badInput = `"${p.label}" needs a whole number.`
    } else if (n < p.min || n > p.max) {
      badInput = `"${p.label}" must be ${rangeText(p)}.`
    }
    if (raw !== '' && Number.isInteger(n) && n !== (check.values[p.key] ?? p.default)) changedParams[p.key] = n
  })
  const enabledChanged = enabled !== check.enabled
  const changed = enabledChanged || Object.keys(changedParams).length > 0

  const onSwitch = (next: boolean) => {
    setSaved(null)
    setErr(null)
    if (!next) {
      Alert.alert(
        'Switch this check off?',
        `The system will stop watching for this. The ${plural(check.open_count, 'problem', 'problems')} open from it will close by themselves. Tap Save to confirm.`,
        [
          { text: 'Keep it on', style: 'cancel' },
          { text: 'Switch off', style: 'destructive', onPress: () => setEnabled(false) },
        ],
      )
    } else {
      setEnabled(true)
    }
  }

  const onSave = async () => {
    setErr(null)
    setSaved(null)
    if (badInput) { setErr(badInput); return }
    const body: { enabled?: boolean; params?: Record<string, number> } = {}
    if (enabledChanged) body.enabled = enabled
    if (Object.keys(changedParams).length > 0) body.params = changedParams
    try {
      await setCheck({ kind: check.kind, body }).unwrap()
      setSaved('Saved. The change applies from the next check (within 5 minutes).')
    } catch (e: any) {
      setErr(errorText(e))
    }
  }

  const onReset = () => {
    Alert.alert(
      'Put back to standard?',
      'This brings back the standard limits and also switches the check on.',
      [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Put back',
          onPress: async () => {
            setErr(null)
            setSaved(null)
            try {
              await resetCheck(check.kind).unwrap()
              setSaved('Put back to standard.')
            } catch (e: any) {
              setErr(errorText(e))
            }
          },
        },
      ],
    )
  }

  return (
    <View style={[styles.card, { borderLeftColor: enabled ? theme.colors.success : theme.colors.textSecondary }]}>
      <View style={styles.checkHead}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.cardTitle}>{check.title}</Text>
          {check.customised ? (
            <View style={[styles.badge, { borderColor: theme.colors.primary, alignSelf: 'flex-start' }]}>
              <Text style={[styles.badgeText, { color: theme.colors.primary }]}>Changed from standard</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.switchBox}>
          <Switch
            value={enabled}
            onValueChange={onSwitch}
            accessibilityLabel={`${check.title}: ${enabled ? 'on' : 'off'}`}
            trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
          />
          <Text style={[styles.switchText, { color: enabled ? theme.colors.success : theme.colors.textSecondary }]}>{enabled ? 'On' : 'Off'}</Text>
        </View>
      </View>
      <Text style={styles.body}>{check.description}</Text>
      <Text style={styles.muted}>
        {check.open_count === 0 ? 'No problems open from this check.' : `${plural(check.open_count, 'problem', 'problems')} open from this check.`}
      </Text>

      {check.params.length === 0 ? (
        <Text style={styles.muted}>This check has no limits to change. You can only switch it on or off.</Text>
      ) : (
        check.params.map((p) => (
          <View key={p.key} style={{ gap: 4 }}>
            <Text style={styles.paramLabel}>{p.label}</Text>
            <View style={styles.inlineRow}>
              <TextInput
                style={styles.numInput}
                value={vals[p.key] ?? ''}
                onChangeText={(t) => { setVals((v) => ({ ...v, [p.key]: t.replace(/[^0-9]/g, '') })); setSaved(null); setErr(null) }}
                keyboardType="number-pad"
                editable={enabled}
                maxLength={5}
                accessibilityLabel={`${p.label}, in ${unitWord(p.unit)}`}
              />
              <Text style={styles.body}>{unitWord(p.unit)}</Text>
            </View>
            <Text style={styles.muted}>Allowed: {rangeText(p)}. Standard: {p.default}.</Text>
          </View>
        ))
      )}

      {err ? <Text style={[styles.body, { color: theme.colors.error }]} accessibilityLiveRegion="polite">{err}</Text> : null}
      {saved ? <Text style={[styles.body, { color: theme.colors.success }]} accessibilityLiveRegion="polite">{saved}</Text> : null}

      <View style={styles.buttons}>
        <TouchableOpacity
          style={[styles.btn, styles.btnSecondary, resetting && { opacity: 0.6 }]}
          onPress={onReset}
          disabled={resetting || saving}
          accessibilityRole="button"
          accessibilityLabel={`Put back to standard: ${check.title}`}
        >
          {resetting ? <ActivityIndicator color={theme.colors.primary} /> : null}
          <Text style={[styles.btnText, { color: theme.colors.primary }]}>Put back to standard</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.btn, styles.btnPrimary, (!changed || saving) && { opacity: 0.45 }]}
          onPress={onSave}
          disabled={!changed || saving}
          accessibilityRole="button"
          accessibilityState={{ disabled: !changed || saving }}
          accessibilityLabel={`Save: ${check.title}`}
        >
          {saving ? <ActivityIndicator color={theme.colors.white} /> : null}
          <Text style={[styles.btnText, { color: theme.colors.white }]}>Save</Text>
        </TouchableOpacity>
      </View>
    </View>
  )
}

// ---- Daily morning summary settings ----
const DigestCard = ({ digest, theme, styles }: { digest: DigestState; theme: AppTheme; styles: Styles }) => {
  const [setDigest, { isLoading: saving }] = useSetFindingsDigestMutation()
  const [sendTest, { isLoading: testing }] = useSendFindingsDigestTestMutation()
  const [testNote, setTestNote] = useState<string | null>(null)
  const [testErr, setTestErr] = useState<string | null>(null)
  const [enabled, setEnabled] = useState(digest.enabled)
  const [hour, setHour] = useState(digest.hour)
  const [err, setErr] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  useEffect(() => {
    setEnabled(digest.enabled)
    setHour(digest.hour)
  }, [digest.enabled, digest.hour])

  const changed = enabled !== digest.enabled || hour !== digest.hour

  const onSave = async () => {
    setErr(null)
    setSaved(null)
    const body: { enabled?: boolean; hour?: number } = {}
    if (enabled !== digest.enabled) body.enabled = enabled
    if (hour !== digest.hour) body.hour = hour
    try {
      await setDigest(body).unwrap()
      setSaved('Saved.')
    } catch (e: any) {
      setErr(errorText(e))
    }
  }

  const onSendTest = async () => {
    setTestErr(null)
    setTestNote(null)
    try {
      await sendTest().unwrap()
      setTestNote('Sent. Look at your notifications.')
    } catch (e: any) {
      setTestErr(errorText(e))
    }
  }

  return (
    <View style={[styles.card, { borderLeftColor: theme.colors.primary }]}>
      <View style={styles.checkHead}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.cardTitle}>Daily morning summary</Text>
          <Text style={styles.body}>Every day you get one message on your phone telling you what needs you today.</Text>
        </View>
        <View style={styles.switchBox}>
          <Switch
            value={enabled}
            onValueChange={(v) => { setEnabled(v); setSaved(null); setErr(null) }}
            accessibilityLabel={`Daily morning summary: ${enabled ? 'on' : 'off'}`}
            trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
          />
          <Text style={[styles.switchText, { color: enabled ? theme.colors.success : theme.colors.textSecondary }]}>{enabled ? 'On' : 'Off'}</Text>
        </View>
      </View>

      <Text style={styles.paramLabel}>Send it from this hour (Nigerian time)</Text>
      <View style={styles.hourWrap}>
        {DIGEST_HOURS.map((h) => {
          const active = hour === h
          return (
            <TouchableOpacity
              key={h}
              style={[styles.hourChip, active && styles.hourChipActive, !enabled && { opacity: 0.5 }]}
              onPress={() => { setHour(h); setSaved(null); setErr(null) }}
              disabled={!enabled}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${hourLabel(h)} Nigerian time`}
            >
              <Text style={[styles.hourText, active && { color: theme.colors.white }]}>{hourLabel(h)}</Text>
            </TouchableOpacity>
          )
        })}
      </View>

      <Text style={styles.muted}>{digest.sent_today ? 'Sent today' : 'Not sent yet'}</Text>
      {err ? <Text style={[styles.body, { color: theme.colors.error }]} accessibilityLiveRegion="polite">{err}</Text> : null}
      {saved ? <Text style={[styles.body, { color: theme.colors.success }]} accessibilityLiveRegion="polite">{saved}</Text> : null}

      <TouchableOpacity
        style={[styles.btn, styles.btnPrimary, (!changed || saving) && { opacity: 0.45 }]}
        onPress={onSave}
        disabled={!changed || saving}
        accessibilityRole="button"
        accessibilityState={{ disabled: !changed || saving }}
        accessibilityLabel="Save the morning summary settings"
      >
        {saving ? <ActivityIndicator color={theme.colors.white} /> : null}
        <Text style={[styles.btnText, { color: theme.colors.white }]}>Save</Text>
      </TouchableOpacity>

      <Text style={styles.muted}>Want to see what it looks like? I will send you one now. It goes only to you, and the real one for today is not used up.</Text>
      {testErr ? <Text style={[styles.body, { color: theme.colors.error }]} accessibilityLiveRegion="polite">{testErr}</Text> : null}
      {testNote ? <Text style={[styles.body, { color: theme.colors.success }]} accessibilityLiveRegion="polite">{testNote}</Text> : null}
      <TouchableOpacity
        style={[styles.btn, styles.btnSecondary, testing && { opacity: 0.6 }]}
        onPress={onSendTest}
        disabled={testing}
        accessibilityRole="button"
        accessibilityState={{ disabled: testing }}
        accessibilityLabel="Send me a test of the morning summary now"
      >
        {testing ? <ActivityIndicator color={theme.colors.primary} /> : null}
        <Text style={[styles.btnText, { color: theme.colors.primary }]}>Send me a test now</Text>
      </TouchableOpacity>
    </View>
  )
}

const ProblemsScreen = () => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const { user } = useSelector((state: RootState) => state.auth)
  const params = useLocalSearchParams<{ id?: string }>()
  const targetId = params?.id ? Number(params.id) : undefined

  const [tab, setTab] = useState<Tab>('open')
  const [noteFor, setNoteFor] = useState<Finding | null>(null)
  const [note, setNote] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [runMessage, setRunMessage] = useState<string | null>(null)

  const summaryQ = useGetFindingsSummaryQuery(undefined, { pollingInterval: 60000, skipPollingIfUnfocused: true })
  const isSettings = tab === 'settings'
  const listQ = useGetFindingsQuery({ status: isSettings ? 'open' : tab }, { skip: isSettings })
  const morningQ = useGetFindingsMorningQuery()
  const checksQ = useGetFindingChecksQuery(undefined, { skip: !isSettings })
  const digestQ = useGetFindingsDigestQuery(undefined, { skip: !isSettings })
  const targetQ = useGetFindingQuery(targetId as number, { skip: !targetId || isNaN(targetId) })
  const [acknowledge] = useAcknowledgeFindingMutation()
  const [resolve] = useResolveFindingMutation()
  const [runNow, { isLoading: running }] = useRunFindingsNowMutation()

  // When opened from a notification, jump to the tab the problem is on (once).
  const jumped = useRef(false)
  useEffect(() => {
    if (!jumped.current && targetQ.data) {
      jumped.current = true
      setTab(targetQ.data.status)
    }
  }, [targetQ.data])

  const summary = summaryQ.data
  // The internal "detector:..." heartbeats are shown only when one of them has a problem.
  const shownJobs = (summary?.jobs ?? []).filter((j) => !j.name.startsWith('detector:') || j.status !== 'ok')
  const list = listQ.data?.findings ?? []
  // Make sure the problem from the notification shows even if it is not in the list yet.
  const target = targetQ.data
  const shown: Finding[] = target && target.status === tab && !list.some((f) => f.id === target.id) ? [target, ...list] : list

  const onRefresh = () => {
    summaryQ.refetch(); morningQ.refetch()
    if (isSettings) { checksQ.refetch(); digestQ.refetch() } else { listQ.refetch() }
    if (targetId) targetQ.refetch()
  }

  const severityColor = (s: FindingSeverity) => (s === 'critical' ? theme.colors.error : s === 'warning' ? theme.colors.warning : theme.colors.textSecondary)

  const doAck = async () => {
    if (!noteFor) return
    const f = noteFor
    setBusyId(f.id)
    setNoteFor(null)
    try {
      await acknowledge({ id: f.id, note: note.trim() }).unwrap()
    } catch (e: any) {
      Alert.alert('Could not save', errorText(e))
    } finally {
      setBusyId(null)
      setNote('')
    }
  }

  const askClose = (f: Finding) => {
    Alert.alert(
      'Close this problem?',
      'If the problem is still there, the next check can open it again.',
      [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Close it',
          style: 'destructive',
          onPress: async () => {
            setBusyId(f.id)
            try {
              await resolve({ id: f.id }).unwrap()
            } catch (e: any) {
              Alert.alert('Could not close', errorText(e))
            } finally {
              setBusyId(null)
            }
          },
        },
      ],
    )
  }

  const doRun = async () => {
    setRunMessage(null)
    try {
      const r = await runNow().unwrap()
      const bits: string[] = []
      if (r.opened > 0) bits.push(`${r.opened} new`)
      if (r.reopened > 0) bits.push(`${r.reopened} came back`)
      if (r.resolved > 0) bits.push(`${r.resolved} solved by themselves`)
      let msg = bits.length ? `Check finished: ${bits.join(', ')}.` : 'Check finished. Nothing changed.'
      if (r.failed_detectors?.length) msg += ` ${r.failed_detectors.length} check(s) could not run.`
      setRunMessage(msg)
    } catch (e: any) {
      setRunMessage(`The check could not run. ${errorText(e)}`)
    }
  }

  const count = (n?: number) => (summary ? String(n ?? 0) : '–')

  const renderCard = (f: Finding) => {
    const color = severityColor(f.severity)
    const highlighted = targetId === f.id
    const busy = busyId === f.id
    return (
      <View key={f.id} style={[styles.card, highlighted && styles.cardHighlight, { borderLeftColor: color }]} accessible={false}>
        <View style={styles.cardTop}>
          <View style={[styles.badge, { borderColor: color }]}>
            <Ionicons name={SEVERITY_ICON[f.severity]} size={14} color={color} />
            <Text style={[styles.badgeText, { color }]}>{SEVERITY_LABEL[f.severity]}</Text>
          </View>
          <Text style={styles.kind} numberOfLines={1}>{kindLabel(f.kind)}</Text>
        </View>
        <Text style={styles.cardTitle}>{f.title}</Text>
        {f.subject_label ? <Text style={styles.subject}>{f.subject_label}</Text> : null}
        <Text style={styles.meta}>{agoText(f.open_hours)}{f.status === 'acknowledged' ? ' - you have seen it' : f.status === 'resolved' ? ' - closed' : ''}</Text>
        {f.why ? <Text style={styles.body}>{f.why}</Text> : null}
        {f.suggestion ? (
          <View style={styles.todo}>
            <Text style={styles.todoLabel}>What to do</Text>
            <Text style={styles.body}>{f.suggestion}</Text>
          </View>
        ) : null}
        {f.note ? <Text style={styles.body}>Your note: {f.note}</Text> : null}
        {f.score_reason ? <Text style={styles.muted}>Why this is ranked here: {f.score_reason}</Text> : null}
        {f.status !== 'resolved' ? (
          <View style={styles.buttons}>
            {f.status === 'open' ? (
              <TouchableOpacity
                style={[styles.btn, styles.btnSecondary]}
                disabled={busy}
                onPress={() => { setNote(''); setNoteFor(f) }}
                accessibilityRole="button"
                accessibilityLabel={`I have seen it: ${f.title}`}
              >
                <Ionicons name="eye" size={20} color={theme.colors.primary} />
                <Text style={[styles.btnText, { color: theme.colors.primary }]}>I have seen it</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.btn, styles.btnPrimary]}
              disabled={busy}
              onPress={() => askClose(f)}
              accessibilityRole="button"
              accessibilityLabel={`Close it: ${f.title}`}
            >
              {busy ? <ActivityIndicator color={theme.colors.white} /> : <Ionicons name="checkmark-circle" size={20} color={theme.colors.white} />}
              <Text style={[styles.btnText, { color: theme.colors.white }]}>Close it</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    )
  }

  const emptyText = tab === 'open' ? 'Nothing needs your attention right now.' : tab === 'acknowledged' ? 'You have not marked anything as seen.' : 'No problems have been closed yet.'

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Problems" subtitle="What the system found by itself" icon="warning" showBackButton userAvatar={user?.avatar} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 100, gap: 14 }}
        refreshControl={<RefreshControl refreshing={(listQ.isFetching || summaryQ.isFetching || morningQ.isFetching || checksQ.isFetching || digestQ.isFetching) && !listQ.isLoading && !checksQ.isLoading} onRefresh={onRefresh} />}
      >
        <TourTarget id="problems.today_section">
          <TodaySection q={morningQ} theme={theme} styles={styles} />
        </TourTarget>

        <View style={styles.countRow}>
          {[
            { label: 'Critical', value: summary?.critical, color: theme.colors.error },
            { label: 'Warning', value: summary?.warning, color: theme.colors.warning },
            { label: 'Info', value: summary?.info, color: theme.colors.textSecondary },
            { label: 'Seen', value: summary?.acknowledged, color: theme.colors.primary },
          ].map((c) => (
            <View key={c.label} style={styles.countBox} accessible accessibilityLabel={`${c.label}: ${count(c.value)}`}>
              <Text style={[styles.countNum, { color: c.color }]}>{count(c.value)}</Text>
              <Text style={styles.countLabel}>{c.label}</Text>
            </View>
          ))}
        </View>

        <TourTarget id="problems.check_now">
        <TouchableOpacity style={[styles.btn, styles.btnSecondary, running && { opacity: 0.6 }]} onPress={doRun} disabled={running} accessibilityRole="button" accessibilityLabel="Check now">
          {running ? <ActivityIndicator color={theme.colors.primary} /> : <Ionicons name="refresh" size={20} color={theme.colors.primary} />}
          <Text style={[styles.btnText, { color: theme.colors.primary }]}>{running ? 'Checking...' : 'Check now'}</Text>
        </TouchableOpacity>
        </TourTarget>
        {runMessage ? <Text style={styles.body}>{runMessage}</Text> : null}

        <View style={styles.tabs}>
          {TABS.map((t) => {
            const active = tab === t.key
            const n = summary && t.key !== 'settings' ? (t.key === 'open' ? summary.open : t.key === 'acknowledged' ? summary.acknowledged : summary.resolved) : undefined
            return (
              <TourTarget key={t.key} id={TAB_TARGETS[t.key]} style={{ flex: 1 }}>
                <TouchableOpacity style={[styles.tab, { flex: 0, alignSelf: 'stretch' }, active && styles.tabActive]} onPress={() => setTab(t.key)} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={`${t.label}${n !== undefined ? `, ${n}` : ''}`}>
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}{n !== undefined ? ` (${n})` : ''}</Text>
                </TouchableOpacity>
              </TourTarget>
            )
          })}
        </View>

        {isSettings ? (
          <View style={{ gap: 14 }}>
            <Text style={styles.muted}>Here you choose what the system watches for and how soon it speaks up. Nothing changes until you save.</Text>
            {digestQ.isLoading ? (
              <View style={styles.center}><ActivityIndicator color={theme.colors.primary} /><Text style={styles.muted}>Loading the morning summary settings...</Text></View>
            ) : digestQ.isError || !digestQ.data ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={20} color={theme.colors.error} />
                <Text style={styles.errorText}>Could not load the morning summary settings. {errorText(digestQ.error)}</Text>
                <TouchableOpacity style={styles.linkBtn} onPress={() => digestQ.refetch()} accessibilityRole="button" accessibilityLabel="Try again"><Text style={styles.retry}>Try again</Text></TouchableOpacity>
              </View>
            ) : (
              <DigestCard digest={digestQ.data} theme={theme} styles={styles} />
            )}
            {checksQ.isLoading ? (
              <View style={styles.center}><ActivityIndicator color={theme.colors.primary} /><Text style={styles.muted}>Loading the checks...</Text></View>
            ) : checksQ.isError ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={20} color={theme.colors.error} />
                <Text style={styles.errorText}>Could not load the checks. {errorText(checksQ.error)}</Text>
                <TouchableOpacity style={styles.linkBtn} onPress={() => checksQ.refetch()} accessibilityRole="button" accessibilityLabel="Try again"><Text style={styles.retry}>Try again</Text></TouchableOpacity>
              </View>
            ) : (checksQ.data ?? []).length === 0 ? (
              <View style={styles.center}>
                <Ionicons name="folder-open-outline" size={36} color={theme.colors.textSecondary} />
                <Text style={styles.body}>There are no checks to show.</Text>
              </View>
            ) : (
              (checksQ.data ?? []).map((c) => <CheckCard key={c.kind} check={c} theme={theme} styles={styles} />)
            )}
          </View>
        ) : listQ.isLoading ? (
          <View style={styles.center}><ActivityIndicator color={theme.colors.primary} /><Text style={styles.muted}>Loading the list...</Text></View>
        ) : listQ.isError ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={20} color={theme.colors.error} />
            <Text style={styles.errorText}>Could not load the problems. {errorText(listQ.error)}</Text>
            <TouchableOpacity onPress={() => listQ.refetch()} accessibilityRole="button" accessibilityLabel="Try again"><Text style={styles.retry}>Try again</Text></TouchableOpacity>
          </View>
        ) : shown.length === 0 ? (
          <View style={styles.center}>
            <Ionicons name={tab === 'open' ? 'checkmark-circle' : 'folder-open-outline'} size={36} color={tab === 'open' ? theme.colors.success : theme.colors.textSecondary} />
            <Text style={styles.body}>{emptyText}</Text>
          </View>
        ) : (
          shown.map((f, i) => (i === 0 ? <TourTarget key={f.id} id="problems.finding_card">{renderCard(f)}</TourTarget> : renderCard(f)))
        )}

        {isSettings ? null : <Text style={styles.section}>Background jobs</Text>}
        {isSettings ? null : <Text style={styles.muted}>These are the jobs that keep watching for problems. If one stops, nobody is watching.</Text>}
        {isSettings ? null : summaryQ.isLoading ? (
          <ActivityIndicator color={theme.colors.primary} />
        ) : summaryQ.isError ? (
          <Text style={styles.body}>Could not load the job status. Pull down to try again.</Text>
        ) : shownJobs.length === 0 ? (
          <Text style={styles.body}>No jobs reported yet.</Text>
        ) : (
          shownJobs.map((j) => {
            const ok = j.status === 'ok'
            const waiting = j.status === 'waiting'
            const color = ok ? theme.colors.success : waiting ? theme.colors.textSecondary : theme.colors.error
            return (
              <View key={j.name} style={styles.jobRow}>
                <Ionicons name={ok ? 'checkmark-circle' : waiting ? 'time' : 'alert-circle'} size={22} color={color} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.jobName}>{jobName(j.name)}</Text>
                  <Text style={[styles.jobStatus, { color }]}>{JOB_STATUS_TEXT[j.status] ?? j.status}</Text>
                  <Text style={styles.muted}>{lastRunText(j.last_finished_at)}</Text>
                  {j.last_error && !ok ? <Text style={styles.muted}>Last error: {j.last_error}</Text> : null}
                </View>
              </View>
            )
          })
        )}
      </ScrollView>

      <Modal visible={!!noteFor} transparent animationType="fade" onRequestClose={() => setNoteFor(null)}>
        <Pressable style={styles.backdrop} onPress={() => setNoteFor(null)} accessibilityLabel="Cancel" />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Mark as seen</Text>
          <Text style={styles.muted}>It will stay on the list until it is solved or you close it. You can add a note if you want (optional).</Text>
          <TextInput
            style={styles.input}
            value={note}
            onChangeText={setNote}
            placeholder="Note (optional)"
            placeholderTextColor={theme.colors.textSecondary}
            multiline
            accessibilityLabel="Note, optional"
          />
          <View style={styles.buttons}>
            <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={() => setNoteFor(null)} accessibilityRole="button" accessibilityLabel="Cancel">
              <Text style={[styles.btnText, { color: theme.colors.primary }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={doAck} accessibilityRole="button" accessibilityLabel="Save as seen">
              <Text style={[styles.btnText, { color: theme.colors.white }]}>I have seen it</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  )
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    countRow: { flexDirection: 'row', gap: 8 },
    countBox: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
    countNum: { fontSize: 22, fontWeight: '800' },
    countLabel: { fontSize: 11.5, color: theme.colors.textSecondary, fontWeight: '700' },
    tabs: { flexDirection: 'row', gap: 8 },
    tab: { flex: 1, minHeight: 44, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 22, borderWidth: 1.5, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
    tabActive: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary },
    tabText: { textAlign: 'center', fontSize: 13, fontWeight: '700', color: theme.colors.text },
    tabTextActive: { color: theme.colors.white },
    card: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderLeftWidth: 5, borderColor: theme.colors.border, padding: 14, gap: 8 },
    cardHighlight: { borderColor: theme.colors.primary, borderWidth: 2, borderLeftWidth: 5 },
    cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    badge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
    badgeText: { fontSize: 12, fontWeight: '800' },
    kind: { flex: 1, fontSize: 12, color: theme.colors.textSecondary },
    cardTitle: { fontSize: 16.5, fontWeight: '800', color: theme.colors.text },
    subject: { fontSize: 14, fontWeight: '600', color: theme.colors.text },
    meta: { fontSize: 12.5, color: theme.colors.textSecondary },
    body: { fontSize: 14, color: theme.colors.text, lineHeight: 20 },
    todo: { gap: 2, padding: 10, borderRadius: 10, backgroundColor: theme.colors.background },
    todoLabel: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary },
    muted: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17 },
    buttons: { flexDirection: 'row', gap: 10, marginTop: 4 },
    btn: { flex: 1, minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 12 },
    btnPrimary: { backgroundColor: theme.colors.primary },
    btnSecondary: { borderWidth: 1.5, borderColor: theme.colors.primary, backgroundColor: theme.colors.card },
    btnText: { fontSize: 15, fontWeight: '800' },
    center: { alignItems: 'center', gap: 8, paddingVertical: 24 },
    section: { fontSize: 18, fontWeight: '800', color: theme.colors.text, marginTop: 10 },
    jobRow: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
    jobName: { fontSize: 14.5, fontWeight: '700', color: theme.colors.text },
    jobStatus: { fontSize: 13.5, fontWeight: '700' },
    errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.error, backgroundColor: theme.colors.card },
    errorText: { flex: 1, fontSize: 13.5, color: theme.colors.text },
    linkBtn: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
    todayBox: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 10 },
    todayHead: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
    todayTitle: { flex: 1, fontSize: 18, fontWeight: '800', color: theme.colors.text },
    subHead: { fontSize: 13, fontWeight: '800', color: theme.colors.textSecondary, marginTop: 4 },
    opRow: { gap: 4, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background },
    inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    checkHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    switchBox: { minWidth: 56, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    switchText: { fontSize: 12, fontWeight: '800' },
    paramLabel: { fontSize: 13.5, fontWeight: '700', color: theme.colors.text },
    numInput: { minHeight: 48, minWidth: 90, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: theme.colors.text, backgroundColor: theme.colors.background },
    hourWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    hourChip: { minHeight: 44, minWidth: 84, alignItems: 'center', justifyContent: 'center', borderRadius: 22, borderWidth: 1.5, borderColor: theme.colors.border, backgroundColor: theme.colors.background, paddingHorizontal: 10 },
    hourChipActive: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary },
    hourText: { fontSize: 13.5, fontWeight: '700', color: theme.colors.text },
    retry: { fontSize: 13.5, fontWeight: '800', color: theme.colors.primary },
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: { position: 'absolute', left: 16, right: 16, top: '25%', backgroundColor: theme.colors.card, borderRadius: 18, padding: 16, gap: 10 },
    sheetTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
    input: { minHeight: 70, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, padding: 10, color: theme.colors.text, backgroundColor: theme.colors.background, textAlignVertical: 'top' },
  })

export default ProblemsScreen
