import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  useGetSecMattersQuery, useGetSecMatterQuery, useLazyGetSecMatterQuery, useOpenSecMatterMutation, useLinkSecMatterMutation,
  useCloseSecMatterMutation, useGetSecActionsQuery, useGetSecMeetingsQuery, useGetSecDocumentsQuery, useGetSecRegisterQuery,
} from '../../../state/features/apiSlice'
import type { SecTimelineItem } from '../../../types'
import { Banner, Btn, Chips, Empty, Field, Loading, ReasonSheet, SecPage, Sheet, useSecRole, useSecStyles } from '../components/ui'
import { errText, fmtDay, fmtWhen } from '../utils'
import { TourTarget } from '../../tutor/TourTarget'

// Wraps a child in a tutor marker only when an id is given (used for "the first one on the list").
const MaybeTour = ({ id, children }: { id?: string; children: React.ReactElement }) => (id ? <TourTarget id={id}>{children}</TourTarget> : children)

// Matters: everything about one subject in one place. The list shows every matter (open first); tapping one shows
// its timeline: meetings, decisions, actions, letters and register entries in time order. A record can be added
// to the matter by hand; the matter can be closed (it stays in the record, nothing is deleted).

const KIND_LABEL: Record<string, string> = {
  meeting: 'Meeting', decision: 'Decision', action: 'Action', letter: 'Letter', register: 'Letter in the book', notice: 'Notice',
}
const STATUS_WORD: Record<string, string> = {
  draft: 'Draft', awaiting: 'Ready to send', sealed: 'Sent and numbered', withdrawn: 'Withdrawn',
  received: 'Received', with: 'With someone', answered: 'Answered', closed: 'Closed',
}

type Counts = { meetings: number; actions: number; letters: number }
const countOf = (items: SecTimelineItem[] | null | undefined): Counts => {
  const list = items ?? []
  return {
    meetings: list.filter((i) => i.kind === 'meeting').length,
    actions: list.filter((i) => i.kind === 'action').length,
    letters: list.filter((i) => i.kind === 'letter' || i.kind === 'register').length,
  }
}

// ---------------------------------------------------------------- open a new matter
const OpenSheet: React.FC<{ onClose: () => void; onOpened: (id: number, addNow: boolean) => void }> = ({ onClose, onOpened }) => {
  const { s } = useSecStyles()
  const [open, { isLoading }] = useOpenSecMatterMutation()
  const [title, setTitle] = useState('')
  const [words, setWords] = useState('')
  const [error, setError] = useState<string | null>(null)
  const go = async (addNow: boolean) => {
    setError(null)
    if (!title.trim()) { setError('Give the matter a name of a few words, for example "Lekki gate arrangements".'); return }
    try {
      const m = await open({ title: title.trim(), keywords: words.trim() || undefined }).unwrap()
      onOpened(m.id, addNow)
    } catch (e) { setError(errText(e)) }
  }
  return (
    <Sheet title="Open a new matter" onClose={onClose}>
      <Field label="What is it about?" value={title} onChangeText={setTitle} placeholder="e.g. Lekki gate arrangements" />
      <Text style={s.hint}>Records with these words in them join the matter by themselves.</Text>
      <Field label="Other words that belong to it (optional)" value={words} onChangeText={setWords} placeholder="Separate them with commas" />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Btn label="Open the matter" tone="success" busy={isLoading} onPress={() => go(false)} />
      <Btn label="Open it and add a record" tone="plain" busy={isLoading} onPress={() => go(true)} />
    </Sheet>
  )
}

// ---------------------------------------------------------------- add a record to the matter
type Kind = 'action' | 'meeting' | 'document' | 'register'
type Choice = { kind: Kind; id: number; title: string; sub: string; matterId: number }

const AddSheet: React.FC<{ matterId: number; onClose: () => void; onDone: (t: string) => void }> = ({ matterId, onClose, onDone }) => {
  const { s } = useSecStyles()
  const actions = useGetSecActionsQuery({ status: 'open' })
  const meetings = useGetSecMeetingsQuery('all')
  const docs = useGetSecDocumentsQuery()
  const reg = useGetSecRegisterQuery()
  const [link, { isLoading: linking }] = useLinkSecMatterMutation()
  const [tab, setTab] = useState<Kind>('action')
  const [q, setQ] = useState('')
  const [error, setError] = useState<string | null>(null)
  const loading = actions.isLoading || meetings.isLoading || docs.isLoading || reg.isLoading

  const all = useMemo<Choice[]>(() => {
    const out: Choice[] = []
    ;(actions.data ?? []).forEach((x) => out.push({ kind: 'action', id: x.id, title: x.text, sub: `${x.owner_name || x.owner_text || 'nobody yet'}${x.due_date ? `, by ${fmtDay(x.due_date)}` : ''}`, matterId: x.matter_id ?? 0 }))
    ;(meetings.data ?? []).filter((x) => x.status !== 'cancelled').forEach((x) => out.push({ kind: 'meeting', id: x.id, title: x.title, sub: fmtWhen(x.starts_at), matterId: x.matter_id ?? 0 }))
    ;(docs.data ?? []).filter((x) => x.status !== 'withdrawn').forEach((x) => out.push({ kind: 'document', id: x.id, title: x.subject, sub: `${x.ref_code || 'Not numbered yet'}  ·  ${STATUS_WORD[x.status] ?? x.status}`, matterId: x.matter_id ?? 0 }))
    ;(reg.data ?? []).forEach((x) => out.push({ kind: 'register', id: x.id, title: x.subject, sub: `${x.direction === 'out' ? 'To' : 'From'} ${x.party}  ·  ${x.ref_code}`, matterId: x.matter_id ?? 0 }))
    return out
  }, [actions.data, meetings.data, docs.data, reg.data])

  const find = q.trim().toLowerCase()
  const shown = all.filter((c) => c.kind === tab && c.matterId !== matterId && (!find || `${c.title} ${c.sub}`.toLowerCase().includes(find)))

  const add = async (c: Choice) => {
    setError(null)
    try { await link({ id: matterId, kind: c.kind, record_id: c.id }).unwrap(); onDone('Added to this matter.') }
    catch (e) { setError(errText(e)) }
  }

  return (
    <Sheet title="Add to this matter" onClose={onClose}>
      <Chips options={[['action', 'Actions'], ['meeting', 'Meetings'], ['document', 'Letters'], ['register', 'Letter book']]} value={tab} onChange={(v) => setTab(v as Kind)} />
      <Field value={q} onChangeText={setQ} placeholder="Type a few words to find it" autoCapitalize="none" />
      {error ? <Text style={s.error}>{error}</Text> : null}
      {loading ? <Loading /> : shown.length === 0 ? <Empty text={find ? 'Nothing matches those words.' : 'Nothing here to add. Everything of this kind is already on this matter.'} /> : shown.slice(0, 40).map((c) => (
        <TouchableOpacity key={`${c.kind}-${c.id}`} style={[s.person, { minHeight: 56 }, linking && { opacity: 0.5 }]} disabled={linking} onPress={() => add(c)} accessibilityRole="button" accessibilityLabel={`Add ${c.title}`}>
          <Text style={s.personText}>{c.title}</Text>
          <Text style={s.meta}>{c.sub}</Text>
          {c.matterId !== 0 ? <Text style={[s.meta, { color: '#92400E', fontWeight: '700' }]}>It is on another matter now. Adding it here moves it.</Text> : null}
        </TouchableOpacity>
      ))}
    </Sheet>
  )
}

// ---------------------------------------------------------------- one matter
const Detail: React.FC<{ id: number; startAdding: boolean; onBack: () => void }> = ({ id, startAdding, onBack }) => {
  const { theme, s } = useSecStyles()
  const { canWork } = useSecRole()
  const { data: m, isLoading, isFetching, refetch, error } = useGetSecMatterQuery(id)
  const openActions = useGetSecActionsQuery({ status: 'open' })
  const [close, { isLoading: closing }] = useCloseSecMatterMutation()
  const [adding, setAdding] = useState(startAdding)
  const [asking, setAsking] = useState(false)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const say = (text: string, bad = false) => setMsg({ text, bad })

  const waiting = useMemo(() => {
    const map: Record<number, string> = {}
    ;(openActions.data ?? []).forEach((a) => { if (a.blocked) map[a.id] = a.blocker_text || 'another action' })
    return map
  }, [openActions.data])

  const items = m?.items ?? []
  const isOpen = m?.status === 'open'
  const c = countOf(items)

  return (
    <SecPage title={m?.title ?? 'Matter'} subtitle="Everything about this subject" icon="albums" refreshing={isFetching && !isLoading} onRefresh={refetch}>
      <Btn label="Back to all matters" tone="plain" small onPress={onBack} />
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      {isLoading ? <Loading /> : error || !m ? <Empty text="This matter could not be loaded. Pull down to try again." /> : (
        <>
          <View style={s.card}>
            <Text style={[s.title, { color: isOpen ? theme.colors.success : theme.colors.textSecondary }]}>{isOpen ? 'OPEN' : 'CLOSED'}</Text>
            <Text style={s.line}>{c.meetings} meeting(s)  ·  {c.actions} action(s), {m.open_actions} still open  ·  {c.letters} letter(s)</Text>
            {m.keywords ? <Text style={s.meta}>Other words: {m.keywords}</Text> : null}
            {!isOpen && m.closed_note ? <Text style={s.meta}>Closed with the note: {m.closed_note}</Text> : null}
            {!isOpen ? <Text style={s.meta}>A closed matter stays in the record. Nothing is deleted.</Text> : null}
          </View>
          {canWork && isOpen ? (
            <View style={s.row}>
              <Btn label="Add to this matter" tone="primary" flex onPress={() => setAdding(true)} />
              <TourTarget id="sec.matter_close" style={{ flex: 1 }}><Btn label="Close this matter" tone="plain" flex onPress={() => setAsking(true)} /></TourTarget>
            </View>
          ) : null}

          <Text style={s.group}>What happened, in order</Text>
          {items.length === 0 ? <Empty text="Nothing is on this matter yet. Use Add to this matter, or new records join it when their words match its name." /> : items.map((it, i) => (
            <View key={`${it.kind}-${it.id ?? i}-${i}`} style={s.card}>
              <Text style={s.meta}>{(KIND_LABEL[it.kind] ?? it.kind).toUpperCase()}  ·  {fmtWhen(it.when)}{it.ref ? `  ·  ${it.ref}` : ''}</Text>
              <Text style={s.title}>{it.title}</Text>
              {it.detail ? <Text style={s.line}>{STATUS_WORD[it.detail] ?? it.detail}</Text> : null}
              {it.kind === 'action' && it.id && waiting[it.id] ? (
                <TourTarget id="sec.matter_waiting"><View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1, borderRadius: 10, padding: 8 }}>
                  <Ionicons name="hourglass-outline" size={16} color="#92400E" style={{ marginTop: 1 }} />
                  <Text style={{ flex: 1, fontSize: 13, fontWeight: '800', color: '#92400E' }}>Waiting for: {waiting[it.id]}</Text>
                </View></TourTarget>
              ) : null}
            </View>
          ))}
        </>
      )}

      {adding && m ? <AddSheet matterId={m.id} onClose={() => setAdding(false)} onDone={(t) => { setAdding(false); say(t) }} /> : null}
      {asking && m ? (
        <ReasonSheet
          title="Close this matter" label="A note (optional). The matter stays in the record." confirmLabel="Close the matter" required={false} tone="primary" busy={closing}
          onClose={() => setAsking(false)}
          onConfirm={async (note) => {
            setAsking(false)
            try { await close({ id: m.id, note }).unwrap(); say('The matter is closed. It stays in the record.') } catch (e) { say(errText(e), true) }
          }}
        />
      ) : null}
    </SecPage>
  )
}

// ---------------------------------------------------------------- the list
const MattersScreen = () => {
  const { theme, s } = useSecStyles()
  const { canWork } = useSecRole()
  const { data = [], isLoading, isFetching, refetch, error } = useGetSecMattersQuery()
  const [loadOne] = useLazyGetSecMatterQuery()
  const [counts, setCounts] = useState<Record<number, Counts>>({})
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<{ id: number; add: boolean } | null>(null)
  const [creating, setCreating] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  // open ones first, then closed (the server already puts the most recent first)
  const ordered = useMemo(() => [...data.filter((x) => x.status === 'open'), ...data.filter((x) => x.status !== 'open')], [data])

  // The list carries no counts, so the first 30 matters are asked about one by one, in the background.
  useEffect(() => {
    let cancelled = false
    ordered.slice(0, 30).forEach((x) => {
      loadOne(x.id, true).unwrap().then((v) => { if (!cancelled) setCounts((c) => ({ ...c, [x.id]: countOf(v.items) })) }).catch(() => { /* no counts for this one */ })
    })
    return () => { cancelled = true }
  }, [ordered, loadOne])

  if (openId) return <Detail id={openId.id} startAdding={openId.add} onBack={() => setOpenId(null)} />

  const find = q.trim().toLowerCase()
  const shown = ordered.filter((x) => !find || `${x.title} ${x.keywords ?? ''}`.toLowerCase().includes(find))

  return (
    <SecPage title="Matters" subtitle="Everything about one subject" icon="albums" refreshing={isFetching && !isLoading} onRefresh={refetch}>
      <Banner text={msg} onClose={() => setMsg(null)} />
      {canWork ? <TourTarget id="sec.matter_open_button"><Btn label="Open a new matter" tone="success" onPress={() => setCreating(true)} /></TourTarget> : null}
      <Field value={q} onChangeText={setQ} placeholder="Search the matters" autoCapitalize="none" />
      {isLoading ? <Loading /> : error ? <Empty text="The matters could not be loaded. Pull down to try again." /> : data.length === 0 ? (
        <Empty text='No matters yet. Open one for a subject you want to follow, for example "Lekki gate arrangements".' />
      ) : shown.length === 0 ? <Empty text="No matter matches those words." /> : shown.map((x) => {
        const c = counts[x.id]
        return (
          <MaybeTour key={x.id} id={shown[0]?.id === x.id ? 'sec.matter_row' : undefined}>
          <TouchableOpacity style={[s.card, { minHeight: 64 }]} onPress={() => setOpenId({ id: x.id, add: false })} accessibilityRole="button" accessibilityLabel={`Open the matter ${x.title}`}>
            <Text style={[s.meta, { fontWeight: '800', color: x.status === 'open' ? theme.colors.success : theme.colors.textSecondary }]}>{x.status === 'open' ? 'OPEN' : 'CLOSED'}</Text>
            <Text style={s.title}>{x.title}</Text>
            <Text style={s.line}>{c ? `${c.meetings} meeting(s)  ·  ${c.actions} action(s)  ·  ${c.letters} letter(s)` : 'Counting what is on it...'}</Text>
            <Text style={s.meta}>Last activity {fmtWhen(x.updated_at)}</Text>
          </TouchableOpacity>
          </MaybeTour>
        )
      })}
      {creating ? <OpenSheet onClose={() => setCreating(false)} onOpened={(id, addNow) => { setCreating(false); setMsg('The matter is open. Records with the same words join it by themselves.'); setOpenId({ id, add: addNow }) }} /> : null}
    </SecPage>
  )
}

export default MattersScreen
