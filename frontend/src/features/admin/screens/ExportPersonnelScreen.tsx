import React, { useState, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator,
  Alert, Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { User } from '../../../types';
import { useGetUsersQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { toCSV } from '../../../utils/csv';

const CSV_HEADERS = ['ID', 'First Name', 'Last Name', 'Username/Email', 'Role', 'Unit', 'Status', 'Rank'];

const userToRow = (u: User): string[] => [
  u.id,
  u.firstname || u.name?.split(' ')[0] || '',
  u.lastname || u.name?.split(' ').slice(1).join(' ') || '',
  u.email || '',
  u.role || (u.roles || []).join('; '),
  u.unit?.name || (u.units && u.units[0]?.name) || '',
  u.status || 'active',
  u.rank || '',
];

type FilterOption = { id: string; label: string; icon: string; filter: (u: User) => boolean };

const FILTERS: FilterOption[] = [
  { id: 'all', label: 'All Personnel', icon: 'people-outline', filter: () => true },
  { id: 'active', label: 'Active Only', icon: 'pulse-outline', filter: u => (u.status || 'active') === 'active' },
  { id: 'inactive', label: 'Inactive/Suspended', icon: 'pause-circle-outline', filter: u => (u.status || 'active') !== 'active' },
  { id: 'no_unit', label: 'No Unit Assigned', icon: 'person-remove-outline', filter: u => !u.unit && !(u.units && u.units.length) },
];

const StatChip = ({ label, value, color, theme: t }: { label: string; value: number; color: string; theme: AppTheme }) => {
  const s = useMemo(() => createStyles(t), [t]);
  return (
    <View style={s.statChip}>
      <Text style={[s.statValue, { color }]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
};

export default function ExportPersonnelScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const { data: users = [], isLoading: loading } = useGetUsersQuery();
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [exporting, setExporting] = useState(false);
  const [copied, setCopied] = useState(false);

  const currentFilter = useMemo(() => FILTERS.find(f => f.id === activeFilter)!, [activeFilter]);
  const filtered = useMemo(() => users.filter(currentFilter.filter), [users, currentFilter]);
  const csvContent = useMemo(() => toCSV(CSV_HEADERS, filtered.map(userToRow)), [filtered]);

  const stats = useMemo(() => ({
    total: users.length,
    active: users.filter(u => (u.status || 'active') === 'active').length,
    noUnit: users.filter(u => !u.unit && !(u.units && u.units.length)).length,
  }), [users]);

  const handleShare = useCallback(async () => {
    if (filtered.length === 0) {
      Alert.alert('No data', 'There is nothing to export with the current filter.');
      return;
    }
    setExporting(true);
    try {
      const filename = `personnel-export-${activeFilter}.csv`;
      const fileUri = `${FileSystem.documentDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(fileUri, csvContent, { encoding: FileSystem.EncodingType.UTF8 });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: filename, UTI: 'public.comma-separated-values-text' });
      } else {
        await Share.share({ title: filename, message: csvContent });
      }
    } catch (e: any) {
      if (e.message !== 'The user did not share') Alert.alert('Share failed', e.message);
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
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.title}>Export Personnel</Text>
          <Text style={styles.subtitle}>CSV export · {filtered.length} records selected</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading personnel…</Text>
        </View>
      ) : (
        <>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.statsRow}>
              <StatChip label="Total" value={stats.total} color={theme.colors.primary} theme={theme} />
              <StatChip label="Active" value={stats.active} color={theme.colors.success} theme={theme} />
              <StatChip label="No Unit" value={stats.noUnit} color="#F59E0B" theme={theme} />
            </View>

            <Text style={styles.sectionTitle}>Export Scope</Text>
            {FILTERS.map(f => (
              <TouchableOpacity
                key={f.id}
                style={[styles.filterRow, activeFilter === f.id && styles.filterRowActive]}
                onPress={() => setActiveFilter(f.id)}
                activeOpacity={0.8}
              >
                <Ionicons name={f.icon as any} size={18} color={activeFilter === f.id ? theme.colors.primary : theme.colors.textSecondary} />
                <Text style={[styles.filterLabel, activeFilter === f.id && { color: theme.colors.primary }]}>{f.label}</Text>
                <Text style={styles.filterCount}>{users.filter(f.filter).length} records</Text>
                {activeFilter === f.id && <Ionicons name="checkmark-circle" size={18} color={theme.colors.primary} />}
              </TouchableOpacity>
            ))}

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

            <Text style={styles.sectionTitle}>Preview · {filtered.length} rows</Text>
            {filtered.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="funnel-outline" size={32} color={theme.colors.textSecondary} />
                <Text style={styles.emptyText}>No records match this filter.</Text>
              </View>
            ) : (
              <View style={styles.previewTable}>
                <View style={[styles.previewRow, styles.previewHeader]}>
                  <Text style={styles.previewHeaderCell}>Name</Text>
                  <Text style={styles.previewHeaderCell}>Role</Text>
                  <Text style={styles.previewHeaderCell}>Status</Text>
                </View>
                {filtered.slice(0, 20).map(u => (
                  <View key={u.id} style={styles.previewRow}>
                    <Text style={styles.previewTitle} numberOfLines={1}>{u.name || `${u.firstname} ${u.lastname}`}</Text>
                    <Text style={styles.previewGideon} numberOfLines={1}>{u.role || (u.roles || [])[0] || '-'}</Text>
                    <View style={[styles.statusBadge, { backgroundColor: `${(u.status || 'active') === 'active' ? theme.colors.success : theme.colors.textSecondary}20` }]}>
                      <Text style={[styles.statusText, { color: (u.status || 'active') === 'active' ? theme.colors.success : theme.colors.textSecondary }]}>{u.status || 'active'}</Text>
                    </View>
                  </View>
                ))}
                {filtered.length > 20 && (
                  <Text style={styles.moreBadge}>…and {filtered.length - 20} more rows in export</Text>
                )}
              </View>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={[styles.footerBtn, styles.footerBtnSecondary]} onPress={handleCopy} activeOpacity={0.85}>
              <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={18} color={theme.colors.primary} />
              <Text style={[styles.footerBtnText, { color: theme.colors.primary }]}>{copied ? 'Copied!' : 'Copy CSV'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.footerBtn, styles.footerBtnPrimary, exporting && { opacity: 0.7 }]}
              onPress={handleShare}
              activeOpacity={0.85}
              disabled={exporting}
            >
              {exporting ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="share-outline" size={18} color="#fff" />}
              <Text style={styles.footerBtnText}>{exporting ? 'Exporting…' : `Share CSV · ${filtered.length}`}</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  backBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.card },
  title: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  subtitle: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { marginTop: 12, color: theme.colors.textSecondary },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 24 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  statChip: { flex: 1, backgroundColor: theme.colors.card, borderRadius: 12, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border },
  statValue: { fontSize: 20, fontWeight: '800' },
  statLabel: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text, marginBottom: 10, marginTop: 6 },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.colors.card, borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  filterRowActive: { borderColor: theme.colors.primary },
  filterLabel: { flex: 1, fontSize: 13, color: theme.colors.text, fontWeight: '600' },
  filterCount: { fontSize: 11, color: theme.colors.textSecondary },
  columnsCard: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 6 },
  columnsList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  columnChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: `${theme.colors.success}15`, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  columnText: { fontSize: 11, color: theme.colors.text },
  emptyCard: { alignItems: 'center', padding: 30, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border },
  emptyText: { marginTop: 8, color: theme.colors.textSecondary, fontSize: 13 },
  previewTable: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, overflow: 'hidden' },
  previewRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border, gap: 8 },
  previewHeader: { backgroundColor: `${theme.colors.primary}10` },
  previewHeaderCell: { flex: 1, fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary, textTransform: 'uppercase' },
  previewTitle: { flex: 1, fontSize: 13, color: theme.colors.text },
  previewGideon: { flex: 1, fontSize: 12, color: theme.colors.textSecondary },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  statusText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  moreBadge: { textAlign: 'center', padding: 10, fontSize: 12, color: theme.colors.textSecondary, fontStyle: 'italic' },
  footer: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: theme.colors.border },
  footerBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 12 },
  footerBtnSecondary: { backgroundColor: `${theme.colors.primary}15` },
  footerBtnPrimary: { backgroundColor: theme.colors.primary },
  footerBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
});
