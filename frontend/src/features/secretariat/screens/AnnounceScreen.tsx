import React, { useState } from 'react'
import { Alert, Text, TouchableOpacity, View } from 'react-native'
import { useSelector } from 'react-redux'
import type { RootState } from '../../../state/store'
import {
  useCreateBroadcastMutation, useGetBroadcastsQuery, useGetBroadcastReceiptsQuery, useRecallBroadcastMutation,
} from '../../../state/features/apiSlice'
import { Banner, Btn, Empty, Field, Loading, SecPage, SectionTitle, Sheet, useSecStyles } from '../components/ui'
import { errText, fmtWhen } from '../utils'
import { TourTarget } from '../../tutor/TourTarget'

// Wraps a child in a tutor marker only when an id is given (used for "the first one on the list").
const MaybeTour = ({ id, children }: { id?: string; children: React.ReactElement }) => (id ? <TourTarget id={id}>{children}</TourTarget> : children)

// "Announce to everyone": the Secretary sends an ordinary message (not an emergency alert) to every person in KSF
// through the Broadcast Hub. It appears in everyone's messages. Only "Everyone" is offered. The Secretary sees the
// announcements sent by this account, who has read them, and can take one back while nobody has read it.
// (A Notice is different: it has a read list. See the Notices screen.)

const ReceiptsSheet: React.FC<{ b: { id: number; title: string }; onClose: () => void; onMessage: (t: string, bad?: boolean) => void }> = ({ b, onClose, onMessage }) => {
  const { s } = useSecStyles()
  const { data = [], isLoading } = useGetBroadcastReceiptsQuery(b.id)
  const [recall, { isLoading: recalling }] = useRecallBroadcastMutation()
  const readCount = data.filter((r) => r.is_read).length
  const doRecall = async () => {
    try { await recall(b.id).unwrap(); onMessage('The announcement was taken back.'); onClose() } catch (e) { onMessage(errText(e), true); onClose() }
  }
  return (
    <Sheet title={b.title} onClose={onClose}>
      {isLoading ? <Loading /> : (
        <>
          <Text style={s.title}>{readCount} of {data.length} have read it</Text>
          {data.map((r) => (
            <Text key={r.user_id} style={s.line}>• {r.name}: {r.is_read ? 'Read' : 'Not read yet'}</Text>
          ))}
          {data.length === 0 && <Text style={s.meta}>Nobody was reached by this announcement.</Text>}
          <Btn
            label={readCount > 0 ? 'Cannot take back: someone has read it' : 'Take it back'}
            tone="danger" busy={recalling} disabled={readCount > 0}
            onPress={() => Alert.alert('Take this announcement back?', 'It is removed for everyone who has not read it yet.', [
              { text: 'Cancel', style: 'cancel' }, { text: 'Take it back', style: 'destructive', onPress: doRecall },
            ])} />
        </>
      )}
    </Sheet>
  )
}

const AnnounceScreen = () => {
  const { s } = useSecStyles()
  const me = useSelector((st: RootState) => st.auth.user)
  const { data = [], isLoading, isFetching, refetch } = useGetBroadcastsQuery()
  const [create, { isLoading: sending }] = useCreateBroadcastMutation()
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [open, setOpen] = useState<{ id: number; title: string } | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)

  const mine = data.filter((b) => b.type !== 'emergency' && (me?.id === undefined || String(b.creator_id) === String(me.id)))

  const doSend = async () => {
    try {
      // A normal text message to everyone: no targets means everyone, and it is never an emergency alert.
      await create({ title: title.trim(), message: message.trim(), type: 'text' }).unwrap()
      setTitle(''); setMessage('')
      setMsg({ text: 'Sent to everyone.', bad: false })
      refetch()
    } catch (e) { setMsg({ text: errText(e), bad: true }) }
  }
  const send = () => {
    if (!title.trim() || !message.trim()) { setMsg({ text: 'Write a title and the message.', bad: true }); return }
    Alert.alert('Send to everyone?', 'Send this to everyone in KSF now?', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Send', onPress: doSend },
    ])
  }

  return (
    <SecPage title="Announce to everyone" subtitle="A message in everyone's messages" icon="radio" refreshing={isFetching && !isLoading} onRefresh={refetch}>
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      <Text style={s.meta}>{"An announcement appears in everyone's messages. If you want a read list you can chase, send a Notice instead."}</Text>
      <TourTarget id="sec.announce_form"><View style={{ gap: 10 }}>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Sunday service starts at 8am" />
      <Field label="The message" value={message} onChangeText={setMessage} multiline style={{ minHeight: 140 }} />
      </View></TourTarget>
      <TourTarget id="sec.announce_send"><Btn label="Send to everyone" tone="success" busy={sending} onPress={send} /></TourTarget>

      <SectionTitle text="Sent by you" />
      {isLoading ? <Loading /> : mine.length === 0 ? <Empty text="You have not sent an announcement yet." /> : mine.slice(0, 20).map((b) => (
        <MaybeTour key={b.id} id={mine[0]?.id === b.id ? 'sec.announce_sent' : undefined}>
        <TouchableOpacity style={s.card} onPress={() => setOpen({ id: b.id, title: b.title })} accessibilityRole="button" accessibilityLabel={`Open announcement ${b.title}`}>
          <Text style={s.title}>{b.title}</Text>
          <Text style={s.line} numberOfLines={2}>{b.message}</Text>
          <Text style={s.meta}>{fmtWhen(b.created_at)}  ·  tap to see who has read it</Text>
        </TouchableOpacity>
        </MaybeTour>
      ))}
      {open && <ReceiptsSheet b={open} onClose={() => setOpen(null)} onMessage={(t, bad) => setMsg({ text: t, bad: !!bad })} />}
    </SecPage>
  )
}

export default AnnounceScreen
