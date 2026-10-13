import React, { useState } from 'react'
import { Image, Text, TouchableOpacity, View } from 'react-native'
import {
  useGetSecRegisterQuery, useLogSecIncomingMutation, useUpdateSecRegisterMutation, useRemindSecRegisterMutation, useWithdrawSecRegisterMutation, useSetSecRegisterPhotoMutation,
} from '../../../state/features/apiSlice'
import type { SecPerson, SecRegisterEntry } from '../../../types'
import { Banner, Btn, Chips, Empty, Field, Loading, PersonPicker, ReasonSheet, SecPage, Sheet, useDebounced, useSecRole, useSecStyles } from '../components/ui'
import { errText, fmtDay } from '../utils'
import DateField from '../../../components/DateField'
import { todayWAT } from '../../../utils/calendarGrid'
import { AddPhotoPanel, LetterPhotoPicker, PhotoThumb, PhotoViewer, type PickedPhoto } from '../components/PhotoParts'
import { TourModalScope, TourTarget } from '../../tutor/TourTarget'

// The letter book: every letter in and out in one numbered register. Log an incoming letter in one line,
// see which are still waiting for a reply, pass a letter to someone, remind them, change its status.

const STATUS: [string, string][] = [['received', 'Received'], ['with', 'With someone'], ['answered', 'Answered'], ['closed', 'Closed']]
const statusWord = (s: string) => STATUS.find(([k]) => k === s)?.[1] ?? s

const LogSheet: React.FC<{ onClose: () => void; onDone: (t: string) => void }> = ({ onClose, onDone }) => {
  const { s } = useSecStyles()
  const [log, { isLoading }] = useLogSecIncomingMutation()
  const [party, setParty] = useState('')
  const [subject, setSubject] = useState('')
  const [dateOn, setDateOn] = useState('')
  const [who, setWho] = useState<SecPerson[]>([])
  const [replyDue, setReplyDue] = useState('')
  const [notes, setNotes] = useState('')
  const [photo, setPhoto] = useState<PickedPhoto | null>(null)
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    setError(null)
    if (!party.trim() || !subject.trim()) { setError('Say who the letter is from and what it is about.'); return }
    try {
      const e = await log({ party: party.trim(), subject: subject.trim(), date_on: dateOn.trim() || undefined, with_user_id: who[0]?.id, reply_due: replyDue.trim() || undefined, notes: notes.trim() || undefined, photo: photo?.dataUrl }).unwrap()
      onDone(`Entered in the letter book as ${e.ref_code}.`)
    } catch (e) { setError(errText(e)) }
  }
  return (
    <Sheet title="Log a letter that came in" onClose={onClose}>
      <Field label="Who is it from?" value={party} onChangeText={setParty} placeholder="e.g. Lagos State Police Command" />
      <Field label="What is it about?" value={subject} onChangeText={setSubject} placeholder="e.g. Request for crowd support" />
      <Text style={s.label}>Date on the letter (empty means today)</Text>
      <DateField value={dateOn} onChange={setDateOn} optional maxDate={todayWAT()} placeholder="Today" label="Date on the letter" />
      <Text style={s.label}>Pass it to someone? (type a name)</Text>
      <PersonPicker selected={who} onChange={setWho} multi={false} />
      <Text style={s.label}>Reply needed by</Text>
      <DateField value={replyDue} onChange={setReplyDue} optional minDate={todayWAT()} label="Reply needed by" />
      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional" multiline />
      <LetterPhotoPicker value={photo} onChange={setPhoto} />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <TourModalScope><TourTarget id="sec.register_log"><Btn label="Enter it in the book" tone="success" busy={isLoading} onPress={go} /></TourTarget></TourModalScope>
    </Sheet>
  )
}

const EntrySheet: React.FC<{ e: SecRegisterEntry; canAct: boolean; onClose: () => void; onMessage: (t: string, bad?: boolean) => void }> = ({ e, canAct, onClose, onMessage }) => {
  const { theme, s } = useSecStyles()
  const [update, { isLoading: updating }] = useUpdateSecRegisterMutation()
  const [remind, { isLoading: reminding }] = useRemindSecRegisterMutation()
  const [withdraw, { isLoading: withdrawing }] = useWithdrawSecRegisterMutation()
  const [setPhotoFor, { isLoading: savingPhoto }] = useSetSecRegisterPhotoMutation()
  const [viewing, setViewing] = useState(false)
  const [passTo, setPassTo] = useState<SecPerson[]>([])
  const [replyDue, setReplyDue] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (asking) {
    return (
      <ReasonSheet title="Withdraw this entry" label="Why is it withdrawn? It stays in the record." confirmLabel="Withdraw (with this reason)" busy={withdrawing}
        onClose={() => setAsking(false)}
        onConfirm={async (reason) => { try { const r = await withdraw({ id: e.id, reason }).unwrap(); onMessage(r.message); onClose() } catch (x) { onMessage(errText(x), true); onClose() } }} />
    )
  }
  const save = async (patch: { status?: string; with_user_id?: number; reply_due?: string }, done: string) => {
    setError(null)
    try { await update({ id: e.id, ...patch }).unwrap(); onMessage(done); onClose() } catch (x) { setError(errText(x)) }
  }
  return (
    <Sheet title={`${e.ref_code}  ${e.direction === 'in' ? 'came in' : 'went out'}`} onClose={onClose}>
      <Text style={s.title}>{e.subject}</Text>
      <Text style={s.line}>{e.direction === 'in' ? 'From' : 'To'}: {e.party}</Text>
      <Text style={s.meta}>Letter dated {fmtDay(e.date_on)} · {statusWord(e.status)}{e.with_name ? ` · with ${e.with_name}` : ''}</Text>
      {e.reply_due ? <Text style={[s.meta, e.reply_late && { color: theme.colors.error, fontWeight: '800' }]}>Reply needed by {fmtDay(e.reply_due)}{e.reply_late ? ' (late)' : ''}</Text> : null}
      {e.notes ? <Text style={s.body}>{e.notes}</Text> : null}
      {e.photo_url ? (
        <View style={{ gap: 6 }}>
          <Text style={s.label}>Photo of the letter</Text>
          <TouchableOpacity onPress={() => setViewing(true)} accessibilityRole="button" accessibilityLabel="Open the photo of the letter">
            <Image source={{ uri: e.photo_url }} style={{ width: '100%', height: 160, borderRadius: 10, backgroundColor: '#E5E7EB' }} resizeMode="cover" />
          </TouchableOpacity>
          <Text style={s.hint}>Tap the photo to see it full screen.</Text>
        </View>
      ) : null}
      {viewing && e.photo_url ? <PhotoViewer url={e.photo_url} onClose={() => setViewing(false)} /> : null}
      {canAct && (
        <>
          <AddPhotoPanel has={!!e.photo_url} busy={savingPhoto} onSend={async (photo) => { await setPhotoFor({ id: e.id, photo }).unwrap(); onMessage(`The photo is saved with ${e.ref_code}.`) }} />
          <Text style={s.label}>Change its status</Text>
          <Chips options={STATUS} value={e.status} onChange={(st) => save({ status: st }, `Marked as ${statusWord(st).toLowerCase()}.`)} />
          <Text style={s.label}>Pass it to someone</Text>
          <PersonPicker selected={passTo} onChange={setPassTo} multi={false} />
          {passTo[0] ? <Btn label={`Pass it to ${passTo[0].name}`} tone="success" busy={updating} onPress={() => save({ with_user_id: passTo[0].id }, `Passed to ${passTo[0].name}. They were told.`)} /> : null}
          <Text style={s.label}>Change the reply date</Text>
          <DateField value={replyDue} onChange={setReplyDue} optional minDate={todayWAT()} label="New reply date" />
          {replyDue.trim() ? <Btn label="Save the new reply date" tone="plain" busy={updating} onPress={() => save({ reply_due: replyDue.trim() }, 'Reply date saved.')} /> : null}
          {error ? <Text style={s.error}>{error}</Text> : null}
          {e.with_user_id ? (
            <Btn label={`Remind ${e.with_name || 'them'}`} tone="primary" busy={reminding}
              onPress={async () => { try { const r = await remind(e.id).unwrap(); onMessage(r.message); onClose() } catch (x) { setError(errText(x)) } }} />
          ) : null}
          <Btn label="Withdraw (with a reason)" tone="danger" onPress={() => setAsking(true)} />
        </>
      )}
    </Sheet>
  )
}

const RegisterScreen = () => {
  const { theme, s } = useSecStyles()
  const { canWork } = useSecRole()
  const [direction, setDirection] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [search, setSearch] = useState('')
  const dsearch = useDebounced(search.trim(), 350)
  const { data = [], isLoading, isFetching, refetch } = useGetSecRegisterQuery({ direction: direction || undefined, waiting, search: dsearch || undefined })
  const [logging, setLogging] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const opened = data.find((x) => x.id === open) || null

  return (
    <SecPage title="Letter book" subtitle="Letters in and out" icon="journal" refreshing={isFetching && !isLoading} onRefresh={refetch}>
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      {canWork && <Btn label="Log a letter that came in" tone="success" onPress={() => setLogging(true)} />}
      <TourTarget id="sec.register_search"><Field value={search} onChangeText={setSearch} placeholder="Search the book" autoCapitalize="none" /></TourTarget>
      <Chips options={[['', 'All'], ['in', 'Came in'], ['out', 'Went out']]} value={direction} onChange={setDirection} />
      <Btn label={waiting ? 'Only those waiting for a reply: ON' : 'Only those waiting for a reply'} tone={waiting ? 'danger' : 'plain'} small onPress={() => setWaiting(!waiting)} />

      {isLoading ? <Loading /> : data.length === 0 ? <Empty text="Nothing in the book matches." /> : data.map((x) => (
        <TouchableOpacity key={x.id} style={[s.card, x.reply_late && { borderColor: theme.colors.error }]} onPress={() => setOpen(x.id)} accessibilityRole="button" accessibilityLabel={`Open ${x.ref_code}`}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            {x.photo_url ? <PhotoThumb url={x.photo_url} /> : null}
            <View style={{ flex: 1, gap: 6 }}>
          <Text style={s.meta}>
            {x.ref_code} · {x.direction === 'in' ? 'came in' : 'went out'} · {statusWord(x.status)}{x.with_name ? ` · with ${x.with_name}` : ''}
          </Text>
          <Text style={s.title} >{x.subject}</Text>
          <Text style={s.line}>{x.direction === 'in' ? 'From' : 'To'} {x.party} · dated {fmtDay(x.date_on)}</Text>
          {x.reply_due ? <Text style={[s.meta, x.reply_late && { color: theme.colors.error, fontWeight: '800' }]}>Reply by {fmtDay(x.reply_due)}{x.reply_late ? ' (late)' : ''}{x.waiting_days ? ` · waiting ${x.waiting_days} days` : ''}</Text> : null}
            </View>
          </View>
        </TouchableOpacity>
      ))}

      {logging && <LogSheet onClose={() => setLogging(false)} onDone={(t) => { setLogging(false); setMsg({ text: t, bad: false }) }} />}
      {opened && <EntrySheet e={opened} canAct={canWork} onClose={() => setOpen(null)} onMessage={(t, bad) => setMsg({ text: t, bad: !!bad })} />}
    </SecPage>
  )
}

export default RegisterScreen
