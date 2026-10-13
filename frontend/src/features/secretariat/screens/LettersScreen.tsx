import React, { useState } from 'react'
import { Text, TouchableOpacity, View } from 'react-native'
import { useGetSecDocumentsQuery } from '../../../state/features/apiSlice'
import { Banner, Btn, Chips, Empty, Loading, SecPage, SectionTitle, useSecRole, useSecStyles } from '../components/ui'
import { ComposeLetterSheet } from '../components/ComposeLetterSheet'
import { LetterSheet } from '../components/LetterSheet'
import { fmtWhen } from '../utils'
import { TourTarget } from '../../tutor/TourTarget'

// Letters, memos and circulars. The Secretary drafts; a letter then waits for the Admin, who approves it
// (it is numbered and sent) or sends it back with a note. A circular is sent at once. The Admin sees
// "Waiting for your approval" at the top.

const kindWord: Record<string, string> = { letter: 'Letter', memo: 'Memo', circular: 'Circular' }
const statusWord: Record<string, string> = { draft: 'Draft', awaiting: 'Waiting for approval', sealed: 'Sent', withdrawn: 'Withdrawn' }

const LettersScreen = () => {
  const { theme, s } = useSecStyles()
  const { isAdmin, canWork } = useSecRole()
  const [filter, setFilter] = useState('')
  const all = useGetSecDocumentsQuery(filter ? { status: filter } : undefined)
  const waiting = useGetSecDocumentsQuery({ status: 'awaiting' }, { skip: !isAdmin })
  const [composing, setComposing] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)

  const card = (d: NonNullable<typeof all.data>[number]) => (
    <TouchableOpacity key={d.id} style={[s.card, d.status === 'withdrawn' && { opacity: 0.55 }]} onPress={() => setOpen(d.id)} accessibilityRole="button" accessibilityLabel={`Open ${d.subject}`}>
      <Text style={s.meta}>{kindWord[d.kind] ?? d.kind}{d.ref_code ? `  ·  ${d.ref_code}` : ''}  ·  {statusWord[d.status] ?? d.status}</Text>
      <Text style={s.title}>{d.subject}</Text>
      <Text style={s.meta}>{d.to ? `To ${d.to}  ·  ` : ''}{fmtWhen(d.updated_at || d.created_at)}  ·  by {d.creator_name}</Text>
      {d.status === 'draft' && d.return_note ? <Text style={{ color: theme.colors.warning, fontWeight: '800', fontSize: 12 }}>Sent back: {d.return_note}</Text> : null}
    </TouchableOpacity>
  )

  const refetch = () => { all.refetch(); if (isAdmin) waiting.refetch() }

  return (
    <SecPage title="Letters" subtitle={isAdmin ? 'Approve and send' : 'Draft, send for approval'} icon="mail" refreshing={all.isFetching && !all.isLoading} onRefresh={refetch}>
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      {canWork && <TourTarget id="sec.letters_write_button"><Btn label="Write a letter, memo or circular" tone="success" onPress={() => setComposing(true)} /></TourTarget>}

      {isAdmin && (waiting.data ?? []).length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionTitle text={`Waiting for your approval · ${waiting.data!.length}`} />
          {waiting.data!.map(card)}
        </View>
      )}

      <SectionTitle text="All documents" />
      <TourTarget id="sec.letters_tabs"><Chips options={[['', 'Everything'], ['draft', 'Drafts'], ['awaiting', 'Waiting'], ['sealed', 'Sent'], ['withdrawn', 'Withdrawn']]} value={filter} onChange={setFilter} /></TourTarget>
      {all.isLoading ? <Loading /> : (all.data ?? []).length === 0 ? <Empty text="Nothing here yet." /> : (all.data ?? []).map(card)}

      {composing && <ComposeLetterSheet onClose={() => setComposing(false)} onDrafted={(d) => { setComposing(false); setOpen(d.id); setMsg({ text: 'Draft written. Read it, change it if you like, then send.', bad: false }) }} />}
      {open !== null && <LetterSheet id={open} onClose={() => setOpen(null)} onMessage={(t, bad) => setMsg({ text: t, bad: !!bad })} />}
    </SecPage>
  )
}

export default LettersScreen
