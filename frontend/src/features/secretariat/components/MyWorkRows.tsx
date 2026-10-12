import React, { useState } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  useDoneSecActionMutation, useReplySecMeetingMutation, useReadSecNoticeMutation,
} from '../../../state/features/apiSlice'
import type { SecAction, SecMeeting, SecNotice } from '../../../types'
import { Btn, ReasonSheet, Sheet, useSecStyles } from './ui'
import { dueText, errText, fmtDateTimeLong, fmtWhen } from '../utils'

// The three kinds of row a person sees about themselves: an action given to them, a meeting they are
// invited to, a notice sent to them. Used by the "For you" card on every home screen and by the "For you" screen.

export const MyActionRow: React.FC<{ a: SecAction; onMessage: (t: string, bad?: boolean) => void }> = ({ a, onMessage }) => {
  const { theme, s } = useSecStyles()
  const [done, { isLoading }] = useDoneSecActionMutation()
  const [asking, setAsking] = useState(false)
  const go = async (note: string) => {
    try {
      await done({ id: a.id, note }).unwrap()
      setAsking(false)
      onMessage('Marked as done. Thank you.')
    } catch (e) {
      setAsking(false)
      onMessage(errText(e), true)
    }
  }
  return (
    <View style={[s.card, a.overdue && { borderColor: theme.colors.error }]}>
      <Text style={s.title}>{a.text}</Text>
      <Text style={[s.meta, a.overdue && { color: theme.colors.error, fontWeight: '800' }]}>{dueText(a)}{a.meeting_title ? `  ·  from ${a.meeting_title}` : ''}</Text>
      <View style={s.row}>
        <Btn label="Done" tone="success" small busy={isLoading} onPress={() => setAsking(true)} />
      </View>
      {asking && (
        <ReasonSheet title="Mark as done" label="Add a note if you like" confirmLabel="Done" required={false} tone="success" busy={isLoading} onConfirm={go} onClose={() => setAsking(false)} />
      )}
    </View>
  )
}

export const InvitationRow: React.FC<{ m: SecMeeting; onMessage: (t: string, bad?: boolean) => void }> = ({ m, onMessage }) => {
  const { theme, s } = useSecStyles()
  const [reply, { isLoading }] = useReplySecMeetingMutation()
  const [declining, setDeclining] = useState(false)
  const answered = m.my_reply === 'coming' || m.my_reply === 'cannot'
  const send = async (r: 'coming' | 'cannot', reason?: string) => {
    try {
      await reply({ id: m.id, reply: r, reason }).unwrap()
      setDeclining(false)
      onMessage(r === 'coming' ? 'Thank you. You are marked as coming.' : 'Thank you. You are marked as not able to come.')
    } catch (e) {
      setDeclining(false)
      onMessage(errText(e), true)
    }
  }
  return (
    <View style={s.card}>
      <Text style={s.title}>{m.title}</Text>
      <Text style={s.line}>{fmtWhen(m.starts_at)}{m.venue ? `  ·  ${m.venue}` : ''}</Text>
      {m.agenda ? <Text style={s.meta} numberOfLines={3}>{m.agenda}</Text> : null}
      {answered ? (
        <Text style={[s.meta, { color: m.my_reply === 'coming' ? theme.colors.success : theme.colors.warning, fontWeight: '800' }]}>
          You said: {m.my_reply === 'coming' ? 'Coming' : 'Cannot come'}. Tap to change.
        </Text>
      ) : null}
      <View style={s.row}>
        <Btn label="Coming" tone="success" small flex busy={isLoading} onPress={() => send('coming')} />
        <Btn label="Cannot come" tone="plain" small flex disabled={isLoading} onPress={() => setDeclining(true)} />
      </View>
      {declining && (
        <ReasonSheet title="You cannot come" label="Why can you not come?" confirmLabel="Send my reply" tone="primary" busy={isLoading} onConfirm={(t) => send('cannot', t)} onClose={() => setDeclining(false)} />
      )}
    </View>
  )
}

export const NoticeRow: React.FC<{ n: SecNotice; onMessage?: (t: string, bad?: boolean) => void }> = ({ n }) => {
  const { theme, s } = useSecStyles()
  const [open, setOpen] = useState(false)
  const [markRead] = useReadSecNoticeMutation()
  const show = () => {
    setOpen(true)
    if (!n.read) markRead(n.id).catch(() => undefined)
  }
  return (
    <>
      <TouchableOpacity style={[s.card, !n.read && { borderColor: theme.colors.primary }]} onPress={show} accessibilityRole="button" accessibilityLabel={`Open notice ${n.title}`}>
        <View style={s.row}>
          {!n.read ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: theme.colors.primary }} /> : null}
          <Text style={[s.title, { flex: 1 }]}>{n.title}</Text>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
        </View>
        <Text style={s.meta}>{fmtWhen(n.created_at)} · from {n.creator_name}{n.ref_code ? ` · ${n.ref_code}` : ''}</Text>
      </TouchableOpacity>
      {open && (
        <Sheet title={n.title} onClose={() => setOpen(false)}>
          <Text style={s.meta}>{fmtDateTimeLong(n.created_at)} · from {n.creator_name}{n.ref_code ? ` · ${n.ref_code}` : ''}</Text>
          <Text style={s.body} selectable>{n.body}</Text>
        </Sheet>
      )}
    </>
  )
}
