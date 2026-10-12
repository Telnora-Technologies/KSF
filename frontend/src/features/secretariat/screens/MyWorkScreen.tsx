import React, { useState } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useGetMySecActionsQuery, useGetSecInvitationsQuery, useGetMySecNoticesQuery } from '../../../state/features/apiSlice'
import { Banner, Empty, Loading, SecPage, SectionTitle, useSecStyles } from '../components/ui'
import { InvitationRow, MyActionRow, NoticeRow } from '../components/MyWorkRows'

// "For you": what is waiting for this person from the Secretariat. Open to every role.
// Actions given to them, meetings they are invited to, notices sent to them, and the Library.
const MyWorkScreen = () => {
  const { theme, s } = useSecStyles()
  const actions = useGetMySecActionsQuery()
  const invites = useGetSecInvitationsQuery()
  const notices = useGetMySecNoticesQuery()
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const say = (text: string, bad = false) => setMsg({ text, bad })

  const open = (actions.data ?? [])
    .filter((a) => a.status === 'open')
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (b.days_overdue ?? 0) - (a.days_overdue ?? 0))
  const meetings = (invites.data ?? []).filter((m) => m.status === 'planned')
  const list = notices.data ?? []
  const loading = actions.isLoading || invites.isLoading || notices.isLoading
  const nothing = open.length + meetings.length + list.length === 0

  const refetch = () => { actions.refetch(); invites.refetch(); notices.refetch() }

  return (
    <SecPage title="For you" subtitle="Actions, invitations and notices" icon="person-circle" refreshing={actions.isFetching && !loading} onRefresh={refetch}>
      <Banner text={msg?.text} tone={msg?.bad ? 'bad' : 'good'} onClose={() => setMsg(null)} />
      {loading ? <Loading /> : nothing ? <Empty text="Nothing is waiting for you. Well done." /> : null}

      {open.length > 0 && (
        <>
          <SectionTitle text={`Actions for you · ${open.length}`} />
          {open.map((a) => <MyActionRow key={a.id} a={a} onMessage={say} />)}
        </>
      )}
      {meetings.length > 0 && (
        <>
          <SectionTitle text={`Meetings you are invited to · ${meetings.length}`} />
          {meetings.map((m) => <InvitationRow key={m.id} m={m} onMessage={say} />)}
        </>
      )}
      {list.length > 0 && (
        <>
          <SectionTitle text="Notices" />
          {list.map((n) => <NoticeRow key={n.id} n={n} />)}
        </>
      )}

      <TouchableOpacity style={[s.card, s.row]} onPress={() => router.push('/(app)/secLibrary' as any)} accessibilityRole="button" accessibilityLabel="Open the Library">
        <Ionicons name="library-outline" size={22} color={theme.colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>The Library</Text>
          <Text style={s.meta}>Constitution, policies and standing orders</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
      </TouchableOpacity>
    </SecPage>
  )
}

export default MyWorkScreen
