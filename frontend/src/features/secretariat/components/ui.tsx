import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Modal, RefreshControl, TextInputProps } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import { useGetSecPeopleQuery } from '../../../state/features/apiSlice'
import type { SecPerson } from '../../../types'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { TutorModalHost } from '../../tutor/TutorModalHost'
import { AppHeader } from '../../shared/components/AppHeader'

// The small building blocks every Secretariat screen shares, so each screen file stays about its own job.
// Plain words everywhere: the owner is not a developer.

export const useSecRole = () => {
  const role = useSelector((s: RootState) => s.auth.selectedRole)
  return { isAdmin: role === 'admin', isSecretary: role === 'secretariat', canWork: role === 'admin' || role === 'secretariat' }
}

export const useDebounced = <T,>(value: T, ms = 300): T => {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export const useSecStyles = () => {
  const theme = useAppTheme()
  return useMemo(() => ({ theme, s: createStyles(theme) }), [theme])
}

type PageProps = {
  title: string
  subtitle?: string
  icon?: keyof typeof Ionicons.glyphMap
  back?: boolean
  refreshing?: boolean
  onRefresh?: () => void
  children: React.ReactNode
}

export const SecPage: React.FC<PageProps> = ({ title, subtitle, icon, back = true, refreshing = false, onRefresh, children }) => (
  <ScreenContainer edges={['top']} scrollable={false}>
    <AppHeader title={title} subtitle={subtitle} icon={icon} showBackButton={back} />
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 12 }}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}
    >
      {children}
    </ScrollView>
  </ScreenContainer>
)

export const Banner: React.FC<{ text?: string | null; tone?: 'good' | 'bad' | 'warn'; onClose?: () => void }> = ({ text, tone = 'good', onClose }) => {
  const { s } = useSecStyles()
  if (!text) return null
  const st = tone === 'bad' ? s.bannerBad : tone === 'warn' ? s.bannerWarn : s.bannerGood
  const tx = tone === 'bad' ? s.bannerBadText : tone === 'warn' ? s.bannerWarnText : s.bannerGoodText
  return (
    <View style={[s.banner, st]}>
      <Text style={[s.bannerText, tx]}>{text}</Text>
      {onClose ? (
        <TouchableOpacity onPress={onClose} accessibilityLabel="Close message"><Ionicons name="close" size={18} color="#374151" /></TouchableOpacity>
      ) : null}
    </View>
  )
}

export const Btn: React.FC<{
  label: string
  onPress: () => void
  tone?: 'primary' | 'success' | 'danger' | 'plain'
  busy?: boolean
  disabled?: boolean
  small?: boolean
  flex?: boolean
}> = ({ label, onPress, tone = 'primary', busy, disabled, small, flex }) => {
  const { theme, s } = useSecStyles()
  const bg = tone === 'success' ? theme.colors.success : tone === 'danger' ? theme.colors.error : tone === 'plain' ? 'transparent' : theme.colors.primary
  return (
    <TouchableOpacity
      style={[s.btn, small && s.btnSmall, { backgroundColor: bg }, tone === 'plain' && s.btnPlain, (busy || disabled) && { opacity: 0.55 }, flex && { flex: 1 }]}
      onPress={onPress}
      disabled={busy || disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {busy ? <ActivityIndicator color={tone === 'plain' ? theme.colors.text : '#FFFFFF'} /> : <Text style={[s.btnText, tone === 'plain' && { color: theme.colors.text }]}>{label}</Text>}
    </TouchableOpacity>
  )
}

export const Chips: React.FC<{ options: [string, string][]; value: string; onChange: (v: string) => void }> = ({ options, value, onChange }) => {
  const { s } = useSecStyles()
  return (
    <View style={s.chipRow}>
      {options.map(([k, l]) => (
        <TouchableOpacity key={k || 'none'} style={[s.chip, value === k && s.chipOn]} onPress={() => onChange(k)} accessibilityRole="button" accessibilityLabel={l}>
          <Text style={[s.chipText, value === k && { color: '#FFFFFF' }]}>{l}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
}

export const Field: React.FC<TextInputProps & { label?: string }> = ({ label, style, ...rest }) => {
  const { theme, s } = useSecStyles()
  return (
    <View style={{ gap: 4 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={theme.colors.textSecondary}
        accessibilityLabel={label || rest.placeholder}
        style={[s.input, rest.multiline && { height: undefined, minHeight: 96, paddingTop: 10, textAlignVertical: 'top' }, style]}
        {...rest}
      />
    </View>
  )
}

export const Empty: React.FC<{ text: string }> = ({ text }) => {
  const { s } = useSecStyles()
  return <Text style={s.empty}>{text}</Text>
}

export const Loading: React.FC = () => {
  const { theme } = useSecStyles()
  return <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 30 }} />
}

export const SectionTitle: React.FC<{ text: string }> = ({ text }) => {
  const { s } = useSecStyles()
  return <Text style={s.group}>{text}</Text>
}

export const Sheet: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => {
  const { theme, s } = useSecStyles()
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <TutorModalHost>
      <View style={s.overlay}>
        <View style={s.sheet}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Close"><Ionicons name="close" size={24} color={theme.colors.text} /></TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 12 }}>{children}</ScrollView>
        </View>
      </View>
      </TutorModalHost>
    </Modal>
  )
}

/** Asks for a reason (or an optional note) before doing something. Used for every "withdraw", "cancel", "send back". */
export const ReasonSheet: React.FC<{
  title: string
  label: string
  confirmLabel: string
  required?: boolean
  tone?: 'primary' | 'success' | 'danger'
  busy?: boolean
  error?: string | null
  onConfirm: (text: string) => void
  onClose: () => void
}> = ({ title, label, confirmLabel, required = true, tone = 'danger', busy, error, onConfirm, onClose }) => {
  const { s } = useSecStyles()
  const [text, setText] = useState('')
  const [local, setLocal] = useState<string | null>(null)
  return (
    <Sheet title={title} onClose={onClose}>
      <Field label={label} value={text} onChangeText={setText} multiline placeholder={required ? 'Write a short reason' : 'Optional'} />
      {(local || error) ? <Text style={s.error}>{local || error}</Text> : null}
      <Btn
        label={confirmLabel}
        tone={tone}
        busy={busy}
        onPress={() => {
          if (required && !text.trim()) { setLocal('Please write a reason first.'); return }
          setLocal(null)
          onConfirm(text.trim())
        }}
      />
    </Sheet>
  )
}

/** Type a name, tap to choose. Search is done by the server (typo tolerant). */
export const PersonPicker: React.FC<{
  selected: SecPerson[]
  onChange: (people: SecPerson[]) => void
  multi?: boolean
  placeholder?: string
}> = ({ selected, onChange, multi = true, placeholder = 'Type a name to find a person' }) => {
  const { theme, s } = useSecStyles()
  const [q, setQ] = useState('')
  const dq = useDebounced(q.trim(), 250)
  const { data: found = [], isFetching } = useGetSecPeopleQuery(dq, { skip: dq.length < 2 })
  const chosen = new Set(selected.map((p) => p.id))
  const pick = (p: SecPerson) => {
    if (chosen.has(p.id)) return
    onChange(multi ? [...selected, p] : [p])
    setQ('')
  }
  return (
    <View style={{ gap: 8 }}>
      {selected.length > 0 && (
        <View style={s.chipRow}>
          {selected.map((p) => (
            <TouchableOpacity key={p.id} style={[s.chip, s.chipOn, { flexDirection: 'row', gap: 6, paddingHorizontal: 10 }]} onPress={() => onChange(selected.filter((x) => x.id !== p.id))} accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`}>
              <Text style={[s.chipText, { color: '#FFFFFF' }]}>{p.name}</Text>
              <Ionicons name="close" size={14} color="#FFFFFF" />
            </TouchableOpacity>
          ))}
        </View>
      )}
      <Field value={q} onChangeText={setQ} placeholder={placeholder} autoCapitalize="none" autoCorrect={false} />
      {dq.length >= 2 && (
        <View style={{ gap: 6 }}>
          {isFetching && found.length === 0 ? <ActivityIndicator color={theme.colors.primary} /> : null}
          {found.filter((p) => !chosen.has(p.id)).slice(0, 6).map((p) => (
            <TouchableOpacity key={p.id} style={s.person} onPress={() => pick(p)} accessibilityRole="button" accessibilityLabel={`Choose ${p.name}`}>
              <Text style={s.personText}>{p.name} <Text style={{ color: theme.colors.textSecondary }}>@{p.user_name}</Text></Text>
            </TouchableOpacity>
          ))}
          {!isFetching && found.length === 0 ? <Text style={s.hint}>Nobody found with that name.</Text> : null}
        </View>
      )}
    </View>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 6 },
  title: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  line: { fontSize: 13, color: theme.colors.text },
  meta: { fontSize: 12, color: theme.colors.textSecondary },
  group: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, color: theme.colors.textSecondary, textTransform: 'uppercase', marginTop: 6 },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  hint: { fontSize: 12, color: theme.colors.textSecondary },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, paddingVertical: 28, paddingHorizontal: 24 },
  error: { color: theme.colors.error, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, paddingHorizontal: 12, color: theme.colors.text, fontSize: 14 },
  btn: { height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnSmall: { height: 38, borderRadius: 10, paddingHorizontal: 12 },
  btnPlain: { borderWidth: 1, borderColor: theme.colors.border },
  btnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 38, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.card, paddingHorizontal: 14 },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: theme.colors.text },
  person: { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
  personText: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, padding: 12 },
  bannerText: { flex: 1, fontSize: 13, fontWeight: '700' },
  bannerGood: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  bannerGoodText: { color: '#064E3B' },
  bannerBad: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  bannerBadText: { color: '#991B1B' },
  bannerWarn: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  bannerWarnText: { color: '#92400E' },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { maxHeight: '88%', backgroundColor: theme.colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text, flex: 1 },
  tile: { width: '47%', backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: theme.colors.border },
  tileIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  tileTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  tileSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  body: { fontSize: 14, lineHeight: 21, color: theme.colors.text },
})
