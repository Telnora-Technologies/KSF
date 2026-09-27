import React, { useState, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
  TextInput,
  ScrollView,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import {
  useGetBroadcastsQuery,
  useGetVipMembersQuery,
  useCheckInVipMemberMutation,
  useCheckOutVipMemberMutation,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';

// Simple VIP lookup — search the VIP directory by name and see their
// details + presence, with a one-tap check-in/check-out right here.
const ScannerScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)
  const [search, setSearch] = useState('')

  const { data: broadcasts } = useGetBroadcastsQuery()
  const { data: vipMembers, isLoading } = useGetVipMembersQuery()
  const [checkInVipMember, { isLoading: isCheckingIn }] = useCheckInVipMemberMutation()
  const [checkOutVipMember, { isLoading: isCheckingOut }] = useCheckOutVipMemberMutation()

  const results = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query || !vipMembers) return []
    return vipMembers.filter((m) =>
      `${m.first_name} ${m.last_name} ${m.title || ''}`.toLowerCase().includes(query)
    )
  }, [vipMembers, search])

  const handleCheckIn = async (id: number) => {
    try {
      await checkInVipMember(id).unwrap()
    } catch (error: any) {
      Alert.alert('Error', error.data?.message || 'Failed to check in.')
    }
  }

  const handleCheckOut = async (id: number) => {
    try {
      await checkOutVipMember(id).unwrap()
    } catch (error: any) {
      Alert.alert('Error', error.data?.message || 'Failed to check out.')
    }
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="VIP Lookup" subtitle="Search the VIP directory" icon="search" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.searchSection}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search VIP by name..."
            placeholderTextColor={theme.colors.textSecondary}
            value={search}
            onChangeText={setSearch}
            autoFocus
          />
          {search.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearch('')}
              accessibilityLabel="Clear search"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close-circle" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.resultsSection}>
        {isLoading ? (
          <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 20 }} />
        ) : search.trim().length === 0 ? (
          <View style={styles.placeholderBox}>
            <Ionicons name="person-outline" size={60} color={theme.colors.textSecondary} />
            <Text style={styles.placeholderText}>TYPE A NAME TO SEARCH THE VIP DIRECTORY</Text>
          </View>
        ) : results.length === 0 ? (
          <View style={styles.placeholderBox}>
            <Ionicons name="alert-circle-outline" size={60} color={theme.colors.textSecondary} />
            <Text style={styles.placeholderText}>NO VIP MATCHES &quot;{search.toUpperCase()}&quot;</Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ paddingBottom: 20 }} keyboardShouldPersistTaps="handled">
            {results.map((member) => (
              <View key={member.id} style={styles.resultCard}>
                <View style={styles.resultTop}>
                  {member.photo ? (
                    <Image source={{ uri: member.photo }} style={styles.resultAvatar} />
                  ) : (
                    <View style={styles.resultAvatarPlaceholder}>
                      <Ionicons name="person" size={28} color={theme.colors.textSecondary} />
                    </View>
                  )}
                  <View style={styles.resultInfo}>
                    <Text style={styles.resultName}>{member.first_name} {member.last_name}</Text>
                    {!!member.title && <Text style={styles.resultTitle}>{member.title}</Text>}
                    <View style={[styles.presencePill, member.present ? styles.presencePillPresent : styles.presencePillAway]}>
                      <Text style={styles.presenceText}>{member.present ? 'PRESENT' : 'AWAY'}</Text>
                    </View>
                  </View>
                </View>
                {member.flagged && (
                  <View style={styles.flagBanner}>
                    <Ionicons name="warning" size={14} color={theme.colors.warning} />
                    <Text style={styles.flagBannerText}>{member.flag_reason || 'Flagged for attention'}</Text>
                  </View>
                )}
                {member.present ? (
                  <TouchableOpacity
                    style={styles.checkOutBtn}
                    onPress={() => handleCheckOut(member.id)}
                    disabled={isCheckingOut}
                    accessibilityLabel={`Check out ${member.first_name} ${member.last_name}`}
                    accessibilityRole="button"
                  >
                    <Text style={styles.checkOutBtnText}>Check Out</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.grantBtn}
                    onPress={() => handleCheckIn(member.id)}
                    disabled={isCheckingIn}
                    accessibilityLabel={`Check in ${member.first_name} ${member.last_name}`}
                    accessibilityRole="button"
                  >
                    <Text style={styles.grantBtnText}>CHECK IN</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      <DashboardSection title="Entry Commands">
        <ActionGrid items={[
            // #8B5CF6: genuine one-off decorative accent (violet) used to visually distinguish this action icon; no semantic/theme meaning and no matching token
            { icon: "time", iconColor: "#8B5CF6", title: "History", subtitle: "Incident logs", href: "/(app)/incidentHistory" },
            { icon: "warning", iconColor: theme.colors.error, title: "Alert", subtitle: "QRF Trigger", href: "/(app)/emergencyPush" },
            { icon: "people", iconColor: theme.colors.success, title: "VIP Directory", subtitle: "Full list", href: "/(app)/badgePass" },
        ]} />
      </DashboardSection>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  searchSection: { paddingHorizontal: 20, marginTop: -20, marginBottom: 8 },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, paddingHorizontal: 16, height: 52, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border },
  searchInput: { flex: 1, marginLeft: 10, fontSize: 16, color: theme.colors.text },
  resultsSection: { paddingHorizontal: 20, minHeight: 200 },
  placeholderBox: { alignItems: 'center', gap: 12, paddingVertical: 40 },
  placeholderText: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary, letterSpacing: 1, textAlign: 'center' },
  resultCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border },
  resultTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  resultAvatar: { width: 60, height: 60, borderRadius: 30 },
  resultAvatarPlaceholder: { width: 60, height: 60, borderRadius: 30, backgroundColor: theme.colors.foreground, alignItems: 'center', justifyContent: 'center' },
  resultInfo: { flex: 1, gap: 4 },
  resultName: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
  resultTitle: { fontSize: 13, color: theme.colors.textSecondary },
  presencePill: { alignSelf: 'flex-start', paddingVertical: 3, paddingHorizontal: 10, borderRadius: 8, marginTop: 4 },
  presencePillPresent: { backgroundColor: theme.colors.success },
  presencePillAway: { backgroundColor: theme.colors.textSecondary },
  presenceText: { fontSize: 10, fontWeight: '900', color: theme.colors.white },
  // '#FEF3C7' is a fixed pastel amber tint with no matching theme token; paired
  // dark text/icon below is mapped to the warning token per the same semantic family.
  flagBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FEF3C7', borderRadius: 8, padding: 8, marginTop: 12 },
  flagBannerText: { flex: 1, fontSize: 12, color: theme.colors.warning, fontWeight: '600' },
  grantBtn: { backgroundColor: theme.colors.success, paddingVertical: 12, borderRadius: 12, marginTop: 14, alignItems: 'center' },
  grantBtnText: { color: theme.colors.white, fontWeight: '900', letterSpacing: 1 },
  checkOutBtn: { backgroundColor: theme.colors.foreground, borderWidth: 1, borderColor: theme.colors.border, paddingVertical: 12, borderRadius: 12, marginTop: 14, alignItems: 'center' },
  checkOutBtnText: { color: theme.colors.text, fontWeight: '800' },
});

export default ScannerScreen;
