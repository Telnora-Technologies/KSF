import React, { useState } from 'react'
import { View, Text, TouchableOpacity, Platform } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useEditSecMeetingMutation } from '../../../state/features/apiSlice'
import type { SecClashResult, SecMeeting, SecMeetingEdit, SecPerson } from '../../../types'
import { Btn, Chips, Field, PersonPicker, Sheet, useSecStyles } from './ui'
import { errText, fmtWhen, isStartsAt, toStartsAt } from '../utils'
import { TourTarget } from '../../tutor/TourTarget'

// "Change this meeting" for a PLANNED meeting. The boxes start with what the meeting says now; only what the
// Secretary really changes is sent. If the time moved, the server tells everyone invited and they must answer again.
// If people are busy at the new time the list is shown, with three choices: the suggested time, keep my time, cancel.

const pad = (n: number) => String(n).padStart(2, '0')

// The meeting's start as "YYYY-MM-DD HH:mm" in Nigerian time (UTC+1, no daylight saving).
const watText = (iso: string): string => {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const d = new Date(t + 3600000)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}

const textToDate = (t: string): Date => {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(t.trim())
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) : new Date()
}

const BASE_DURATIONS: [string, string][] = [['30', '30 min'], ['60', '1 hour'], ['90', '1½ hours'], ['120', '2 hours'], ['180', '3 hours']]

export const EditMeetingSheet: React.FC<{ m: SecMeeting; onClose: () => void; onSaved: (text: string) => void }> = ({ m, onClose, onSaved }) => {
  const { theme, s } = useSecStyles()
  const [edit, { isLoading }] = useEditSecMeetingMutation()
  const origStart = watText(m.starts_at)
  const origMinutes = m.ends_at ? Math.max(0, Math.round((new Date(m.ends_at).getTime() - new Date(m.starts_at).getTime()) / 60000)) : 60
  const durations = BASE_DURATIONS.some(([k]) => Number(k) === origMinutes) || !origMinutes
    ? BASE_DURATIONS
    : [...BASE_DURATIONS, [String(origMinutes), `${origMinutes} min`] as [string, string]].sort((a, b) => Number(a[0]) - Number(b[0]))
  const invited = m.people ?? []

  const [title, setTitle] = useState(m.title)
  const [venue, setVenue] = useState(m.venue ?? '')
  const [agenda, setAgenda] = useState(m.agenda ?? '')
  const [startsAt, setStartsAt] = useState(origStart)
  const [duration, setDuration] = useState(String(origMinutes || 60))
  const [recurrence, setRecurrence] = useState(m.recurrence ?? '')
  const [removed, setRemoved] = useState<number[]>([])
  const [added, setAdded] = useState<SecPerson[]>([])
  const [guests, setGuests] = useState('')
  const [picker, setPicker] = useState<'date' | 'time' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [clash, setClash] = useState<SecClashResult | null>(null)

  const onPick = (_e: any, d?: Date) => {
    const mode = picker
    setPicker(null)
    if (!d || !mode) return
    const cur = textToDate(startsAt)
    if (mode === 'date') cur.setFullYear(d.getFullYear(), d.getMonth(), d.getDate())
    else cur.setHours(d.getHours(), d.getMinutes(), 0, 0)
    setStartsAt(toStartsAt(cur))
    setClash(null)
  }

  // Only what changed.
  const build = (when: string, force: boolean): SecMeetingEdit => {
    const b: SecMeetingEdit = {}
    if (title.trim() !== m.title) b.title = title.trim()
    if (venue.trim() !== (m.venue ?? '')) b.venue = venue.trim()
    if (agenda.trim() !== (m.agenda ?? '').trim()) b.agenda = agenda.trim()
    if (when.trim() !== origStart) b.starts_at = when.trim()
    if (Number(duration) !== origMinutes) b.duration_minutes = Number(duration)
    if (recurrence !== (m.recurrence ?? '')) b.recurrence = recurrence
    const addG = guests.split(/[,;\n]/).map((g) => g.trim()).filter(Boolean)
    const gone = invited.filter((p) => removed.includes(p.id))
    if (added.length) b.add_people_ids = added.map((p) => p.id)
    if (addG.length) b.add_guests = addG
    const rp = gone.filter((p) => p.user_id).map((p) => p.user_id)
    const rg = gone.filter((p) => !p.user_id).map((p) => p.guest_name || p.name)
    if (rp.length) b.remove_people_ids = rp
    if (rg.length) b.remove_guests = rg
    if (force) b.force = true
    return b
  }

  const send = async (force: boolean, when = startsAt) => {
    if (isLoading) return
    setError(null)
    if (!title.trim()) { setError('Give the meeting a title.'); return }
    if (!isStartsAt(when)) { setError('Write the time like 2026-10-20 14:30, or use the buttons.'); return }
    const body = build(when, force)
    if (Object.keys(body).filter((k) => k !== 'force').length === 0) { setError('You have not changed anything yet.'); return }
    try {
      const r = await edit({ id: m.id, ...body }).unwrap()
      const lines: string[] = ['Saved.']
      ;(r.changes ?? []).forEach((c) => lines.push(`- ${c}`))
      if (r.moved) lines.push(r.notified > 0 ? `${r.notified} ${r.notified === 1 ? 'person has' : 'people have'} been told the meeting moved and must answer again.` : 'The meeting moved. Nobody with an account is invited, so nobody needed telling.')
      const busyList = r.clash?.clashes ?? []
      if (busyList.length > 0) lines.push(`Kept at your time although ${busyList.map((c) => c.person).join(', ')} ${busyList.length === 1 ? 'is' : 'are'} busy then.`)
      onSaved(lines.join('\n'))
    } catch (e: any) {
      const c = e?.data?.data
      if (c && Array.isArray(c.clashes) && c.clashes.length > 0) setClash({ clashes: c.clashes, suggestion: c.suggestion })
      else setError(errText(e))
    }
  }

  return (
    <Sheet title="Change this meeting" onClose={onClose}>
      <Field label="What is the meeting called?" value={title} onChangeText={setTitle} />
      <Field label="Where?" value={venue} onChangeText={setVenue} placeholder="Venue (optional)" />
      <Field label="Agenda" value={agenda} onChangeText={setAgenda} placeholder="What will be talked about (optional)" multiline />

      <Field label="Date and time (Nigerian time)" value={startsAt} onChangeText={(t) => { setStartsAt(t); setClash(null) }} placeholder="2026-10-20 14:30" autoCapitalize="none" />
      <View style={s.row}>
        <Btn label="Pick the date" tone="plain" small flex onPress={() => setPicker('date')} />
        <Btn label="Pick the time" tone="plain" small flex onPress={() => setPicker('time')} />
      </View>
      {picker && (
        <DateTimePicker value={textToDate(startsAt)} mode={picker} display={Platform.OS === 'ios' ? 'spinner' : 'default'} is24Hour onChange={onPick} />
      )}

      <Text style={s.label}>How long?</Text>
      <Chips options={durations} value={duration} onChange={(d) => { setDuration(d); setClash(null) }} />

      <Text style={s.label}>Does it repeat?</Text>
      <Chips options={[['', 'Once'], ['weekly', 'Every week'], ['monthly', 'Every month']]} value={recurrence} onChange={setRecurrence} />

      <TourTarget id="sec.meeting_edit_people"><View style={{ gap: 10 }}>
      <Text style={s.label}>People invited</Text>
      {invited.length === 0 ? <Text style={s.hint}>Nobody was invited.</Text> : invited.map((p) => {
        const off = removed.includes(p.id)
        return (
          <View key={p.id} style={[s.person, s.row, { justifyContent: 'space-between', minHeight: 48 }]}>
            <Text style={[s.personText, { flex: 1 }, off && { textDecorationLine: 'line-through', opacity: 0.6 }]}>{p.name}{!p.user_id ? ' (guest)' : ''}</Text>
            <TouchableOpacity onPress={() => { setRemoved(off ? removed.filter((x) => x !== p.id) : [...removed, p.id]); setClash(null) }} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
              accessibilityRole="button" accessibilityLabel={off ? `Keep ${p.name} invited` : `Take ${p.name} off the invitation`}>
              <Text style={{ color: theme.colors.primary, fontWeight: '800', fontSize: 13 }}>{off ? 'Keep them' : 'Take off'}</Text>
            </TouchableOpacity>
          </View>
        )
      })}
      {removed.length > 0 ? <Text style={s.hint}>The people you take off are told they are no longer invited. Only their invitation is removed.</Text> : null}
      </View></TourTarget>

      <Text style={s.label}>Invite more people (type a name)</Text>
      <PersonPicker selected={added} onChange={(p) => { setAdded(p); setClash(null) }} />
      <Field label="More guests without an account (names, separated by commas)" value={guests} onChangeText={setGuests} placeholder="e.g. Mr Bello, Mrs Okon" />

      {error ? <Text style={s.error}>{error}</Text> : null}

      {clash ? (
        <View style={[s.card, { borderColor: '#F59E0B', backgroundColor: '#FFFBEB' }]}>
          <Text style={[s.title, { color: '#92400E' }]}>Some people are busy at that time</Text>
          {clash.clashes.map((c, i) => <Text key={i} style={{ color: '#1F2937', fontSize: 13 }}>• {c.person}: {c.why}</Text>)}
          {clash.suggestion ? (
            <Btn label={`Use the suggested time (${fmtWhen(clash.suggestion.replace(' ', 'T') + ':00+01:00')})`} tone="success" busy={isLoading}
              onPress={() => { const t = clash.suggestion!; setStartsAt(t); setClash(null); send(false, t) }} />
          ) : (
            <Text style={{ color: '#1F2937', fontSize: 13 }}>No free time was found in the next two weeks.</Text>
          )}
          <Btn label="Keep my time anyway" tone="danger" busy={isLoading} onPress={() => send(true)} />
          <Btn label="Cancel" tone="plain" disabled={isLoading} onPress={onClose} />
        </View>
      ) : (
        <>
          <TourTarget id="sec.meeting_edit_save"><Btn label="Save the changes" tone="success" busy={isLoading} onPress={() => send(false)} /></TourTarget>
          <Btn label="Not now" tone="plain" disabled={isLoading} onPress={onClose} />
        </>
      )}
    </Sheet>
  )
}
