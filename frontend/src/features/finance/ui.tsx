import { TourTarget } from '../tutor/TourTarget'
import { TutorModalHost } from '../tutor/TutorModalHost'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ActivityIndicator, Modal, ScrollView, TextInputProps } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useAppTheme } from '../../theme/useAppTheme'
import { SecPage, Banner } from '../secretariat/components/ui'
import { parseNairaToKobo, formatKobo, koboToPlain, AMOUNT_HELP } from './money'
import { financeApi, FinAccount, FinCategory, FinEntry, FinProject } from './financeApi'
import { FinanceGate } from './FinanceGate'

// The small building blocks every Finance screen shares. Plain words, 44px or bigger touch targets, dark and light.
// Money is always shown through money.ts (formatKobo) and typed through MoneyInput (parseNairaToKobo).

// Every Finance page sits behind the seat gate: it opens only on the registered Finance phone (see FinanceGate.tsx).
export const FinPage: typeof SecPage = (props) => <FinanceGate><SecPage {...props} /></FinanceGate>
export { Banner }

export const useFin = () => {
  const theme = useAppTheme()
  return useMemo(() => ({ theme, s: createStyles(theme) }), [theme])
}

export const errText = (e: unknown, fallback = 'That did not work. Please try again.'): string =>
  (e instanceof Error && e.message) ? e.message : fallback

// ---- Nigerian time (the phone's own clock is not trusted)
const pad = (n: number) => String(n).padStart(2, '0')
const wat = (d = new Date()) => new Date(d.getTime() + 3600000)
export const todayDay = (): string => { const d = wat(); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` }
export const thisMonth = (): string => todayDay().slice(0, 7)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthLabel = (ym?: string): string => {
  const m = /^(\d{4})-(\d{2})$/.exec(ym || '')
  return m ? `${MONTHS[Number(m[2]) - 1] || m[2]} ${m[1]}` : (ym || '')
}
export const plainDay = (ymd?: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || '')
  return m ? `${Number(m[3])} ${MON3[Number(m[2]) - 1] || m[2]} ${m[1]}` : (ymd || '')
}
export const whenLabel = (iso?: string): string => {
  if (!iso) return ''
  const t = new Date(iso)
  if (isNaN(t.getTime())) return iso
  const d = wat(t)
  return `${d.getUTCDate()} ${MON3[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}
export const recentMonths = (n = 12): string[] => {
  const [y, mo] = thisMonth().split('-').map(Number)
  const out: string[] = []
  for (let i = 0; i < n; i++) { const t = y * 12 + (mo - 1) - i; out.push(`${Math.floor(t / 12)}-${pad((t % 12) + 1)}`) }
  return out
}
export const nextMonth = (): string => {
  const [y, m] = thisMonth().split('-').map(Number)
  const t = y * 12 + m
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`
}
export const monthRange = (ym: string): { from: string; to: string } => {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${ym}-01`, to: `${ym}-${pad(last)}` }
}

// ---- loading from the server
export function useLoad<T>(fn: () => Promise<T>, deps: React.DependencyList) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const seq = useRef(0)
  const reload = useCallback(() => {
    const mine = ++seq.current
    setLoading(true); setError('')
    fn()
      .then((d) => { if (mine === seq.current) setData(d) })
      .catch((e) => { if (mine === seq.current) setError(errText(e, 'Could not load this. Please try again.')) })
      .finally(() => { if (mine === seq.current) setLoading(false) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => { reload() }, [reload])
  return { data, loading, error, reload }
}

export function useLookups(includeInactive = false) {
  const { data, loading, error, reload } = useLoad(async () => {
    const [accounts, categories, projects] = await Promise.all([
      financeApi.accounts(includeInactive), financeApi.categories(undefined, includeInactive), financeApi.projects(includeInactive),
    ])
    return { accounts, categories, projects }
  }, [includeInactive])
  const accounts: FinAccount[] = data?.accounts ?? []
  const categories: FinCategory[] = data?.categories ?? []
  const projects: FinProject[] = data?.projects ?? []
  return {
    accounts: includeInactive ? accounts : accounts.filter((a) => a.active),
    incomeCategories: categories.filter((c) => c.kind === 'income' && (includeInactive || c.active)),
    expenseCategories: categories.filter((c) => c.kind === 'expense' && (includeInactive || c.active)),
    allCategories: categories,
    projects: includeInactive ? projects : projects.filter((p) => p.active),
    loading, error, reload,
  }
}

/** Stops a button being pressed twice: while one action runs, a second press is ignored. */
export function useOnce() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const run = useCallback(async (fn: () => Promise<void>) => {
    if (running.current) return
    running.current = true; setBusy(true)
    try { await fn() } finally { running.current = false; setBusy(false) }
  }, [])
  return { busy, run }
}

/** Shows loading, the server's error with Try again, or the content. */
export function Async<T>({ state, children }: { state: { data: T | null; loading: boolean; error: string; reload: () => void }; children: (d: T) => React.ReactNode }) {
  const { s, theme } = useFin()
  if (state.loading && !state.data) return <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 30 }} />
  if (state.error && !state.data) {
    return (
      <View style={[s.banner, s.bannerBad]}>
        <Text style={[s.bannerText, { color: '#991B1B' }]}>{state.error}</Text>
        <TouchableOpacity onPress={state.reload} style={s.retry} accessibilityRole="button" accessibilityLabel="Try again"><Text style={s.retryText}>Try again</Text></TouchableOpacity>
      </View>
    )
  }
  if (!state.data) return null
  return <>{children(state.data)}</>
}

// ---- pieces
export const Card: React.FC<{ title?: string; tone?: 'plain' | 'amber' | 'green'; children: React.ReactNode }> = ({ title, tone = 'plain', children }) => {
  const { s } = useFin()
  return (
    <View style={[s.card, tone === 'amber' && { borderColor: '#F59E0B' }, tone === 'green' && { borderColor: '#10B981' }]}>
      {title ? <Text style={s.cardTitle}>{title}</Text> : null}
      {children}
    </View>
  )
}

export const Empty: React.FC<{ text: string }> = ({ text }) => { const { s } = useFin(); return <Text style={s.empty}>{text}</Text> }
export const Muted: React.FC<{ text: string }> = ({ text }) => { const { s } = useFin(); return <Text style={s.hint}>{text}</Text> }
export const Group: React.FC<{ text: string }> = ({ text }) => { const { s } = useFin(); return <Text style={s.group}>{text}</Text> }
export const Err: React.FC<{ text?: string | null }> = ({ text }) => { const { s } = useFin(); return text ? <Text style={s.error} accessibilityRole="alert">{text}</Text> : null }

export const Pill: React.FC<{ text: string; tone?: 'green' | 'red' | 'amber' | 'blue' | 'gray' }> = ({ text, tone = 'gray' }) => {
  const c = { green: ['#D1FAE5', '#065F46'], red: ['#FEE2E2', '#991B1B'], amber: ['#FEF3C7', '#92400E'], blue: ['#DBEAFE', '#1E40AF'], gray: ['#E5E7EB', '#374151'] }[tone]
  return <View style={{ backgroundColor: c[0], borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ color: c[1], fontSize: 11, fontWeight: '800', textTransform: 'uppercase' }}>{text}</Text></View>
}

export const Btn: React.FC<{ label: string; onPress: () => void; tone?: 'primary' | 'success' | 'danger' | 'plain'; busy?: boolean; disabled?: boolean; small?: boolean; flex?: boolean }> = ({ label, onPress, tone = 'primary', busy, disabled, small, flex }) => {
  const { theme, s } = useFin()
  const bg = tone === 'success' ? theme.colors.success : tone === 'danger' ? theme.colors.error : tone === 'plain' ? 'transparent' : theme.colors.primary
  return (
    <TouchableOpacity
      style={[s.btn, small && s.btnSmall, { backgroundColor: bg }, tone === 'plain' && s.btnPlain, (busy || disabled) && { opacity: 0.55 }, flex && { flex: 1 }]}
      onPress={onPress} disabled={busy || disabled} accessibilityRole="button" accessibilityLabel={label}>
      {busy ? <ActivityIndicator color={tone === 'plain' ? theme.colors.text : '#FFFFFF'} /> : <Text style={[s.btnText, tone === 'plain' && { color: theme.colors.text }]}>{label}</Text>}
    </TouchableOpacity>
  )
}

export const Field: React.FC<TextInputProps & { label?: string; hint?: string }> = ({ label, hint, style, ...rest }) => {
  const { theme, s } = useFin()
  return (
    <View style={{ gap: 4 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={theme.colors.textSecondary} accessibilityLabel={label || rest.placeholder}
        style={[s.input, rest.multiline && { height: undefined, minHeight: 88, paddingTop: 10, textAlignVertical: 'top' }, style]} {...rest} />
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  )
}

/** A box for an amount in naira. Shows the amount back as it will be recorded, or the plain refusal sentence. */
export const MoneyInput: React.FC<{ label: string; value: string; onChange: (v: string) => void; hint?: string; allowZero?: boolean }> = ({ label, value, onChange, hint, allowZero }) => {
  const { s } = useFin()
  const p = value.trim() ? parseNairaToKobo(value, { allowZero }) : null
  return (
    <View style={{ gap: 4 }}>
      <Field label={label} value={value} onChangeText={onChange} keyboardType="decimal-pad" placeholder="e.g. 15000 or 15,000.50" autoCorrect={false} autoCapitalize="none" />
      {p && !p.ok ? <Text style={s.error}>{p.message}</Text> : p && p.ok ? <Text style={[s.hint, { color: '#047857', fontWeight: '700' }]}>{formatKobo(p.kobo)}</Text> : hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  )
}

/** Reads an amount for sending: plain naira text built from whole kobo. Throws the plain refusal sentence. */
export function readAmount(text: string, opts: { allowZero?: boolean } = {}): { kobo: number; plain: string } {
  const p = parseNairaToKobo(text, opts)
  if (!p.ok) throw new Error(p.message || AMOUNT_HELP)
  return { kobo: p.kobo, plain: koboToPlain(p.kobo) }
}

export const Chips: React.FC<{ options: [string, string][]; value: string; onChange: (v: string) => void }> = ({ options, value, onChange }) => {
  const { s } = useFin()
  return (
    <View style={s.chipRow}>
      {options.map(([k, l]) => (
        <TouchableOpacity key={k || 'none'} style={[s.chip, value === k && s.chipOn]} onPress={() => onChange(k)} accessibilityRole="button" accessibilityLabel={l} accessibilityState={{ selected: value === k }}>
          <Text style={[s.chipText, value === k && { color: '#FFFFFF' }]}>{l}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
}

export const Sheet: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => {
  const { theme, s } = useFin()
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <TutorModalHost>
      <View style={s.overlay}>
        <View style={s.sheet}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Close" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={24} color={theme.colors.text} /></TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 12 }}>{children}</ScrollView>
        </View>
      </View>
      </TutorModalHost>
    </Modal>
  )
}

/** A button that shows the chosen option; tapping opens a list to choose from. */
export const OptionPicker: React.FC<{ label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; placeholder?: string }> = ({ label, value, options, onChange, placeholder = 'Choose' }) => {
  const { theme, s } = useFin()
  const [open, setOpen] = useState(false)
  const chosen = options.find((o) => o.value === value)
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.label}>{label}</Text>
      <TouchableOpacity style={[s.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label}: ${chosen?.label ?? placeholder}`}>
        <Text style={{ color: chosen ? theme.colors.text : theme.colors.textSecondary, fontSize: 14, flex: 1 }} numberOfLines={1}>{chosen?.label ?? placeholder}</Text>
        <Ionicons name="chevron-down" size={18} color={theme.colors.textSecondary} />
      </TouchableOpacity>
      {open && (
        <Sheet title={label} onClose={() => setOpen(false)}>
          {options.map((o) => (
            <TouchableOpacity key={o.value || 'none'} style={[s.option, o.value === value && { borderColor: theme.colors.primary }]} onPress={() => { onChange(o.value); setOpen(false) }} accessibilityRole="button" accessibilityLabel={o.label}>
              <Text style={s.optionText}>{o.label}</Text>
              {o.value === value ? <Ionicons name="checkmark" size={20} color={theme.colors.primary} /> : null}
            </TouchableOpacity>
          ))}
        </Sheet>
      )}
    </View>
  )
}

/** One sentence to read and Yes / Not now. Used before every payment, transfer and month close. Guarded against double taps. */
export const ConfirmSheet: React.FC<{ title: string; text: string; detail?: string; confirm: string; tone?: 'primary' | 'success' | 'danger'; onClose: () => void; onConfirm: () => Promise<void> }> = ({ title, text, detail, confirm, tone = 'primary', onClose, onConfirm }) => {
  const { s } = useFin()
  const { busy, run } = useOnce()
  const [error, setError] = useState<string | null>(null)
  return (
    <Sheet title={title} onClose={busy ? () => undefined : onClose}>
      <Text style={[s.line, { fontSize: 16, fontWeight: '700' }]}>{text}</Text>
      {detail ? <Text style={s.hint}>{detail}</Text> : null}
      <Err text={error} />
      <Btn label={confirm} tone={tone} busy={busy} onPress={() => run(async () => { setError(null); try { await onConfirm() } catch (e) { setError(errText(e)) } })} />
      <Btn label="Not now" tone="plain" disabled={busy} onPress={onClose} />
    </Sheet>
  )
}

/** Asks for a reason before doing something (3 to 200 letters), with quick chips. */
export const ReasonSheet: React.FC<{ title: string; label: string; confirm: string; sentence?: string; chips?: string[]; tone?: 'primary' | 'success' | 'danger'; onClose: () => void; onSubmit: (text: string) => Promise<void> }> = ({ title, label, confirm, sentence, chips, tone = 'danger', onClose, onSubmit }) => {
  const { s } = useFin()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useOnce()
  const go = () => run(async () => {
    const t = text.trim()
    if (t.length < 3) { setError('Please write a reason of at least 3 letters.'); return }
    if (t.length > 200) { setError('Please keep the reason to 200 letters or fewer.'); return }
    setError(null)
    try { await onSubmit(t); onClose() } catch (e) { setError(errText(e)) }
  })
  return (
    <Sheet title={title} onClose={busy ? () => undefined : onClose}>
      {sentence ? <Text style={[s.line, { fontWeight: '700' }]}>{sentence}</Text> : null}
      {chips ? <View style={s.chipRow}>{chips.map((c) => (
        <TouchableOpacity key={c} style={s.chip} onPress={() => setText(c)} accessibilityRole="button" accessibilityLabel={c}><Text style={s.chipText}>{c}</Text></TouchableOpacity>
      ))}</View> : null}
      <Field label={label} value={text} onChangeText={setText} multiline maxLength={200} hint={`${text.trim().length}/200`} />
      <Err text={error} />
      <Btn label={confirm} tone={tone} busy={busy} onPress={go} />
    </Sheet>
  )
}

export const KIND_WORDS: Record<string, string> = {
  opening: 'Opening balance', income: 'Money in', expense: 'Payment', transfer_in: 'Transfer in', transfer_out: 'Transfer out',
  reversal: 'Reversal', advance: 'Advance', advance_return: 'Advance returned',
}
export const kindWord = (k: string): string => KIND_WORDS[k] || k
export const ACCOUNT_TYPES: [string, string][] = [['cash', 'Cash'], ['bank', 'Bank'], ['petty', 'Petty cash'], ['fund', 'Named fund']]
export const METHODS: [string, string][] = [['cash', 'Cash'], ['transfer', 'Bank transfer'], ['other', 'Other']]

/** One ledger line, written the same way on every screen. */
export const EntryCard: React.FC<{ e: FinEntry; children?: React.ReactNode }> = ({ e, children }) => {
  const { s } = useFin()
  const isIn = e.direction === 'in'
  const who = e.counterparty || (e.kind === 'opening' ? 'Opening balance' : e.kind.startsWith('transfer') ? 'Transfer' : e.kind === 'reversal' ? 'Reversal' : kindWord(e.kind))
  return (
    <View style={[s.card, e.reversed && { opacity: 0.75 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[s.cardTitle, e.reversed && { textDecorationLine: 'line-through' }]}>{who}</Text>
          <View style={s.chipRow}>
            <Pill text={kindWord(e.kind)} tone={e.kind === 'reversal' ? 'amber' : isIn ? 'green' : 'gray'} />
            {e.reversed ? <Pill text="Reversed" tone="amber" /> : null}
            {e.receipt_missing ? <Pill text="Receipt missing" tone="red" /> : null}
            {e.receipt_number ? <TourTarget id="fin.receipt_number"><Pill text={e.receipt_number} tone="blue" /></TourTarget> : null}
          </View>
          <Text style={s.meta}>{plainDay(e.occurred_on || e.created_at?.slice(0, 10))} · {e.account_name || 'Account'}{e.category_name ? ` · ${e.category_name}` : ''}{e.project_name ? ` · ${e.project_name}` : ''}</Text>
          {e.note || e.reference ? <Text style={s.line}>{e.note}{e.note && e.reference ? ' - ' : ''}{e.reference ? `Ref: ${e.reference}` : ''}</Text> : null}
          {e.receipt_missing && e.receipt_due_on ? <Text style={[s.meta, { color: '#B91C1C', fontWeight: '700' }]}>Receipt due by {plainDay(e.receipt_due_on)}</Text> : null}
          {e.created_by_name ? <Text style={s.meta}>Recorded by {e.created_by_name}</Text> : null}
        </View>
        <Text style={[s.amount, isIn && { color: '#047857' }]}>{isIn ? '+' : '-'}{e.amount}</Text>
      </View>
      {children}
    </View>
  )
}

/** Previous / Next with "Page 2 of 7". */
export const Pager: React.FC<{ page: number; limit: number; total: number; onPage: (p: number) => void }> = ({ page, limit, total, onPage }) => {
  const { s } = useFin()
  const pages = Math.max(1, Math.ceil(total / Math.max(1, limit)))
  if (pages <= 1) return null
  return (
    <View style={s.row}>
      <Btn label="Previous" tone="plain" small disabled={page <= 1} onPress={() => onPage(page - 1)} />
      <Text style={[s.label, { flex: 1, textAlign: 'center' }]}>Page {page} of {pages}</Text>
      <Btn label="Next" tone="plain" small disabled={page >= pages} onPress={() => onPage(page + 1)} />
    </View>
  )
}

/** Progress bar for a budget: green under 80%, amber to 100%, red when overspent. */
export const PercentBar: React.FC<{ percent: number }> = ({ percent }) => {
  const w = Math.max(0, Math.min(100, Math.round(percent || 0)))
  const color = percent > 100 ? '#DC2626' : percent >= 80 ? '#F59E0B' : '#10B981'
  return (
    <View style={{ height: 12, borderRadius: 6, backgroundColor: '#E5E7EB', overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityLabel={`${percent} percent used`}>
      <View style={{ width: `${w}%`, height: '100%', backgroundColor: color }} />
    </View>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  line: { fontSize: 13, color: theme.colors.text },
  meta: { fontSize: 12, color: theme.colors.textSecondary },
  amount: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  group: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, color: theme.colors.textSecondary, textTransform: 'uppercase', marginTop: 6 },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  hint: { fontSize: 12, color: theme.colors.textSecondary },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, paddingVertical: 28, paddingHorizontal: 24 },
  error: { color: theme.colors.error, fontWeight: '700', fontSize: 13 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: { minHeight: 48, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, paddingHorizontal: 12, color: theme.colors.text, fontSize: 14, justifyContent: 'center' },
  btn: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnSmall: { minHeight: 44, borderRadius: 10, paddingHorizontal: 12 },
  btnPlain: { borderWidth: 1, borderColor: theme.colors.border },
  btnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  chip: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.card, paddingHorizontal: 14 },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  optionText: { fontSize: 14, fontWeight: '700', color: theme.colors.text, flex: 1 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, padding: 12 },
  bannerText: { flex: 1, fontSize: 13, fontWeight: '700' },
  bannerBad: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  retry: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center' },
  retryText: { color: '#FFFFFF', fontWeight: '800' },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { maxHeight: '90%', backgroundColor: theme.colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text, flex: 1 },
  tile: { width: '47%', backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: theme.colors.border },
  tileIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  tileTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  tileSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
})
