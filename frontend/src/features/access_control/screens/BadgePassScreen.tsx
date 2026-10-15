import React, { useState, useMemo, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  ActivityIndicator,
  Alert,
  Modal,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User } from '../../../types'
import { router } from 'expo-router'
import {
  useSearchVipMembersQuery,
  useDeleteVipMemberMutation,
  useFlagVipMemberMutation,
  useUnflagVipMemberMutation,
  useCheckInVipMemberMutation,
  useCheckOutVipMemberMutation,
  useGetVipVisitHistoryQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import type { AppTheme } from '../../../theme/theme'
import { TourTarget } from '../../tutor/TourTarget'
import type { VipMember } from '../../../state/features/apiSlice'
import { hasFeature } from '../../../utils/rolePermissions'

// The accountability log for a VIP's arrivals/departures — the backend
// tracked this (GetVipVisitHistory) but no screen ever surfaced it.
const VisitHistoryModal = ({ member, onClose, styles, theme }: { member: VipMember | null; onClose: () => void; styles: any; theme: AppTheme }) => {
  const { data: visits, isLoading } = useGetVipVisitHistoryQuery(member?.id ?? 0, { skip: !member })
  return (
    <Modal visible={!!member} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={[styles.modalContent, { maxHeight: '75%' }]}>
          <View style={styles.historyModalHeader}>
            <View>
              <Text style={styles.modalTitle}>Visit History</Text>
              <Text style={styles.modalSubtitle}>{member?.first_name} {member?.last_name}</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              accessibilityLabel="Close"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            ><Ionicons name="close" size={24} color={theme.colors.text} /></TouchableOpacity>
          </View>
          {isLoading ? (
            <ActivityIndicator color={theme.colors.primary} style={{ padding: 24 }} />
          ) : (
            <ScrollView contentContainerStyle={{ paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
              {(visits ?? []).length === 0 ? (
                <Text style={styles.modalSubtitle}>No visits recorded yet.</Text>
              ) : (
                (visits ?? []).map((visit) => (
                  <View key={visit.id} style={styles.visitRow}>
                    <Ionicons name="log-in-outline" size={16} color={theme.colors.success} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.visitLine}>
                        Checked in {new Date(visit.check_in_time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                        {visit.checked_in_by ? ` by ${visit.checked_in_by.firstname} ${visit.checked_in_by.lastname}` : ''}
                      </Text>
                      <Text style={styles.visitLine}>
                        {visit.check_out_time
                          ? `Checked out ${new Date(visit.check_out_time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}${visit.checked_out_by ? ` by ${visit.checked_out_by.firstname} ${visit.checked_out_by.lastname}` : ''}`
                          : 'Still on premises'}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  )
}

// The VIP directory: search/browse every registered VIP, check them in when
// they arrive and out when they leave — no pass numbers, no expiry, no
// lost-pass workflow. Flagging is just a visible warning marker, it doesn't
// block check-in. Registering/editing a VIP (person + their vehicle, one
// form) happens on the dedicated addVip screen, not inline here — this
// directory just links out to it and refetches on return.
const BadgePassScreen = () => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])

  const Header = ({ user }: { user: User | null }) => (
    <View style={styles.header}>
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => router.back()}
        accessibilityLabel="Go back"
        accessibilityRole="button"
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      >
        <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>VIP Management</Text>
      <View style={styles.headerRight}>
        <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
      </View>
    </View>
  )

  const { user, selectedRole } = useSelector((state: RootState) => state.auth)
  // Gideon has read-only VIP access (list, detail, visit history) — every
  // create/edit/delete/flag/check-in/out action below is hidden for them,
  // since the backend rejects those calls for the gideon role outright.
  //
  // Checked against selectedRole (the role the person deliberately picked to
  // act as right now), not user.role — that field is just whichever role
  // happened to be listed first in the database when the account was set up,
  // completely unrelated to what a multi-role person (e.g. someone who is
  // both Gideon and Access Control) has actually chosen to act as. Using it
  // here meant a person who switched to Access Control could still be wrongly
  // treated as Gideon on this one screen and have every write control hidden
  // from them (tracker C18) — every other screen already correctly reads
  // selectedRole, this was the one place that didn't.
  const canManageVip = selectedRole ? hasFeature(selectedRole, 'vipManagement') : false

  const [flagTarget, setFlagTarget] = useState<VipMember | null>(null)
  const [flagReason, setFlagReason] = useState('')
  const [historyTarget, setHistoryTarget] = useState<VipMember | null>(null)

  const [deleteVipMember] = useDeleteVipMemberMutation()
  const [flagVipMember] = useFlagVipMemberMutation()
  const [unflagVipMember] = useUnflagVipMemberMutation()
  const [checkInVipMember, { isLoading: isCheckingIn }] = useCheckInVipMemberMutation()
  const [checkOutVipMember, { isLoading: isCheckingOut }] = useCheckOutVipMemberMutation()

  // Search and pagination happen server-side (same pattern as the Admin
  // Users list) — the directory is no longer downloaded in full just to be
  // searched or paged through client-side.
  const PAGE_SIZE = 20
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [presenceFilter, setPresenceFilter] = useState<'all' | 'present' | 'away'>('all')

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 350)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    setPage(1)
  }, [debouncedSearch])

  const { data: vipResult, isLoading: isLoadingMembers, isFetching: isFetchingMembers, refetch } = useSearchVipMembersQuery({
    page,
    limit: PAGE_SIZE,
    search: debouncedSearch || undefined,
  })
  const vipMembers = vipResult?.members
  const totalCount = vipResult?.total || 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))

  // presenceFilter narrows only the current page's results — it's a view
  // toggle over what's already on screen, not a new search field, so it
  // stays client-side rather than becoming another server query param.
  const filteredMembers = useMemo(() => {
    const members = (vipMembers || []) as VipMember[]
    const byPresence = presenceFilter === 'all'
      ? members
      : members.filter((m) => (presenceFilter === 'present' ? m.present : !m.present))
    return [...byPresence].sort((a, b) => {
      if (a.present !== b.present) return a.present ? -1 : 1
      return a.first_name.localeCompare(b.first_name)
    })
  }, [vipMembers, presenceFilter])

  const presentOnPageCount = (vipMembers || []).filter((m: VipMember) => m.present).length

  const handleRemove = (member: VipMember) => {
    Alert.alert(
      'Remove VIP Member',
      `Remove ${member.first_name} ${member.last_name} from the VIP directory?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteVipMember(member.id).unwrap()
              refetch()
            } catch (error: any) {
              Alert.alert('Error', error.data?.message || 'Failed to remove VIP member.')
            }
          },
        },
      ]
    )
  }

  const handleCheckIn = async (member: VipMember) => {
    try {
      await checkInVipMember(member.id).unwrap()
    } catch (error: any) {
      Alert.alert('Error', error.data?.message || 'Failed to check in.')
    }
  }

  const handleCheckOut = async (member: VipMember) => {
    try {
      await checkOutVipMember(member.id).unwrap()
    } catch (error: any) {
      Alert.alert('Error', error.data?.message || 'Failed to check out.')
    }
  }

  const handleUnflag = async (member: VipMember) => {
    try {
      await unflagVipMember(member.id).unwrap()
    } catch (error: any) {
      Alert.alert('Error', error.data?.message || 'Failed to unflag.')
    }
  }

  const handleSubmitFlag = async () => {
    if (!flagTarget) return
    try {
      await flagVipMember({ id: flagTarget.id, reason: flagReason.trim() }).unwrap()
      setFlagTarget(null)
      setFlagReason('')
    } catch (error: any) {
      Alert.alert('Error', error.data?.message || 'Failed to flag.')
    }
  }

  // Register/edit both happen on the merged addVip screen (person + their
  // vehicle, one form) - this directory just links out to it. router.back()
  // returns here, and the search query refetches on focus regardless, so no
  // manual refetch()-on-return wiring is needed.
  const startEdit = (member: VipMember) => {
    router.push(`/(app)/addVip?id=${member.id}` as any)
  }

  const renderVIPList = () => (
    <>
      <View style={styles.presenceSummary}>
        <Ionicons name="people" size={18} color={theme.colors.success} />
        <Text style={styles.presenceSummaryText}>{presentOnPageCount} on premises on this page</Text>
      </View>

      <View style={styles.searchSection}>
        <TourTarget id="ac.vip_search">
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search name, title, contact..."
            placeholderTextColor={theme.colors.textSecondary}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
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
        </TourTarget>

        <View style={styles.filterRow}>
          {(['all', 'present', 'away'] as const).map((f) => (
            <TouchableOpacity
              key={f}
              style={[styles.filterChip, presenceFilter === f && styles.filterChipSelected]}
              onPress={() => setPresenceFilter(f)}
              accessibilityLabel={`Filter: ${f === 'all' ? 'All' : f === 'present' ? 'Present' : 'Away'}`}
              accessibilityRole="button"
            >
              <Text style={[styles.filterChipText, presenceFilter === f && styles.filterChipTextSelected]}>
                {f === 'all' ? 'All' : f === 'present' ? 'Present' : 'Away'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.registryMeta}>
          {isFetchingMembers ? 'Loading…' : `${totalCount} VIP${totalCount !== 1 ? 's' : ''} found`}
        </Text>
      </View>

      {isLoadingMembers ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : filteredMembers.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="people-outline" size={64} color={theme.colors.textSecondary} />
          <Text style={styles.emptyText}>
            {debouncedSearch ? `No VIPs match "${debouncedSearch}"` : 'No VIPs found'}
          </Text>
          {canManageVip && !debouncedSearch && <Text style={styles.emptySubtext}>Tap the + button to register a VIP</Text>}
        </View>
      ) : (
        <ScrollView
          style={styles.vipList}
          contentContainerStyle={styles.vipListContent}
          refreshControl={undefined}
          keyboardShouldPersistTaps="handled"
        >
          {filteredMembers.map((member, mi) => {
            const card = (
            <View key={member.id} style={styles.vipCard}>
              <View style={styles.vipCardHeader}>
                <View style={styles.vipAvatar}>
                  {member.photo ? (
                    <Image source={{ uri: member.photo }} style={styles.vipAvatarImg} />
                  ) : (
                    <Ionicons name="person" size={24} color={theme.colors.textSecondary} />
                  )}
                </View>
                <View style={styles.vipInfo}>
                  <View style={styles.vipTopLine}>
                    <Text style={styles.vipName}>{member.first_name} {member.last_name}</Text>
                    <View style={[styles.presencePill, member.present ? styles.presencePillPresent : styles.presencePillAway]}>
                      <Text style={styles.presenceText}>{member.present ? 'PRESENT' : 'AWAY'}</Text>
                    </View>
                  </View>
                  {!!member.title && <Text style={styles.vipTitle}>{member.title}</Text>}
                  {!!member.contact && <Text style={styles.vipContact}>{member.contact}</Text>}
                </View>
              </View>

              {member.flagged && (
                <View style={styles.flagBanner}>
                  <Ionicons name="warning" size={14} color={theme.colors.warning} />
                  <Text style={styles.flagBannerText} numberOfLines={2}>
                    {member.flag_reason ? member.flag_reason : 'Flagged for attention'}
                  </Text>
                </View>
              )}

              <View style={styles.vipCardActions}>
                {canManageVip && (
                  member.present ? (
                    <TouchableOpacity
                      style={[styles.checkBtn, styles.checkOutBtn]}
                      onPress={() => handleCheckOut(member)}
                      disabled={isCheckingOut}
                      accessibilityLabel={`Check out ${member.first_name} ${member.last_name}`}
                      accessibilityRole="button"
                    >
                      <Text style={styles.checkOutBtnText}>Check Out</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[styles.checkBtn, styles.checkInBtn]}
                      onPress={() => handleCheckIn(member)}
                      disabled={isCheckingIn}
                      accessibilityLabel={`Check in ${member.first_name} ${member.last_name}`}
                      accessibilityRole="button"
                    >
                      <Text style={styles.checkInBtnText}>Check In</Text>
                    </TouchableOpacity>
                  )
                )}
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => setHistoryTarget(member)}
                  accessibilityLabel={`View visit history for ${member.first_name} ${member.last_name}`}
                  accessibilityRole="button"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="time-outline" size={20} color={theme.colors.textSecondary} />
                </TouchableOpacity>
                {canManageVip && (
                  <>
                    <TouchableOpacity
                      style={styles.actionBtn}
                      onPress={() => startEdit(member)}
                      accessibilityLabel={`Edit ${member.first_name} ${member.last_name}`}
                      accessibilityRole="button"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="create-outline" size={20} color={theme.colors.primary} />
                    </TouchableOpacity>
                    {member.flagged ? (
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => handleUnflag(member)}
                        accessibilityLabel={`Unflag ${member.first_name} ${member.last_name}`}
                        accessibilityRole="button"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="flag" size={20} color={theme.colors.warning} />
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => setFlagTarget(member)}
                        accessibilityLabel={`Flag ${member.first_name} ${member.last_name}`}
                        accessibilityRole="button"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="flag-outline" size={20} color={theme.colors.textSecondary} />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={styles.actionBtn}
                      onPress={() => handleRemove(member)}
                      accessibilityLabel={`Remove ${member.first_name} ${member.last_name}`}
                      accessibilityRole="button"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="trash-outline" size={20} color={theme.colors.error} />
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
            )
            return mi === 0 ? <TourTarget key={member.id} id="ac.vip_card">{card}</TourTarget> : card
          })}
        </ScrollView>
      )}

      {totalCount > 0 && (
        <View style={styles.pageRow}>
          <TouchableOpacity
            style={[styles.pageBtn, page <= 1 && styles.pageBtnDisabled]}
            onPress={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            accessibilityLabel="Previous page"
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="chevron-back" size={16} color={theme.colors.text} />
            <Text style={{ color: theme.colors.text }}>Prev</Text>
          </TouchableOpacity>
          <Text style={{ color: theme.colors.textSecondary }}>
            {isFetchingMembers ? 'Loading…' : `Page ${page} of ${totalPages}`}
          </Text>
          <TouchableOpacity
            style={[styles.pageBtn, page >= totalPages && styles.pageBtnDisabled]}
            onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            accessibilityLabel="Next page"
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={{ color: theme.colors.text }}>Next</Text>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.text} />
          </TouchableOpacity>
        </View>
      )}
    </>
  )

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} />

      {renderVIPList()}

      {canManageVip && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => router.push('/(app)/addVip' as any)}
          accessibilityLabel="Register new VIP"
          accessibilityRole="button"
        >
          <Ionicons name="add" size={28} color={theme.colors.white} />
        </TouchableOpacity>
      )}

      <Modal visible={!!flagTarget} transparent animationType="fade" onRequestClose={() => setFlagTarget(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Flag {flagTarget?.first_name} {flagTarget?.last_name}</Text>
            <Text style={styles.modalSubtitle}>This just adds a visible warning marker — it will not block check-in.</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Reason (optional)"
              placeholderTextColor={theme.colors.textSecondary}
              value={flagReason}
              onChangeText={setFlagReason}
              multiline
            />
            <TouchableOpacity
              style={styles.modalSubmit}
              onPress={handleSubmitFlag}
              accessibilityLabel="Submit flag"
              accessibilityRole="button"
            >
              <Text style={styles.modalSubmitText}>Flag</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.modalCancel}
              onPress={() => { setFlagTarget(null); setFlagReason('') }}
              accessibilityLabel="Cancel"
              accessibilityRole="button"
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <VisitHistoryModal member={historyTarget} onClose={() => setHistoryTarget(null)} styles={styles} theme={theme} />
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  header: { backgroundColor: theme.colors.background, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  backButton: { marginRight: 12, padding: 4 },
  headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  presenceSummary: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 12, backgroundColor: theme.colors.success + '15', padding: 10, borderRadius: 10 },
  presenceSummaryText: { color: theme.colors.success, fontWeight: '700', fontSize: 13 },
  searchSection: { paddingHorizontal: 16 },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 12 },
  searchInput: { flex: 1, paddingVertical: 12, paddingHorizontal: 8, fontSize: 16, color: theme.colors.text },
  filterRow: { flexDirection: 'row', gap: 8, paddingVertical: 4, marginBottom: 8 },
  filterChip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  filterChipSelected: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  filterChipText: { color: theme.colors.textSecondary, fontWeight: '700', fontSize: 12 },
  filterChipTextSelected: { color: theme.colors.white },
  registryMeta: { color: theme.colors.textSecondary, fontSize: 12, marginBottom: 12, fontWeight: '600' },
  pageRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16 },
  pageBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 8 },
  pageBtnDisabled: { opacity: 0.5 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', marginTop: 40 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingBottom: 100 },
  emptyText: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text, marginTop: 16 },
  emptySubtext: { fontSize: 14, color: theme.colors.textSecondary, marginTop: 4 },
  vipList: { flex: 1, paddingHorizontal: 16 },
  vipListContent: { paddingBottom: 100, gap: 12 },
  vipCard: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 12 },
  vipCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  vipAvatar: { width: 50, height: 50, borderRadius: 25, backgroundColor: theme.colors.foreground, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: theme.colors.primary, overflow: 'hidden' },
  vipAvatarImg: { width: 50, height: 50 },
  vipInfo: { flex: 1 },
  vipTopLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  vipName: { flex: 1, fontSize: 16, fontWeight: 'bold', color: theme.colors.text },
  vipTitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  vipContact: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  presencePill: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8 },
  presencePillPresent: { backgroundColor: theme.colors.success },
  presencePillAway: { backgroundColor: theme.colors.textSecondary },
  presenceText: { fontSize: 11, fontWeight: '900', color: theme.colors.white },
  // '#FEF3C7' is a fixed pastel amber tint with no matching theme token; paired
  // dark text/icon below is mapped to the warning token per the same semantic family.
  flagBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FEF3C7', borderRadius: 8, padding: 8, marginTop: 10 },
  flagBannerText: { flex: 1, fontSize: 12, color: theme.colors.warning, fontWeight: '600' },
  vipCardActions: { flexDirection: 'row', gap: 8, marginTop: 12, alignItems: 'center' },
  checkBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  checkInBtn: { backgroundColor: theme.colors.success },
  checkInBtnText: { color: theme.colors.white, fontWeight: '800', fontSize: 13 },
  checkOutBtn: { backgroundColor: theme.colors.foreground, borderWidth: 1, borderColor: theme.colors.border },
  checkOutBtnText: { color: theme.colors.text, fontWeight: '800', fontSize: 13 },
  actionBtn: { padding: 8, borderRadius: 8, backgroundColor: theme.colors.foreground },
  fab: { position: 'absolute', bottom: 24, right: 24, width: 60, height: 60, borderRadius: 30, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 30 },
  modalContent: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 17, fontWeight: 'bold', color: theme.colors.text, marginBottom: 6 },
  modalSubtitle: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 14 },
  historyModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  visitRow: { flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  visitLine: { fontSize: 12, color: theme.colors.text, marginBottom: 2 },
  modalInput: { backgroundColor: theme.colors.foreground, borderRadius: 10, padding: 12, fontSize: 14, color: theme.colors.text, borderWidth: 1, borderColor: theme.colors.border, minHeight: 60, textAlignVertical: 'top' },
  modalSubmit: { backgroundColor: theme.colors.warning, paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginTop: 14 },
  modalSubmitText: { color: theme.colors.white, fontWeight: '800' },
  modalCancel: { alignItems: 'center', padding: 10, marginTop: 4 },
  modalCancelText: { color: theme.colors.textSecondary, fontWeight: '600' },
})

export default BadgePassScreen
