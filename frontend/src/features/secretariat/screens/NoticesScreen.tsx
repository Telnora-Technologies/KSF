import React, { useState } from 'react'
import { Text, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import {
  useGetSecNoticesQuery, useSendSecNoticeMutation, useGetSecNoticeReadersQuery, useRemindSecNoticeMutation,
} from '../../../state/features/apiSlice'
import { AudiencePicker, audienceWords } from '../components/AudiencePicker'
import { Banner, Btn, Empty, Field, Loading, SecPage, Sheet, useSecRole, useSecStyles } from '../components/ui'
import { errText, fmtDateTimeLong, fmtWhen } from '../utils'

// Notices: send a message to everyone, to one role, or to one operation, and see who has read it.
// "Remind the ones who have not read" sends a reminder to only those people.
// A Notice has a read list; a Broadcast ("Announce to everyone") is a message that appears in everyone's messages.

const SendSheet: React.FC<{ onClose: () => void; onSent: (t: string) => void }> = ({ onClose, onSent }) => {
  const { s } = useSecStyles()
  const [send, { isLoading }] = useSendSecNoticeMutation()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [audience, setAudience] = useState('all')
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    setError(null)
    if (!title.trim() || !body.trim()) { setError('Write a title and the message.'); return }
    try {
      const n = await send({ title: title.trim(), body: body.trim(), audience }).unwrap()
      onSent(`Notice sent${n.total ? ` to ${n.total} people` : ''}.`)
    } catch (e) { setError(errText(e)) }
  }
  return (
    <Sheet title="Send a notice" onClose={onClose}>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Briefing moved to 9am" />
      <Field label="The message" value={body} onChangeText={setBody} multiline style={{ minHeight: 140 }} />
      <Text style={s.label}>Who is it for?</Text>
      <AudiencePicker value={audience} onChange={setAudience} />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Btn label="Send the notice" tone="success" busy={isLoading} onPress={go} />
    </Sheet>
  )
}

const ReadersSheet: React.FC<{ id: number; onClose: () => void; onMessage: (t: string, bad?: boolean) => void }> = ({ id, onClose, onMessage }) => {
  const { theme, s } = useSecStyles()
  const { canWork } = useSecRole()
  const { data: r, isLoading } = useGetSecNoticeReadersQuery(id)
  const [remind, { isLoading: reminding }] = useRemindSecNoticeMutation()
  const unread = r?.unread ?? []
  const read = r?.read ?? []
  return (
    <Sheet title={r?.notice?.title ?? 'Notice'} onClose={onClose}>
      {isLoading || !r ? <Loading /> : (
        <>
          <Text style={s.meta}>{fmtDateTimeLong(r.notice.created_at)} · for {audienceWords(r.notice.audience)}{r.notice.ref_code ? ` · ${r.notice.ref_code}` : ''}</Text>
          <Text style={s.body} selectable>{r.notice.body}</Text>
          <Text style={s.title}>Read by {read.length} of {r.total}</Text>
          {unread.length > 0 && (
            <View style={s.card}>
              <Text style={[s.label, { color: theme.colors.warning }]}>Has not read yet · {unread.length}</Text>
              {unread.map((n, i) => <Text key={i} style={s.line}>• {n}</Text>)}
            </View>
          )}
          {read.length > 0 && (
            <View style={s.card}>
              <Text style={[s.label, { color: theme.colors.success }]}>Has read · {read.length}</Text>
              {read.map((n, i) => <Text key={i} style={s.line}>• {n}</Text>)}
            </View>
          )}
          {canWork && unread.length > 0 && (
            <Btn label="Remind the ones who have not read" tone="primary" busy={reminding}
              onPress={async () => { try { const x = await remind(id).unwrap(); onMessage(x.message); onClose() } catch (e) { onMessage(errText(e), true); onClose() } }} />
          )}
        </>
      )}
    </Sheet>
  )
}

const NoticesScreen = () => {
  const { theme, s } = useSecStyles()
  const { canWork } = useSecRole()
  const { data = [], isLoading, isFetching, refetch } = useGetSecNoticesQuery()
  const [sending, setSending] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  return (
    <SecPage title="Notices" subtitle="Send and see who has read" icon="megaphone" refreshing={isFetching && !isLoading} onRefresh={refetch}>
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      <Text style={s.meta}>{"Notice: has a read list, so you can see who has read it. Broadcast: a message that appears in everyone's messages."}</Text>
      {canWork && <Btn label="Send a notice" tone="success" onPress={() => setSending(true)} />}
      {canWork && <Btn label="Announce to everyone (Broadcast)" tone="plain" onPress={() => router.push('/(app)/secAnnounce' as any)} />}
      {isLoading ? <Loading /> : data.length === 0 ? <Empty text="No notice has been sent yet." /> : data.map((n) => {
        const total = n.total ?? 0
        const rc = n.read_count ?? 0
        const all = total > 0 && rc >= total
        return (
          <TouchableOpacity key={n.id} style={s.card} onPress={() => setOpen(n.id)} accessibilityRole="button" accessibilityLabel={`Open notice ${n.title}`}>
            <Text style={s.title}>{n.title}</Text>
            <Text style={s.meta}>{fmtWhen(n.created_at)} · for {audienceWords(n.audience)}{n.ref_code ? ` · ${n.ref_code}` : ''}</Text>
            <Text style={[s.line, { fontWeight: '800', color: all ? theme.colors.success : theme.colors.warning }]}>Read by {rc} of {total}</Text>
          </TouchableOpacity>
        )
      })}
      {sending && <SendSheet onClose={() => setSending(false)} onSent={(t) => { setSending(false); setMsg({ text: t, bad: false }) }} />}
      {open !== null && <ReadersSheet id={open} onClose={() => setOpen(null)} onMessage={(t, bad) => setMsg({ text: t, bad: !!bad })} />}
    </SecPage>
  )
}

export default NoticesScreen
