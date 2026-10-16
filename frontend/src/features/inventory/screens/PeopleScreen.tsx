import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Modal, Switch } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useAppTheme } from '../../../theme/useAppTheme'
import {
  useGetInventoryPeopleQuery, useGetInventoryPersonQuery, useGetHandOutOptionsQuery, useHandOutInventoryMutation,
  useReturnInventoryMutation, useReturnManyInventoryMutation, useMarkInventoryLostMutation, useUndoInventoryMutation,
} from '../../../state/features/apiSlice'
import type { InventoryPersonHolding, HandOutOptions } from '../../../types'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { itemParts, itemSentence } from '../../../utils/inventoryLabel'
import DateField from '../../../components/DateField'
import { todayWAT } from '../../../utils/calendarGrid'
import { TourTarget } from '../../tutor/TourTarget'

// Wraps a child in a tutor marker only when an id is given (used for "the first one on the list").
const MaybeTour = ({ id, children }: { id?: string; children: React.ReactElement }) => (id ? <TourTarget id={id}>{children}</TourTarget> : children)

// The Hand-out desk: start from a PERSON. A searchable list of everyone, and for each person what they hold now
// (with "Mark returned" and "Lost" on every line), what they gave back before, and a form to hand out several
// things in one go. A hand-out waits for the person to confirm in their own app, unless the Guardian turns on
// "They collected it in person". No money anywhere. Everything can be undone for 10 minutes.

const errText = (e: any) => e?.data?.message || e?.message || 'Could not do that. Please try again.'
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '')
const roleWords = (r: string) => r.replace(/_/g, ' ')
const firstName = (name: string) => name.split(' ')[0] || name

type Note = { text: string; undoId?: number; warn?: string[] } | null

const PeopleScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [onlyHolding, setOnlyHolding] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250)
    return () => clearTimeout(t)
  }, [search])

  const { data: people = [], isLoading, error } = useGetInventoryPeopleQuery({ search: debounced || undefined, holding: onlyHolding })

  if (selected !== null) return <PersonView id={selected} onBack={() => setSelected(null)} />

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Hand-out desk" subtitle="Start from a person" icon="people" showBackButton />
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
        <TourTarget id="inv.people_search"><View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
          <TextInput value={search} onChangeText={setSearch} placeholder="Search a name" placeholderTextColor={theme.colors.textSecondary}
            style={styles.searchInput} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Search people" />
        </View></TourTarget>
        <TouchableOpacity style={[styles.toggle, onlyHolding && styles.toggleOn]} onPress={() => setOnlyHolding((v) => !v)} accessibilityRole="button" accessibilityState={{ selected: onlyHolding }} accessibilityLabel="Only people holding equipment">
          <Text style={[styles.toggleText, onlyHolding && { color: '#FFFFFF' }]}>Only people holding equipment</Text>
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 10 }} keyboardShouldPersistTaps="handled">
        {error ? <Text style={styles.error}>{errText(error)}</Text> : null}
        {isLoading ? <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 30 }} /> : people.length === 0 && !error ? (
          <Text style={styles.empty}>{onlyHolding && !debounced ? 'Nobody is holding anything right now.' : 'Nobody matches that.'}</Text>
        ) : people.map((p) => (
          <MaybeTour key={p.id} id={people[0]?.id === p.id ? 'inv.person_row' : undefined}>
          <TouchableOpacity style={styles.row} onPress={() => setSelected(p.id)} accessibilityRole="button" accessibilityLabel={`Open ${p.name}`}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{p.name}{p.inactive ? '  · account switched off' : ''}</Text>
              <Text style={styles.meta}>{p.roles.length ? p.roles.map(roleWords).join(', ') : 'Team member'}</Text>
            </View>
            {p.overdue > 0 ? <Text style={[styles.badge, styles.badgeRed]}>Overdue</Text> : null}
            {p.holding > 0 ? <Text style={[styles.badge, styles.badgeBlue]}>Holding {p.holding} {p.holding === 1 ? 'thing' : 'things'}</Text> : null}
          </TouchableOpacity>
          </MaybeTour>
        ))}
      </ScrollView>
    </ScreenContainer>
  )
}

// ---------------------------------------------------------------- one person

type LineDialog = { kind: 'return' | 'lost'; line: InventoryPersonHolding } | { kind: 'all' } | null

const statusOf = (h: InventoryPersonHolding, first: string) => {
  if (h.confirmed && h.confirm_method === 'in_person') return { text: `Collected in person, recorded by ${h.recorded_by || 'the Guardian'}`, ok: true }
  if (h.confirmed) return { text: `${first} confirmed receiving it`, ok: true }
  return { text: `Waiting for ${first} to confirm`, ok: false }
}

const PersonView = ({ id, onBack }: { id: number; onBack: () => void }) => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { data: view, isLoading, error } = useGetInventoryPersonQuery(id)
  const [undo] = useUndoInventoryMutation()
  const [note, setNote] = useState<Note>(null)
  const [dialog, setDialog] = useState<LineDialog>(null)

  const done = (r: { message: string; moves?: { id: number }[]; warnings?: string[] }) => {
    setDialog(null)
    setNote({ text: r.message, undoId: r.moves?.[0]?.id, warn: r.warnings })
  }

  if (isLoading) return <ScreenContainer edges={['top']} scrollable={false}><AppHeader title="Hand-out desk" icon="people" showBackButton /><ActivityIndicator color={theme.colors.primary} style={{ marginTop: 40 }} /></ScreenContainer>
  if (!view) {
    return (
      <ScreenContainer edges={['top']} scrollable={false}>
        <AppHeader title="Hand-out desk" icon="people" showBackButton />
        <TouchableOpacity style={styles.backLink} onPress={onBack} accessibilityRole="button" accessibilityLabel="All people"><Text style={styles.link}>‹ All people</Text></TouchableOpacity>
        <Text style={styles.error}>{error ? errText(error) : 'That person was not found.'}</Text>
      </ScreenContainer>
    )
  }
  const first = firstName(view.name)

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title={view.name} subtitle={view.roles.length ? view.roles.map(roleWords).join(', ') : 'Team member'} icon="person" showBackButton />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 140, gap: 12 }} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.backLink} onPress={onBack} accessibilityRole="button" accessibilityLabel="All people"><Text style={styles.link}>‹ All people</Text></TouchableOpacity>
        {view.inactive ? <Text style={styles.meta}>This account is switched off.</Text> : null}

        {note && (
          <View style={styles.note}>
            <View style={{ flex: 1 }}>
              <Text style={styles.noteText}>{note.text}</Text>
              {note.warn?.map((w, i) => <Text key={i} style={styles.warn}>Note: {w}</Text>)}
            </View>
            {note.undoId ? (
              <TouchableOpacity style={styles.noteBtn} onPress={async () => { try { const r = await undo(note.undoId!).unwrap(); setNote({ text: r.message }) } catch (e) { setNote({ text: errText(e) }) } }} accessibilityRole="button" accessibilityLabel="Undo">
                <Text style={styles.undo}>Undo</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity style={styles.noteBtn} onPress={() => setNote(null)} accessibilityLabel="Close"><Ionicons name="close" size={18} color={theme.colors.textSecondary} /></TouchableOpacity>
          </View>
        )}

        <View style={styles.titleRow}>
          <Text style={styles.section}>What {first} is holding</Text>
          {view.holding.length > 1 ? (
            <TouchableOpacity style={styles.btnOutline} onPress={() => setDialog({ kind: 'all' })} accessibilityRole="button" accessibilityLabel="Mark everything returned">
              <Text style={styles.btnOutlineText}>Everything back</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {view.holding.length === 0 ? (
          <Text style={styles.box}>{first} is not holding anything right now.</Text>
        ) : view.holding.map((h) => {
          const st = statusOf(h, first)
          return (
            <MaybeTour key={`${h.item_id}-${h.operation_id ?? 0}`} id={view.holding[0] === h ? 'inv.person_holding' : undefined}>
            <View style={styles.card}>
              <Text style={styles.name}>{h.kind === 'counted' ? `${h.quantity} ${h.item_name}` : itemParts(h.item_name, h.item_code, h.item_renamed).main}{h.overdue ? '  · OVERDUE' : ''}</Text>
              {h.kind !== 'counted' && itemParts(h.item_name, h.item_code, h.item_renamed).sub ? <Text style={styles.code}>{itemParts(h.item_name, h.item_code, h.item_renamed).sub}</Text> : null}
              <Text style={styles.meta}>Since {day(h.since)}{h.due_at ? ` · back by ${day(h.due_at)}` : ''}{h.operation_name ? ` · for ${h.operation_name}` : ''}</Text>
              <Text style={[styles.status, { color: st.ok ? '#047857' : '#B45309' }]}>{st.ok ? '✓ ' : '… '}{st.text}</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                <MaybeTour id={view.holding[0] === h ? 'inv.mark_returned' : undefined}><TouchableOpacity style={styles.btn} onPress={() => setDialog({ kind: 'return', line: h })} accessibilityRole="button" accessibilityLabel={`Mark ${itemSentence(h.item_name, h.item_code, h.item_renamed)} returned`}><Text style={styles.btnText}>Mark returned</Text></TouchableOpacity></MaybeTour>
                <MaybeTour id={view.holding[0] === h ? 'inv.mark_lost' : undefined}><TouchableOpacity style={styles.btnOutline} onPress={() => setDialog({ kind: 'lost', line: h })} accessibilityRole="button" accessibilityLabel={`${itemSentence(h.item_name, h.item_code, h.item_renamed)} is lost`}><Text style={styles.btnOutlineText}>Lost</Text></TouchableOpacity></MaybeTour>
              </View>
            </View>
            </MaybeTour>
          )
        })}

        <HandOutForm personId={id} first={first} name={view.name} onDone={done} />

        <Text style={styles.section}>Earlier</Text>
        {view.earlier.length === 0 ? <Text style={styles.box}>Nothing has been returned or lost yet.</Text> : view.earlier.map((e) => (
          <View key={e.move_id} style={styles.card}>
            <Text style={styles.meta}>
              <Text style={{ fontWeight: '800', color: theme.colors.text }}>{e.quantity > 1 ? `${e.quantity} ${e.item_name}` : itemSentence(e.item_name, e.item_code, e.item_renamed)}</Text>
              {' '}{e.outcome === 'lost' ? 'lost' : 'returned'} · {day(e.at)}{e.condition ? ` · ${e.condition}` : ''}{e.operation_name ? ` · ${e.operation_name}` : ''}{e.note ? ` · “${e.note}”` : ''}
            </Text>
          </View>
        ))}
      </ScrollView>
      {dialog && <LineSheet dialog={dialog} view={view} first={first} onClose={() => setDialog(null)} onDone={done} />}
    </ScreenContainer>
  )
}

// ---------------------------------------------------------------- stepper, return / lost sheet

const Stepper = ({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }} accessibilityLabel={label}>
      <TouchableOpacity style={[styles.step, value <= min && { opacity: 0.4 }]} disabled={value <= min} onPress={() => onChange(Math.max(min, value - 1))} accessibilityRole="button" accessibilityLabel="Less"><Ionicons name="remove" size={20} color={theme.colors.text} /></TouchableOpacity>
      <Text style={styles.stepValue}>{value}</Text>
      <TouchableOpacity style={[styles.step, value >= max && { opacity: 0.4 }]} disabled={value >= max} onPress={() => onChange(Math.min(max, value + 1))} accessibilityRole="button" accessibilityLabel="More"><Ionicons name="add" size={20} color={theme.colors.text} /></TouchableOpacity>
    </View>
  )
}

const LineSheet = ({ dialog, view, first, onClose, onDone }: {
  dialog: NonNullable<LineDialog>
  view: { id: number; holding: InventoryPersonHolding[]; holding_count: number }
  first: string
  onClose: () => void
  onDone: (r: any) => void
}) => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const [giveBack, { isLoading: a }] = useReturnInventoryMutation()
  const [returnMany, { isLoading: b }] = useReturnManyInventoryMutation()
  const [lost, { isLoading: c }] = useMarkInventoryLostMutation()
  const line = dialog.kind === 'all' ? null : dialog.line
  const [qty, setQty] = useState(line ? line.quantity : 1)
  const [condition, setCondition] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const busy = a || b || c

  const go = async () => {
    setError(null)
    try {
      if (dialog.kind === 'all') {
        onDone(await returnMany({ userId: view.id, lines: view.holding.map((h) => ({ item_id: h.item_id, quantity: h.quantity, operation_id: h.operation_id || undefined })), condition: condition || undefined, note: text.trim() || undefined }).unwrap())
      } else if (dialog.kind === 'return') {
        const l = dialog.line
        onDone(await giveBack({ item_id: l.item_id, quantity: l.kind === 'tracked' ? 1 : qty, holder_type: 'user', holder_id: view.id, operation_id: l.operation_id || undefined, condition: condition || undefined, note: text.trim() || undefined }).unwrap())
      } else {
        const l = dialog.line
        if (!text.trim()) { setError('Please give a short reason, for example “left on a bus”.'); return }
        onDone(await lost({ item_id: l.item_id, quantity: l.kind === 'tracked' ? 1 : qty, holder_id: view.id, operation_id: l.operation_id || undefined, note: text.trim() }).unwrap())
      }
    } catch (e) {
      setError(errText(e))
    }
  }
  const title = dialog.kind === 'all' ? `Take everything back from ${first}` : dialog.kind === 'return' ? `Mark returned: ${itemSentence(dialog.line.item_name, dialog.line.item_code, dialog.line.item_renamed)}` : `Lost: ${itemSentence(dialog.line.item_name, dialog.line.item_code, dialog.line.item_renamed)}`
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <TouchableOpacity style={styles.close} onPress={onClose} accessibilityLabel="Close"><Ionicons name="close" size={24} color={theme.colors.text} /></TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
            {dialog.kind === 'all' ? <Text style={styles.meta}>This marks all {view.holding_count} things {first} holds as returned, in one go. One Undo takes it all back.</Text> : null}
            {line && line.kind === 'counted' && line.quantity > 1 ? (
              <View style={{ gap: 6 }}>
                <Text style={styles.label}>How many {dialog.kind === 'lost' ? 'are lost' : 'came back'}? ({first} holds {line.quantity})</Text>
                <Stepper value={qty} min={1} max={line.quantity} onChange={setQty} label="Quantity" />
              </View>
            ) : null}
            {dialog.kind !== 'lost' ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[['', 'Good'], ['damaged', 'Damaged'], ['needs_service', 'Needs service']].map(([k, l]) => (
                  <TouchableOpacity key={k || 'good'} style={[styles.chip, condition === k && styles.chipOn]} onPress={() => setCondition(k)} accessibilityRole="button" accessibilityLabel={l}>
                    <Text style={[styles.chipText, condition === k && { color: '#FFFFFF' }]}>{l}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
            <TextInput style={styles.input} value={text} onChangeText={setText} maxLength={200} placeholder={dialog.kind === 'lost' ? 'A short reason (needed)' : 'A note (optional)'} placeholderTextColor={theme.colors.textSecondary} accessibilityLabel="Note" />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <TouchableOpacity style={[styles.go, busy && { opacity: 0.6 }]} onPress={go} disabled={busy} accessibilityRole="button" accessibilityLabel={title}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.goText}>{dialog.kind === 'lost' ? 'Record as lost' : 'Mark returned'}</Text>}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

// ---------------------------------------------------------------- the hand-out form

type Row = { key: number; name: string; itemId: number; qty: number }

const PickerSheet = ({ title, options, onPick, onClose }: { title: string; options: { value: string; label: string; disabled?: boolean }[]; onPick: (v: string) => void; onClose: () => void }) => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <TouchableOpacity style={styles.close} onPress={onClose} accessibilityLabel="Close"><Ionicons name="close" size={24} color={theme.colors.text} /></TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ gap: 8 }}>
            {options.map((o) => (
              <TouchableOpacity key={o.value} style={[styles.person, o.disabled && { opacity: 0.4 }]} disabled={o.disabled} onPress={() => onPick(o.value)} accessibilityRole="button" accessibilityLabel={o.label}>
                <Text style={styles.personText}>{o.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

const HandOutForm = ({ personId, first, name, onDone }: { personId: number; first: string; name: string; onDone: (r: any) => void }) => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { data: opts, error: loadError } = useGetHandOutOptionsQuery()
  const [handOut, { isLoading }] = useHandOutInventoryMutation()
  const [rows, setRows] = useState<Row[]>([{ key: 1, name: '', itemId: 0, qty: 1 }])
  const [due, setDue] = useState('')
  const [opId, setOpId] = useState(0)
  const [note, setNote] = useState('')
  const [inPerson, setInPerson] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [picker, setPicker] = useState<{ key: number; what: 'item' | 'code' } | { what: 'op' } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const byName = useMemo(() => new Map(((opts as HandOutOptions | undefined)?.items ?? []).map((i) => [i.name, i])), [opts])
  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const label = (r: Row) => {
    const it = byName.get(r.name)
    if (!it) return ''
    if (it.kind === 'tracked' && r.itemId) { const c = it.codes?.find((x) => x.item_id === r.itemId)?.code
      return c ? itemSentence(it.name, c) : it.name }
    return `${r.qty} ${it.name}`
  }

  const problem = (): string | null => {
    const picked = rows.filter((r) => r.name)
    if (picked.length === 0) return 'Pick at least one thing to hand out.'
    if (picked.length !== rows.length) return 'One line has no item yet. Pick one, or remove the line.'
    const used = new Map<string, number>()
    const codes = new Set<number>()
    for (const r of picked) {
      const it = byName.get(r.name)
      if (!it) return 'One of the items is not in the store list any more.'
      if (it.kind === 'tracked' && r.itemId) { if (codes.has(r.itemId)) return `${label(r)} is picked twice.`; codes.add(r.itemId); continue }
      used.set(it.name, (used.get(it.name) ?? 0) + r.qty)
      if ((used.get(it.name) ?? 0) > it.in_store) return `Only ${it.in_store} ${it.name} in the store, and you picked ${used.get(it.name)}.`
    }
    return null
  }

  const sentence = () => {
    const parts = rows.filter((r) => r.name).map(label)
    const joined = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] ?? ''
    return `Hand out ${joined} to ${name}?`
  }

  const record = async () => {
    setError(null)
    try {
      const r = await handOut({
        userId: personId,
        lines: rows.map((row) => {
          const it = byName.get(row.name)!
          return row.itemId ? { item_id: row.itemId, quantity: 1 } : it.kind === 'counted' && it.item_id ? { item_id: it.item_id, quantity: row.qty } : { name: it.name, quantity: row.qty }
        }),
        due_at: /^\d{4}-\d{2}-\d{2}$/.test(due.trim()) ? due.trim() : undefined, operation_id: opId || undefined, note: note.trim() || undefined, in_person: inPerson || undefined,
      }).unwrap()
      setConfirming(false)
      setRows([{ key: Date.now(), name: '', itemId: 0, qty: 1 }])
      setDue(''); setOpId(0); setNote(''); setInPerson(false)
      onDone(r)
    } catch (e) {
      setConfirming(false)
      setError(errText(e))
    }
  }

  const next = () => {
    if (due.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(due.trim())) { setError('Write the return date like 2026-10-20, or leave it empty.'); return }
    const p = problem()
    setError(p)
    if (!p) setConfirming(true)
  }

  const o = opts as HandOutOptions | undefined
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.section}>Hand out</Text>
      <TourTarget id="inv.handout_form"><View style={styles.card}>
        {loadError ? <Text style={styles.error}>{errText(loadError)}</Text> : null}
        {!o && !loadError ? <ActivityIndicator color={theme.colors.primary} /> : null}
        {o && rows.map((r, idx) => {
          const it = byName.get(r.name)
          return (
            <View key={r.key} style={styles.lineBox}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TouchableOpacity style={[styles.select, { flex: 1 }]} onPress={() => setPicker({ key: r.key, what: 'item' })} accessibilityRole="button" accessibilityLabel={`Thing ${idx + 1}`}>
                  <Text style={r.name ? styles.selectText : styles.selectHint}>{it ? `${it.name} (${it.in_store} in the store)` : 'Pick a thing from the store…'}</Text>
                  <Ionicons name="chevron-down" size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>
                {rows.length > 1 ? <TouchableOpacity style={styles.close} onPress={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} accessibilityRole="button" accessibilityLabel="Remove this line"><Ionicons name="close" size={20} color={theme.colors.textSecondary} /></TouchableOpacity> : null}
              </View>
              {it && it.kind === 'tracked' ? (
                <TouchableOpacity style={styles.select} onPress={() => setPicker({ key: r.key, what: 'code' })} accessibilityRole="button" accessibilityLabel="Which number">
                  <Text style={styles.selectText}>{r.itemId ? itemSentence(it.name, it.codes?.find((c) => c.item_id === r.itemId)?.code ?? it.name) : `Any ${it.name} that is free`}</Text>
                  <Ionicons name="chevron-down" size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              ) : null}
              {it && !(it.kind === 'tracked' && r.itemId) ? (
                <View style={{ gap: 6 }}>
                  <Text style={styles.label}>How many?</Text>
                  <Stepper value={r.qty} min={1} max={Math.max(1, it.in_store)} onChange={(n) => update(r.key, { qty: n })} label="Quantity" />
                </View>
              ) : null}
            </View>
          )
        })}
        {o ? (
          <>
            <TouchableOpacity style={styles.addLine} onPress={() => setRows((rs) => [...rs, { key: Date.now(), name: '', itemId: 0, qty: 1 }])} accessibilityRole="button" accessibilityLabel="Add another thing">
              <Ionicons name="add" size={18} color={theme.colors.primary} /><Text style={styles.link}>Add another thing</Text>
            </TouchableOpacity>
            <TourTarget id="inv.handout_due"><View style={{ gap: 6 }}>
            <Text style={styles.label}>Back by (optional)</Text>
            <DateField value={due} onChange={setDue} optional minDate={todayWAT()} placeholder="Choose a date" label="Back by" accessibilityLabel="Return date" />
            </View></TourTarget>
            <Text style={styles.label}>For an operation (optional)</Text>
            <TouchableOpacity style={styles.select} onPress={() => setPicker({ what: 'op' })} accessibilityRole="button" accessibilityLabel="Operation">
              <Text style={opId ? styles.selectText : styles.selectHint}>{opId ? o.operations.find((x) => x.id === opId)?.name : 'No operation'}</Text>
              <Ionicons name="chevron-down" size={18} color={theme.colors.textSecondary} />
            </TouchableOpacity>
            <Text style={styles.label}>A note (optional)</Text>
            <TextInput style={styles.input} value={note} onChangeText={setNote} maxLength={200} placeholder="A note" placeholderTextColor={theme.colors.textSecondary} accessibilityLabel="Note" />
            <TourTarget id="inv.handout_in_person"><View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>They collected it in person (no confirmation needed)</Text>
                <Text style={styles.meta}>For someone who does not use the app. It is recorded as received at once, on your word. Without this, {first} is asked to confirm in their own app.</Text>
              </View>
              <Switch value={inPerson} onValueChange={setInPerson} accessibilityLabel="They collected it in person" />
            </View></TourTarget>
          </>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {o ? (
          <TourTarget id="inv.handout_record"><TouchableOpacity style={styles.go} onPress={next} accessibilityRole="button" accessibilityLabel={`Record that ${first} collected these`}>
            <Text style={styles.goText}>Record that {first} collected these</Text>
          </TouchableOpacity></TourTarget>
        ) : null}
      </View></TourTarget>

      {picker && o && picker.what === 'item' ? (
        <PickerSheet title="Pick a thing" options={o.items.map((i) => ({ value: i.name, label: `${i.name} (${i.in_store} in the store)`, disabled: i.in_store < 1 }))}
          onPick={(v) => { update((picker as any).key, { name: v, itemId: 0, qty: 1 }); setPicker(null) }} onClose={() => setPicker(null)} />
      ) : null}
      {picker && o && picker.what === 'code' ? (() => {
        const row = rows.find((x) => x.key === (picker as any).key)
        const it = row ? byName.get(row.name) : undefined
        return (
          <PickerSheet title="Which one?" options={[{ value: '0', label: `Any ${it?.name ?? ''} that is free` }, ...(it?.codes ?? []).map((c) => ({ value: String(c.item_id), label: itemSentence(it?.name, c.code) }))]}
            onPick={(v) => { update((picker as any).key, { itemId: Number(v), qty: 1 }); setPicker(null) }} onClose={() => setPicker(null)} />
        )
      })() : null}
      {picker && o && picker.what === 'op' ? (
        <PickerSheet title="For which operation?" options={[{ value: '0', label: 'No operation' }, ...o.operations.map((x) => ({ value: String(x.id), label: x.name }))]}
          onPick={(v) => { setOpId(Number(v)); setPicker(null) }} onClose={() => setPicker(null)} />
      ) : null}

      {confirming ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setConfirming(false)}>
          <View style={[styles.overlay, { justifyContent: 'center', padding: 20 }]}>
            <View style={[styles.sheet, { borderRadius: 20 }]}>
              <Text style={[styles.sheetTitle, { flex: 0 }]}>{sentence()}</Text>
              <Text style={styles.meta}>
                {inPerson ? `${first} collected it in person. It is recorded as received at once, on your word, and ${first} gets no notice.` : `${first} will be asked to confirm receiving it in their own app. Until then it shows as waiting.`}
                {' '}It is all recorded together, or not at all.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity style={[styles.btnOutline, { flex: 1, height: 48 }]} onPress={() => setConfirming(false)} accessibilityRole="button" accessibilityLabel="Go back"><Text style={styles.btnOutlineText}>Go back</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.go, { flex: 1 }, isLoading && { opacity: 0.6 }]} onPress={record} disabled={isLoading} accessibilityRole="button" accessibilityLabel="Yes, record it">
                  {isLoading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.goText}>Yes, record it</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 12, height: 46 },
  searchInput: { flex: 1, color: theme.colors.text, fontSize: 14 },
  toggle: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  toggleOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  toggleText: { fontSize: 13, fontWeight: '800', color: theme.colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 12 },
  name: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  code: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 1 },
  meta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  badge: { fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, overflow: 'hidden', textTransform: 'uppercase' },
  badgeRed: { backgroundColor: '#FEE2E2', color: '#991B1B' },
  badgeBlue: { backgroundColor: '#E0E7FF', color: '#3730A3' },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, marginTop: 40, paddingHorizontal: 24 },
  error: { color: theme.colors.error, fontWeight: '700' },
  backLink: { minHeight: 44, justifyContent: 'center' },
  link: { color: theme.colors.primary, fontWeight: '800', fontSize: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  section: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
  box: { color: theme.colors.textSecondary, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14, overflow: 'hidden' },
  card: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 4 },
  status: { fontSize: 13, fontWeight: '700', marginTop: 2 },
  btn: { backgroundColor: theme.colors.primary, borderRadius: 10, paddingHorizontal: 14, height: 44, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  btnOutline: { borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 14, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.card },
  btnOutlineText: { color: theme.colors.text, fontWeight: '800', fontSize: 13 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#ECFDF5', borderRadius: 12, borderWidth: 1, borderColor: '#A7F3D0', padding: 12 },
  noteText: { fontSize: 13, fontWeight: '700', color: '#064E3B' },
  noteBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  warn: { fontSize: 12, color: '#B45309' },
  undo: { color: theme.colors.primary, fontWeight: '800' },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { maxHeight: '85%', backgroundColor: theme.colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text, flex: 1 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, paddingHorizontal: 12, color: theme.colors.text },
  label: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  chip: { flex: 1, height: 44, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.card },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: theme.colors.text },
  person: { minHeight: 48, justifyContent: 'center', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  personText: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  go: { minHeight: 50, borderRadius: 12, backgroundColor: theme.colors.success, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  goText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15, textAlign: 'center' },
  lineBox: { gap: 8, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.border },
  select: { minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  selectText: { color: theme.colors.text, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  selectHint: { color: theme.colors.textSecondary, fontSize: 14, flexShrink: 1 },
  step: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: 36, textAlign: 'center', fontSize: 18, fontWeight: '800', color: theme.colors.text },
  addLine: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
})

export default PeopleScreen
