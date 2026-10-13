import React, { useEffect, useRef, useState } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useLocalSearchParams } from 'expo-router'
import {
  useBuildSecMinutesMutation, useGetSecMinutesQuery, useGetSecMinuteQuery, useGetSecMeetingsQuery, useWithdrawSecMinuteMutation,
} from '../../../state/features/apiSlice'
import type { SecMinutesResult } from '../../../types'
import { Banner, Btn, Chips, Empty, Field, Loading, ReasonSheet, SecPage, Sheet, useDebounced, useSecRole, useSecStyles } from '../components/ui'
import { dueText, errText, fmtDateTimeLong, fmtDay, fmtWhen, shareText } from '../utils'
import { TourTarget } from '../../tutor/TourTarget'
import { useVoiceInput } from '../../../utils/voiceInput'

// Minutes. Write plain lines, look at the preview, then file them. The system numbers them, lists the
// decisions, and creates every action with its owner and date (the owners are told at once).

const CHEAT = [
  'present: Gideon Obi, Mia Obi',
  'apologies: Tom',
  'discussed: the venue change for Rising Sun',
  'decided: use the Lekki gate',
  'action: Mia - confirm radios - Friday',
].join('\n')

const MinuteViewer: React.FC<{ id: number; canWork: boolean; onClose: () => void; onMessage: (t: string, bad?: boolean) => void }> = ({ id, canWork, onClose, onMessage }) => {
  const { s } = useSecStyles()
  const { data: m, isLoading } = useGetSecMinuteQuery(id)
  const [withdraw, { isLoading: withdrawing }] = useWithdrawSecMinuteMutation()
  const [asking, setAsking] = useState(false)

  if (asking) {
    return (
      <ReasonSheet
        title="Withdraw these minutes" label="Why are they withdrawn? They stay in the record." confirmLabel="Withdraw (with this reason)" busy={withdrawing}
        onClose={() => setAsking(false)}
        onConfirm={async (reason) => {
          try { await withdraw({ id, reason }).unwrap(); onMessage('Minutes withdrawn. They stay in the record.'); onClose() }
          catch (e) { onMessage(errText(e), true); onClose() }
        }}
      />
    )
  }
  return (
    <Sheet title={m ? `${m.ref_code} ${m.title}` : 'Minutes'} onClose={onClose}>
      {isLoading || !m ? <Loading /> : (
        <>
          <Text style={s.meta}>Filed {fmtDateTimeLong(m.created_at)}{m.meeting_title ? ` · meeting: ${m.meeting_title}` : ''}</Text>
          {m.status === 'withdrawn' ? <Text style={s.error}>Withdrawn: {m.withdrawn_reason}</Text> : null}
          <Text style={s.body} selectable>{m.body}</Text>
          {(m.decisions ?? []).length > 0 && (
            <View style={s.card}>
              <Text style={s.title}>Decisions</Text>
              {(m.decisions ?? []).map((d) => <Text key={d.id} style={s.line}>• {d.text}</Text>)}
            </View>
          )}
          {(m.actions ?? []).length > 0 && (
            <View style={s.card}>
              <Text style={s.title}>Actions</Text>
              {(m.actions ?? []).map((a) => <Text key={a.id} style={s.line}>• {a.text} - {a.owner_name || a.owner_text || 'nobody yet'} ({a.status === 'done' ? 'done' : dueText(a)})</Text>)}
            </View>
          )}
          <Btn label="Share these minutes" tone="primary" onPress={() => shareText(m.title, m.body)} />
          {canWork && m.status !== 'withdrawn' && <Btn label="Withdraw (with a reason)" tone="danger" onPress={() => setAsking(true)} />}
        </>
      )}
    </Sheet>
  )
}

const Preview: React.FC<{ r: SecMinutesResult }> = ({ r }) => {
  const { theme, s } = useSecStyles()
  const p = r.parsed
  return (
    <View style={{ gap: 10 }}>
      {(p.warnings ?? []).length > 0 && (
        <View style={[s.card, { borderColor: '#F59E0B', backgroundColor: '#FFFBEB' }]}>
          <Text style={[s.title, { color: '#92400E' }]}>Please look at these</Text>
          {p.warnings.map((w, i) => <Text key={i} style={{ color: '#1F2937', fontSize: 13 }}>• {w}</Text>)}
        </View>
      )}
      <View style={s.card}>
        <Text style={s.title}>The minutes will look like this</Text>
        <Text style={s.body} selectable>{r.body}</Text>
      </View>
      {(p.decisions ?? []).length > 0 && (
        <View style={s.card}>
          <Text style={s.title}>Decisions · {p.decisions.length}</Text>
          {p.decisions.map((d, i) => <Text key={i} style={s.line}>• {d}</Text>)}
        </View>
      )}
      {(p.actions ?? []).length > 0 && (
        <View style={s.card}>
          <Text style={s.title}>Actions that will be created · {p.actions.length}</Text>
          {p.actions.map((a, i) => (
            <Text key={i} style={s.line}>
              • {a.text} - <Text style={{ color: a.matched ? theme.colors.success : theme.colors.warning, fontWeight: '800' }}>{a.owner_name || 'nobody yet'}{a.matched ? '' : ' (no account found)'}</Text>
              {a.due ? `, by ${fmtDay(a.due)}` : ', no date'}
            </Text>
          ))}
        </View>
      )}
    </View>
  )
}

const MinutesScreen = () => {
  const { s } = useSecStyles()
  const { canWork } = useSecRole()
  const params = useLocalSearchParams<{ meetingId?: string; title?: string }>()
  const [tab, setTab] = useState(canWork ? 'write' : 'filed')
  const [meetingId, setMeetingId] = useState<number>(params.meetingId ? Number(params.meetingId) : 0)
  const [title, setTitle] = useState(params.title ? String(params.title) : '')
  const [lines, setLines] = useState('')
  // Dictation: the spoken words are added after what is already typed, on a new line. Nothing is previewed or filed by itself.
  const typedBefore = useRef('')
  const mine = useRef(false) // other screens (the Assistant) listen to the same speech events; only take words after our own tap
  const sawListening = useRef(false)
  const [micTried, setMicTried] = useState(false)
  const voice = useVoiceInput((t) => {
    if (!mine.current) return
    const base = typedBefore.current.replace(/\s+$/, '')
    setLines(base ? base + String.fromCharCode(10) + t : t)
    setPreview(null)
  })
  useEffect(() => {
    if (voice.listening) sawListening.current = true
    else if (sawListening.current) { sawListening.current = false; mine.current = false }
  }, [voice.listening])
  const toggleMic = () => {
    if (!voice.listening) { typedBefore.current = lines; mine.current = true; setMicTried(true) }
    voice.toggle()
  }
  const [preview, setPreview] = useState<SecMinutesResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const [search, setSearch] = useState('')
  const dsearch = useDebounced(search.trim(), 350)
  const [viewing, setViewing] = useState<number | null>(null)
  const [build, { isLoading: building }] = useBuildSecMinutesMutation()
  const list = useGetSecMinutesQuery(dsearch || undefined)
  const meetings = useGetSecMeetingsQuery('all', { skip: !canWork })

  useEffect(() => { if (params.meetingId) { setMeetingId(Number(params.meetingId)); setTab('write') } }, [params.meetingId])

  const pickable = (meetings.data ?? []).filter((m) => m.status !== 'cancelled').slice(0, 8)

  const run = async (previewOnly: boolean) => {
    setError(null)
    if (!lines.trim()) { setError('Type what happened first. The cheat sheet shows how.'); return }
    if (!meetingId && !title.trim()) { setError('Pick the meeting, or type a title for these minutes.'); return }
    try {
      const r = await build({ meeting_id: meetingId || undefined, title: title.trim() || undefined, lines, preview: previewOnly }).unwrap()
      if (previewOnly) { setPreview(r) } else {
        setPreview(null); setLines(''); setMeetingId(0); setTitle('')
        setMsg({ text: r.message || `Minutes filed as ${r.minute?.ref_code ?? ''}.`, bad: false })
        setTab('filed')
      }
    } catch (e) { setError(errText(e)) }
  }

  return (
    <SecPage title="Minutes" subtitle="Write once, it runs itself" icon="create" refreshing={list.isFetching && !list.isLoading} onRefresh={list.refetch}>
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      {canWork && <TourTarget id="sec.minutes_write_button"><Chips options={[['write', 'Write minutes'], ['filed', 'Filed minutes']]} value={tab} onChange={setTab} /></TourTarget>}

      {tab === 'write' && canWork ? (
        <>
          <Text style={s.label}>Which meeting? (or type a title below)</Text>
          <View style={{ gap: 6 }}>
            {pickable.map((m) => (
              <TouchableOpacity key={m.id} style={[s.person, meetingId === m.id && { borderColor: '#4A5CFF', borderWidth: 2 }]} onPress={() => { setMeetingId(meetingId === m.id ? 0 : m.id); setTitle(meetingId === m.id ? '' : m.title); setPreview(null) }} accessibilityRole="button" accessibilityLabel={`Choose meeting ${m.title}`}>
                <Text style={s.personText}>{m.title}</Text>
                <Text style={s.meta}>{fmtWhen(m.starts_at)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Weekly briefing" />
          <TourTarget id="sec.minutes_lines"><Field label="What happened? One line each." value={lines} onChangeText={(t) => { setLines(t); setPreview(null) }} placeholder={CHEAT} multiline style={{ minHeight: 220 }} autoCapitalize="sentences" /></TourTarget>
          {voice.supported ? (
            <View style={{ gap: 6 }}>
              <TourTarget id="sec.minutes_mic">
                <TouchableOpacity
                  style={[s.btn, s.btnPlain, { flexDirection: 'row', gap: 8, minHeight: 46 }, voice.listening && { backgroundColor: '#DC2626', borderColor: '#DC2626' }]}
                  onPress={toggleMic}
                  accessibilityRole="button"
                  accessibilityLabel={voice.listening ? 'Stop the microphone' : 'Speak the minutes'}
                >
                  <Ionicons name={voice.listening ? 'stop-circle' : 'mic-outline'} size={20} color={voice.listening ? '#FFFFFF' : '#4A5CFF'} />
                  <Text style={[s.btnText, { color: voice.listening ? '#FFFFFF' : '#4A5CFF' }]}>{voice.listening ? 'Listening... tap to stop' : 'Speak instead of typing'}</Text>
                </TouchableOpacity>
              </TourTarget>
              <Text style={s.hint}>Your words are added to the box. Read them and fix anything, then press Preview. Nothing is filed by itself.</Text>
              {micTried && voice.error ? <Text style={s.error}>{voice.error}</Text> : null}
            </View>
          ) : null}
          <View style={s.card}>
            <Text style={s.title}>Cheat sheet</Text>
            <Text style={s.line}>Start each line with one of these words and a colon:</Text>
            <Text style={s.line}>present:  who was there</Text>
            <Text style={s.line}>apologies:  who sent apologies</Text>
            <Text style={s.line}>discussed:  what was talked about</Text>
            <Text style={s.line}>decided:  what was decided</Text>
            <Text style={s.line}>action:  Mia - confirm radios - Friday</Text>
            <Text style={s.meta}>An action is: who - what to do - by when. Names are matched to real accounts, even with spelling mistakes.</Text>
            <TouchableOpacity onPress={() => setLines(lines ? `${lines}\n${CHEAT}` : CHEAT)} accessibilityRole="button" accessibilityLabel="Put the example in the box">
              <Text style={[s.meta, { color: '#4A5CFF', fontWeight: '800' }]}>Put this example in the box</Text>
            </TouchableOpacity>
          </View>
          {error ? <Text style={s.error}>{error}</Text> : null}
          <TourTarget id="sec.minutes_preview"><Btn label="Preview" tone="primary" busy={building} onPress={() => run(true)} /></TourTarget>
          {preview && (
            <>
              <Preview r={preview} />
              <TourTarget id="sec.minutes_file"><Btn label="File the minutes" tone="success" busy={building} onPress={() => run(false)} /></TourTarget>
            </>
          )}
        </>
      ) : (
        <>
          <Field value={search} onChangeText={setSearch} placeholder="Search the minutes" autoCapitalize="none" />
          {list.isLoading ? <Loading /> : (list.data ?? []).length === 0 ? <Empty text={dsearch ? 'No minutes match that.' : 'No minutes have been filed yet.'} /> : (list.data ?? []).map((m) => (
            <TouchableOpacity key={m.id} style={[s.card, m.status === 'withdrawn' && { opacity: 0.55 }]} onPress={() => setViewing(m.id)} accessibilityRole="button" accessibilityLabel={`Open minutes ${m.title}`}>
              <Text style={s.meta}>{m.ref_code}{m.status === 'withdrawn' ? '  ·  WITHDRAWN' : ''}</Text>
              <Text style={s.title}>{m.title}</Text>
              <Text style={s.meta}>{fmtWhen(m.created_at)}</Text>
            </TouchableOpacity>
          ))}
        </>
      )}
      {viewing !== null && <MinuteViewer id={viewing} canWork={canWork} onClose={() => setViewing(null)} onMessage={(t, bad) => setMsg({ text: t, bad: !!bad })} />}
    </SecPage>
  )
}

export default MinutesScreen
