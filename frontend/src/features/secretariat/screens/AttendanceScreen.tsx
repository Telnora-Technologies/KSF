import React, { useEffect, useRef, useState } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import {
  useGetSecUsersQuery, useGetSecPersonAttendanceQuery, useGetSecOperationsAttendanceQuery, useGetSecOperationAttendanceQuery,
  useGetSecRollCallsQuery, useGetSecRollCallQuery, useStartSecRollCallMutation, useMarkSecRollMutation, useMarkSecRollGuestMutation,
  useMarkAllSecRollMutation, useRemoveSecRollEntryMutation, useCloseSecRollMutation, useReopenSecRollMutation, useGetSecMeetingsQuery,
} from '../../../state/features/apiSlice'
import type { SecAttStatus, SecRollCallView, SecRollCounts, SecRollEntry, SecRollIn, SecPerson } from '../../../types'
import {
  Banner, Btn, Chips, Empty, Field, Loading, PersonPicker, ReasonSheet, SecPage, SectionTitle, Sheet, useDebounced, useSecRole, useSecStyles,
} from '../components/ui'
import { useSecOperationChoices } from '../components/AudiencePicker'
import { errText, fmtDay, fmtWhen, shareText } from '../utils'
import DateField from '../../../components/DateField'
import { TourTarget } from '../../tutor/TourTarget'

// Attendance: the Secretary takes attendance here. Three parts:
//  People      - everybody with an account, and each person's record
//  Operations  - who checked in on every operation (from the phone check-ins)
//  Roll calls  - attendance for operations, MEETINGS and other gatherings, marked by thumb
// Nothing is ever deleted: closing and reopening are both kept in the record.

const kindWord: Record<string, string> = { operation: 'Operation', meeting: 'Meeting', other: 'Other gathering' }
const statusWord: Record<string, string> = { present: 'Present', late: 'Late', absent: 'Absent', excused: 'Excused', unmarked: 'Not marked' }
const STATUSES: SecAttStatus[] = ['present', 'late', 'absent', 'excused']

const useStatusColor = () => {
  const { theme } = useSecStyles()
  return (st: string) =>
    st === 'present' ? theme.colors.success : st === 'late' ? theme.colors.warning : st === 'absent' ? theme.colors.error : st === 'excused' ? theme.colors.info : theme.colors.textSecondary
}

// "14:05" of a server moment, in Nigerian time.
const hm = (iso?: string) => {
  if (!iso) return ''
  const w = fmtWhen(iso)
  const i = w.indexOf(', ')
  return i >= 0 ? w.slice(i + 2) : w
}

const countsLine = (c?: SecRollCounts) =>
  c ? `${c.present} present · ${c.late} late · ${c.absent} absent · ${c.excused} excused${c.unmarked ? ` · ${c.unmarked} not marked` : ''}` : ''

const rollAsText = (v: SecRollCallView): string => {
  const lines = [`${v.title}`, `${kindWord[v.kind] ?? v.kind} · ${fmtDay(v.day)}${v.status === 'closed' ? ' · closed' : ' · still open'}`, countsLine(v.counts), '']
  for (const st of ['present', 'late', 'absent', 'excused', 'unmarked'] as SecAttStatus[]) {
    const rows = v.entries.filter((e) => e.status === st)
    if (rows.length === 0) continue
    lines.push(`${statusWord[st]} (${rows.length})`)
    rows.forEach((e) => lines.push(`- ${e.name || e.guest_name}${e.guest_name && !e.user_id ? ' (guest)' : ''}${e.note ? ` - ${e.note}` : ''}`))
    lines.push('')
  }
  if (v.note) lines.push(`Note: ${v.note}`)
  if (v.taken_by_name) lines.push(`Taken by ${v.taken_by_name}`)
  return lines.join('\n')
}

// ------------------------------------------------------------------ People

const PersonSheet: React.FC<{ id: number; name: string; onClose: () => void }> = ({ id, name, onClose }) => {
  const { s } = useSecStyles()
  const color = useStatusColor()
  const { data, isLoading, isError, error } = useGetSecPersonAttendanceQuery(id)
  const block = (title: string, c: SecRollCounts) => (
    <View style={s.card}>
      <Text style={s.title}>{title}</Text>
      {c.total === 0 ? <Text style={s.meta}>Nothing recorded yet.</Text> : (
        <View style={s.chipRow}>
          {(['present', 'late', 'absent', 'excused'] as const).map((k) => (
            <View key={k} style={[s.chip, { borderColor: color(k) }]}><Text style={[s.chipText, { color: color(k) }]}>{statusWord[k]} {c[k]}</Text></View>
          ))}
        </View>
      )}
    </View>
  )
  return (
    <Sheet title={name} onClose={onClose}>
      {isLoading ? <Loading /> : isError || !data ? <Text style={s.error}>{errText(error, 'Could not load this record.')}</Text> : (
        <>
          {block('Roll calls (services, trainings, parades)', data.roll_calls)}
          {block('Meetings', data.meetings)}
          <View style={s.card}><Text style={s.title}>Operations</Text><Text style={s.line}>Checked in on {data.operation_check_ins} {data.operation_check_ins === 1 ? 'day' : 'days'}.</Text></View>
          <SectionTitle text="Recent" />
          {(data.recent ?? []).length === 0 ? <Empty text="Nothing recent." /> : (data.recent ?? []).map((e, i) => (
            <View key={i} style={s.card}>
              <Text style={s.line}>{e.title}</Text>
              <Text style={s.meta}>{kindWord[e.kind] ?? e.kind} · {fmtDay(e.day)} · <Text style={{ color: color(e.status), fontWeight: '800' }}>{statusWord[e.status] ?? e.status}</Text></Text>
            </View>
          ))}
        </>
      )}
    </Sheet>
  )
}

const PeopleTab: React.FC = () => {
  const { theme, s } = useSecStyles()
  const [q, setQ] = useState('')
  const dq = useDebounced(q.trim(), 300)
  const { data = [], isLoading, isFetching, isError, error, refetch } = useGetSecUsersQuery(dq)
  const [open, setOpen] = useState<{ id: number; name: string } | null>(null)
  return (
    <>
      <Field value={q} onChangeText={setQ} placeholder="Search by name, username or rank" autoCapitalize="none" autoCorrect={false} />
      {isLoading ? <Loading /> : isError ? (
        <View style={{ gap: 8 }}><Text style={s.error}>{errText(error, 'Could not load the people.')}</Text><Btn label="Try again" tone="plain" onPress={refetch} /></View>
      ) : data.length === 0 ? <Empty text={dq ? 'Nobody found with that name.' : 'No people to show.'} /> : (
        <>
          <Text style={s.meta}>{data.length} {data.length === 1 ? 'person' : 'people'}{isFetching ? ' · updating' : ''}</Text>
          {data.map((p) => (
            <TouchableOpacity key={p.id} style={s.card} onPress={() => setOpen({ id: p.id, name: p.name })} accessibilityRole="button" accessibilityLabel={`Open the record of ${p.name}`}>
              <Text style={s.title}>{p.name}{p.rank ? <Text style={{ fontWeight: '600', color: theme.colors.textSecondary }}>  {p.rank}</Text> : null}</Text>
              <Text style={s.meta}>@{p.user_name}{p.status && p.status !== 'active' ? ` · ${p.status}` : ''}</Text>
              {(p.roles ?? []).length > 0 && <Text style={s.line}>Roles: {p.roles.join(', ')}</Text>}
              {(p.teams ?? []).length > 0 && <Text style={s.meta}>{p.teams.join(' · ')}</Text>}
            </TouchableOpacity>
          ))}
        </>
      )}
      {open && <PersonSheet id={open.id} name={open.name} onClose={() => setOpen(null)} />}
    </>
  )
}

// ------------------------------------------------------------------ Operations

const OperationDetail: React.FC<{ id: number; onBack: () => void; onStart: (opId: number) => Promise<void>; starting: boolean }> = ({ id, onBack, onStart, starting }) => {
  const { theme, s } = useSecStyles()
  const { data, isLoading, isError, error, refetch } = useGetSecOperationAttendanceQuery(id)
  return (
    <>
      <Btn label="Back to the operations" tone="plain" onPress={onBack} />
      {isLoading ? <Loading /> : isError || !data ? (
        <View style={{ gap: 8 }}><Text style={s.error}>{errText(error, 'Could not load this operation.')}</Text><Btn label="Try again" tone="plain" onPress={refetch} /></View>
      ) : (
        <>
          <View style={s.card}>
            <Text style={s.title}>{data.name}</Text>
            <Text style={s.meta}>{data.status} · {data.dates}</Text>
            <Text style={s.line}>{data.checked_in} of {data.roster} on the roster have checked in · {data.still_in} still on duty</Text>
          </View>
          <Btn label="Take attendance for this operation" tone="success" busy={starting} onPress={() => onStart(data.id)} />

          <SectionTitle text="Checked in" />
          {data.rows.filter((r) => r.checked_in_at).length === 0 ? <Empty text="Nobody has checked in yet." /> : data.rows.filter((r) => r.checked_in_at).map((r) => (
            <View key={r.user_id} style={s.card}>
              <Text style={s.title}>{r.name}</Text>
              <Text style={s.meta}>{r.role}{r.is_lead ? ' · team lead' : ''}{!r.on_roster ? ' · not on the roster' : ''}</Text>
              <Text style={s.line}>In {fmtWhen(r.checked_in_at)} · {r.checked_out_at ? `Out ${fmtWhen(r.checked_out_at)}${r.hours ? ` · ${r.hours.toFixed(1)} hours` : ''}` : 'still on duty'}</Text>
              {r.outside_venue ? <Text style={{ color: theme.colors.warning, fontWeight: '800', fontSize: 12 }}>Checked in outside the venue</Text> : null}
            </View>
          ))}

          <SectionTitle text={`Not checked in (${data.not_checked_in.length})`} />
          {data.not_checked_in.length === 0 ? <Empty text="Everyone on the roster has checked in." /> : (
            <View style={[s.card, { borderColor: theme.colors.error }]}>
              {data.not_checked_in.map((n, i) => <Text key={i} style={s.line}>• {n}</Text>)}
            </View>
          )}
        </>
      )}
    </>
  )
}

const OperationsTab: React.FC<{ onStart: (opId: number) => Promise<void>; starting: boolean }> = ({ onStart, starting }) => {
  const { s } = useSecStyles()
  const [scope, setScope] = useState('running')
  const [open, setOpen] = useState<number | null>(null)
  const { data = [], isLoading, isError, error, refetch } = useGetSecOperationsAttendanceQuery(scope)
  if (open) return <OperationDetail id={open} onBack={() => setOpen(null)} onStart={onStart} starting={starting} />
  return (
    <>
      <Chips options={[['running', 'Running now'], ['all', 'All']]} value={scope} onChange={setScope} />
      {isLoading ? <Loading /> : isError ? (
        <View style={{ gap: 8 }}><Text style={s.error}>{errText(error, 'Could not load the operations.')}</Text><Btn label="Try again" tone="plain" onPress={refetch} /></View>
      ) : data.length === 0 ? <Empty text={scope === 'running' ? 'No operation is running now. Tap "All" to see the others.' : 'No operations to show.'} /> : data.map((o) => (
        <TouchableOpacity key={o.id} style={s.card} onPress={() => setOpen(o.id)} accessibilityRole="button" accessibilityLabel={`Open the attendance of ${o.name}`}>
          <Text style={s.title}>{o.name}</Text>
          <Text style={s.meta}>{o.status} · {o.dates}</Text>
          <Text style={s.line}>{o.roster} on the roster · {o.checked_in} checked in · {o.still_in} still on duty</Text>
        </TouchableOpacity>
      ))}
    </>
  )
}

// ------------------------------------------------------------------ Roll calls: start

const StartSheet: React.FC<{ onClose: () => void; onOpened: (id: number) => void }> = ({ onClose, onOpened }) => {
  const { theme, s } = useSecStyles()
  const [kind, setKind] = useState<'operation' | 'meeting' | 'other'>('meeting')
  const [opId, setOpId] = useState(0)
  const [meetingId, setMeetingId] = useState(0)
  const [title, setTitle] = useState('')
  const [day, setDay] = useState('')
  const [note, setNote] = useState('')
  const [people, setPeople] = useState<SecPerson[]>([])
  const [err, setErr] = useState<string | null>(null)
  const ops = useSecOperationChoices(kind !== 'operation')
  const meetings = useGetSecMeetingsQuery('all', { skip: kind !== 'meeting' })
  const [start, { isLoading }] = useStartSecRollCallMutation()

  const go = async () => {
    setErr(null)
    if (kind === 'operation' && !opId) { setErr('Choose the operation first.'); return }
    if (kind === 'meeting' && !meetingId && !title.trim()) { setErr('Choose a meeting, or type its name.'); return }
    if (kind === 'other' && !title.trim()) { setErr('Say what it is for, for example Sunday service.'); return }
    const body: SecRollIn = { kind, day: day.trim() || undefined, note: note.trim() || undefined }
    if (kind === 'operation') body.operation_id = opId
    if (kind === 'meeting') { if (meetingId) body.meeting_id = meetingId; else body.title = title.trim() }
    if (kind === 'other') { body.title = title.trim(); body.people_ids = people.map((p) => p.id) }
    try {
      const r = await start(body).unwrap()
      onOpened(r.id)
    } catch (e) { setErr(errText(e)) }
  }

  const pickRow = (key: number, label: string, sub: string, on: boolean, press: () => void) => (
    <TouchableOpacity key={key} style={[s.person, on && { borderColor: theme.colors.primary, borderWidth: 2 }]} onPress={press} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }}>
      <Text style={s.personText}>{label}</Text>
      <Text style={s.meta}>{sub}</Text>
    </TouchableOpacity>
  )

  return (
    <Sheet title="Start a roll call" onClose={onClose}>
      <Chips options={[['meeting', 'Meeting'], ['operation', 'Operation'], ['other', 'Other gathering']]} value={kind} onChange={(k) => { setKind(k as any); setErr(null) }} />

      {kind === 'operation' && (
        ops.isLoading ? <Loading /> : ops.ops.length === 0 ? <Empty text="No operations found." /> :
          ops.ops.map((o) => pickRow(o.id, o.name, `${o.status} · ${o.dates}`, opId === o.id, () => setOpId(o.id)))
      )}

      {kind === 'meeting' && (
        <>
          <Text style={s.label}>Pick a planned or recent meeting</Text>
          {meetings.isLoading ? <Loading /> : (meetings.data ?? []).filter((m) => m.status !== 'cancelled').slice(0, 30).map((m) =>
            pickRow(m.id, m.title, fmtWhen(m.starts_at), meetingId === m.id, () => { setMeetingId(meetingId === m.id ? 0 : m.id); setTitle('') }))}
          <Field label="Or type the name of the meeting" value={title} onChangeText={(t) => { setTitle(t); if (t) setMeetingId(0) }} placeholder="For example Monthly leaders meeting" />
        </>
      )}

      {kind === 'other' && (
        <>
          <Field label="What is it for?" value={title} onChangeText={setTitle} placeholder="For example Sunday service, parade, training" />
          <Text style={s.label}>Who should be on the list?</Text>
          <PersonPicker selected={people} onChange={setPeople} placeholder="Type a name to add a person" />
          <Text style={s.hint}>You can add more people, or guests, once the roll call is open.</Text>
        </>
      )}

      <Text style={s.label}>Date (leave empty for today)</Text>
      <DateField value={day} onChange={setDay} optional placeholder="Today" label="Date of the roll call" />
      <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="Anything to remember about it" />
      {err ? <Text style={s.error}>{err}</Text> : null}
      <Btn label="Open the roll call" tone="success" busy={isLoading} onPress={go} />
      <Text style={s.hint}>If a roll call for the same thing is already open, that one is opened instead.</Text>
    </Sheet>
  )
}

// ------------------------------------------------------------------ Roll calls: list

const RollsTab: React.FC<{ onOpen: (id: number) => void; onOpenStart: () => void }> = ({ onOpen, onOpenStart }) => {
  const { theme, s } = useSecStyles()
  const [kind, setKind] = useState('')
  const { data = [], isLoading, isError, error, refetch } = useGetSecRollCallsQuery(kind || undefined)
  const open = data.filter((r) => r.status === 'open')
  const closed = data.filter((r) => r.status !== 'open')
  const card = (r: (typeof data)[number]) => (
    <TouchableOpacity key={r.id} style={[s.card, r.status === 'open' && { borderColor: theme.colors.success }]} onPress={() => onOpen(r.id)} accessibilityRole="button" accessibilityLabel={`Open the roll call ${r.title}`}>
      <View style={s.row}>
        <Text style={[s.title, { flex: 1 }]}>{r.title}</Text>
        <Text style={[s.meta, { fontWeight: '800', color: r.status === 'open' ? theme.colors.success : theme.colors.textSecondary }]}>{r.status === 'open' ? 'Open' : 'Closed'}</Text>
      </View>
      <Text style={s.meta}>{kindWord[r.kind] ?? r.kind} · {fmtDay(r.day)}</Text>
      <Text style={s.line}>{countsLine(r.counts)}</Text>
    </TouchableOpacity>
  )
  return (
    <>
      <TourTarget id="sec.rollcall_start"><Btn label="Start a roll call" tone="success" onPress={onOpenStart} /></TourTarget>
      <Chips options={[['', 'All'], ['operation', 'Operation'], ['meeting', 'Meeting'], ['other', 'Other gathering']]} value={kind} onChange={setKind} />
      {isLoading ? <Loading /> : isError ? (
        <View style={{ gap: 8 }}><Text style={s.error}>{errText(error, 'Could not load the roll calls.')}</Text><Btn label="Try again" tone="plain" onPress={refetch} /></View>
      ) : data.length === 0 ? <Empty text='No roll call yet. Tap "Start a roll call".' /> : (
        <>
          {open.length > 0 && <SectionTitle text="Open now" />}
          {open.map(card)}
          {closed.length > 0 && <SectionTitle text="Closed" />}
          {closed.map(card)}
        </>
      )}
    </>
  )
}

// ------------------------------------------------------------------ Roll calls: take a person off the list (a withdrawal with a reason)

const TAKE_OFF_CHIPS: [string, string][] = [['Added by mistake', 'Added by mistake'], ['Not part of this meeting', 'Not part of this meeting'], ['Wrong name', 'Wrong name'], ['Left before it began', 'Left before it began']]

const TakeOffSheet: React.FC<{ name: string; busy: boolean; error: string | null; onConfirm: (reason: string) => void; onClose: () => void }> = ({ name, busy, error, onConfirm, onClose }) => {
  const { s } = useSecStyles()
  const [reason, setReason] = useState('')
  const [local, setLocal] = useState<string | null>(null)
  return (
    <Sheet title="Take off the list" onClose={onClose}>
      <Text style={s.body}>Take {name || 'this person'} off this list? Choose a reason or write your own.</Text>
      <Chips options={TAKE_OFF_CHIPS} value={reason} onChange={(r) => { setReason(r); setLocal(null) }} />
      <Field label={`The reason (needed) · ${reason.length} of 200 letters`} value={reason} onChangeText={(t) => { setReason(t.slice(0, 200)); setLocal(null) }} maxLength={200} multiline placeholder="Write a few words" />
      <Text style={s.hint}>This does not delete anything: the name stays in the record as withdrawn, with your reason.</Text>
      {(local || error) ? <Text style={s.error}>{local || error}</Text> : null}
      <TourTarget id="sec.rollcall_take_off_confirm"><Btn label="Take off the list" tone="danger" busy={busy}
        onPress={() => { if (!reason.trim()) { setLocal('Please give a short reason, or tap one of the choices.'); return } onConfirm(reason.trim()) }} /></TourTarget>
      <Btn label="Not now" tone="plain" disabled={busy} onPress={onClose} />
    </Sheet>
  )
}

// ------------------------------------------------------------------ Roll calls: the view you tap through

const RollCallScreenView: React.FC<{ id: number; onBack: () => void }> = ({ id, onBack }) => {
  const { theme, s } = useSecStyles()
  const color = useStatusColor()
  const { data: fetched, isLoading, isError, error, refetch } = useGetSecRollCallQuery(id)
  const [fresh, setFresh] = useState<SecRollCallView | null>(null)
  useEffect(() => { setFresh(null) }, [fetched])
  const v = fresh && fresh.id === id ? fresh : fetched

  const [mark] = useMarkSecRollMutation()
  const [markGuest] = useMarkSecRollGuestMutation()
  const [markAll, { isLoading: markingAll }] = useMarkAllSecRollMutation()
  const [remove, { isLoading: removing }] = useRemoveSecRollEntryMutation()
  const [offEntry, setOffEntry] = useState<SecRollEntry | null>(null)
  const [offError, setOffError] = useState<string | null>(null)
  const [close, { isLoading: closing }] = useCloseSecRollMutation()
  const [reopen, { isLoading: reopening }] = useReopenSecRollMutation()

  const [q, setQ] = useState('')
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const [step, setStep] = useState<'view' | 'close' | 'reopen' | 'add'>('view')
  const [guest, setGuest] = useState('')
  const [showRemoved, setShowRemoved] = useState(false)
  const [addQ, setAddQ] = useState('')
  const dAdd = useDebounced(addQ.trim(), 250)
  const found = useGetSecUsersQuery(dAdd, { skip: step !== 'add' || dAdd.length < 2 })

  const run = async (p: Promise<SecRollCallView>, okText?: string) => {
    try {
      const r = await p
      setFresh(r)
      if (okText) setMsg({ text: okText, bad: false })
      return r
    } catch (e) { setMsg({ text: errText(e), bad: true }); return null }
  }

  if (isLoading) return <><Btn label="Back to the list" tone="plain" onPress={onBack} /><Loading /></>
  if (isError || !v) return (
    <View style={{ gap: 8 }}>
      <Btn label="Back to the list" tone="plain" onPress={onBack} />
      <Text style={s.error}>{errText(error, 'Could not open this roll call.')}</Text>
      <Btn label="Try again" tone="plain" onPress={refetch} />
    </View>
  )

  const isOpen = v.status === 'open'
  const entries = v.entries ?? []
  const needle = q.trim().toLowerCase()
  const shown = needle ? entries.filter((e) => (e.name || e.guest_name || '').toLowerCase().includes(needle)) : entries
  const c = v.counts
  const onList = new Set(entries.filter((e) => e.user_id).map((e) => e.user_id))

  const setStatus = (e: SecRollEntry, st: SecAttStatus) => {
    if (!isOpen || e.status === st) return
    if (e.user_id) run(mark({ id: v.id, user_ids: [e.user_id], status: st }).unwrap())
    else run(markGuest({ id: v.id, name: e.guest_name || e.name, status: st }).unwrap())
  }

  const countBox = (label: string, n: number, col: string) => (
    <View key={label} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: col }}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: col }}>{n}</Text>
      <Text style={{ fontSize: 10, fontWeight: '700', color: col }}>{label}</Text>
    </View>
  )

  return (
    <>
      <Btn label="Back to the list" tone="plain" onPress={onBack} />
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      <View style={s.card}>
        <Text style={s.title}>{v.title}</Text>
        <Text style={s.meta}>{kindWord[v.kind] ?? v.kind} · {fmtDay(v.day)} · {isOpen ? 'Open' : `Closed${v.closed_at ? ` ${fmtWhen(v.closed_at)}` : ''}`}{v.taken_by_name ? ` · taken by ${v.taken_by_name}` : ''}</Text>
        {v.note ? <Text style={s.line}>{v.note}</Text> : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 6 }}>
        {countBox('Present', c.present, color('present'))}
        {countBox('Late', c.late, color('late'))}
        {countBox('Absent', c.absent, color('absent'))}
        {countBox('Excused', c.excused, color('excused'))}
        {countBox('Not marked', c.unmarked, color('unmarked'))}
      </View>

      <Field value={q} onChangeText={setQ} placeholder="Search the list" autoCapitalize="none" autoCorrect={false} />

      {isOpen && (
        <View style={{ gap: 8 }}>
          <Btn label="Mark everyone present" tone="success" busy={markingAll} onPress={() => run(markAll({ id: v.id, status: 'present', only_unmarked: false }).unwrap(), 'Everyone is marked present.')} />
          <Btn label="Mark the ones not yet marked as present" tone="primary" busy={markingAll} disabled={c.unmarked === 0} onPress={() => run(markAll({ id: v.id, status: 'present', only_unmarked: true }).unwrap(), 'The ones not marked are now present.')} />
        </View>
      )}

      {entries.length === 0 ? <Empty text={isOpen ? 'Nobody is on this list yet. Add a person or a guest below.' : 'Nobody was on this list.'} /> : shown.length === 0 ? <Empty text="Nobody found with that name." /> : shown.map((e) => {
        const fromPhone = e.source === 'checkin'
        return (
          <View key={e.id} style={s.card}>
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={s.title}>{e.name || e.guest_name}{!e.user_id ? ' (guest)' : ''}</Text>
                {e.label ? <Text style={s.meta}>{e.label}</Text> : null}
              </View>
              {!isOpen || e.status !== 'unmarked' ? <Text style={{ fontWeight: '800', color: color(e.status) }}>{statusWord[e.status]}</Text> : <Text style={s.meta}>Not marked</Text>}
            </View>
            {fromPhone && e.arrived_at ? <Text style={s.meta}>Checked in on phone at {hm(e.arrived_at)}</Text> : null}
            {e.note ? <Text style={s.meta}>{e.note}</Text> : null}
            {isOpen && (
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                {STATUSES.map((st) => {
                  const on = e.status === st
                  return (
                    <TouchableOpacity key={st} onPress={() => setStatus(e, st)} accessibilityRole="button" accessibilityLabel={`${statusWord[st]}: ${e.name || e.guest_name}`} accessibilityState={{ selected: on }}
                      style={{ flex: 1, minHeight: 48, borderRadius: 10, borderWidth: 2, borderColor: color(st), backgroundColor: on ? color(st) : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: on ? '#FFFFFF' : color(st) }}>{statusWord[st]}</Text>
                    </TouchableOpacity>
                  )
                })}
              </View>
            )}
            {isOpen && !fromPhone && (
              <TourTarget id="sec.rollcall_take_off"><Btn label="Take off the list" tone="plain" small onPress={() => { setOffError(null); setOffEntry(e) }} /></TourTarget>
            )}
            {isOpen && fromPhone && <Text style={s.hint}>Checked in on the phone, so this person cannot be taken off the list. Mark them absent if needed.</Text>}
          </View>
        )
      })}

      {(v.removed ?? []).length > 0 && (
        <>
          <TourTarget id="sec.rollcall_withdrawn"><TouchableOpacity style={s.card} onPress={() => setShowRemoved(!showRemoved)} accessibilityRole="button" accessibilityLabel="Show or hide the people withdrawn from this list" accessibilityState={{ expanded: showRemoved }}>
            <Text style={s.title}>Withdrawn from this list ({(v.removed ?? []).length}) {showRemoved ? '▲' : '▼'}</Text>
            {showRemoved ? null : <Text style={s.meta}>Tap to see who was taken off, and why.</Text>}
          </TouchableOpacity></TourTarget>
          {showRemoved && (v.removed ?? []).map((r) => (
            <View key={r.entry_id} style={s.card}>
              <Text style={s.title}>{r.name || 'Unknown'}{!r.user_id ? ' (guest)' : ''}</Text>
              <Text style={s.line}>Reason: {r.reason}</Text>
              <Text style={s.meta}>Taken off by {r.withdrawn_by || 'the Secretary'}{r.removed_at ? ` · ${fmtWhen(r.removed_at)}` : ''}</Text>
            </View>
          ))}
          {showRemoved ? <Text style={s.hint}>They are not counted above. Nothing was deleted.</Text> : null}
        </>
      )}

      {isOpen ? (
        <>
          <SectionTitle text="Add to the list" />
          <Btn label="Add a person" tone="plain" onPress={() => { setAddQ(''); setStep('add') }} />
          <Field label="Add a guest by name" value={guest} onChangeText={setGuest} placeholder="Type the guest's name" />
          <Btn label="Add the guest as present" tone="plain" disabled={!guest.trim()} onPress={async () => { const r = await run(markGuest({ id: v.id, name: guest.trim(), status: 'present' }).unwrap(), 'Guest added.'); if (r) setGuest('') }} />
          <SectionTitle text="When you are done" />
          <TourTarget id="sec.rollcall_close"><Btn label="Close the roll call" tone="danger" onPress={() => setStep('close')} /></TourTarget>
        </>
      ) : (
        <>
          <Btn label="Share" tone="primary" onPress={() => shareText(v.title, rollAsText(v))} />
          <Btn label="Reopen (with a reason)" tone="plain" onPress={() => setStep('reopen')} />
          <Text style={s.hint}>A closed roll call cannot be changed. Reopening keeps your reason in the record. Nothing is deleted.</Text>
        </>
      )}

      {offEntry && (
        <TakeOffSheet name={offEntry.name || offEntry.guest_name || ''} busy={removing} error={offError} onClose={() => setOffEntry(null)}
          onConfirm={async (reason) => {
            setOffError(null)
            try {
              const r = await remove({ id: v.id, entry_id: offEntry.id, reason }).unwrap()
              setFresh(r); setOffEntry(null)
              setMsg({ text: 'Taken off the list. The name stays in the record as withdrawn, with your reason.', bad: false })
            } catch (e) { setOffError(errText(e)) }
          }} />
      )}

      {step === 'add' && (
        <Sheet title="Add a person" onClose={() => setStep('view')}>
          <Field value={addQ} onChangeText={setAddQ} placeholder="Type a name, username or rank" autoCapitalize="none" autoCorrect={false} />
          {dAdd.length < 2 ? <Text style={s.hint}>Type at least two letters.</Text> : found.isFetching && !found.data ? <Loading /> : (found.data ?? []).length === 0 ? <Text style={s.hint}>Nobody found with that name.</Text> : (found.data ?? []).slice(0, 15).map((p) => {
            const there = onList.has(p.id)
            return (
              <TouchableOpacity key={p.id} style={[s.person, there && { opacity: 0.5 }]} disabled={there} accessibilityRole="button" accessibilityLabel={`Add ${p.name}`}
                onPress={async () => { const r = await run(mark({ id: v.id, user_ids: [p.id], status: 'unmarked' }).unwrap(), `${p.name} added.`); if (r) setStep('view') }}>
                <Text style={s.personText}>{p.name}{p.rank ? `  ${p.rank}` : ''}</Text>
                <Text style={s.meta}>{there ? 'Already on the list' : `@${p.user_name}`}</Text>
              </TouchableOpacity>
            )
          })}
        </Sheet>
      )}

      {step === 'close' && (
        <Sheet title="Close this roll call?" onClose={() => setStep('view')}>
          {c.unmarked > 0
            ? <Text style={s.body}>{c.unmarked} {c.unmarked === 1 ? 'person is' : 'people are'} not marked. {c.unmarked === 1 ? 'They' : 'They'} will be recorded as ABSENT.</Text>
            : <Text style={s.body}>Everyone is marked. Once closed, it cannot be changed unless you reopen it with a reason.</Text>}
          <Text style={s.meta}>{countsLine(c)}</Text>
          <Btn label="Yes, close it" tone="danger" busy={closing} onPress={async () => { const r = await run(close(v.id).unwrap(), 'Closed. Anyone not marked was recorded as absent.'); if (r) setStep('view') }} />
          <Btn label="No, go back" tone="plain" onPress={() => setStep('view')} />
        </Sheet>
      )}

      {step === 'reopen' && (
        <ReasonSheet title="Reopen this roll call" label="Why does it need to be reopened?" confirmLabel="Reopen" tone="primary" busy={reopening}
          onClose={() => setStep('view')}
          onConfirm={async (reason) => { const r = await run(reopen({ id: v.id, reason }).unwrap(), 'Reopened. Your reason is kept in the record.'); if (r) setStep('view') }} />
      )}
    </>
  )
}

// ------------------------------------------------------------------ The screen

const AttendanceScreen = () => {
  const { canWork } = useSecRole()
  const { s } = useSecStyles()
  const params = useLocalSearchParams<{ meetingId?: string; title?: string }>()
  const [tab, setTab] = useState('rolls')
  const [rollId, setRollId] = useState<number | null>(null)
  const [starting, setStarting] = useState(false)
  const [startSheet, setStartSheet] = useState(false)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const [startRoll, { isLoading: startingOp }] = useStartSecRollCallMutation()
  const handled = useRef<string | null>(null)

  // Arriving from a meeting ("Take attendance"): open that meeting's roll call straight away.
  useEffect(() => {
    const mid = Number(params.meetingId)
    if (!canWork || !mid || handled.current === params.meetingId) return
    handled.current = params.meetingId as string
    setStarting(true)
    startRoll({ kind: 'meeting', meeting_id: mid, title: params.title || undefined }).unwrap()
      .then((r) => { setTab('rolls'); setRollId(r.id) })
      .catch((e) => setMsg({ text: errText(e), bad: true }))
      .finally(() => setStarting(false))
  }, [params.meetingId, params.title, canWork, startRoll])

  const startForOperation = async (opId: number) => {
    try {
      const r = await startRoll({ kind: 'operation', operation_id: opId }).unwrap()
      setTab('rolls'); setRollId(r.id)
    } catch (e) { setMsg({ text: errText(e), bad: true }) }
  }

  if (!canWork) {
    return <SecPage title="Attendance" icon="checkmark-done"><Empty text="Attendance is for the Secretary and the Admin." /></SecPage>
  }

  return (
    <SecPage title="Attendance" subtitle="People, operations, roll calls" icon="checkmark-done">
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      {starting ? <Loading /> : rollId ? (
        <RollCallScreenView id={rollId} onBack={() => setRollId(null)} />
      ) : (
        <>
          <TourTarget id="sec.attendance_tabs"><Chips options={[['people', 'People'], ['ops', 'Operations'], ['rolls', 'Roll calls']]} value={tab} onChange={setTab} /></TourTarget>
          {tab === 'people' && <PeopleTab />}
          {tab === 'ops' && <OperationsTab onStart={startForOperation} starting={startingOp} />}
          {tab === 'rolls' && <RollsTab onOpen={setRollId} onOpenStart={() => setStartSheet(true)} />}
        </>
      )}
      {startSheet && <StartSheet onClose={() => setStartSheet(false)} onOpened={(id) => { setStartSheet(false); setTab('rolls'); setRollId(id) }} />}
    </SecPage>
  )
}

export default AttendanceScreen
