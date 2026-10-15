import React, { useRef, useState } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { useGetSecOperationChoicesQuery, useGetSecOperationsAttendanceQuery, useGetSecUsersQuery } from '../../../state/features/apiSlice'
import type { SecPerson } from '../../../types'
import { Chips, PersonPicker, useSecStyles } from './ui'

// Who a circular or notice goes to: everyone, everyone who holds a role, or the people on one operation.
// The value is the text the server expects: "all", "role:<name>" or "operation:<id>".

export const ROLE_CHOICES: [string, string][] = [
  ['gideon', 'Gideons'],
  ['admin', 'Admins'],
  ['monitoring_evaluation', 'M & E'],
  ['surveillance', 'Surveillance'],
  ['access_control', 'Access Control'],
  ['traffic_unit', 'Traffic'],
  ['crowd_control', 'Crowd Control'],
  ['quick_response', 'Quick Response'],
  ['inventory', 'Inventory'],
  ['secretariat', 'Secretariat'],
  ['transport_lead', 'Transport leads'],
  ['transport_dispatcher', 'Dispatchers'],
  ['transport_coordinator', 'Coordinators'],
  ['transport_conductor', 'Conductors'],
]

// The operations to pick from: the Secretariat's light list (one quick request). If that fails (an older server), the
// heavier attendance list is used instead, which also has names, dates and status.
export const useSecOperationChoices = (skip = false): { ops: { id: number; name: string; status: string; dates: string }[]; isLoading: boolean } => {
  const choices = useGetSecOperationChoicesQuery('all', { skip })
  const fallback = useGetSecOperationsAttendanceQuery('all', { skip: skip || !choices.isError })
  return choices.isError
    ? { ops: fallback.data ?? [], isLoading: fallback.isLoading }
    : { ops: choices.data ?? [], isLoading: choices.isLoading }
}

export const OperationChooser: React.FC<{ value: number; onChange: (id: number) => void }> = ({ value, onChange }) => {
  const { theme, s } = useSecStyles()
  // The Secretary may not read the general operations list (403), so use the Secretariat's own light operations list.
  const { ops, isLoading } = useSecOperationChoices()
  if (isLoading) return <Text style={s.hint}>Loading operations...</Text>
  if (ops.length === 0) return <Text style={s.hint}>There are no operations yet.</Text>
  return (
    <View style={{ gap: 6 }}>
      {ops.slice(0, 40).map((o) => {
        const id = Number(o.id)
        const on = id === value
        return (
          <TouchableOpacity key={o.id} style={[s.person, on && { borderColor: theme.colors.primary, borderWidth: 2 }]} onPress={() => onChange(on ? 0 : id)} accessibilityRole="button" accessibilityLabel={`Choose operation ${o.name}`}>
            <Text style={s.personText}>{o.name}</Text>
            <Text style={s.meta}>{o.dates} · {o.status}</Text>
          </TouchableOpacity>
        )
      })}
    </View>
  )
}

export const AudiencePicker: React.FC<{ value: string; onChange: (audience: string) => void }> = ({ value, onChange }) => {
  const { s } = useSecStyles()
  const mode = value.startsWith('role:') ? 'role' : value.startsWith('operation:') ? 'operation' : 'all'
  const [lastRole, setLastRole] = useState('gideon')
  const opId = mode === 'operation' ? Number(value.slice('operation:'.length)) || 0 : 0
  return (
    <View style={{ gap: 8 }}>
      <Chips
        options={[['all', 'Everyone'], ['role', 'One role'], ['operation', 'One operation']]}
        value={mode}
        onChange={(m) => onChange(m === 'all' ? 'all' : m === 'role' ? `role:${lastRole}` : 'operation:0')}
      />
      {mode === 'role' && (
        <Chips options={ROLE_CHOICES} value={value.slice('role:'.length)} onChange={(r) => { setLastRole(r); onChange(`role:${r}`) }} />
      )}
      {mode === 'operation' && (
        <>
          <Text style={s.hint}>The people on the operation's roster, and its Gideon.</Text>
          <OperationChooser value={opId} onChange={(id) => onChange(`operation:${id}`)} />
        </>
      )}
    </View>
  )
}

/**
 * "Deliver to people in KSF" for a letter or memo. The value is "" (nobody in the app: the letter is only printed and
 * entered in the register), "user:<id>,<id>" (named people), "all", "role:<name>" or "operation:<id>".
 */
export const DeliverPicker: React.FC<{ value: string; onChange: (audience: string) => void }> = ({ value, onChange }) => {
  const { s } = useSecStyles()
  const mode = !value ? 'none' : value.startsWith('user:') ? 'user' : value.startsWith('role:') ? 'role' : value.startsWith('operation:') ? 'operation' : 'all'
  const ids = value.startsWith('user:') ? value.slice(5).split(',').map(Number).filter((n) => n > 0) : []
  const { data: everyone = [] } = useGetSecUsersQuery('', { skip: mode !== 'user' })
  const known = useRef<Record<number, SecPerson>>({})
  everyone.forEach((u) => { known.current[u.id] = { id: u.id, name: u.name, user_name: u.user_name } })
  const selected: SecPerson[] = ids.map((i) => known.current[i] ?? { id: i, name: `Person ${i}`, user_name: '' })
  const [lastRole, setLastRole] = useState('gideon')
  const opId = mode === 'operation' ? Number(value.slice('operation:'.length)) || 0 : 0
  return (
    <View style={{ gap: 8 }}>
      <Chips
        options={[['none', 'Nobody in the app'], ['user', 'Named people'], ['all', 'Everyone'], ['role', 'One role'], ['operation', 'One operation']]}
        value={mode}
        onChange={(m) => onChange(m === 'none' ? '' : m === 'user' ? 'user:' : m === 'all' ? 'all' : m === 'role' ? `role:${lastRole}` : 'operation:0')}
      />
      {mode === 'none' && <Text style={s.hint}>The letter is printed and entered in the letter book only. Nobody finds it in the app.</Text>}
      {mode === 'user' && (
        <PersonPicker
          selected={selected}
          onChange={(list) => { list.forEach((p) => { known.current[p.id] = p }); onChange(list.length ? `user:${list.map((p) => p.id).join(',')}` : 'user:') }}
          placeholder="Type a name to add a person"
        />
      )}
      {mode === 'role' && (
        <Chips options={ROLE_CHOICES} value={value.slice('role:'.length)} onChange={(r) => { setLastRole(r); onChange(`role:${r}`) }} />
      )}
      {mode === 'operation' && (
        <>
          <Text style={s.hint}>The people on the roster of the operation, and its Gideon.</Text>
          <OperationChooser value={opId} onChange={(id) => onChange(`operation:${id}`)} />
        </>
      )}
    </View>
  )
}

/** A readable sentence for an audience value. */
export const audienceWords = (audience?: string): string => {
  if (!audience || audience === 'all') return 'Everyone'
  if (audience.startsWith('role:')) {
    const r = audience.slice(5)
    return ROLE_CHOICES.find(([k]) => k === r)?.[1] ?? r.replace(/_/g, ' ')
  }
  if (audience.startsWith('operation:')) return 'The people on one operation'
  if (audience.startsWith('user:')) return 'Named people'
  return audience
}
