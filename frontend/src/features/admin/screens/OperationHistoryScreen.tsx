import React, { useState, useMemo, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList,
  TextInput, ActivityIndicator, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSelector } from 'react-redux';
import type { Operation } from '../../../types';
import { useGetOperationsQuery } from '../../../state/features/apiSlice';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

type FilterValue = 'all' | 'Active';

// Show this many operations at first and add this many per "Load more", so a
// long history is never all drawn (and held in memory) at once.
const PAGE_SIZE = 25;

// G10: same list RosterOperationPickerScreen.tsx already uses to keep an
// ended operation's roster out of reach there - this screen's own "Roster"
// button had no such check, so a finished operation's roster could still be
// opened and edited from here even though the other, correct entry point
// already refuses it.
const ENDED_STATUSES = ['Completed', 'Archived', 'Cancelled'];

const FilterPill = ({
  label, active, onPress, theme,
}: { label: string; active: boolean; onPress: () => void; theme: AppTheme }) => {
  const s = useMemo(() => createStyles(theme), [theme]);
  return (
    <TouchableOpacity
      style={[s.pill, active && s.pillActive]}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityLabel={`Filter: ${label}`}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      <Text style={[s.pillText, active && s.pillTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
};

const HistoryCard = ({
  op, theme, onViewSummary, canAssignGideon,
}: { op: Operation; theme: AppTheme; onViewSummary: (op: Operation) => void; canAssignGideon: boolean }) => {
  const s = useMemo(() => createStyles(theme), [theme]);
  const isActive = op.status === 'Active';
  const statusColor = isActive ? theme.colors.success : theme.colors.warning;
  return (
    <View style={s.card}>
      <View style={[s.cardBar, { backgroundColor: statusColor }]} />
      <View style={s.cardBody}>
        <View style={s.cardTop}>
          <View style={{ flex: 1 }}>
            <Text style={s.cardId}>OP-{op.id}</Text>
            <Text style={s.cardTitle} numberOfLines={1}>{op.title}</Text>
          </View>
          <View style={[s.statusBadge, { backgroundColor: `${statusColor}20` }]}>
            <View style={[s.statusDot, { backgroundColor: statusColor }]} />
            <Text style={[s.statusText, { color: statusColor }]}>{op.status}</Text>
          </View>
        </View>

        <View style={s.metaGrid}>
          <View style={s.metaItem}>
            <Ionicons name="calendar-outline" size={13} color={theme.colors.textSecondary} />
            <Text style={s.metaText}>{op.date}</Text>
          </View>
          <View style={s.metaItem}>
            <Ionicons name="time-outline" size={13} color={theme.colors.textSecondary} />
            <Text style={s.metaText}>{op.time}</Text>
          </View>
          <View style={s.metaItem}>
            <Ionicons name="location-outline" size={13} color={theme.colors.textSecondary} />
            <Text style={s.metaText} numberOfLines={1}>{op.location}</Text>
          </View>
          <View style={s.metaItem}>
            <Ionicons name="ribbon-outline" size={13} color={theme.colors.textSecondary} />
            <Text style={s.metaText} numberOfLines={1}>{op.gideon}</Text>
          </View>
        </View>

        <View style={s.statRow}>
          <View style={s.statChip}>
            <Ionicons name="people-outline" size={12} color={theme.colors.primary} />
            <Text style={[s.statVal, { color: theme.colors.primary }]}>{op.personnel}</Text>
            <Text style={s.statLbl}>Personnel</Text>
          </View>
          <View style={s.statChip}>
            <Ionicons name="alert-circle-outline" size={12} color={theme.colors.error} />
            <Text style={[s.statVal, { color: theme.colors.error }]}>{op.incidents}</Text>
            <Text style={s.statLbl}>Incidents</Text>
          </View>
          <View style={s.statChip}>
            <Ionicons name="checkmark-circle-outline" size={12} color={theme.colors.success} />
            <Text style={[s.statVal, { color: theme.colors.success }]}>{op.checkins}</Text>
            <Text style={s.statLbl}>Check-ins</Text>
          </View>
        </View>

        <View style={s.cardFooter}>
          <TouchableOpacity
            style={s.viewSummaryBtn}
            onPress={() => onViewSummary(op)}
            activeOpacity={0.8}
            accessibilityLabel={op.event_summary ? `View summary for ${op.title}` : `Add summary for ${op.title}`}
            accessibilityRole="button"
          >
            <Ionicons name="document-text-outline" size={14} color={theme.colors.primary} />
            <Text style={s.viewSummaryText}>
              {op.event_summary ? 'View Summary' : 'Add Summary'}
            </Text>
          </TouchableOpacity>
          {!ENDED_STATUSES.includes(op.status) && (
            <TouchableOpacity
              style={s.viewSummaryBtn}
              onPress={() => router.push({ pathname: '/(app)/operationRoster' as any, params: { opId: op.id, opTitle: op.title } })}
              activeOpacity={0.8}
              accessibilityLabel={`View roster for ${op.title}`}
              accessibilityRole="button"
            >
              <Ionicons name="people-outline" size={14} color={theme.colors.primary} />
              <Text style={s.viewSummaryText}>Roster</Text>
            </TouchableOpacity>
          )}
          {canAssignGideon && op.gideon === 'Not Assigned' && (
            <TouchableOpacity
              style={s.assignBtn}
              onPress={() => router.push({ pathname: '/(app)/assignGideon', params: { operationId: String(op.id), operationTitle: op.title } })}
              activeOpacity={0.8}
              accessibilityLabel={`Assign Gideon for ${op.title}`}
              accessibilityRole="button"
            >
              <Ionicons name="person-add-outline" size={14} color={theme.colors.white} />
              <Text style={s.assignBtnText}>Assign</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
};

export default function OperationHistoryScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const { data: operations = [], isLoading: loading, refetch: load } = useGetOperationsQuery();
  const { selectedRole } = useSelector((state: RootState) => state.auth);
  const canAssignGideon = selectedRole === 'admin';
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterValue>('all');
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  // A new search or filter starts again from the first page.
  useEffect(() => { setShownCount(PAGE_SIZE); }, [search, filter]);

  const filtered = useMemo(() => {
    let list = operations;
    if (filter !== 'all') list = list.filter(o => o.status === filter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(o =>
        o.title.toLowerCase().includes(q) ||
        o.location.toLowerCase().includes(q) ||
        o.gideon.toLowerCase().includes(q)
      );
    }
    return list;
  }, [operations, filter, search]);

  const stats = useMemo(() => ({
    total: operations.length,
    active: operations.filter(o => o.status === 'Active').length,
    assigned: operations.filter(o => o.gideon !== 'Not Assigned').length,
  }), [operations]);

  const handleViewSummary = (op: Operation) => {
    router.push({ pathname: '/(app)/eventSummary', params: { opId: op.id, opTitle: op.title } });
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.title}>Operation History</Text>
          <Text style={styles.subtitle}>{operations.length} total operations</Text>
        </View>
        <TouchableOpacity
          onPress={load}
          style={styles.refreshBtn}
          accessibilityLabel="Refresh operation history"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="refresh" size={20} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Stats Strip */}
      <View style={styles.statsStrip}>
        {[
          { label: 'Total', val: stats.total, color: theme.colors.primary },
          { label: 'Active', val: stats.active, color: theme.colors.success },
          // Distinct purple accent for the "Assigned" stat only - no theme
          // token exists for purple, and it's identical in light/dark, so
          // it's a genuine one-off decorative accent rather than a bug.
          { label: 'Assigned', val: stats.assigned, color: '#8B5CF6' },
        ].map(s => (
          <View key={s.label} style={styles.statBox}>
            <Text style={[styles.statNum, { color: s.color }]}>{s.val}</Text>
            <Text style={styles.statLblStrip}>{s.label}</Text>
          </View>
        ))}
      </View>

      {/* Search */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={16} color={theme.colors.textSecondary} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search operations…"
          placeholderTextColor={theme.colors.textSecondary}
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <TouchableOpacity
            onPress={() => setSearch('')}
            accessibilityLabel="Clear search"
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="close-circle" size={16} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Filters */}
      <View style={styles.filterRow}>
        {/* G10: "Standby" removed - it's not a real operation status
            anywhere in the backend (the only real ones are Active,
            Completed, Archived, Cancelled), so this filter and its stat
            tile above were guaranteed to always show zero results. */}
        {(['all', 'Active'] as FilterValue[]).map(f => (
          <FilterPill key={f} label={f === 'all' ? 'All' : f} active={filter === f} onPress={() => setFilter(f)} theme={theme} />
        ))}
      </View>

      {/* List */}
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading history…</Text>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.centered}>
          <View style={styles.emptyIcon}>
            <Ionicons name="time-outline" size={36} color={theme.colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>No operations found</Text>
          <Text style={styles.emptySubtitle}>
            {search || filter !== 'all' ? 'Try changing your search or filter.' : 'No operations have been created yet.'}
          </Text>
        </View>
      ) : (
        <FlatList
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          data={filtered.slice(0, shownCount)}
          keyExtractor={(op) => String(op.id)}
          initialNumToRender={10}
          windowSize={7}
          ListHeaderComponent={<Text style={styles.resultCount}>{filtered.length} result{filtered.length !== 1 ? 's' : ''}</Text>}
          renderItem={({ item: op }) => (
            <HistoryCard op={op} theme={theme} onViewSummary={handleViewSummary} canAssignGideon={canAssignGideon} />
          )}
          ListFooterComponent={
            filtered.length > shownCount ? (
              <TouchableOpacity
                style={styles.loadMoreBtn}
                onPress={() => setShownCount((n) => n + PAGE_SIZE)}
                accessibilityRole="button"
                accessibilityLabel={"Load more operations, " + (filtered.length - shownCount) + " more"}
              >
                <Text style={styles.loadMoreText}>Load more ({filtered.length - shownCount} more)</Text>
              </TouchableOpacity>
            ) : null
          }
        />
      )}
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  backBtn: { padding: 6 },
  title: { fontSize: 22, fontWeight: '800', color: theme.colors.text, letterSpacing: -0.4 },
  subtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  refreshBtn: { padding: 8, borderRadius: 10, backgroundColor: `${theme.colors.primary}15` },

  statsStrip: {
    flexDirection: 'row', marginHorizontal: 16, marginBottom: 12,
    backgroundColor: theme.colors.card, borderRadius: 14, overflow: 'hidden',
    borderWidth: 1, borderColor: theme.colors.border,
  },
  statBox: {
    flex: 1, alignItems: 'center', paddingVertical: 12,
    borderRightWidth: 1, borderRightColor: theme.colors.border,
  },
  statNum: { fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  statLblStrip: { fontSize: 10, color: theme.colors.textSecondary, fontWeight: '600', textTransform: 'uppercase', marginTop: 2 },

  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: theme.colors.card, borderRadius: 12,
    marginHorizontal: 16, marginBottom: 10, paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 11 : 8,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.text },

  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 12 },
  pill: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
    backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border,
  },
  pillActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  pillText: { fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary },
  pillTextActive: { color: theme.colors.white },

  loadMoreBtn: { alignItems: 'center', paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, marginBottom: 8 },
  loadMoreText: { fontSize: 13, fontWeight: '700', color: theme.colors.primary },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },
  resultCount: { fontSize: 12, color: theme.colors.textSecondary, fontWeight: '600', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.4 },

  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  loadingText: { marginTop: 12, fontSize: 14, color: theme.colors.textSecondary },
  emptyIcon: {
    width: 72, height: 72, borderRadius: 20,
    backgroundColor: `${theme.colors.primary}15`,
    alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: theme.colors.text, marginBottom: 6 },
  emptySubtitle: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center', lineHeight: 20 },

  // Card
  card: {
    flexDirection: 'row', backgroundColor: theme.colors.card, borderRadius: 14,
    marginBottom: 12, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border,
  },
  cardBar: { width: 4 },
  cardBody: { flex: 1, padding: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
  cardId: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 2 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },

  statusBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, gap: 5 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 11, fontWeight: '700' },

  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, color: theme.colors.textSecondary },

  statRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  statChip: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: `${theme.colors.textSecondary}10`,
    borderRadius: 8, padding: 8, justifyContent: 'center',
  },
  statVal: { fontSize: 14, fontWeight: '800' },
  statLbl: { fontSize: 10, color: theme.colors.textSecondary, fontWeight: '600' },

  cardFooter: { flexDirection: 'row', gap: 8 },
  viewSummaryBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    paddingVertical: 9, borderRadius: 9,
    backgroundColor: `${theme.colors.primary}15`,
    borderWidth: 1, borderColor: `${theme.colors.primary}40`,
  },
  viewSummaryText: { fontSize: 13, fontWeight: '600', color: theme.colors.primary },
  assignBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    paddingVertical: 9, paddingHorizontal: 14, borderRadius: 9,
    backgroundColor: theme.colors.primary,
  },
  assignBtnText: { fontSize: 13, fontWeight: '600', color: theme.colors.white },
});
