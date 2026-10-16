import React, { useMemo, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Modal } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useAppTheme } from '../../../theme/useAppTheme'
import {
  useGetInventoryItemsQuery, useIssueInventoryMutation, useReturnInventoryMutation, useAddInventoryStockMutation,
  useUndoInventoryMutation, useGetInventoryPeopleQuery, useRenameInventoryItemMutation, useSetInventoryCountMutation, useGetInventoryPurchasesQuery,
} from '../../../state/features/apiSlice'
import type { InventoryItem } from '../../../types'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import DateField from '../../../components/DateField'
import { todayWAT, friendlyDay } from '../../../utils/calendarGrid'
import { formatKobo } from '../../finance/money'
import { TourModalScope, TourTarget } from '../../tutor/TourTarget'
import { TutorModalHost } from '../../tutor/TutorModalHost'
import { itemParts, itemSentence } from '../../../utils/inventoryLabel'

// Wraps a child in a tutor marker only when an id is given (used for "the first one on the list").
const MaybeTour = ({ id, children }: { id?: string; children: React.ReactElement }) => (id ? <TourTarget id={id}>{children}</TourTarget> : children)

// Items and stock: one list with a search box (type a name, or what you need it for: "something to light the
// venue"), and big Issue / Take back buttons. The Assistant does the same by typing a sentence. Every action
// can be undone for 10 minutes. The pencil opens "Edit": rename, Fix count (the real number in the store, with a reason)
// and the recent purchases. Add stock can note what it cost (price, supplier, receipt, date): for reference only, it is
// not in Finance and changes no count.

type Dialog = { kind: 'issue' | 'return' | 'rename' | 'count'; item: InventoryItem } | { kind: 'add' } | null

// Short reasons to tap for Fix count.
const COUNT_REASONS = ['Counted again', 'Entered by mistake', 'Bought more', 'Damaged']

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

      {dialog && <ActionModal dialog={dialog} onClose={() => setDialog(null)} onSwitch={setDialog} onDone={(text, undoId, warn) => { setDialog(null); setNote({ text, undoId, warn }) }} />}
    </ScreenContainer>
  )
}

const ActionModal = ({ dialog, onClose, onDone, onSwitch }: { dialog: NonNullable<Dialog>; onClose: () => void; onDone: (text: string, undoId?: number, warn?: string[]) => void; onSwitch: (d: Dialog) => void }) => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  // The Guardian's chat list is empty (chat rules), so people come from the hand-out desk list.
  const { data: people = [] } = useGetInventoryPeopleQuery()
  const [issue, { isLoading: issuing }] = useIssueInventoryMutation()
  const [giveBack, { isLoading: returning }] = useReturnInventoryMutation()
  const [addStock, { isLoading: adding }] = useAddInventoryStockMutation()
  const [renameItem, { isLoading: renaming }] = useRenameInventoryItemMutation()
  const [setCount, { isLoading: counting }] = useSetInventoryCountMutation()
  const [qty, setQty] = useState('1')
  const [name, setName] = useState(dialog.kind === 'rename' ? dialog.item.name : '')
  const [kind, setKind] = useState('counted')
  const [place, setPlace] = useState('')
  const [personSearch, setPersonSearch] = useState('')
  const [personId, setPersonId] = useState(0)
  const [condition, setCondition] = useState('')
  const [due, setDue] = useState('')
  const [price, setPrice] = useState('')
  const [supplier, setSupplier] = useState('')
  const [invoice, setInvoice] = useState('')
  const [boughtOn, setBoughtOn] = useState(todayWAT())
  const [countVal, setCountVal] = useState('')
  const [reason, setReason] = useState('')
  const [showBuys, setShowBuys] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { data: purchases, isFetching: loadingBuys } = useGetInventoryPurchasesQuery(dialog.kind === 'rename' ? dialog.item.id : 0, { skip: !(dialog.kind === 'rename' && showBuys) })

  const single = dialog.kind !== 'add' && dialog.kind !== 'rename' && dialog.kind !== 'count' && dialog.item.kind === 'tracked'
  const matches = useMemo(() => {
    const words = personSearch.toLowerCase().split(/\s+/).filter(Boolean)
    const named = people.filter((p: any) => p.name && p.name.trim())
    const list = words.length === 0 ? named : named.filter((p: any) => words.every((w) => `${p.name} ${p.user_name || ''}`.toLowerCase().includes(w)))
    return list.slice(0, 5)
  }, [people, personSearch])
  const title = dialog.kind === 'add' ? 'Add stock' : dialog.kind === 'rename' ? `Edit ${itemSentence(dialog.item.name, dialog.item.code, dialog.item.renamed)}` : dialog.kind === 'count' ? `Fix count of ${itemSentence(dialog.item.name, dialog.item.code, dialog.item.renamed)}` : dialog.kind === 'issue' ? `Issue ${itemSentence(dialog.item.name, dialog.item.code, dialog.item.renamed)}` : `Take back ${itemSentence(dialog.item.name, dialog.item.code, dialog.item.renamed)}`
  const busy = issuing || returning || adding || renaming || counting

  const go = async () => {
    setError(null)
    try {
      if (dialog.kind === 'rename') {
        const newName = name.trim()
        if (!newName) { setError('Please type the new name.'); return }
        await renameItem({ id: dialog.item.id, name: newName }).unwrap()
        onDone(`Renamed to ${newName}. Its code, count and history are unchanged.`)
      } else if (dialog.kind === 'count') {
        if (!/^\d+$/.test(countVal.trim())) { setError('Type the real number in the store, like 50.'); return }
        if (reason.trim().length < 3) { setError('Please say why, in a few words.'); return }
        const r = await setCount({ id: dialog.item.id, count: Number(countVal.trim()), reason: reason.trim() }).unwrap()
        onDone(r.message, r.move_id || undefined)
      } else if (dialog.kind === 'add') {
        const r = await addStock({ name, quantity: Number(qty), kind, location: place || undefined, price_naira: price.trim() || undefined, supplier: supplier.trim() || undefined, invoice: invoice.trim() || undefined, bought_on: boughtOn || undefined }).unwrap()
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
                <TourModalScope><TourTarget id="inv.add_purchase">
                <View style={styles.box}>
                  <Text style={styles.boxTitle}>Purchase details (optional)</Text>
                  <TextInput style={input} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="Price per item, in ₦ (for example 1500)" placeholderTextColor={theme.colors.textSecondary} accessibilityLabel="Price per item in naira" />
                  <TextInput style={input} value={supplier} onChangeText={setSupplier} maxLength={120} placeholder="Supplier (who sold it)" placeholderTextColor={theme.colors.textSecondary} accessibilityLabel="Supplier" />
                  <TextInput style={input} value={invoice} onChangeText={setInvoice} maxLength={60} placeholder="Receipt or invoice number" placeholderTextColor={theme.colors.textSecondary} accessibilityLabel="Receipt number" />
                  <Text style={styles.meta}>Date bought</Text>
                  <DateField value={boughtOn} onChange={setBoughtOn} maxDate={todayWAT()} placeholder="Choose a date" label="Date bought" accessibilityLabel="Date bought" />
                  <Text style={styles.meta}>Only a note for your records. It is not sent to Finance and does not change any count.</Text>
                </View>
                </TourTarget></TourModalScope>
              </>
            )}
            {dialog.kind === 'rename' && (
              <>
                <TextInput style={input} value={name} onChangeText={setName} placeholder="The new name" placeholderTextColor={theme.colors.textSecondary} maxLength={80} accessibilityLabel="New name" />
                <Text style={styles.meta}>Only the name changes. The code, the count and the whole history stay as they are.</Text>
                <View style={styles.more}>
                  <Text style={styles.boxTitle}>Also for this item</Text>
                  {dialog.item.kind === 'counted' ? (
                    <TourModalScope><TourTarget id="inv.count_button">
                    <TouchableOpacity style={styles.moreBtn} onPress={() => onSwitch({ kind: 'count', item: dialog.item })} accessibilityRole="button" accessibilityLabel="Fix count">
                      <Text style={styles.moreBtnText}>Fix count ({dialog.item.on_hand} in the store now)</Text>
                    </TouchableOpacity>
                    </TourTarget></TourModalScope>
                  ) : (
                    <Text style={styles.meta}>This is one single piece with a code, so it is either in the store or not. Use Back when it returns, or tell the Assistant if it is lost or written off.</Text>
                  )}
                  <TouchableOpacity style={styles.moreBtn} onPress={() => setShowBuys((v) => !v)} accessibilityRole="button" accessibilityLabel="Recent purchases">
                    <Text style={styles.moreBtnText}>{showBuys ? 'Hide recent purchases' : 'Recent purchases'}</Text>
                  </TouchableOpacity>
                  {showBuys && (loadingBuys && !purchases ? <ActivityIndicator color={theme.colors.primary} /> : !purchases || purchases.length === 0 ? (
                    <Text style={styles.meta}>No purchase has been noted for this item yet. You can note one when you add stock.</Text>
                  ) : purchases.slice(0, 8).map((p) => (
                    <View key={p.id} style={styles.buy}>
                      <Text style={styles.buyText}>{friendlyDay(p.bought_on) || p.bought_on} · {p.quantity} bought{p.unit_price_kobo ? ` · ${formatKobo(p.unit_price_kobo)} each` : ''}{p.supplier ? ` · ${p.supplier}` : ''}{p.invoice ? ` · receipt ${p.invoice}` : ''}</Text>
                    </View>
                  )))}
                </View>
              </>
            )}
            {dialog.kind === 'count' && (
              <>
                <Text style={styles.sheetTitle}>In the store now: {dialog.item.on_hand}</Text>
                {dialog.item.out > 0 ? <Text style={styles.meta}>{dialog.item.out} more are out with people. They are counted separately.</Text> : null}
                <TextInput style={input} value={countVal} onChangeText={setCountVal} keyboardType="number-pad" placeholder="Real number in the store" placeholderTextColor={theme.colors.textSecondary} accessibilityLabel="Real number in the store" />
                <TextInput style={input} value={reason} onChangeText={setReason} maxLength={240} placeholder="Why? (a few words)" placeholderTextColor={theme.colors.textSecondary} accessibilityLabel="Reason" />
                <View style={styles.wrapRow}>
                  {COUNT_REASONS.map((r) => (
                    <TouchableOpacity key={r} style={[styles.pill, reason === r && styles.chipOn]} onPress={() => setReason(r)} accessibilityRole="button" accessibilityLabel={r}>
                      <Text style={[styles.chipText, reason === r && { color: '#FFFFFF' }]}>{r}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.meta}>This adds a new line to the history; nothing is erased. You can undo it for 10 minutes.</Text>
              </>
            )}
            {dialog.kind !== 'rename' && dialog.kind !== 'count' && !single && <TextInput style={input} value={qty} onChangeText={setQty} keyboardType="number-pad" placeholder="How many?" placeholderTextColor={theme.colors.textSecondary} accessibilityLabel="Quantity" />}
            {dialog.kind !== 'add' && dialog.kind !== 'rename' && dialog.kind !== 'count' && (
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
            <TourModalScope><TourTarget id={dialog.kind === 'add' ? 'inv.add_confirm' : dialog.kind === 'rename' ? 'inv.rename_save' : dialog.kind === 'count' ? 'inv.count_save' : dialog.kind === 'issue' ? 'inv.issue_confirm' : 'inv.return_confirm'}>
            <TouchableOpacity style={[styles.go, busy && { opacity: 0.6 }]} onPress={go} disabled={busy} accessibilityRole="button" accessibilityLabel={title}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.goText}>{dialog.kind === 'add' ? 'Add' : dialog.kind === 'rename' ? 'Save' : dialog.kind === 'count' ? 'Save count' : dialog.kind === 'issue' ? 'Issue it' : 'Take it back'}</Text>}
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
  pill: { height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.card },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  box: { gap: 8, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 10 },
  boxTitle: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, color: theme.colors.textSecondary, textTransform: 'uppercase' },
  more: { gap: 8, borderTopWidth: 1, borderTopColor: theme.colors.border, paddingTop: 12 },
  moreBtn: { height: 44, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.card },
  moreBtnText: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  buy: { borderRadius: 10, backgroundColor: theme.colors.card, padding: 10 },
  buyText: { fontSize: 13, color: theme.colors.text },
  person: { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  personOn: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary + '20' },
  personText: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  error: { color: theme.colors.error, fontWeight: '700' },
  go: { height: 50, borderRadius: 12, backgroundColor: theme.colors.success, alignItems: 'center', justifyContent: 'center' },
  goText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
})

export default ItemsScreen
