import React, { useMemo, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Modal } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useAppTheme } from '../../../theme/useAppTheme'
import {
  useGetInventoryItemsQuery, useIssueInventoryMutation, useReturnInventoryMutation, useAddInventoryStockMutation,
  useUndoInventoryMutation, useGetInventoryPeopleQuery, useRenameInventoryItemMutation,
} from '../../../state/features/apiSlice'
import type { InventoryItem } from '../../../types'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import DateField from '../../../components/DateField'
import { todayWAT } from '../../../utils/calendarGrid'
import { TourModalScope, TourTarget } from '../../tutor/TourTarget'
import { TutorModalHost } from '../../tutor/TutorModalHost'
import { itemParts, itemSentence } from '../../../utils/inventoryLabel'

// Wraps a child in a tutor marker only when an id is given (used for "the first one on the list").
const MaybeTour = ({ id, children }: { id?: string; children: React.ReactElement }) => (id ? <TourTarget id={id}>{children}</TourTarget> : children)

// Items and stock: one list with a search box (type a name, or what you need it for: "something to light the
// venue"), and big Issue / Take back buttons. The Assistant does the same by typing a sentence. Every action
// can be undone for 10 minutes. There is no money anywhere.

type Dialog = { kind: 'issue' | 'return' | 'rename'; item: InventoryItem } | { kind: 'add' } | null

const errText = (e: any) => e?.data?.message || e?.message || 'Could not do that.'

const ItemsScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const [search, setSearch] = useState('')
  const { data: items = [], isLoading, isFetching } = useGetInventoryItemsQuery(search.trim() || undefined)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [note, setNote] = useState<{ text: string; undoId?: number; warn?: string[] } | null>(null)
  const [undo] = useUndoInventoryMutation()

  const groups = useMemo(() => {
    const m = new Map<string, InventoryItem[]>()
    items.forEach((i) => m.set(i.category || 'General', [...(m.get(i.category || 'General') ?? []), i]))
    return Array.from(m.entries())
  }, [items])

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Items & stock" subtitle="What the force owns" icon="cube" showBackButton />
      <View style={styles.bar}>
        <TourTarget id="inv.search" style={{ flex: 1 }}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
          <TextInput value={search} onChangeText={setSearch} placeholder="Search: vest, radio 14, something to light the venue" placeholderTextColor={theme.colors.textSecondary}
            style={styles.searchInput} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Search items" />
        </View>
        </TourTarget>
        <TourTarget id="inv.add_stock_button">
        <TouchableOpacity style={styles.addBtn} onPress={() => setDialog({ kind: 'add' })} accessibilityRole="button" accessibilityLabel="Add stock">
          <Ionicons name="add" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        </TourTarget>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 10 }}>
        {note && (
          <View style={styles.note}>
            <View style={{ flex: 1 }}>
              <Text style={styles.noteText}>{note.text}</Text>
              {note.warn?.map((w, i) => <Text key={i} style={styles.warn}>Note: {w}</Text>)}
            </View>
            {note.undoId ? (
              <TouchableOpacity onPress={async () => { try { const r = await undo(note.undoId!).unwrap(); setNote({ text: r.message }) } catch (e) { setNote({ text: errText(e) }) } }} accessibilityRole="button" accessibilityLabel="Undo">
                <Text style={styles.undo}>Undo</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={() => setNote(null)} accessibilityLabel="Close"><Ionicons name="close" size={18} color={theme.colors.textSecondary} /></TouchableOpacity>
          </View>
        )}
        {isLoading ? <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 30 }} /> : items.length === 0 ? (
          <Text style={styles.empty}>{search.trim() ? 'Nothing matches that.' : 'The store is empty. Tap + to add stock, or tell the Assistant: add 50 vests.'}</Text>
        ) : groups.map(([category, rows]) => (
          <View key={category} style={{ gap: 8 }}>
            <Text style={styles.group}>{category}{isFetching ? ' …' : ''}</Text>
            {rows.map((i) => (
              <View key={i.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{itemParts(i.name, i.code, i.renamed).main}{i.low ? '  · LOW' : ''}{i.condition !== 'good' ? `  · ${i.condition.replace('_', ' ')}` : ''}</Text>
                  {itemParts(i.name, i.code, i.renamed).sub ? <Text style={styles.code}>{itemParts(i.name, i.code, i.renamed).sub}</Text> : null}
                  <Text style={styles.meta}>{i.on_hand} in the store · {i.out} out{i.location_name ? ` · ${i.location_name}` : ''}</Text>
                </View>
                <MaybeTour id={groups[0]?.[1][0]?.id === i.id ? 'inv.issue_button' : undefined}>
                <TouchableOpacity style={[styles.btn, i.on_hand < 1 && { opacity: 0.4 }]} disabled={i.on_hand < 1} onPress={() => setDialog({ kind: 'issue', item: i })} accessibilityRole="button" accessibilityLabel={`Issue ${itemSentence(i.name, i.code, i.renamed)}`}>
                  <Text style={styles.btnText}>Issue</Text>
                </TouchableOpacity>
                </MaybeTour>
                <MaybeTour id={groups[0]?.[1][0]?.id === i.id ? 'inv.return_button' : undefined}>
                <TouchableOpacity style={[styles.btnOutline, i.out < 1 && { opacity: 0.4 }]} disabled={i.out < 1} onPress={() => setDialog({ kind: 'return', item: i })} accessibilityRole="button" accessibilityLabel={`Take back ${itemSentence(i.name, i.code, i.renamed)}`}>
                  <Text style={styles.btnOutlineText}>Back</Text>
                </TouchableOpacity>
                </MaybeTour>
                <MaybeTour id={groups[0]?.[1][0]?.id === i.id ? 'inv.rename_button' : undefined}>
                <TouchableOpacity style={styles.btnIcon} onPress={() => setDialog({ kind: 'rename', item: i })} accessibilityRole="button" accessibilityLabel={`Rename ${itemSentence(i.name, i.code, i.renamed)}`}>
                  <Ionicons name="create-outline" size={20} color={theme.colors.primary} />
                </TouchableOpacity>
                </MaybeTour>
              </View>
            ))}
          </View>
        ))}
      </ScrollView>

      {dialog && <ActionModal dialog={dialog} onClose={() => setDialog(null)} onDone={(text, undoId, warn) => { setDialog(null); setNote({ text, undoId, warn }) }} />}
    </ScreenContainer>
  )
}

const ActionModal = ({ dialog, onClose, onDone }: { dialog: NonNullable<Dialog>; onClose: () => void; onDone: (text: string, undoId?: number, warn?: string[]) => void }) => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  // The Guardian's chat list is empty (chat rules), so people come from the hand-out desk list.
  const { data: people = [] } = useGetInventoryPeopleQuery()
  const [issue, { isLoading: issuing }] = useIssueInventoryMutation()
  const [giveBack, { isLoading: returning }] = useReturnInventoryMutation()
  const [addStock, { isLoading: adding }] = useAddInventoryStockMutation()
  const [renameItem, { isLoading: renaming }] = useRenameInventoryItemMutation()
  const [qty, setQty] = useState('1')
  const [name, setName] = useState(dialog.kind === 'rename' ? dialog.item.name : '')
  const [kind, setKind] = useState('counted')
  const [place, setPlace] = useState('')
  const [personSearch, setPersonSearch] = useState('')
  const [personId, setPersonId] = useState(0)
  const [condition, setCondition] = useState('')
  const [due, setDue] = useState('')
  const [error, setError] = useState<string | null>(null)

  const single = dialog.kind !== 'add' && dialog.kind !== 'rename' && dialog.item.kind === 'tracked'
  const matches = useMemo(() => {
    const words = personSearch.toLowerCase().split(/\s+/).filter(Boolean)
    const named = people.filter((p: any) => p.name && p.name.trim())
    const list = words.length === 0 ? named : named.filter((p: any) => words.every((w) => `${p.name} ${p.user_name || ''}`.toLowerCase().includes(w)))
    return list.slice(0, 5)
  }, [people, personSearch])
  const title = dialog.kind === 'add' ? 'Add stock' : dialog.kind === 'rename' ? `Rename ${itemSentence(dialog.item.name, dialog.item.code, dialog.item.renamed)}` : dialog.kind === 'issue' ? `Issue ${itemSentence(dialog.item.name, dialog.item.code, dialog.item.renamed)}` : `Take back ${itemSentence(dialog.item.name, dialog.item.code, dialog.item.renamed)}`
  const busy = issuing || returning || adding || renaming

  const go = async () => {
    setError(null)
    try {
      if (dialog.kind === 'rename') {
        const newName = name.trim()
        if (!newName) { setError('Please type the new name.'); return }
        await renameItem({ id: dialog.item.id, name: newName }).unwrap()
        onDone(`Renamed to ${newName}. Its code, count and history are unchanged.`)
      } else if (dialog.kind === 'add') {
        const r = await addStock({ name, quantity: Number(qty), kind, location: place || undefined }).unwrap()
        onDone(r.message, r.move_ids?.length === 1 ? r.move_ids[0] : undefined)
      } else if (dialog.kind === 'issue') {
        if (!personId) { setError('Choose who it is for.'); return }
        const r = await issue({ item_id: dialog.item.id, quantity: single ? 1 : Number(qty), holder_type: 'user', holder_id: personId, due_at: due || undefined }).unwrap()
        onDone(r.message, r.moves?.[0]?.id, r.warnings)
      } else {
        if (!personId) { setError('Choose who is returning it.'); return }
        const r = await giveBack({ item_id: dialog.item.id, quantity: single ? 1 : Number(qty), holder_type: 'user', holder_id: personId, condition: condition || undefined }).unwrap()
        onDone(r.message, r.moves?.[0]?.id, r.warnings)
      }
    } catch (e) {
      setError(errText(e))
    }
  }

  const input = [styles.input]
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <TutorModalHost>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Close"><Ionicons name="close" size={24} color={theme.colors.text} /></TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
            {dialog.kind === 'add' && (
              <>
                <TextInput style={input} value={name} onChangeText={setName} placeholder="What is it called? (Vest, Radio...)" placeholderTextColor={theme.colors.textSecondary} accessibilityLabel="Item name" />
                <TourModalScope><TourTarget id="inv.add_kind">
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[['counted', 'Counted in numbers'], ['tracked', 'One by one']].map(([k, l]) => (
                    <TouchableOpacity key={k} style={[styles.chip, kind === k && styles.chipOn]} onPress={() => setKind(k)} accessibilityRole="button" accessibilityLabel={l}>
                      <Text style={[styles.chipText, kind === k && { color: '#FFFFFF' }]}>{l}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                </TourTarget></TourModalScope>
                <TextInput style={input} value={place} onChangeText={setPlace} placeholder="Where is it kept? (optional)" placeholderTextColor={theme.colors.textSecondary} accessibilityLabel="Storage place" />
              </>
            )}
            {dialog.kind === 'rename' && (
              <>
                <TextInput style={input} value={name} onChangeText={setName} placeholder="The new name" placeholderTextColor={theme.colors.textSecondary} maxLength={80} accessibilityLabel="New name" />
                <Text style={styles.meta}>Only the name changes. The code, the count and the whole history stay as they are.</Text>
              </>
            )}
            {dialog.kind !== 'rename' && !single && <TextInput style={input} value={qty} onChangeText={setQty} keyboardType="number-pad" placeholder="How many?" placeholderTextColor={theme.colors.textSecondary} accessibilityLabel="Quantity" />}
            {dialog.kind !== 'add' && dialog.kind !== 'rename' && (
              <>
                <TextInput style={input} value={personSearch} onChangeText={setPersonSearch} placeholder="Search a person by name" placeholderTextColor={theme.colors.textSecondary} autoCapitalize="none" accessibilityLabel="Search people" />
                {matches.map((p: any) => (
                  <TouchableOpacity key={p.id} style={[styles.person, personId === p.id && styles.personOn]} onPress={() => setPersonId(p.id)} accessibilityRole="button" accessibilityLabel={`Choose ${p.name}`}>
                    <Text style={styles.personText}>{p.name} {p.user_name ? <Text style={{ color: theme.colors.textSecondary }}>@{p.user_name}</Text> : null}</Text>
                  </TouchableOpacity>
                ))}
              </>
            )}
            {dialog.kind === 'issue' && (
              <>
                <Text style={{ color: theme.colors.textSecondary, fontSize: 13 }}>Back by (optional)</Text>
                <DateField value={due} onChange={setDue} optional minDate={todayWAT()} placeholder="Choose a date" label="Back by" accessibilityLabel="Return date" />
              </>
            )}
            {dialog.kind === 'return' && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[['', 'Good'], ['damaged', 'Damaged'], ['needs_service', 'Needs service']].map(([k, l]) => (
                  <TouchableOpacity key={k || 'good'} style={[styles.chip, condition === k && styles.chipOn]} onPress={() => setCondition(k)} accessibilityRole="button" accessibilityLabel={l}>
                    <Text style={[styles.chipText, condition === k && { color: '#FFFFFF' }]}>{l}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            {error && <Text style={styles.error}>{error}</Text>}
            <TourModalScope><TourTarget id={dialog.kind === 'add' ? 'inv.add_confirm' : dialog.kind === 'rename' ? 'inv.rename_save' : dialog.kind === 'issue' ? 'inv.issue_confirm' : 'inv.return_confirm'}>
            <TouchableOpacity style={[styles.go, busy && { opacity: 0.6 }]} onPress={go} disabled={busy} accessibilityRole="button" accessibilityLabel={title}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.goText}>{dialog.kind === 'add' ? 'Add' : dialog.kind === 'rename' ? 'Save' : dialog.kind === 'issue' ? 'Issue it' : 'Take it back'}</Text>}
            </TouchableOpacity>
            </TourTarget></TourModalScope>
          </ScrollView>
        </View>
      </View>
      </TutorModalHost>
    </Modal>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  bar: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, alignItems: 'center' },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 12, height: 46 },
  searchInput: { flex: 1, color: theme.colors.text, fontSize: 14 },
  addBtn: { width: 46, height: 46, borderRadius: 12, backgroundColor: theme.colors.success, alignItems: 'center', justifyContent: 'center' },
  group: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, color: theme.colors.textSecondary, textTransform: 'uppercase', marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 12 },
  name: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  code: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 1 },
  meta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  btn: { backgroundColor: theme.colors.primary, borderRadius: 10, paddingHorizontal: 14, height: 38, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  btnOutline: { borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 12, height: 38, alignItems: 'center', justifyContent: 'center' },
  btnIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  btnOutlineText: { color: theme.colors.text, fontWeight: '800', fontSize: 13 },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, marginTop: 40, paddingHorizontal: 24 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#ECFDF5', borderRadius: 12, borderWidth: 1, borderColor: '#A7F3D0', padding: 12 },
  noteText: { fontSize: 13, fontWeight: '700', color: '#064E3B' },
  warn: { fontSize: 12, color: '#B45309' },
  undo: { color: theme.colors.primary, fontWeight: '800' },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { maxHeight: '85%', backgroundColor: theme.colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  input: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, paddingHorizontal: 12, color: theme.colors.text },
  chip: { flex: 1, height: 42, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.card },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: theme.colors.text },
  person: { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  personOn: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary + '20' },
  personText: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  error: { color: theme.colors.error, fontWeight: '700' },
  go: { height: 50, borderRadius: 12, backgroundColor: theme.colors.success, alignItems: 'center', justifyContent: 'center' },
  goText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
})

export default ItemsScreen
