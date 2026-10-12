import React, { useMemo, useState } from 'react'
import { Text, TouchableOpacity } from 'react-native'
import { useGetSecTemplatesQuery, useDraftSecDocumentMutation } from '../../../state/features/apiSlice'
import type { SecDocument, SecTemplate } from '../../../types'
import { AudiencePicker, OperationChooser } from './AudiencePicker'
import { Btn, Field, Loading, Sheet, useSecStyles } from './ui'
import { errText } from '../utils'

// Start a letter, memo or circular: pick a template, pick the operation when it needs one, fill the
// blanks. The system fills in what the records already know (operation name, venue, dates, Gideon).

const AUTO_FROM_OPERATION = ['operation', 'venue', 'date', 'start', 'end', 'gideon']
const BLANK_WORDS: Record<string, string> = {
  name: 'Who is it for? (their name)', event: 'What is the event?', date: 'Which date?', venue: 'Which venue?',
  subject: 'What is it about?', operation: 'Which operation?', start: 'Start time', end: 'End time', gideon: 'The Gideon',
}

const blanksOf = (t: SecTemplate): string[] => {
  const found = new Set<string>()
  const re = /\{\{\s*(\w+)\s*\}\}/g
  for (const text of [t.subject, t.body]) {
    let m: RegExpExecArray | null
    while ((m = re.exec(text))) found.add(m[1])
  }
  return Array.from(found).filter((k) => !(t.needs_operation && AUTO_FROM_OPERATION.includes(k)) && k !== 'name')
}

export const ComposeLetterSheet: React.FC<{ onClose: () => void; onDrafted: (d: SecDocument) => void }> = ({ onClose, onDrafted }) => {
  const { theme, s } = useSecStyles()
  const { data: templates = [], isLoading } = useGetSecTemplatesQuery()
  const [draft, { isLoading: saving }] = useDraftSecDocumentMutation()
  const [tpl, setTpl] = useState<SecTemplate | null>(null)
  const [to, setTo] = useState('')
  const [opId, setOpId] = useState(0)
  const [vars, setVars] = useState<Record<string, string>>({})
  const [audience, setAudience] = useState('all')
  const [error, setError] = useState<string | null>(null)
  const blanks = useMemo(() => (tpl ? blanksOf(tpl) : []), [tpl])
  const wantsName = !!tpl && /\{\{\s*name\s*\}\}/.test(tpl.subject + tpl.body)

  const go = async () => {
    setError(null)
    if (!tpl) return
    if (tpl.needs_operation && !opId) { setError('Choose the operation first.'); return }
    try {
      const d = await draft({
        template: tpl.key, to: to.trim() || undefined, operation_id: opId || undefined,
        audience: tpl.kind === 'circular' ? audience : undefined, vars,
        subject: vars.subject?.trim() || undefined,
      }).unwrap()
      onDrafted(d)
    } catch (e) { setError(errText(e)) }
  }

  return (
    <Sheet title={tpl ? tpl.name : 'What do you want to write?'} onClose={onClose}>
      {isLoading ? <Loading /> : !tpl ? (
        templates.map((t) => (
          <TouchableOpacity key={t.key} style={s.card} onPress={() => setTpl(t)} accessibilityRole="button" accessibilityLabel={`Use the ${t.name} template`}>
            <Text style={s.title}>{t.name}</Text>
            <Text style={s.meta}>{t.kind === 'circular' ? 'A circular: goes to many people and is sent at once' : t.kind === 'memo' ? 'A memo' : 'A letter: the Admin approves it before it is sent'}{t.needs_operation ? ' · needs an operation' : ''}</Text>
          </TouchableOpacity>
        ))
      ) : (
        <>
          {tpl.needs_operation && (
            <>
              <Text style={s.label}>Which operation?</Text>
              <OperationChooser value={opId} onChange={setOpId} />
            </>
          )}
          {tpl.kind !== 'circular' && <Field label={wantsName ? 'Who is it to? (name as it should be written)' : 'To (optional)'} value={to} onChangeText={setTo} placeholder="e.g. The Gideon of Rising Sun" />}
          {blanks.map((k) => (
            <Field key={k} label={BLANK_WORDS[k] ?? `Fill in: ${k}`} value={vars[k] ?? ''} onChangeText={(t) => setVars({ ...vars, [k]: t })} placeholder={k === 'date' ? 'e.g. Saturday 25 October 2026' : undefined} />
          ))}
          {tpl.kind === 'circular' && (
            <>
              <Text style={s.label}>Who is it for?</Text>
              <AudiencePicker value={audience} onChange={setAudience} />
            </>
          )}
          {error ? <Text style={s.error}>{error}</Text> : null}
          <Btn label="Write the draft" tone="success" busy={saving} onPress={go} />
          <Btn label="Choose another kind" tone="plain" onPress={() => { setTpl(null); setVars({}); setError(null) }} />
          <Text style={[s.hint, { color: theme.colors.textSecondary }]}>You can read and change the words before anything is sent.</Text>
        </>
      )}
    </Sheet>
  )
}
