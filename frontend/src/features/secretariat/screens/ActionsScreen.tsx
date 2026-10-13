import React, { useState } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import {
  useGetSecActionsQuery, useAddSecActionMutation, useReassignSecActionMutation, useWithdrawSecActionMutation, useSetSecDependencyMutation,
} from '../../../state/features/apiSlice'
import type { SecAction, SecPerson } from '../../../types'
import { Ionicons } from '@expo/vector-icons'
import { Banner, Btn, Chips, Empty, Field, Loading, PersonPicker, ReasonSheet, SecPage, Sheet, useSecRole, useSecStyles } from '../components/ui'
import { dueText, errText, fmtDateTimeLong } from '../utils'
import DateField from '../../../components/DateField'
import { todayWAT } from '../../../utils/calendarGrid'

// The action tracker: who must do what, by when. Late actions are red with the days late. The owner is
// told when an action is given to them, and chased by the system when it is late (then the Admin is told).


const AddSheet: React.FC<{ onClose: () => void; onDone: (t: string) => void }> = ({ onClose, onDone }) => {
  const { s } = useSecStyles()
  const [add, { isLoading }] = useAddSecActionMutation()
  const [text, setText] = useState('')
  const [owner, setOwner] = useState<SecPerson[]>([])
  const [ownerName, setOwnerName] = useState('')
  const [due, setDue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    setError(null)
    if (!text.trim()) { setError('Say what must be done.'); return }
    try {
      await add({ text: text.trim(), owner_id: owner[0]?.id, owner_name: owner[0] ? undefined : ownerName.trim() || undefined, due: due.trim() || undefined }).unwrap()
      onDone('Action added. The owner was told.')
    } catch (e) { setError(errText(e)) }
  }
  return (
    <Sheet title="Add an action" onClose={onClose}>
      <Field label="What must be done?" value={text} onChangeText={setText} placeholder="e.g. Confirm the radios for Saturday" multiline />
      <Text style={s.label}>Who will do it? (type a name)</Text>
      <PersonPicker selected={owner} onChange={setOwner} multi={false} />
      {owner.length === 0 && <Field label="Or the name as you know it (if there is no account)" value={ownerName} onChangeText={setOwnerName} placeholder="e.g. Mr Bello" />}
      <Text style={s.label}>By when?</Text>
      <DateField value={due} onChange={setDue} optional minDate={todayWAT()} label="By when?" />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Btn label="Add the action" tone="success" busy={isLoading} onPress={go} />
    </Sheet>
  )
}

const ReassignSheet: React.FC<{ a: SecAction; onClose: () => void; onDone: (t: string) => void }> = ({ a, onClose, onDone }) => {
  const { s } = useSecStyles()
  const [reassign, { isLoading }] = useReassignSecActionMutation()
  const [owner, setOwner] = useState<SecPerson[]>([])
  const [due, setDue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    setError(null)
    if (!owner[0]) { setError('Choose who it goes to.'); return }
    try { await reassign({ id: a.id, owner_id: owner[0].id, due: due.trim() || undefined }).unwrap(); onDone('Action updated. The new owner was told.') }
    catch (e) { setError(errText(e)) }
  }
  return (
    <Sheet title="Give it to someone else" onClose={onClose}>
      <Text style={s.line}>{a.text}</Text>
      <PersonPicker selected={owner} onChange={setOwner} multi={false} />
      <Text style={s.label}>New date (leave empty to keep the old one)</Text>
      <DateField value={due} onChange={setDue} optional minDate={todayWAT()} label="New date" />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Btn label="Save" tone="success" busy={isLoading} onPress={go} />
    </Sheet>
  )
}

// Pick the other action this one must wait for. The server refuses a circle and says so in plain words.
const WaitsSheet: React.FC<{ a: SecAction; onClose: () => void; onDone: (t: string) => void }> = ({ a, onClose, onDone }) => {
  const { s } = useSecStyles()
  const { data = [], isLoading } = useGetSecActionsQuery({ status: 'open' })
  const [setDep, { isLoading: saving }] = useSetSecDependencyMutation()
  const [q, setQ] = useState('')
  const [error, setError] = useState<string | null>(null)
  const find = q.trim().toLowerCase()
  const shown = data.filter((x) => x.id !== a.id && (!find || `${x.text} ${x.owner_name || ''}`.toLowerCase().includes(find)))
  const pick = async (x: SecAction) => {
    setError(null)
    try { await setDep({ id: a.id, blocked_by_id: x.id }).unwrap(); onDone('Saved. This action now shows as waiting.') }
    catch (e) { setError(errText(e)) }
  }
  return (
    <Sheet title="Waits for another action" onClose={onClose}>
      <Text style={s.title}>{a.text}</Text>
      <Text style={s.hint}>Choose the action that must be finished first. Its owner will not be chased for this one until then.</Text>
      <Field value={q} onChangeText={setQ} placeholder="Type a few words to find it" autoCapitalize="none" />
      {error ? <Text style={s.error}>{error}</Text> : null}
      {isLoading ? <Loading /> : shown.length === 0 ? <Empty text={find ? 'Nothing matches those words.' : 'There is no other open action.'} /> : shown.map((x) => (
        <TouchableOpacity key={x.id} style={[s.person, { minHeight: 56 }, saving && { opacity: 0.5 }]} disabled={saving} onPress={() => pick(x)} accessibilityRole="button" accessibilityLabel={`Wait for: ${x.text}`}>
          <Text style={s.personText}>{x.text}</Text>
          <Text style={s.meta}>{x.owner_name || x.owner_text || 'nobody yet'}{x.due_date ? `  ·  by ${x.due_date}` : ''}</Text>
        </TouchableOpacity>
      ))}
    </Sheet>
  )
}

const ActionsScreen = () => {
  const { theme, s } = useSecStyles()
  const { canWork } = useSecRole()
  const [status, setStatus] = useState('open')
  const [overdue, setOverdue] = useState(false)
  const [noOwner, setNoOwner] = useState(false)
  const { data = [], isLoading, isFetching, refetch } = useGetSecActionsQuery({ status, overdue, no_owner: noOwner })
  const [withdraw, { isLoading: withdrawing }] = useWithdrawSecActionMutation()
  const [adding, setAdding] = useState(false)
  const [reassigning, setReassigning] = useState<SecAction | null>(null)
  const [waiting, setWaiting] = useState<SecAction | null>(null)
  const [setDep, { isLoading: clearing }] = useSetSecDependencyMutation()
  const [withdrawing_, setWithdrawing] = useState<SecAction | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const say = (text: string, bad = false) => setMsg({ text, bad })

  return (
    <SecPage title="Actions" subtitle="Who does what by when" icon="checkbox" refreshing={isFetching && !isLoading} onRefresh={refetch}>
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      {canWork && <Btn label="Add an action" tone="success" onPress={() => setAdding(true)} />}
      <Chips options={[['open', 'Still open'], ['done', 'Done'], ['all', 'All']]} value={status} onChange={setStatus} />
      <View style={s.chipRow}>
        <Btn label={overdue ? 'Late ones only: ON' : 'Late ones only'} tone={overdue ? 'danger' : 'plain'} small onPress={() => setOverdue(!overdue)} />
        <Btn label={noOwner ? 'With nobody: ON' : 'With nobody to do them'} tone={noOwner ? 'danger' : 'plain'} small onPress={() => setNoOwner(!noOwner)} />
      </View>

      {isLoading ? <Loading /> : data.length === 0 ? <Empty text="No actions match this." /> : data.map((a) => (
        <View key={a.id} style={[s.card, a.overdue && a.status === 'open' && { borderColor: theme.colors.error, borderWidth: 2 }]}>
          <Text style={s.title}>{a.text}</Text>
          <Text style={s.line}>{a.owner_name || a.owner_text ? `Owner: ${a.owner_name || a.owner_text}` : 'Nobody has this yet'}</Text>
          <Text style={[s.meta, a.overdue && a.status === 'open' && { color: theme.colors.error, fontWeight: '800' }]}>
            {a.status === 'done' ? `Done ${fmtDateTimeLong(a.done_at)}${a.done_note ? ` - "${a.done_note}"` : ''}` : dueText(a)}
            {a.meeting_title ? `  ·  ${a.meeting_title}` : ''}{a.minute_ref ? `  ·  ${a.minute_ref}` : ''}
          </Text>
          {a.status === 'open' && a.blocked ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1, borderRadius: 10, padding: 10 }}>
              <Ionicons name="hourglass-outline" size={16} color="#92400E" style={{ marginTop: 1 }} />
              <Text style={{ flex: 1, fontSize: 13, fontWeight: '800', color: '#92400E' }}>BLOCKED. Waiting for: {a.blocker_text || 'another action'}</Text>
            </View>
          ) : null}
          {canWork && a.status === 'open' && (
            <View style={s.row}>
              <Btn label={a.owner_id ? 'Give to someone else' : 'Give it an owner'} tone="plain" small flex onPress={() => setReassigning(a)} />
              <Btn label="Withdraw" tone="plain" small flex onPress={() => setWithdrawing(a)} />
            </View>
          )}
          {canWork && a.status === 'open' && (
            <View style={s.row}>
              <Btn label={a.blocked ? 'Wait for a different action' : 'Waits for another action'} tone="plain" small flex onPress={() => setWaiting(a)} />
              {a.blocked ? (
                <Btn label="No longer waiting" tone="plain" small flex busy={clearing} onPress={async () => {
                  try { await setDep({ id: a.id, blocked_by_id: 0 }).unwrap(); say('It is no longer waiting.') } catch (e) { say(errText(e), true) }
                }} />
              ) : null}
            </View>
          )}
        </View>
      ))}

      {waiting && <WaitsSheet a={waiting} onClose={() => setWaiting(null)} onDone={(t) => { setWaiting(null); say(t) }} />}
      {adding && <AddSheet onClose={() => setAdding(false)} onDone={(t) => { setAdding(false); say(t) }} />}
      {reassigning && <ReassignSheet a={reassigning} onClose={() => setReassigning(null)} onDone={(t) => { setReassigning(null); say(t) }} />}
      {withdrawing_ && (
        <ReasonSheet
          title="Withdraw this action" label="Why is it withdrawn? It stays in the record." confirmLabel="Withdraw (with this reason)" busy={withdrawing}
          onClose={() => setWithdrawing(null)}
          onConfirm={async (reason) => {
            const id = withdrawing_.id
            setWithdrawing(null)
            try { await withdraw({ id, reason }).unwrap(); say('Action withdrawn. It stays in the record.') } catch (e) { say(errText(e), true) }
          }}
        />
      )}
    </SecPage>
  )
}

export default ActionsScreen
