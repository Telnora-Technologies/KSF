import React, { useState } from 'react'
import { View, Text, TouchableOpacity, Platform } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useCreateSecMeetingMutation } from '../../../state/features/apiSlice'
import type { SecClashResult, SecPerson } from '../../../types'
import { Btn, Chips, Field, PersonPicker, Sheet, useSecStyles } from './ui'
import { TourModalScope, TourTarget } from '../../tutor/TourTarget'
import { errText, fmtWhen, isStartsAt, toStartsAt } from '../utils'

// "Plan a meeting". The time is typed as YYYY-MM-DD HH:mm (Nigerian time) or picked with the date and time
// buttons. If the server says some people clash with that time, it is explained in plain words and the
// Secretary chooses: use the suggested time, or go ahead anyway.

const tomorrowAtNine = (): string => {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(9, 0, 0, 0)
  return toStartsAt(d)
}

const textToDate = (t: string): Date => {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(t.trim())
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) : new Date()
}

export const PlanMeetingSheet: React.FC<{ onClose: () => void; onPlanned: (text: string) => void }> = ({ onClose, onPlanned }) => {
  const { s } = useSecStyles()
  const [create, { isLoading }] = useCreateSecMeetingMutation()
  const [title, setTitle] = useState('')
  const [venue, setVenue] = useState('')
  const [agenda, setAgenda] = useState('')
  const [startsAt, setStartsAt] = useState(tomorrowAtNine())
  const [duration, setDuration] = useState('60')
  const [people, setPeople] = useState<SecPerson[]>([])
  const [guests, setGuests] = useState('')
  const [recurrence, setRecurrence] = useState('')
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

  const send = async (force: boolean, when = startsAt) => {
    setError(null)
    if (!title.trim()) { setError('Give the meeting a title.'); return }
    if (!isStartsAt(when)) { setError('Write the time like 2026-10-20 14:30, or use the buttons.'); return }
    try {
      const r = await create({
        title: title.trim(), venue: venue.trim() || undefined, agenda: agenda.trim() || undefined, starts_at: when.trim(),
        duration_minutes: Number(duration), people_ids: people.map((p) => p.id),
        guests: guests.split(',').map((g) => g.trim()).filter(Boolean), recurrence: recurrence || undefined, force,
      }).unwrap()
      onPlanned(`Meeting planned for ${fmtWhen(r.meeting.starts_at)}. The people have been invited.`)
    } catch (e: any) {
      const c = e?.data?.data
      if (c && Array.isArray(c.clashes) && c.clashes.length > 0) setClash({ clashes: c.clashes, suggestion: c.suggestion })
      else setError(errText(e))
    }
  }

  return (
    <Sheet title="Plan a meeting" onClose={onClose}>
      <Field label="What is the meeting called?" value={title} onChangeText={setTitle} placeholder="e.g. Weekly briefing" />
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
      <Chips options={[['30', '30 min'], ['60', '1 hour'], ['90', '1½ hours'], ['120', '2 hours'], ['180', '3 hours']]} value={duration} onChange={setDuration} />

      <Text style={s.label}>Who is invited? (type a name)</Text>
      <PersonPicker selected={people} onChange={(p) => { setPeople(p); setClash(null) }} />
      <Field label="Guests without an account (names, separated by commas)" value={guests} onChangeText={setGuests} placeholder="e.g. Mr Bello, Mrs Okon" />

      <Text style={s.label}>Does it repeat?</Text>
      <Chips options={[['', 'Once'], ['weekly', 'Every week'], ['monthly', 'Every month']]} value={recurrence} onChange={setRecurrence} />

      {error ? <Text style={s.error}>{error}</Text> : null}

      {clash ? (
        <View style={[s.card, { borderColor: '#F59E0B', backgroundColor: '#FFFBEB' }]}>
          <Text style={[s.title, { color: '#92400E' }]}>Some people may not be free at that time</Text>
          {clash.clashes.map((c, i) => <Text key={i} style={{ color: '#1F2937', fontSize: 13 }}>• {c.person}: {c.why}</Text>)}
          {clash.suggestion ? (
            <Btn label={`Use the suggested time (${fmtWhen(clash.suggestion.replace(' ', 'T') + ':00+01:00')})`} tone="success" onPress={() => { const t = clash.suggestion!; setStartsAt(t); setClash(null); send(false, t) }} busy={isLoading} />
          ) : (
            <Text style={{ color: '#1F2937', fontSize: 13 }}>No free time was found in the next two weeks.</Text>
          )}
          <Btn label="Go ahead anyway" tone="danger" onPress={() => send(true)} busy={isLoading} />
          <TouchableOpacity onPress={() => setClash(null)} accessibilityRole="button" accessibilityLabel="Change something"><Text style={[s.meta, { textAlign: 'center', paddingTop: 4 }]}>Change something instead</Text></TouchableOpacity>
        </View>
      ) : (
        <TourModalScope><TourTarget id="sec.plan_meeting_confirm"><Btn label="Plan the meeting and invite" tone="success" onPress={() => send(false)} busy={isLoading} /></TourTarget></TourModalScope>
      )}
    </Sheet>
  )
}
