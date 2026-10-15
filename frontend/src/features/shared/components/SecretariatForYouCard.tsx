import React, { useState } from 'react'
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useAppTheme } from '../../../theme/useAppTheme'
import { TourTarget } from '../../tutor/TourTarget'
import { useGetMySecActionsQuery, useGetSecInvitationsQuery, useGetMySecNoticesQuery, useGetMySecSummaryQuery } from '../../../state/features/apiSlice'
import { InvitationRow, MyActionRow, NoticeRow } from '../../secretariat/components/MyWorkRows'
import { Banner } from '../../secretariat/components/ui'

// "For you" on every home screen: actions given to this person (late ones first), meetings they have not
// answered yet, notices they have not read, and a way to the Library. It hides itself when there is nothing
// for the person, and says nothing at all if the server cannot be reached.
const SHOW = 3
const CARD_INSET = { left: 20, right: 20, bottom: 24 }

export const SecretariatForYouCard: React.FC = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const opts = { pollingInterval: 120000, skipPollingIfUnfocused: true }
  const actions = useGetMySecActionsQuery(undefined, opts)
  const invites = useGetSecInvitationsQuery(undefined, opts)
  const notices = useGetMySecNoticesQuery(undefined, opts)
  const summary = useGetMySecSummaryQuery(undefined, opts)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)

  const open = (actions.data ?? [])
    .filter((a) => a.status === 'open')
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (b.days_overdue ?? 0) - (a.days_overdue ?? 0))
  const toAnswer = (invites.data ?? []).filter((m) => m.status === 'planned' && m.my_reply !== 'coming' && m.my_reply !== 'cannot')
  const unread = (notices.data ?? []).filter((n) => !n.read)
  const lettersUnread = summary.data?.letters_unread ?? 0
  const total = open.length + toAnswer.length + unread.length + lettersUnread

  if (total === 0 && !msg) return null

  const more = (n: number) => (n > SHOW ? (
    <TouchableOpacity onPress={() => router.push('/(app)/secMyWork' as any)} accessibilityRole="button" accessibilityLabel="See all">
      <Text style={styles.more}>See all {n}</Text>
    </TouchableOpacity>
  ) : null)

  return (
    <TourTarget id="dashboard.for_you_card" inset={CARD_INSET}>
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}><Ionicons name="mail-unread" size={22} color="#FFFFFF" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>For you</Text>
          <Text style={styles.sub}>Things waiting for you from the Secretariat</Text>
        </View>
      </View>

      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />

      {open.length > 0 && <Text style={styles.group}>Your actions · {open.length}</Text>}
      {open.slice(0, SHOW).map((a) => <MyActionRow key={a.id} a={a} onMessage={(t, bad) => setMsg({ text: t, bad: !!bad })} />)}
      {more(open.length)}

      {toAnswer.length > 0 && <Text style={styles.group}>Meetings: are you coming? · {toAnswer.length}</Text>}
      {toAnswer.slice(0, SHOW).map((m) => <InvitationRow key={m.id} m={m} onMessage={(t, bad) => setMsg({ text: t, bad: !!bad })} />)}
      {more(toAnswer.length)}

      {lettersUnread > 0 && (
        <TouchableOpacity style={styles.letters} onPress={() => router.push('/(app)/secMyLetters' as any)} accessibilityRole="button" accessibilityLabel={`${lettersUnread} new letters. Open Letters for me`}>
          <Ionicons name="mail-unread" size={20} color={theme.colors.primary} />
          <Text style={styles.lettersText}>{lettersUnread} new {lettersUnread === 1 ? 'letter' : 'letters'}</Text>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      )}

      {unread.length > 0 && <Text style={styles.group}>New notices · {unread.length}</Text>}
      {unread.slice(0, SHOW).map((n) => <NoticeRow key={n.id} n={n} />)}
      {more(unread.length)}

      <TourTarget id="letters.for_me_link">
      <TouchableOpacity style={styles.library} onPress={() => router.push('/(app)/secMyLetters' as any)} accessibilityRole="button" accessibilityLabel="Open Letters for me">
        <Ionicons name="mail-outline" size={18} color={theme.colors.primary} />
        <Text style={styles.libraryText}>Letters for me</Text>
      </TouchableOpacity>
      </TourTarget>
      <TouchableOpacity style={styles.library} onPress={() => router.push('/(app)/secLibrary' as any)} accessibilityRole="button" accessibilityLabel="Open the Library">
        <Ionicons name="library-outline" size={18} color={theme.colors.primary} />
        <Text style={styles.libraryText}>Open the Library</Text>
      </TouchableOpacity>
    </View>
    </TourTarget>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginHorizontal: 20, marginBottom: 24, borderWidth: 2, borderColor: theme.colors.primary, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 42, height: 42, borderRadius: 12, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 19, fontWeight: '900', color: theme.colors.text },
  sub: { fontSize: 12, color: theme.colors.textSecondary },
  group: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, color: theme.colors.textSecondary, textTransform: 'uppercase' },
  more: { fontSize: 13, fontWeight: '800', color: theme.colors.primary, textAlign: 'right' },
  letters: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.primary, paddingHorizontal: 12 },
  lettersText: { flex: 1, fontSize: 14, fontWeight: '800', color: theme.colors.text },
  library: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, minHeight: 44 },
  libraryText: { fontSize: 14, fontWeight: '800', color: theme.colors.primary },
})

export default SecretariatForYouCard
