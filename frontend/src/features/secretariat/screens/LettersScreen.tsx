import React, { useState } from 'react'
import { Text, TouchableOpacity } from 'react-native'
import { useGetSecDocumentsQuery } from '../../../state/features/apiSlice'
import { Banner, Btn, Chips, Empty, Loading, SecPage, SectionTitle, useSecRole, useSecStyles } from '../components/ui'
import { ComposeLetterSheet } from '../components/ComposeLetterSheet'
import { LetterSheet } from '../components/LetterSheet'
import { fmtWhen } from '../utils'
import { TourTarget } from '../../tutor/TourTarget'

// Letters, memos and circulars. The Secretary drafts and SENDS directly (numbered KSF-... when sent); the Admin
// receives them like everyone else. An old letter left "awaiting" shows as Ready to send.

const kindWord: Record<string, string> = { letter: 'Letter', memo: 'Memo', circular: 'Circular' }
const statusWord: Record<string, string> = { draft: 'Draft', awaiting: 'Ready to send', sealed: 'Sent', withdrawn: 'Withdrawn' }

const LettersScreen = () => {
  const { s } = useSecStyles()
  const { canWork } = useSecRole()
  const [filter, setFilter] = useState('')
  const all = useGetSecDocumentsQuery(filter ? { status: filter } : undefined)
  const [composing, setComposing] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)

  const card = (d: NonNullable<typeof all.data>[number]) => (
    <TouchableOpacity key={d.id} style={[s.card, d.status === 'withdrawn' && { opacity: 0.55 }]} onPress={() => setOpen(d.id)} accessibilityRole="button" accessibilityLabel={`Open ${d.subject}`}>
      <Text style={s.meta}>{kindWord[d.kind] ?? d.kind}{d.ref_code ? `  ·  ${d.ref_code}` : ''}  ·  {statusWord[d.status] ?? d.status}</Text>
      <Text style={s.title}>{d.subject}</Text>
      <Text style={s.meta}>{d.to ? `To ${d.to}  ·  ` : ''}{fmtWhen(d.updated_at || d.created_at)}  ·  by {d.creator_name}</Text>
    </TouchableOpacity>
  )

  const refetch = () => { all.refetch() }

  return (
    <SecPage title="Letters" subtitle="Write and send" icon="mail" refreshing={all.isFetching && !all.isLoading} onRefresh={refetch}>
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      {canWork && <TourTarget id="sec.letters_write_button"><Btn label="Write a letter, memo or circular" tone="success" onPress={() => setComposing(true)} /></TourTarget>}

      <SectionTitle text="All documents" />
      <TourTarget id="sec.letters_tabs"><Chips options={[['', 'Everything'], ['draft', 'Drafts'], ['awaiting', 'Ready to send'], ['sealed', 'Sent'], ['withdrawn', 'Withdrawn']]} value={filter} onChange={setFilter} /></TourTarget>
      {all.isLoading ? <Loading /> : (all.data ?? []).length === 0 ? <Empty text="Nothing here yet." /> : (all.data ?? []).map(card)}

      {composing && <ComposeLetterSheet onClose={() => setComposing(false)} onDrafted={(d) => { setComposing(false); setOpen(d.id); setMsg({ text: 'Draft written. Read it, change it if you like, then send.', bad: false }) }} />}
      {open !== null && <LetterSheet id={open} onClose={() => setOpen(null)} onMessage={(t, bad) => setMsg({ text: t, bad: !!bad })} />}
    </SecPage>
  )
}

export default LettersScreen
