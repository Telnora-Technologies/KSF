import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator,
  Alert, Share, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Operation } from '../../../types';
import { useGetOperationsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

// ─── CSV helpers ─────────────────────────────────────────────────────────────
const escapeCSV = (val: unknown): string => {
  if (val === null || val === undefined) return '';
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

const rowToCSV = (cols: unknown[]) => cols.map(escapeCSV).join(',');

const CSV_HEADERS = ['ID', 'Title', 'Date', 'Location', 'Status', 'Gideon', 'Personnel', 'Incidents', 'Check-ins', 'Has Summary'];

const opToRow = (op: Operation): string[] => [
  op.id,
  op.title,
  op.date,
  op.location,
  op.status,
  op.gideon || 'Not Assigned',
  String(op.personnel ?? 0),
  String(op.incidents ?? 0),
  String(op.checkins ?? 0),
  op.event_summary ? 'Yes' : 'No',
];

// ─── Filter types ─────────────────────────────────────────────────────────────
type FilterOption = { id: string; label: string; icon: string; filter: (op: Operation) => boolean };

const FILTERS: FilterOption[] = [
  { id: 'all', label: 'All Operations', icon: 'layers-outline', filter: () => true },
  { id: 'active', label: 'Active Only', icon: 'pulse-outline', filter: op => op.status === 'Active' },
  { id: 'standby', label: 'Standby Only', icon: 'pause-circle-outline', filter: op => op.status === 'Standby' },
  { id: 'gideon', label: 'Assigned (Gideon)', icon: 'person-circle-outline', filter: op => !!op.gideon_id },
  { id: 'no_gideon', label: 'Unassigned', icon: 'person-remove-outline', filter: op => !op.gideon_id },
  { id: 'has_summary', label: 'Has Summary', icon: 'document-text-outline', filter: op => !!op.event_summary },
];

// ─── Stats row ────────────────────────────────────────────────────────────────
const StatChip = ({ label, value, color, theme: t }: { label: string; value: number; color: string; theme: AppTheme }) => {
  const s = useMemo(() => createStyles(t), [t]);
  return (
    <View style={s.statChip}>
      <Text style={[s.statValue, { color }]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
};

// ─── Preview Table Row ────────────────────────────────────────────────────────
const PreviewRow = ({ op, theme: t }: { op: Operation; theme: AppTheme }) => {
  const s = useMemo(() => createStyles(t), [t]);
  const statusColor = op.status === 'Active' ? t.colors.success : t.colors.warning || '#F59E0B';
  return (
    <View style={s.previewRow}>
      <Text style={s.previewId} numberOfLines={1}>OP-{op.id}</Text>
      <Text style={s.previewTitle} numberOfLines={1}>{op.title}</Text>
      <View style={[s.statusBadge, { backgroundColor: `${statusColor}20` }]}>
        <Text style={[s.statusText, { color: statusColor }]}>{op.status}</Text>
      </View>
      <Text style={[s.previewGideon, { color: op.gideon_id ? t.colors.success : t.colors.textSecondary }]} numberOfLines={1}>{op.gideon_id ? '✓' : '-'}</Text>
    </View>
  );
};

// ─── Main Screen ─────────────────────────────────────────────────────────────
export default function ExportDataScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const { data: operations = [], isLoading: loading, refetch: load } = useGetOperationsQuery();
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [exporting, setExporting] = useState(false);
  const [copied, setCopied] = useState(false);

  const currentFilter = useMemo(() => FILTERS.find(f => f.id === activeFilter)!, [activeFilter]);

  const filtered = useMemo(() => operations.filter(currentFilter.filter), [operations, currentFilter]);

  const csvContent = useMemo(() => {
    const rows = [CSV_HEADERS, ...filtered.map(opToRow)];
    return rows.map(rowToCSV).join('\n');
  }, [filtered]);

  const stats = useMemo(() => ({
    total: operations.length,
    active: operations.filter(o => o.status === 'Active').length,
    assigned: operations.filter(o => !!o.gideon_id).length,
    withSummary: operations.filter(o => !!o.event_summary).length,
  }), [operations]);

  const handleShare = useCallback(async () => {
    if (filtered.length === 0) {
      Alert.alert('No data', 'There is nothing to export with the current filter.');
      return;
    }
    setExporting(true);
    try {
      const filename = `operations-export-${activeFilter}.csv`;
      const fileUri = `${FileSystem.documentDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(fileUri, csvContent, { encoding: FileSystem.EncodingType.UTF8 });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: filename, UTI: 'public.comma-separated-values-text' });
      } else {
        await Share.share({ title: filename, message: csvContent });
      }
    } catch (e: any) {
      if (e.message !== 'The user did not share') {
        Alert.alert('Share failed', e.message);
      }
    } finally {
      setExporting(false);
    }
  }, [filtered, csvContent, activeFilter]);

  const handleCopy = useCallback(async () => {
    if (filtered.length === 0) {
      Alert.alert('No data', 'There is nothing to copy with the current filter.');
      return;
    }
    await Share.share({ title: 'Copy CSV', message: csvContent });
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }, [filtered, csvContent]);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.title}>Export Data</Text>
          <Text style={styles.subtitle}>CSV export · {filtered.length} records selected</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading operations…</Text>
        </View>
      ) : (
        <>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

            {/* Stats strip */}
            <View style={styles.statsRow}>
              <StatChip label="Total" value={stats.total} color={theme.colors.primary} theme={theme} />
              <StatChip label="Active" value={stats.active} color={theme.colors.success} theme={theme} />
              <StatChip label="Assigned" value={stats.assigned} color="#8B5CF6" theme={theme} />
              <StatChip label="Summaries" value={stats.withSummary} color="#F59E0B" theme={theme} />
            </View>

            {/* Filter selector */}
            <Text style={styles.sectionTitle}>Export Scope</Text>
            {FILTERS.map(f => (
              <TouchableOpacity
                key={f.id}
                style={[styles.filterRow, activeFilter === f.id && styles.filterRowActive]}
                onPress={() => setActiveFilter(f.id)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={f.icon as any}
                  size={18}
                  color={activeFilter === f.id ? theme.colors.primary : theme.colors.textSecondary}
                />
                <Text style={[styles.filterLabel, activeFilter === f.id && { color: theme.colors.primary }]}>
                  {f.label}
                </Text>
                <Text style={styles.filterCount}>
                  {operations.filter(f.filter).length} records
                </Text>
                {activeFilter === f.id && <Ionicons name="checkmark-circle" size={18} color={theme.colors.primary} />}
              </TouchableOpacity>
            ))}

            {/* CSV columns info */}
            <Text style={styles.sectionTitle}>Columns Included</Text>
            <View style={styles.columnsCard}>
              <View style={styles.columnsList}>
                {CSV_HEADERS.map((col, i) => (
                  <View key={i} style={styles.columnChip}>
                    <Ionicons name="checkmark" size={11} color={theme.colors.success} />
                    <Text style={styles.columnText}>{col}</Text>
                  </View>
                ))}
              </View>
            </View>

            {/* Preview table */}
            <Text style={styles.sectionTitle}>Preview · {filtered.length} rows</Text>
            {filtered.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="funnel-outline" size={32} color={theme.colors.textSecondary} />
                <Text style={styles.emptyText}>No records match this filter.</Text>
              </View>
            ) : (
              <View style={styles.previewTable}>
                {/* Table header */}
                <View style={[styles.previewRow, styles.previewHeader]}>
                  <Text style={styles.previewHeaderCell}>ID</Text>
                  <Text style={styles.previewHeaderCell}>Title</Text>
                  <Text style={styles.previewHeaderCell}>Status</Text>
                  <Text style={styles.previewHeaderCell}>Gideon</Text>
                </View>
                {filtered.slice(0, 20).map(op => (
                  <PreviewRow key={op.id} op={op} theme={theme} />
                ))}
                {filtered.length > 20 && (
                  <Text style={styles.moreBadge}>…and {filtered.length - 20} more rows in export</Text>
                )}
              </View>
            )}
          </ScrollView>

          {/* Action footer */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={[styles.footerBtn, styles.footerBtnSecondary]}
              onPress={handleCopy}
              activeOpacity={0.85}
            >
              <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={18} color={theme.colors.primary} />
              <Text style={[styles.footerBtnText, { color: theme.colors.primary }]}>
                {copied ? 'Copied!' : 'Copy CSV'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.footerBtn, styles.footerBtnPrimary, exporting && { opacity: 0.7 }]}
              onPress={handleShare}
              activeOpacity={0.85}
              disabled={exporting}
            >
              {exporting
                ? <ActivityIndicator size="small" color="#fff" />
                : <Ionicons name="share-outline" size={18} color="#fff" />}
              <Text style={styles.footerBtnText}>
                {exporting ? 'Exporting…' : `Share CSV · ${filtered.length}`}
              </Text>
            </TouchableOpacity>
          </View>
        </>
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

  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { marginTop: 12, fontSize: 14, color: theme.colors.textSecondary },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 24 },

  statsRow: {
    flexDirection: 'row', gap: 8, marginBottom: 20,
    backgroundColor: theme.colors.card, borderRadius: 14,
    padding: 14, borderWidth: 1, borderColor: theme.colors.border,
  },
  statChip: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: '800' },
  statLabel: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600', marginTop: 2 },

  sectionTitle: {
    fontSize: 13, fontWeight: '700', color: theme.colors.text,
    textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10, marginTop: 4,
  },

  filterRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, paddingVertical: 13,
    backgroundColor: theme.colors.card, borderRadius: 12, marginBottom: 8,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  filterRowActive: { borderColor: theme.colors.primary, backgroundColor: `${theme.colors.primary}06` },
  filterLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: theme.colors.text },
  filterCount: { fontSize: 12, color: theme.colors.textSecondary, fontWeight: '600' },

  columnsCard: {
    backgroundColor: theme.colors.card, borderRadius: 12, padding: 14, marginBottom: 20,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  columnsList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  columnChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6,
    backgroundColor: `${theme.colors.success}12`,
  },
  columnText: { fontSize: 12, color: theme.colors.text, fontWeight: '600' },

  previewTable: {
    backgroundColor: theme.colors.card, borderRadius: 12,
    borderWidth: 1, borderColor: theme.colors.border, overflow: 'hidden', marginBottom: 16,
  },
  previewHeader: { backgroundColor: `${theme.colors.primary}10` },
  previewRow: {
    flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 12,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border, alignItems: 'center',
  },
  previewHeaderCell: { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, flex: 1 },
  previewId: { width: 52, fontSize: 12, color: theme.colors.textSecondary, fontWeight: '600' },
  previewTitle: { flex: 1, fontSize: 12, color: theme.colors.text, fontWeight: '600' },
  statusBadge: { borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2, marginHorizontal: 6 },
  statusText: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
  previewGideon: { width: 36, fontSize: 13, color: theme.colors.success, fontWeight: '700', textAlign: 'center' },
  moreBadge: {
    textAlign: 'center', fontSize: 12, color: theme.colors.textSecondary,
    paddingVertical: 10, borderTopWidth: 1, borderTopColor: theme.colors.border,
  },

  emptyCard: {
    alignItems: 'center', paddingVertical: 36, gap: 10,
    backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border,
  },
  emptyText: { fontSize: 14, color: theme.colors.textSecondary, fontWeight: '600' },

  footer: {
    flexDirection: 'row', gap: 10, padding: 16,
    borderTopWidth: 1, borderTopColor: theme.colors.border, backgroundColor: theme.colors.card,
  },
  footerBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 7, paddingVertical: 13, borderRadius: 12,
  },
  footerBtnPrimary: {
    backgroundColor: theme.colors.primary,
    ...Platform.select({ ios: { shadowColor: theme.colors.primary, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } }, android: { elevation: 5 } }),
  },
  footerBtnSecondary: {
    borderWidth: 1.5, borderColor: theme.colors.primary, backgroundColor: `${theme.colors.primary}08`,
  },
  footerBtnText: { fontSize: 14, fontWeight: '700', color: '#fff' },
});
