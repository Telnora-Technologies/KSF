import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, Platform, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { Operation } from '../../../types';
import { useGetOperationsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

// ─── Sub-components ──────────────────────────────────────────────────────────

const ControlCard = ({
  op, theme, onAssign, onSummary,
}: {
  op: Operation;
  theme: AppTheme;
  onAssign: (op: Operation) => void;
  onSummary: (op: Operation) => void;
}) => {
  const s = useMemo(() => createStyles(theme), [theme]);
  const isActive = op.status === 'Active';
  const accentColor = isActive ? theme.colors.success : theme.colors.warning;

  return (
    <View style={[s.controlCard, { borderLeftColor: accentColor }]}>
      {/* Top */}
      <View style={s.ccTop}>
        <View style={{ flex: 1 }}>
          <Text style={s.ccId}>OP-{op.id}</Text>
          <Text style={s.ccTitle} numberOfLines={1}>{op.title}</Text>
          <Text style={s.ccLocation} numberOfLines={1}>
            <Ionicons name="location-outline" size={11} /> {op.location}
          </Text>
        </View>
        <View style={[s.ccStatusBadge, { backgroundColor: `${accentColor}20` }]}>
          <View style={[s.ccDot, { backgroundColor: accentColor }]} />
          <Text style={[s.ccStatusText, { color: accentColor }]}>{op.status}</Text>
        </View>
      </View>

      {/* Gideon row */}
      <View style={s.gideonRow}>
        <View style={[s.gideonAvatar, { backgroundColor: op.gideon !== 'Not Assigned' ? `${theme.colors.primary}20` : `${theme.colors.textSecondary}15` }]}>
          <Ionicons
            name="ribbon"
            size={16}
            color={op.gideon !== 'Not Assigned' ? theme.colors.primary : theme.colors.textSecondary}
          />
        </View>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={s.gideonLabel}>Gideon Commander</Text>
          <Text style={[s.gideonName, { color: op.gideon !== 'Not Assigned' ? theme.colors.text : theme.colors.error }]}>
            {op.gideon}
          </Text>
        </View>
        <View style={s.personnelBadge}>
          <Text style={[s.personnelNum, { color: theme.colors.primary }]}>{op.personnel}</Text>
          <Text style={s.personnelLbl}>Assigned</Text>
        </View>
      </View>

      {/* Divider */}
      <View style={s.ccDivider} />

      {/* Actions */}
      <View style={s.ccActions}>
        <TouchableOpacity
          style={s.ccBtnPrimary}
          onPress={() => onAssign(op)}
          activeOpacity={0.8}
          accessibilityLabel={op.gideon !== 'Not Assigned' ? `Reassign Gideon for ${op.title}` : `Assign Gideon for ${op.title}`}
          accessibilityRole="button"
        >
          <Ionicons name="person-add-outline" size={14} color={theme.colors.primary} />
          <Text style={s.ccBtnPrimaryText}>
            {op.gideon !== 'Not Assigned' ? 'Reassign Gideon' : 'Assign Gideon'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={s.ccBtnSecondary}
          onPress={() => onSummary(op)}
          activeOpacity={0.8}
          accessibilityLabel={op.event_summary ? `Edit summary for ${op.title}` : `Add summary for ${op.title}`}
          accessibilityRole="button"
        >
          <Ionicons name="newspaper-outline" size={14} color={theme.colors.textSecondary} />
          <Text style={s.ccBtnSecondaryText}>
            {op.event_summary ? 'Edit Summary' : 'Add Summary'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Event date + time */}
      <View style={s.ccMeta}>
        <Ionicons name="calendar-outline" size={12} color={theme.colors.textSecondary} />
        <Text style={s.ccMetaText}>{op.date}  ·  {op.time}</Text>
      </View>
    </View>
  );
};

// ─── Main Screen ─────────────────────────────────────────────────────────────

export default function OperationControlScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const { data: operations = [], isLoading: loading, refetch: load } = useGetOperationsQuery();
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    if (!search.trim()) return operations;
    const q = search.toLowerCase();
    return operations.filter(o =>
      o.title.toLowerCase().includes(q) ||
      o.location.toLowerCase().includes(q)
    );
  }, [operations, search]);

  const active = operations.filter(o => o.status === 'Active');
  const unassigned = operations.filter(o => o.gideon === 'Not Assigned');

  const handleAssign = (op: Operation) => {
    router.push({ pathname: '/(app)/assignGideon', params: { operationId: String(op.id), operationTitle: op.title } });
  };

  const handleSummary = (op: Operation) => {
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
          <Text style={styles.title}>Operation Control</Text>
          <Text style={styles.subtitle}>Manage, monitor & command operations</Text>
        </View>
        <TouchableOpacity
          onPress={load}
          style={styles.refreshBtn}
          accessibilityLabel="Refresh operations"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="refresh" size={20} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Alert banner for unassigned */}
      {!loading && unassigned.length > 0 && (
        <View style={styles.alertBanner}>
          <Ionicons name="warning-outline" size={16} color={theme.colors.warning} />
          <Text style={styles.alertText}>
            {unassigned.length} operation{unassigned.length > 1 ? 's' : ''} without a Gideon assigned
          </Text>
          <TouchableOpacity
            onPress={() => unassigned.length === 1 ? handleAssign(unassigned[0]) : router.push('/(app)/assignGideon')}
            accessibilityLabel="Fix unassigned operations"
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Text style={styles.alertAction}>Fix →</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Quick stats */}
      {!loading && (
        <View style={styles.quickStats}>
          <View style={styles.qStat}>
            <Text style={[styles.qStatNum, { color: theme.colors.primary }]}>{operations.length}</Text>
            <Text style={styles.qStatLbl}>Total</Text>
          </View>
          <View style={[styles.qDivider]} />
          <View style={styles.qStat}>
            <Text style={[styles.qStatNum, { color: theme.colors.success }]}>{active.length}</Text>
            <Text style={styles.qStatLbl}>Active</Text>
          </View>
          <View style={styles.qDivider} />
          <View style={styles.qStat}>
            <Text style={[styles.qStatNum, { color: theme.colors.error }]}>{unassigned.length}</Text>
            <Text style={styles.qStatLbl}>Unassigned</Text>
          </View>
          <View style={styles.qDivider} />
          <View style={styles.qStat}>
            {/* '#8B5CF6' (violet) is a deliberate decorative accent with no matching theme token - used consistently for "Summarised" stats app-wide */}
            <Text style={[styles.qStatNum, { color: '#8B5CF6' }]}>
              {operations.filter(o => o.event_summary).length}
            </Text>
            <Text style={styles.qStatLbl}>Summarised</Text>
          </View>
        </View>
      )}

      {/* Search */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={15} color={theme.colors.textSecondary} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search operations…"
          placeholderTextColor={theme.colors.textSecondary}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Actions toolbar */}
      <View style={styles.toolbar}>
        <TouchableOpacity
          style={styles.toolBtn}
          onPress={() => router.push('/(app)/addOperation')}
          activeOpacity={0.8}
          accessibilityLabel="Create new operation"
          accessibilityRole="button"
        >
          <Ionicons name="add-circle" size={16} color={theme.colors.white} />
          <Text style={styles.toolBtnText}>New Op</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toolBtn, styles.toolBtnOutline]}
          onPress={() => unassigned.length === 1 ? handleAssign(unassigned[0]) : router.push('/(app)/assignGideon')}
          activeOpacity={0.8}
          accessibilityLabel="Assign Gideon"
          accessibilityRole="button"
        >
          <Ionicons name="ribbon-outline" size={16} color={theme.colors.primary} />
          <Text style={[styles.toolBtnText, { color: theme.colors.primary }]}>Assign Gideon</Text>
        </TouchableOpacity>
      </View>

      {/* List */}
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading operations…</Text>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.centered}>
          <View style={styles.emptyIcon}>
            <Ionicons name="layers-outline" size={36} color={theme.colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>No operations found</Text>
          <TouchableOpacity
            style={styles.createBtn}
            onPress={() => router.push('/(app)/addOperation')}
            accessibilityLabel="Create first operation"
            accessibilityRole="button"
          >
            <Ionicons name="add" size={16} color={theme.colors.white} />
            <Text style={styles.createBtnText}>Create First Operation</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {filtered.map(op => (
            <ControlCard key={op.id} op={op} theme={theme} onAssign={handleAssign} onSummary={handleSummary} />
          ))}
        </ScrollView>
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

  alertBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginBottom: 10,
    backgroundColor: `${theme.colors.warning}15`,
    borderRadius: 10, padding: 12,
    borderWidth: 1, borderColor: `${theme.colors.warning}30`,
  },
  alertText: { flex: 1, fontSize: 13, color: theme.colors.warning, fontWeight: '600' },
  alertAction: { fontSize: 13, fontWeight: '800', color: theme.colors.warning },

  quickStats: {
    flexDirection: 'row', marginHorizontal: 16, marginBottom: 12,
    backgroundColor: theme.colors.card, borderRadius: 14,
    borderWidth: 1, borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  qStat: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  qStatNum: { fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  qStatLbl: { fontSize: 10, color: theme.colors.textSecondary, fontWeight: '600', textTransform: 'uppercase', marginTop: 2 },
  qDivider: { width: 1, backgroundColor: theme.colors.border, marginVertical: 10 },

  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: theme.colors.card, borderRadius: 12,
    marginHorizontal: 16, marginBottom: 10,
    paddingHorizontal: 14, paddingVertical: Platform.OS === 'ios' ? 11 : 8,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.text },

  toolbar: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 12 },
  toolBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: theme.colors.primary, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 9,
  },
  toolBtnOutline: {
    backgroundColor: `${theme.colors.primary}15`,
    borderWidth: 1, borderColor: `${theme.colors.primary}40`,
  },
  toolBtnText: { fontSize: 13, fontWeight: '700', color: theme.colors.white },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },

  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  loadingText: { marginTop: 12, fontSize: 14, color: theme.colors.textSecondary },
  emptyIcon: {
    width: 72, height: 72, borderRadius: 20, backgroundColor: `${theme.colors.primary}15`,
    alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: theme.colors.text, marginBottom: 16 },
  createBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: theme.colors.primary, borderRadius: 12,
    paddingHorizontal: 20, paddingVertical: 12,
  },
  createBtnText: { fontSize: 14, fontWeight: '700', color: theme.colors.white },

  // Control Card
  controlCard: {
    backgroundColor: theme.colors.card, borderRadius: 14, marginBottom: 12,
    borderLeftWidth: 4, borderWidth: 1, borderColor: theme.colors.border,
    padding: 14, overflow: 'hidden',
  },
  ccTop: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  ccId: { fontSize: 10, color: theme.colors.textSecondary, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  ccTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text, marginVertical: 2 },
  ccLocation: { fontSize: 12, color: theme.colors.textSecondary },
  ccStatusBadge: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, gap: 5,
  },
  ccDot: { width: 6, height: 6, borderRadius: 3 },
  ccStatusText: { fontSize: 11, fontWeight: '700' },

  gideonRow: {
    flexDirection: 'row', alignItems: 'center', marginBottom: 12,
    backgroundColor: `${theme.colors.textSecondary}08`,
    borderRadius: 10, padding: 10,
  },
  gideonAvatar: {
    width: 34, height: 34, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center',
  },
  gideonLabel: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600', textTransform: 'uppercase' },
  gideonName: { fontSize: 14, fontWeight: '700', marginTop: 2 },
  personnelBadge: { alignItems: 'center', marginLeft: 8 },
  personnelNum: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
  personnelLbl: { fontSize: 10, color: theme.colors.textSecondary, fontWeight: '600' },

  ccDivider: { height: 1, backgroundColor: theme.colors.border, marginBottom: 12 },
  ccActions: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  ccBtnPrimary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    paddingVertical: 9, borderRadius: 9,
    backgroundColor: `${theme.colors.primary}15`,
    borderWidth: 1, borderColor: `${theme.colors.primary}40`,
  },
  ccBtnPrimaryText: { fontSize: 13, fontWeight: '600', color: theme.colors.primary },
  ccBtnSecondary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    paddingVertical: 9, borderRadius: 9,
    backgroundColor: `${theme.colors.textSecondary}12`,
    borderWidth: 1, borderColor: `${theme.colors.textSecondary}25`,
  },
  ccBtnSecondaryText: { fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary },

  ccMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  ccMetaText: { fontSize: 12, color: theme.colors.textSecondary },
});
