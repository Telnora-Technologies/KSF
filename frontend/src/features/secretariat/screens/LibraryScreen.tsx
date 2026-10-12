import React, { useState } from 'react'
import { Text, TouchableOpacity } from 'react-native'
import { useGetSecLibraryQuery, useAddSecLibraryMutation, useReviseSecLibraryMutation } from '../../../state/features/apiSlice'
import type { SecLibraryItem } from '../../../types'
import { Banner, Btn, Empty, Field, Loading, SecPage, Sheet, useDebounced, useSecRole, useSecStyles } from '../components/ui'
import { errText, fmtDateTimeLong, shareText } from '../utils'

// The Library: the force's constitution, policies and standing orders. Everyone can read it. Only the
// Secretary and the Admin can add a document or save a new version (the old version stays in the history).

const EditSheet: React.FC<{ item?: SecLibraryItem; onClose: () => void; onDone: (t: string) => void }> = ({ item, onClose, onDone }) => {
  const { s } = useSecStyles()
  const [add, { isLoading: adding }] = useAddSecLibraryMutation()
  const [revise, { isLoading: revising }] = useReviseSecLibraryMutation()
  const [title, setTitle] = useState(item?.title ?? '')
  const [category, setCategory] = useState(item?.category ?? '')
  const [body, setBody] = useState(item?.body ?? '')
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    setError(null)
    if (!title.trim() || !body.trim()) { setError('A document needs a title and its words.'); return }
    try {
      if (item) { await revise({ id: item.id, title: title.trim(), category: category.trim(), body }).unwrap(); onDone('New version saved. The old one stays in the history.') }
      else { await add({ title: title.trim(), category: category.trim(), body }).unwrap(); onDone('Added to the Library.') }
    } catch (e) { setError(errText(e)) }
  }
  return (
    <Sheet title={item ? 'Save a new version' : 'Add to the Library'} onClose={onClose}>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Standing orders" />
      <Field label="Kind of document" value={category} onChangeText={setCategory} placeholder="e.g. Policy, Constitution, Standing order" />
      <Field label="The words" value={body} onChangeText={setBody} multiline style={{ minHeight: 240 }} />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Btn label={item ? 'Save the new version' : 'Add it'} tone="success" busy={adding || revising} onPress={go} />
    </Sheet>
  )
}

const LibraryScreen = () => {
  const { s } = useSecStyles()
  const { canWork } = useSecRole()
  const [search, setSearch] = useState('')
  const dsearch = useDebounced(search.trim(), 350)
  const { data = [], isLoading, isFetching, refetch } = useGetSecLibraryQuery(dsearch || undefined)
  const [open, setOpen] = useState<SecLibraryItem | null>(null)
  const [editing, setEditing] = useState<SecLibraryItem | 'new' | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const current = open ? data.find((d) => d.id === open.id) ?? open : null

  return (
    <SecPage title="Library" subtitle="Policies and standing orders" icon="library" refreshing={isFetching && !isLoading} onRefresh={refetch}>
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      {canWork && <Btn label="Add a document" tone="success" onPress={() => setEditing('new')} />}
      <Field value={search} onChangeText={setSearch} placeholder="Search the Library" autoCapitalize="none" />
      {isLoading ? <Loading /> : data.length === 0 ? <Empty text={dsearch ? 'Nothing matches that.' : 'The Library is empty for now.'} /> : data.map((d) => (
        <TouchableOpacity key={d.id} style={s.card} onPress={() => setOpen(d)} accessibilityRole="button" accessibilityLabel={`Read ${d.title}`}>
          <Text style={s.meta}>{(d.category || 'Document').toUpperCase()} · version {d.version}</Text>
          <Text style={s.title}>{d.title}</Text>
        </TouchableOpacity>
      ))}

      {current && !editing && (
        <Sheet title={current.title} onClose={() => setOpen(null)}>
          <Text style={s.meta}>{current.category || 'Document'} · version {current.version} · updated {fmtDateTimeLong(current.updated_at)}</Text>
          <Text style={s.body} selectable>{current.body}</Text>
          <Btn label="Share" tone="primary" onPress={() => shareText(current.title, `${current.title}\n\n${current.body}`)} />
          {canWork && <Btn label="Save a new version" tone="plain" onPress={() => setEditing(current)} />}
        </Sheet>
      )}
      {editing && <EditSheet item={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onDone={(t) => { setEditing(null); setOpen(null); setMsg({ text: t, bad: false }) }} />}
    </SecPage>
  )
}

export default LibraryScreen
