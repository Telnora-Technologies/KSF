import React, { useEffect, useRef, useState } from 'react'
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native'
import type { PickedPhoto } from '../secretariat/components/PhotoParts'
import { financeApi, FinPerson, FinAccount, FinAdvance, FinAdvanceStatus, FinReportBody, FinRetirement } from './financeApi'
import { formatKobo, koboToPlain, parseNairaToKobo } from './money'
import { ReceiptPhotoPicker, SeeReceipt } from './ReceiptPhoto'
import { Btn, ConfirmSheet, Err, Field, MoneyInput, OptionPicker, Pill, Sheet, plainDay, useFin } from './ui'

// Pieces shared by the Steward's Advances screens and the "My advances" card every signed-in person sees:
// the person picker, the report sheet (what was spent, with receipt photos), the status words and the report view.

export const ADV_STATUS: Record<FinAdvanceStatus, { word: string; tone: 'amber' | 'blue' | 'green' | 'gray' | 'red' }> = {
  waiting_confirm: { word: 'Waiting for them to confirm', tone: 'amber' },
  open: { word: 'Open: the person holds the money', tone: 'blue' },
  retirement_pending: { word: 'Report sent, waiting for you', tone: 'amber' },
  retired: { word: 'Settled', tone: 'green' },
  cancelled: { word: 'Cancelled', tone: 'gray' },
}
export const AdvanceStatusPill: React.FC<{ status: FinAdvanceStatus }> = ({ status }) => (
  <Pill text={ADV_STATUS[status]?.word || status} tone={ADV_STATUS[status]?.tone || 'gray'} />
)

/** A tick box with a sentence beside it (44px tall). */
export const CheckRow: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; detail?: string }> = ({ checked, onChange, label, detail }) => {
  const { s, theme } = useFin()
  return (
    <TouchableOpacity style={{ minHeight: 44, flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 6 }} onPress={() => onChange(!checked)}
      accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={label}>
      <View style={{ width: 24, height: 24, marginTop: 2, borderRadius: 6, borderWidth: 2, borderColor: theme.colors.primary, backgroundColor: checked ? theme.colors.primary : 'transparent' }} />
      <View style={{ flex: 1 }}>
        <Text style={[s.line, { fontWeight: '700' }]}>{label}</Text>
        {detail ? <Text style={s.hint}>{detail}</Text> : null}
      </View>
    </TouchableOpacity>
  )
}

export type Person = FinPerson

/** Search active people through the Finance-only list (name and roles only) and pick one. Typing waits a moment before it asks. */
export const PersonPicker: React.FC<{ value: Person | null; onChange: (p: Person | null) => void }> = ({ value, onChange }) => {
  const { s, theme } = useFin()
  const [people, setPeople] = useState<FinPerson[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [q, setQ] = useState('')
  const [asked, setAsked] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setAsked(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])
  useEffect(() => {
    if (value) return undefined
    let live = true
    setLoading(true); setLoadError(false)
    financeApi.people(asked, 20)
      .then((r) => { if (live) { setPeople(r); setLoading(false) } })
      .catch(() => { if (live) { setLoadError(true); setLoading(false) } })
    return () => { live = false }
  }, [asked, value])
  if (value) {
    return (
      <View style={{ gap: 4 }}>
        <Text style={s.label}>Who is it for?</Text>
        <View style={[s.card, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>{value.name}</Text>
            {value.role_labels.length > 0 ? <Text style={s.hint}>{value.role_labels.join(', ')}</Text> : null}
          </View>
          <Btn label="Change person" tone="plain" small onPress={() => onChange(null)} />
        </View>
      </View>
    )
  }
  return (
    <View style={{ gap: 8 }}>
      <Field label="Who is it for?" value={q} onChangeText={setQ} placeholder="Type a name" hint="Anyone with an active account can be given an advance." autoCorrect={false} />
      {loadError ? <Err text="The list of people could not be loaded. Change the search or close this and try again." /> : null}
      {loading && !loadError ? <ActivityIndicator color={theme.colors.primary} accessibilityLabel="Looking for people" /> : null}
      {!loadError && people.map((p) => (
        <TouchableOpacity key={p.id} style={s.option} onPress={() => onChange(p)} accessibilityRole="button" accessibilityLabel={p.role_labels.length ? `${p.name}, ${p.role_labels.join(', ')}` : p.name}>
          <Text style={s.optionText}>{p.name}{p.role_labels.length > 0 ? <Text style={{ fontWeight: '400' }}>  ({p.role_labels.join(', ')})</Text> : null}</Text>
        </TouchableOpacity>
      ))}
      {!loading && !loadError && people.length === 0 ? <Text style={s.hint}>{asked ? 'Nobody matches that name.' : 'There are no active people to show.'}</Text> : null}
      {!loading && !loadError && people.length >= 20 ? <Text style={s.hint}>Showing the first 20. Type more of the name to narrow it down.</Text> : null}
    </View>
  )
}

type Line = { key: number; description: string; amount: string; categoryId: string; photo: PickedPhoto | null }

/**
 * The report on an advance: what was spent (one line each, with an optional receipt photo) and what is handed back.
 * Used by the person (no account choice) and by the Steward writing it for someone without the app.
 * It shows at once whether the figures add up to the advance; the server checks again.
 */
export const ReportSheet: React.FC<{
  title: string; categories: { id: number; name: string }[]; advanceKobo?: number; accounts?: FinAccount[]; defaultAccountId?: number
  confirmTitle: string; confirmSentence: (spent: string, returned: string) => string; submitLabel: string
  onSubmit: (b: FinReportBody) => Promise<void>; onClose: () => void
}> = ({ title, categories, advanceKobo, accounts, defaultAccountId, confirmTitle, confirmSentence, submitLabel, onSubmit, onClose }) => {
  const { s } = useFin()
  const nextKey = useRef(2)
  const [lines, setLines] = useState<Line[]>([{ key: 1, description: '', amount: '', categoryId: '', photo: null }])
  const [returned, setReturned] = useState('')
  const [accountId, setAccountId] = useState(defaultAccountId ? String(defaultAccountId) : '')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [body, setBody] = useState<null | { b: FinReportBody; spent: number; back: number }>(null)

  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  let spent = 0
  lines.forEach((l) => { const p = l.amount.trim() ? parseNairaToKobo(l.amount) : null; if (p && p.ok) spent += p.kobo })
  const rp = returned.trim() ? parseNairaToKobo(returned, { allowZero: true }) : null
  const back = rp && rp.ok ? rp.kobo : 0
  const diff = advanceKobo !== undefined ? advanceKobo - spent - back : undefined

  const review = () => {
    setError(null)
    const out: FinReportBody['lines'] = []
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      const empty = !l.description.trim() && !l.amount.trim() && !l.photo
      if (empty && lines.length > 1) continue
      if (l.description.trim().length < 2) { setError(`Line ${i + 1}: write what the money was spent on (at least 2 letters).`); return }
      const p = parseNairaToKobo(l.amount)
      if (!p.ok) { setError(`Line ${i + 1}: ${p.message}`); return }
      out.push({ description: l.description.trim(), amount: koboToPlain(p.kobo), category_id: l.categoryId ? Number(l.categoryId) : undefined, receipt: l.photo?.dataUrl })
    }
    if (rp && !rp.ok) { setError(rp.message); return }
    if (out.length === 0 && back === 0) { setError('Say what was spent, or how much is handed back.'); return }
    const b: FinReportBody = { lines: out, note: note.trim() || undefined }
    if (back > 0) {
      b.returned_amount = koboToPlain(back)
      if (accounts && accountId) b.returned_account_id = Number(accountId)
    }
    setBody({ b, spent, back })
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <Text style={s.line}>Add one line for each thing the money was spent on. A photo of the receipt helps, but you can send the report without one.</Text>
      {lines.map((l, i) => (
        <View key={l.key} style={s.card}>
          <View style={s.row}>
            <Text style={[s.cardTitle, { flex: 1 }]}>Spent on #{i + 1}</Text>
            {lines.length > 1 ? <Btn label="Remove" tone="plain" small onPress={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} /> : null}
          </View>
          <Field label="What was it?" value={l.description} onChangeText={(v) => set(l.key, { description: v })} maxLength={200} placeholder="e.g. Fuel for the van" />
          <MoneyInput label="How much?" value={l.amount} onChange={(v) => set(l.key, { amount: v })} />
          {categories.length > 0 ? (
            <OptionPicker label="What kind of cost? (optional)" value={l.categoryId} onChange={(v) => set(l.key, { categoryId: v })} placeholder="Not sure"
              options={[{ value: '', label: 'Not sure' }, ...categories.map((c) => ({ value: String(c.id), label: c.name }))]} />
          ) : null}
          <ReceiptPhotoPicker value={l.photo} onChange={(p) => set(l.key, { photo: p })} />
        </View>
      ))}
      {lines.length < 20 ? <Btn label="Add another line" tone="plain" onPress={() => setLines((ls) => [...ls, { key: nextKey.current++, description: '', amount: '', categoryId: '', photo: null }])} /> : null}
      <MoneyInput label="Money handed back (if any)" value={returned} onChange={setReturned} allowZero hint="Cash left over that you are giving back. Leave empty if nothing is left." />
      {accounts && back > 0 ? (
        <OptionPicker label="Where did the returned cash go?" value={accountId} onChange={setAccountId} placeholder="Choose an account" options={accounts.map((a) => ({ value: String(a.id), label: a.name }))} />
      ) : null}
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={255} multiline />
      <View style={s.card}>
        <Text style={s.line}>Spent: {formatKobo(spent)}  ·  Handed back: {formatKobo(back)}{advanceKobo !== undefined ? `  ·  Advance: ${formatKobo(advanceKobo)}` : ''}</Text>
        {diff === undefined ? null : diff === 0
          ? <Text style={[s.line, { color: '#047857', fontWeight: '800' }]}>This adds up.</Text>
          : diff > 0
            ? <Text style={[s.line, { color: '#B45309', fontWeight: '800' }]}>It does not add up yet: {formatKobo(diff)} of the advance is not accounted for.</Text>
            : <Text style={[s.line, { color: '#B91C1C', fontWeight: '800' }]}>It does not add up: this is {formatKobo(-diff)} more than was given.</Text>}
      </View>
      <Err text={error} />
      <Btn label={submitLabel} onPress={review} />
      {body && (
        <ConfirmSheet title={confirmTitle} text={confirmSentence(formatKobo(body.spent), formatKobo(body.back))} confirm="Yes, send it"
          onClose={() => setBody(null)} onConfirm={async () => { await onSubmit(body.b); setBody(null); onClose() }} />
      )}
    </Sheet>
  )
}

/** The steps of an advance, in plain words. */
export const AdvanceTimeline: React.FC<{ a: FinAdvance }> = ({ a }) => {
  const { s } = useFin()
  if (a.status === 'cancelled') return <Text style={[s.line, { fontWeight: '700' }]}>This advance was cancelled. The money was put back by a reversal line.</Text>
  const confirmed = !!a.confirmed_at || !!a.collected_in_person || a.status !== 'waiting_confirm'
  const reported = a.status === 'retirement_pending' || a.status === 'retired'
  const steps: [string, boolean, string][] = [
    ['Given', true, plainDay(a.given_on)],
    [a.collected_in_person ? 'Collected in person' : 'Confirmed by the person', confirmed, a.collected_in_person ? '' : a.confirm_method === 'biometric' ? 'with fingerprint' : a.confirm_method === 'pin' ? 'with phone PIN' : ''],
    ['Report sent', reported, a.send_back_note && !reported ? 'sent back once' : ''],
    ['Report accepted', a.status === 'retired', a.retired_at ? plainDay(a.retired_at.slice(0, 10)) : ''],
  ]
  return (
    <View style={{ gap: 6 }}>
      {steps.map(([label, done, extra], i) => (
        <View key={label} style={[s.row, { alignItems: 'flex-start' }]}>
          <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? '#10B981' : '#E5E7EB' }}>
            <Text style={{ color: done ? '#FFFFFF' : '#374151', fontSize: 12, fontWeight: '800' }}>{i + 1}</Text>
          </View>
          <Text style={[s.line, { flex: 1, fontWeight: done ? '800' : '400' }]}>{label}{done ? (extra ? ` - ${extra}` : '') : ' - not yet'}</Text>
        </View>
      ))}
    </View>
  )
}

/** One report on an advance: figures, whether it adds up, and every line with its receipt photo. */
export const RetirementCard: React.FC<{ r: FinRetirement }> = ({ r }) => {
  const { s } = useFin()
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Text style={[s.cardTitle, { flex: 1 }]}>Report from {r.submitted_by_name || 'the person'}{r.on_behalf ? ' (written by Finance for them)' : ''}</Text>
        <Pill text={r.status === 'accepted' ? 'Accepted' : r.status === 'sent_back' ? 'Sent back' : 'Waiting'} tone={r.status === 'accepted' ? 'green' : r.status === 'sent_back' ? 'amber' : 'blue'} />
      </View>
      <Text style={s.line}>Spent {r.spent}  ·  Handed back {r.returned}{r.returned_account_name ? ` into ${r.returned_account_name}` : ''}</Text>
      <View style={s.chipRow}>
        {r.adds_up ? <Pill text="Adds up" tone="green" /> : r.diff_kobo > 0 ? <Pill text={`Does not add up by ${formatKobo(r.diff_kobo)}`} tone="red" /> : <Pill text={`Claims ${formatKobo(-r.diff_kobo)} more than was given`} tone="red" />}
      </View>
      {!r.adds_up && r.problem ? <Text style={[s.line, { color: '#991B1B', fontWeight: '700' }]}>{r.problem}</Text> : null}
      {r.lines.map((l) => (
        <View key={l.id} style={{ borderTopWidth: 1, borderTopColor: '#E5E7EB66', paddingTop: 6, gap: 2 }}>
          <View style={s.row}>
            <Text style={[s.line, { flex: 1, fontWeight: '700' }]}>{l.description}</Text>
            <Text style={s.cardTitle}>{l.amount}</Text>
          </View>
          <Text style={s.meta}>{l.category_name || 'No kind chosen'}{l.unaccounted ? ' · Unaccounted' : ''}</Text>
          {l.receipt_url ? <SeeReceipt url={l.receipt_url} /> : <Text style={[s.meta, { color: '#B45309', fontWeight: '700' }]}>No receipt photo</Text>}
        </View>
      ))}
      {r.note ? <Text style={s.line}>Note: {r.note}</Text> : null}
      {r.accept_reason ? <Text style={s.line}>Reason it was accepted: {r.accept_reason}</Text> : null}
      {r.send_back_note ? <Text style={s.line}>Sent back with: {r.send_back_note}</Text> : null}
    </View>
  )
}
