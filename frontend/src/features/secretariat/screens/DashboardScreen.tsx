import React, { useState } from 'react'
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import { useGetSecBriefQuery, useSearchSecRecordsQuery } from '../../../state/features/apiSlice'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { GuideCard } from '../../shared/components/AttendanceCard'
import { SecretariatForYouCard } from '../../shared/components/SecretariatForYouCard'
import { Empty, Field, Loading, SectionTitle, useDebounced, useSecRole, useSecStyles } from '../components/ui'
import { dueText, fmtWhen } from '../utils'

// The morning view: today's meetings, what is late, letters ready to send, what needs a reply,
// anything the system noticed, and a search box ("Ask the records") that looks through everything filed.
// This is the Secretary's own screen (the Admin has no Secretariat management screens).

const kindWord: Record<string, string> = {
  decision: 'Decision', minutes: 'Minutes', action: 'Action', letter: 'Letter', circular: 'Circular', memo: 'Memo',
  notice: 'Notice', register: 'Letter book', library: 'Library', meeting: 'Meeting',
}
const kindScreen: Record<string, string> = {
  decision: 'secMinutes', minutes: 'secMinutes', action: 'secActions', letter: 'secLetters', circular: 'secLetters', memo: 'secLetters',
  notice: 'secNotices', register: 'secRegister', library: 'secLibrary', meeting: 'secMeetings',
}

const go = (screen: string) => router.push(`/(app)/${screen}` as any)

const SecretariatDashboard = () => {
  const theme = useAppTheme()
  const { s } = useSecStyles()
  const styles = createStyles(theme)
  const { isAdmin } = useSecRole()
  const { user } = useSelector((state: RootState) => state.auth)
  const { data: b, isLoading, isFetching, refetch } = useGetSecBriefQuery(undefined, { pollingInterval: 60000, skipPollingIfUnfocused: true })
  const [q, setQ] = useState('')
  const dq = useDebounced(q.trim(), 400)
  const { data: hits = [], isFetching: searching } = useSearchSecRecordsQuery(dq, { skip: dq.length < 2 })

  const tile = (icon: keyof typeof Ionicons.glyphMap, color: string, title: string, sub: string, screen: string) => (
    <TouchableOpacity key={screen} style={s.tile} onPress={() => go(screen)} accessibilityRole="button" accessibilityLabel={`${title} - ${sub}`}>
      <View style={[s.tileIcon, { backgroundColor: color }]}><Ionicons name={icon} size={24} color="#FFFFFF" /></View>
      <Text style={s.tileTitle}>{title}</Text>
      <Text style={s.tileSub}>{sub}</Text>
    </TouchableOpacity>
  )

  const block = (title: string, tone: string | undefined, lines: React.ReactNode[], onPress?: () => void) =>
    lines.length === 0 ? null : (
      <TouchableOpacity activeOpacity={onPress ? 0.7 : 1} onPress={onPress} style={[s.card, tone ? { borderColor: tone } : null]} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={title}>
        <Text style={[s.title, tone ? { color: tone } : null]}>{title}</Text>
        {lines}
      </TouchableOpacity>
    )

  const nothing = b && [b.meetings_today, b.meetings_soon, b.actions_due, b.actions_overdue, b.actions_without_owner, b.letters_awaiting_approval,
    b.drafts, b.replies_awaited, b.notices_with_unread, b.operations_starting, b.things_noticed].every((x) => !x || x.length === 0)

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Secretariat" subtitle={isAdmin ? 'Meetings, minutes and letters' : 'Secretary'} icon="documents" userAvatar={user?.avatar} showBackButton={isAdmin} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 12 }} onScrollEndDrag={() => refetch()}>
        <View style={s.card}>
          <Text style={styles.greeting}>{b?.greeting || 'Good day.'}</Text>
          {isFetching && !isLoading ? <Text style={s.meta}>Updating...</Text> : null}
        </View>

        <View style={{ gap: 8 }}>
          <Field label="Ask the records" value={q} onChangeText={setQ} placeholder="e.g. what did we decide about the Lekki gate" autoCapitalize="none" autoCorrect={false} />
          {dq.length >= 2 && (
            <View style={{ gap: 8 }}>
              {searching && hits.length === 0 ? <Loading /> : null}
              {!searching && hits.length === 0 ? <Text style={s.hint}>Nothing found. Try fewer or different words.</Text> : null}
              {hits.map((h, i) => (
                <TouchableOpacity key={`${h.kind}${h.id}${i}`} style={s.card} onPress={() => go(kindScreen[h.kind] || 'secHome')} accessibilityRole="button" accessibilityLabel={`${kindWord[h.kind] || h.kind}: ${h.title}`}>
                  <Text style={s.meta}>{(kindWord[h.kind] || h.kind).toUpperCase()}{h.ref ? `  ·  ${h.ref}` : ''}{h.when ? `  ·  ${h.when}` : ''}</Text>
                  <Text style={s.title}>{h.title}</Text>
                  {h.snippet ? <Text style={s.line} numberOfLines={3}>{h.snippet}</Text> : null}
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {isLoading ? <Loading /> : null}
        {b && nothing ? <Empty text="All clear. Nothing needs attention right now." /> : null}

        {b && (
          <>
            {block('Letters ready to send', theme.colors.warning,
              b.letters_awaiting_approval.map((d) => <Text key={d.id} style={s.line}>• {d.subject}{d.to ? ` (to ${d.to})` : ''}</Text>), () => go('secLetters'))}
            {block('Late actions', theme.colors.error,
              b.actions_overdue.map((a) => <Text key={a.id} style={s.line}>• {a.text} - {a.owner_name || 'nobody yet'} ({dueText(a)})</Text>), () => go('secActions'))}
            {block('Meetings today', undefined,
              b.meetings_today.map((m) => <Text key={m.id} style={s.line}>• {m.title} at {fmtWhen(m.starts_at)}{m.venue ? `, ${m.venue}` : ''} ({m.coming} coming, {m.cannot} cannot, {m.pending} not answered)</Text>), () => go('secMeetings'))}
            {block('Meetings in the next 7 days', undefined,
              b.meetings_soon.map((m) => <Text key={m.id} style={s.line}>• {m.title} - {fmtWhen(m.starts_at)}</Text>), () => go('secMeetings'))}
            {block('Actions due soon', theme.colors.warning,
              b.actions_due.map((a) => <Text key={a.id} style={s.line}>• {a.text} - {a.owner_name || 'nobody yet'} ({dueText(a)})</Text>), () => go('secActions'))}
            {block('Actions with nobody to do them', theme.colors.warning,
              b.actions_without_owner.map((a) => <Text key={a.id} style={s.line}>• {a.text}</Text>), () => go('secActions'))}
            {block('Replies still awaited', undefined,
              b.replies_awaited.map((r) => <Text key={r.id} style={s.line}>• {r.ref_code} {r.party}: {r.subject}{r.reply_late ? ' (late)' : ''}</Text>), () => go('secRegister'))}
            {block('Drafts not sent yet', undefined,
              b.drafts.map((d) => <Text key={d.id} style={s.line}>• {d.subject}</Text>), () => go('secLetters'))}
            {block('Notices not read by everyone', undefined,
              b.notices_with_unread.map((n) => <Text key={n.id} style={s.line}>• {n.title} - read by {n.read_count ?? 0} of {n.total ?? 0}</Text>), () => go('secNotices'))}
            {block('Operations starting soon', undefined,
              b.operations_starting.map((t, i) => <Text key={i} style={s.line}>• {t}</Text>), () => go('secOperationFile'))}
            {block('What matters most (in this order)', theme.colors.error, (b.priorities ?? []).map((p, i) => (
              <View key={i} style={{ gap: 2 }}>
                <Text style={[s.line, { fontWeight: '800' }]}>{i + 1}. {p.title}</Text>
                <Text style={s.meta}>{p.why}</Text>
              </View>
            )))}
            {block('What keeps slipping', theme.colors.warning, (b.patterns ?? []).map((p, i) => <Text key={i} style={s.line}>• {p.text}</Text>))}
            {block('Things I noticed', theme.colors.info, b.things_noticed.map((t, i) => <Text key={i} style={s.line}>• {t}</Text>))}
          </>
        )}

        <SectionTitle text="Open" />
        <View style={styles.grid}>
          {tile('calendar-outline', theme.colors.info, 'Meetings', 'Plan and invite', 'secMeetings')}
          {tile('create-outline', theme.colors.success, 'Minutes', 'Write and file', 'secMinutes')}
          {tile('checkbox-outline', theme.colors.warning, 'Actions', 'Who does what by when', 'secActions')}
          {tile('mail-outline', theme.colors.primary, 'Letters', 'Write and send', 'secLetters')}
          {tile('megaphone-outline', '#EC4899', 'Notices', 'Notice with a read list', 'secNotices')}
          {tile('radio-outline', '#EF4444', 'Announce to everyone', "A message in everyone's messages", 'secAnnounce')}
          {tile('journal-outline', '#8B5CF6', 'Letter book', 'Letters in and out', 'secRegister')}
          {tile('library-outline', '#0EA5E9', 'Library', 'Policies and orders', 'secLibrary')}
          {tile('checkmark-done-outline', '#14B8A6', 'Attendance', 'People, operations, roll calls', 'secAttendance')}
          {tile('albums-outline', '#F97316', 'Matters', 'Everything about one subject', 'secMatters')}
          {tile('folder-open-outline', '#64748B', 'Operation file', 'The pack for an operation', 'secOperationFile')}
        </View>

        <View style={{ marginHorizontal: -20 }}>
          <SecretariatForYouCard />
        </View>
        {!isAdmin ? <View style={{ marginHorizontal: -20 }}><GuideCard /></View> : null}
      </ScrollView>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  greeting: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
})

export default SecretariatDashboard
