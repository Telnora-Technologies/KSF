import React, { useState } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import {
  useGetSecMeetingsQuery, useMarkSecMeetingHeldMutation, useCancelSecMeetingMutation,
  useLazyGetSecMeetingBriefQuery, useRemindSecPendingMutation,
} from '../../../state/features/apiSlice'
import type { SecMeeting } from '../../../types'
import { Banner, Btn, Chips, Empty, Loading, ReasonSheet, SecPage, Sheet, useSecRole, useSecStyles } from '../components/ui'
import { PlanMeetingSheet } from '../components/PlanMeetingSheet'
import { EditMeetingSheet } from '../components/EditMeetingSheet'
import { errText, fmtWhen } from '../utils'
import { TourModalScope, TourTarget } from '../../tutor/TourTarget'

// Wraps a child in a tutor marker only when an id is given (used for "the first one on the list").
const MaybeTour: React.FC<{ id?: string; children: React.ReactElement }> = ({ id, children }) => (id ? <TourTarget id={id}>{children}</TourTarget> : children)

// Meetings: what is coming up, what has been held, and "Plan a meeting" (with the clash check).
// Tap a meeting to see who is coming, mark it as held, cancel it, or go and write its minutes.

const statusWord: Record<string, string> = { planned: 'Planned', held: 'Held', cancelled: 'Cancelled' }

const MeetingDetail: React.FC<{ m: SecMeeting; canAct: boolean; onClose: () => void; onMessage: (t: string, bad?: boolean) => void }> = ({ m, canAct, onClose, onMessage }) => {
  const { theme, s } = useSecStyles()
  const [held, { isLoading: marking }] = useMarkSecMeetingHeldMutation()
  const [cancel, { isLoading: cancelling }] = useCancelSecMeetingMutation()
  const people = m.people ?? []
  const [getBrief, { data: brief, isFetching: briefing }] = useLazyGetSecMeetingBriefQuery()
  const [remind, { isLoading: reminding }] = useRemindSecPendingMutation()
  const [step, setStep] = useState<'view' | 'held' | 'cancel' | 'brief' | 'edit'>('view')
  const [present, setPresent] = useState<Set<number>>(new Set(people.filter((p) => p.user_id && p.reply === 'coming').map((p) => p.user_id)))

  const group = (label: string, reply: string, color: string) => {
    const rows = people.filter((p) => p.reply === reply)
    if (rows.length === 0) return null
    return (
      <View style={{ gap: 4 }}>
        <Text style={[s.label, { color }]}>{label} · {rows.length}</Text>
        {rows.map((p) => (
          <Text key={p.id} style={s.line}>• {p.name}{!p.user_id ? ' (guest)' : ''}{p.reason ? ` - "${p.reason}"` : ''}</Text>
        ))}
      </View>
    )
  }

  const markHeld = async () => {
    try {
      await held({ id: m.id, present_ids: Array.from(present) }).unwrap()
      onMessage('Marked as held. You can now write the minutes.')
      onClose()
    } catch (e) { onMessage(errText(e), true); onClose() }
  }

  if (step === 'brief') {
    return (
      <Sheet title="Meeting brief" onClose={() => setStep('view')}>
        {briefing || !brief ? <Loading /> : (
          <>
            {brief.lines.map((l, i) => (
              <Text key={i} style={/^(Last time|Invited|Related letters|Open actions|Operation|To prepare)/.test(l) ? s.title : s.line}>{l}</Text>
            ))}
            {m.pending > 0 && (
              <Btn label="Remind the ones who have not answered" tone="success" busy={reminding}
                onPress={async () => {
                  try { const r = await remind(m.id).unwrap(); onMessage(`Reminded ${r.reminded} people who had not answered.`) }
                  catch (e) { onMessage(errText(e), true) }
                  onClose()
                }} />
            )}
          </>
        )}
        <Btn label="Back" tone="plain" onPress={() => setStep('view')} />
      </Sheet>
    )
  }

  if (step === 'edit') {
    return <EditMeetingSheet m={m} onClose={() => setStep('view')} onSaved={(t) => { onMessage(t); onClose() }} />
  }

  if (step === 'cancel') {
    return (
      <ReasonSheet
        title="Cancel this meeting" label="Why is it cancelled? The people will be told." confirmLabel="Cancel the meeting" busy={cancelling}
        onClose={() => setStep('view')}
        onConfirm={async (reason) => {
          try { await cancel({ id: m.id, reason }).unwrap(); onMessage('Meeting cancelled and the people were told.'); onClose() }
          catch (e) { onMessage(errText(e), true); onClose() }
        }}
      />
    )
  }

  return (
    <Sheet title={m.title} onClose={onClose}>
      <Text style={s.line}>{fmtWhen(m.starts_at)}{m.venue ? `  ·  ${m.venue}` : ''}</Text>
      <Text style={s.meta}>{statusWord[m.status] ?? m.status}{m.recurrence ? ` · repeats ${m.recurrence === 'weekly' ? 'every week' : 'every month'}` : ''}</Text>
      {m.agenda ? <Text style={s.body}>{m.agenda}</Text> : null}
      {m.status === 'cancelled' && m.cancel_reason ? <Text style={s.error}>Cancelled: {m.cancel_reason}</Text> : null}

      {step === 'held' ? (
        <>
          <Text style={s.title}>Who was there? Tick them.</Text>
          {people.filter((p) => p.user_id).map((p) => {
            const on = present.has(p.user_id)
            return (
              <TouchableOpacity key={p.id} style={[s.person, on && { borderColor: theme.colors.success }]} onPress={() => { const n = new Set(present); on ? n.delete(p.user_id) : n.add(p.user_id); setPresent(n) }} accessibilityRole="checkbox" accessibilityLabel={`${p.name} was there`} accessibilityState={{ checked: on }}>
                <View style={s.row}>
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? theme.colors.success : theme.colors.textSecondary} />
                  <Text style={s.personText}>{p.name}</Text>
                </View>
              </TouchableOpacity>
            )
          })}
          <Btn label="Save: the meeting was held" tone="success" busy={marking} onPress={markHeld} />
          <Btn label="Back" tone="plain" onPress={() => setStep('view')} />
        </>
      ) : (
        <>
          {group('Coming', 'coming', theme.colors.success)}
          {group('Cannot come', 'cannot', theme.colors.error)}
          {group('Not answered yet', 'pending', theme.colors.warning)}
          {canAct && m.status !== 'cancelled' && (
            <>
              {m.status === 'planned' && <TourModalScope><TourTarget id="sec.meeting_brief_button"><Btn label="Prepare me for this meeting" tone="success" onPress={() => { getBrief(m.id); setStep('brief') }} /></TourTarget></TourModalScope>}
              <Btn label="Take attendance" tone="success" onPress={() => { onClose(); router.push({ pathname: '/(app)/secAttendance', params: { meetingId: String(m.id), title: m.title } } as any) }} />
              <Btn label="Write the minutes" tone="primary" onPress={() => { onClose(); router.push({ pathname: '/(app)/secMinutes', params: { meetingId: String(m.id), title: m.title } } as any) }} />
              {m.status === 'planned' && <TourTarget id="sec.meeting_change_button"><Btn label="Change this meeting" tone="plain" onPress={() => setStep('edit')} /></TourTarget>}
              {m.status === 'planned' && <Btn label="Mark as held" tone="success" onPress={() => setStep('held')} />}
              {m.status === 'planned' && <Btn label="Cancel the meeting" tone="danger" onPress={() => setStep('cancel')} />}
            </>
          )}
        </>
      )}
    </Sheet>
  )
}

const MeetingsScreen = () => {
  const { theme, s } = useSecStyles()
  const { canWork } = useSecRole()
  const [scope, setScope] = useState('')
  const { data = [], isLoading, isFetching, refetch } = useGetSecMeetingsQuery(scope || undefined)
  const [planning, setPlanning] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const opened = data.find((m) => m.id === open) || null

  return (
    <SecPage title="Meetings" subtitle="Plan, invite, hold" icon="calendar" refreshing={isFetching && !isLoading} onRefresh={refetch}>
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      {canWork && <TourTarget id="sec.plan_meeting_button"><Btn label="Plan a meeting" tone="success" onPress={() => setPlanning(true)} /></TourTarget>}
      <Chips options={[['', 'Coming up'], ['past', 'Past'], ['all', 'All']]} value={scope} onChange={setScope} />

      {isLoading ? <Loading /> : data.length === 0 ? <Empty text={scope ? 'No meetings to show.' : 'No meeting is coming up. Tap "Plan a meeting".'} /> : data.map((m, idx) => (
        <MaybeTour key={m.id} id={idx === 0 ? 'sec.meeting_row' : undefined}>
        <TouchableOpacity key={m.id} style={[s.card, m.status === 'cancelled' && { opacity: 0.6 }]} onPress={() => setOpen(m.id)} accessibilityRole="button" accessibilityLabel={`Open meeting ${m.title}`}>
          <View style={s.row}>
            <Text style={[s.title, { flex: 1 }]}>{m.title}</Text>
            <Text style={[s.meta, { fontWeight: '800' }]}>{statusWord[m.status] ?? m.status}</Text>
          </View>
          <Text style={s.line}>{fmtWhen(m.starts_at)}{m.venue ? `  ·  ${m.venue}` : ''}</Text>
          <Text style={s.meta}>
            <Text style={{ color: theme.colors.success }}>{m.coming} coming</Text>  ·  <Text style={{ color: theme.colors.error }}>{m.cannot} cannot</Text>  ·  {m.pending} not answered{m.has_minutes ? '  ·  minutes filed' : ''}
          </Text>
        </TouchableOpacity>
        </MaybeTour>
      ))}

      {planning && <PlanMeetingSheet onClose={() => setPlanning(false)} onPlanned={(t) => { setPlanning(false); setMsg({ text: t, bad: false }) }} />}
      {opened && <MeetingDetail m={opened} canAct={canWork} onClose={() => setOpen(null)} onMessage={(t, bad) => setMsg({ text: t, bad: !!bad })} />}
    </SecPage>
  )
}

export default MeetingsScreen
