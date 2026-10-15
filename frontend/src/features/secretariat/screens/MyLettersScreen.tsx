import React, { useEffect, useState } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useLocalSearchParams } from 'expo-router'
import { useGetMySecLettersQuery, useGetMySecLetterQuery, useReadSecLetterMutation } from '../../../state/features/apiSlice'
import type { SecMyLetter } from '../../../types'
import { Banner, Btn, Empty, Loading, SecPage, Sheet, useSecStyles } from '../components/ui'
import { errText, fmtDateTimeLong, fmtWhen } from '../utils'
import { TourTarget } from '../../tutor/TourTarget'

// Wraps a child in a tutor marker only when an id is given (used for "the first one on the list").
const MaybeTour = ({ id, children }: { id?: string; children: React.ReactElement }) => (id ? <TourTarget id={id}>{children}</TourTarget> : children)

// "Letters for me": the letters, memos and circulars the Secretary sent to this person. Open to every role (the
// server only ever returns what was addressed to the person). Unread first, then the newest. Tapping one opens the
// reader; opening it marks it read. A notification tap lands here with ?id=<letter> and opens that letter at once.

const kindName = (k: string) => (k === 'circular' ? 'Circular' : k === 'memo' ? 'Memo' : 'Letter')

const Reader: React.FC<{ id: number; onClose: () => void }> = ({ id, onClose }) => {
  const { s } = useSecStyles()
  const { data: d, isLoading, error } = useGetMySecLetterQuery(id)
  const [markRead] = useReadSecLetterMutation()
  useEffect(() => { if (d) markRead(id).catch(() => undefined) }, [d?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (isLoading) return <Sheet title="Letter" onClose={onClose}><Loading /></Sheet>
  if (error || !d) return (
    <Sheet title="Letter" onClose={onClose}>
      <Text style={s.error}>{error ? errText(error) : 'That letter was not found.'}</Text>
      <Btn label="Close" tone="plain" onPress={onClose} />
    </Sheet>
  )
  return (
    <Sheet title={d.subject} onClose={onClose}>
      <Text style={s.meta}>{kindName(d.kind)}{d.ref_code ? ` · ${d.ref_code}` : ''}</Text>
      <Text style={s.meta}>From {d.from} · {fmtDateTimeLong(d.sealed_at)}</Text>
      {d.to ? <Text style={s.line}>To: {d.to}</Text> : null}
      <Text style={s.body} selectable>{d.body}</Text>
      <Btn label="Close" tone="primary" onPress={onClose} />
    </Sheet>
  )
}

const MyLettersScreen = () => {
  const { theme, s } = useSecStyles()
  const params = useLocalSearchParams<{ id?: string }>()
  const { data, isLoading, isFetching, refetch, error } = useGetMySecLettersQuery()
  const [openId, setOpenId] = useState<number>(0)
  const [handled, setHandled] = useState(false)

  useEffect(() => {
    const n = Number(params.id)
    if (!handled && n > 0) { setOpenId(n); setHandled(true) }
  }, [params.id, handled])

  const items: SecMyLetter[] = [...(data?.items ?? [])].sort((a, b) => Number(a.read) - Number(b.read) || b.sealed_at.localeCompare(a.sealed_at))

  return (
    <SecPage title="Letters for me" subtitle="Letters and circulars sent to you" icon="mail-unread" refreshing={isFetching && !isLoading} onRefresh={refetch}>
      <Banner text={error ? errText(error) : null} tone="bad" />
      {isLoading ? <Loading /> : items.length === 0 ? <Empty text="No letters have been sent to you." /> : null}
      {items.map((l) => (
        <MaybeTour key={l.id} id={items[0]?.id === l.id ? 'letters.first_letter' : undefined}>
        <TouchableOpacity style={[s.card, !l.read && { borderColor: theme.colors.primary, borderWidth: 2 }]} onPress={() => setOpenId(l.id)}
          accessibilityRole="button" accessibilityLabel={`Open ${l.read ? '' : 'new '}letter ${l.subject}`}>
          <View style={s.row}>
            {!l.read ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: theme.colors.primary }} /> : null}
            <Text style={[s.title, { flex: 1 }]}>{l.subject}</Text>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
          </View>
          <Text style={s.meta}>{kindName(l.kind)} · from {l.from} · {fmtWhen(l.sealed_at)}{l.ref_code ? ` · ${l.ref_code}` : ''}</Text>
          {l.preview ? <Text style={s.hint} numberOfLines={2}>{l.preview}</Text> : null}
        </TouchableOpacity>
        </MaybeTour>
      ))}
      {openId > 0 && <Reader id={openId} onClose={() => { setOpenId(0); refetch() }} />}
    </SecPage>
  )
}

export default MyLettersScreen
