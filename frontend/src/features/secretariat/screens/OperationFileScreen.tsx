import React, { useState } from 'react'
import { Text, View } from 'react-native'
import { useGetSecOperationFileQuery } from '../../../state/features/apiSlice'
import { OperationChooser } from '../components/AudiencePicker'
import { Btn, Loading, SecPage, SectionTitle, useSecStyles } from '../components/ui'
import { errText, shareText } from '../utils'

// The Operation File: choose an operation and the system builds the pack from what already exists
// (dates and venue, roster, attendance, incidents, routine checks, equipment still out, open actions).

const OperationFileScreen = () => {
  const { theme, s } = useSecStyles()
  const [opId, setOpId] = useState(0)
  const { data: f, isFetching, error } = useGetSecOperationFileQuery(opId, { skip: !opId })

  const list = (title: string, rows: string[]) =>
    rows.length === 0 ? null : (
      <View style={s.card}>
        <Text style={s.title}>{title} · {rows.length}</Text>
        {rows.map((r, i) => <Text key={i} style={s.line}>• {r}</Text>)}
      </View>
    )

  return (
    <SecPage title="Operation file" subtitle="Everything about one operation" icon="folder-open">
      <SectionTitle text="Choose the operation" />
      <OperationChooser value={opId} onChange={setOpId} />

      {opId && isFetching ? <Loading /> : null}
      {opId && error ? <Text style={s.error}>{errText(error, 'Could not build the file.')}</Text> : null}

      {f && !isFetching && (
        <>
          <View style={s.card}>
            <Text style={s.title}>{f.name}</Text>
            <Text style={s.line}>{f.venue || 'No venue written'}</Text>
            <Text style={s.line}>{f.dates}{f.times ? `  ·  ${f.times}` : ''}</Text>
            <Text style={s.meta}>Status: {f.status}{f.gideon ? `  ·  Gideon: ${f.gideon}` : ''}</Text>
          </View>

          {list('People on the roster', (f.roster ?? []).map((p) => `${p.name} (${p.role})`))}
          {list('Attendance', (f.attendance ?? []).map((a) => `${a.name}: ${a.days} day${a.days === 1 ? '' : 's'}, ${a.hours.toFixed(1)} hours`))}
          {list('Incidents', (f.incidents ?? []).map((i) => `${i.title} - ${i.severity}, ${i.status}${i.outcome ? `. ${i.outcome}` : ''}`))}

          <View style={s.card}>
            <Text style={s.title}>Routine checks</Text>
            <Text style={s.line}><Text style={{ color: theme.colors.success, fontWeight: '800' }}>{f.checks_ok} all well</Text>  ·  <Text style={{ color: f.checks_issue ? theme.colors.error : theme.colors.textSecondary, fontWeight: '800' }}>{f.checks_issue} with a problem</Text></Text>
            {(f.issue_notes ?? []).map((n, i) => <Text key={i} style={s.line}>• {n}</Text>)}
          </View>

          {list('Equipment still out', (f.equipment_still_out ?? []).map((e) => `${e.n} x ${e.item}`))}
          {list('Letters, minutes and notices', f.paperwork ?? [])}
          {list('Actions still open', f.open_actions ?? [])}

          <Btn label="Share this file" tone="primary" onPress={() => shareText(`${f.name} - operation file`, f.body)} />
          <Text style={s.meta}>Built {f.built_at}</Text>
        </>
      )}
    </SecPage>
  )
}

export default OperationFileScreen
