import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { Operation } from '../../../api/data';
import { apiGetAllOperations } from '../../../api';
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';

const MetricCard = ({
  icon, label, value, sub, color, theme,
}: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string | number; sub?: string; color: string; theme: AppTheme }) => {
  const s = useMemo(() => reportStyles(theme), [theme]);
  return (
    <View style={[s.metricCard, { borderTopColor: color, borderTopWidth: 3 }]}>
      <View style={[s.metricIcon, { backgroundColor: `${color}20` }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <Text style={[s.metricValue, { color }]}>{value}</Text>
      <Text style={s.metricLabel}>{label}</Text>
      {sub && <Text style={s.metricSub}>{sub}</Text>}
    </View>
  );
};

const BarRow = ({
  label, count, max, color, theme,
}: { label: string; count: number; max: number; color: string; theme: AppTheme }) => {
  const s = useMemo(() => reportStyles(theme), [theme]);
  const pct = max > 0 ? (count / max) * 100 : 0;
  return (
    <View style={s.barRow}>
      <Text style={s.barLabel} numberOfLines={1}>{label}</Text>
      <View style={s.barTrack}>
        <View style={[s.barFill, { width: `${pct}%` as any, backgroundColor: color }]} />
      </View>
      <Text style={[s.barCount, { color }]}>{count}</Text>
    </View>
  );
};

export default function OperationReportsScreen() {
  const { theme } = useTheme();
  const styles = useMemo(() => reportStyles(theme), [theme]);

  const [operations, setOperations] = useState<Operation[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGetAllOperations();
      setOperations(data);
    } catch {
      Alert.alert('Error', 'Failed to load reports data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => {
    const total = operations.length;
    const active = operations.filter(o => o.status === 'Active').length;
    const standby = operations.filter(o => o.status === 'Standby').length;
    const assigned = operations.filter(o => o.gideon !== 'Not Assigned').length;
    const withSummary = operations.filter(o => o.event_summary).length;
    const totalPersonnel = operations.reduce((acc, o) => acc + o.personnel, 0);
    const totalIncidents = operations.reduce((acc, o) => acc + (o.incidents || 0), 0);
    const totalCheckins = operations.reduce((acc, o) => acc + (o.checkins || 0), 0);
    const completionRate = total > 0 ? Math.round((assigned / total) * 100) : 0;
    const summaryRate = total > 0 ? Math.round((withSummary / total) * 100) : 0;
    return { total, active, standby, assigned, withSummary, totalPersonnel, totalIncidents, totalCheckins, completionRate, summaryRate };
  }, [operations]);

  // Top operations by incidents for bar chart
  const topByIncidents = useMemo(() =>
    [...operations]
      .sort((a, b) => (b.incidents || 0) - (a.incidents || 0))
      .slice(0, 5)
  , [operations]);

  const maxIncidents = Math.max(...topByIncidents.map(o => o.incidents || 0), 1);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.title}>Operation Reports</Text>
          <Text style={styles.subtitle}>Performance & analytics overview</Text>
        </View>
        <TouchableOpacity
          style={styles.exportBtn}
          onPress={() => router.push('/(app)/exportData')}
          activeOpacity={0.8}
        >
          <Ionicons name="download-outline" size={16} color={theme.colors.primary} />
          <Text style={styles.exportBtnText}>Export</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Generating report…</Text>
        </View>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

          {/* KPI grid */}
          <Text style={styles.sectionTitle}>Key Performance Indicators</Text>
          <View style={styles.kpiGrid}>
            <MetricCard icon="layers-outline" label="Total Ops" value={stats.total} color={theme.colors.primary} theme={theme} />
            <MetricCard icon="checkmark-circle-outline" label="Active" value={stats.active} color={theme.colors.success} theme={theme} />
            <MetricCard icon="pause-circle-outline" label="Standby" value={stats.standby} color={theme.colors.warning} theme={theme} />
            <MetricCard icon="ribbon-outline" label="Assigned" value={stats.assigned} color="#8B5CF6" theme={theme} />
          </View>

          {/* Summary metrics */}
          <Text style={styles.sectionTitle}>Operational Metrics</Text>
          <View style={styles.metricsRow}>
            <View style={styles.metricLargeCard}>
              <View style={styles.metricLargeIcon}>
                <Ionicons name="people-outline" size={28} color={theme.colors.primary} />
              </View>
              <Text style={[styles.metricLargeNum, { color: theme.colors.primary }]}>{stats.totalPersonnel}</Text>
              <Text style={styles.metricLargeLabel}>Total Personnel Assigned</Text>
            </View>
            <View style={{ flex: 1, gap: 8 }}>
              <View style={[styles.smallMetric, { borderLeftColor: theme.colors.error }]}>
                <Text style={[styles.smallMetricNum, { color: theme.colors.error }]}>{stats.totalIncidents}</Text>
                <Text style={styles.smallMetricLabel}>Incidents</Text>
              </View>
              <View style={[styles.smallMetric, { borderLeftColor: theme.colors.success }]}>
                <Text style={[styles.smallMetricNum, { color: theme.colors.success }]}>{stats.totalCheckins}</Text>
                <Text style={styles.smallMetricLabel}>Total Check-ins</Text>
              </View>
              <View style={[styles.smallMetric, { borderLeftColor: '#06B6D4' }]}>
                <Text style={[styles.smallMetricNum, { color: '#06B6D4' }]}>{stats.withSummary}</Text>
                <Text style={styles.smallMetricLabel}>With Summary</Text>
              </View>
            </View>
          </View>

          {/* Completion rates */}
          <Text style={styles.sectionTitle}>Completion Rates</Text>
          <View style={styles.ratesCard}>
            <View style={styles.rateRow}>
              <Text style={styles.rateLabel}>Gideon Assignment Rate</Text>
              <Text style={[styles.ratePct, { color: stats.completionRate >= 80 ? theme.colors.success : theme.colors.warning }]}>
                {stats.completionRate}%
              </Text>
            </View>
            <View style={styles.rateTrack}>
              <View style={[styles.rateFill, { width: `${stats.completionRate}%` as any, backgroundColor: stats.completionRate >= 80 ? theme.colors.success : theme.colors.warning }]} />
            </View>
            <View style={[styles.rateRow, { marginTop: 14 }]}>
              <Text style={styles.rateLabel}>Summary Completion Rate</Text>
              <Text style={[styles.ratePct, { color: stats.summaryRate >= 60 ? theme.colors.success : theme.colors.error }]}>
                {stats.summaryRate}%
              </Text>
            </View>
            <View style={styles.rateTrack}>
              <View style={[styles.rateFill, { width: `${stats.summaryRate}%` as any, backgroundColor: stats.summaryRate >= 60 ? theme.colors.success : theme.colors.error }]} />
            </View>
          </View>

          {/* Incidents chart */}
          {topByIncidents.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Operations by Incident Count</Text>
              <View style={styles.barCard}>
                {topByIncidents.map(op => (
                  <BarRow
                    key={op.id}
                    label={op.title}
                    count={op.incidents || 0}
                    max={maxIncidents}
                    color={theme.colors.error}
                    theme={theme}
                  />
                ))}
              </View>
            </>
          )}

          {/* Operation list table */}
          <Text style={styles.sectionTitle}>Operations Summary Table</Text>
          <View style={styles.tableCard}>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderCell, { flex: 2 }]}>Operation</Text>
              <Text style={styles.tableHeaderCell}>Status</Text>
              <Text style={styles.tableHeaderCell}>Personnel</Text>
              <Text style={styles.tableHeaderCell}>Incidents</Text>
            </View>
            {operations.map(op => (
              <View key={op.id} style={styles.tableRow}>
                <View style={{ flex: 2 }}>
                  <Text style={styles.tableCell} numberOfLines={1}>{op.title}</Text>
                  <Text style={styles.tableCellSub} numberOfLines={1}>{op.gideon}</Text>
                </View>
                <View style={[styles.tableStatusChip, { backgroundColor: op.status === 'Active' ? `${theme.colors.success}20` : `${theme.colors.warning}20` }]}>
                  <Text style={{ fontSize: 10, fontWeight: '700', color: op.status === 'Active' ? theme.colors.success : theme.colors.warning }}>
                    {op.status}
                  </Text>
                </View>
                <Text style={[styles.tableNumCell, { color: theme.colors.primary }]}>{op.personnel}</Text>
                <Text style={[styles.tableNumCell, { color: (op.incidents || 0) > 0 ? theme.colors.error : theme.colors.textSecondary }]}>{op.incidents || 0}</Text>
              </View>
            ))}
          </View>

          {/* Quick actions */}
          <View style={styles.quickRow}>
            <TouchableOpacity style={styles.qBtn} onPress={() => router.push('/(app)/operationHistory')} activeOpacity={0.8}>
              <Ionicons name="time-outline" size={16} color={theme.colors.primary} />
              <Text style={styles.qBtnText}>Full History</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.qBtn} onPress={() => router.push('/(app)/exportData')} activeOpacity={0.8}>
              <Ionicons name="download-outline" size={16} color={theme.colors.primary} />
              <Text style={styles.qBtnText}>Export CSV</Text>
            </TouchableOpacity>
          </View>

        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const reportStyles = (theme: AppTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  backBtn: { padding: 6 },
  title: { fontSize: 22, fontWeight: '800', color: theme.colors.text, letterSpacing: -0.4 },
  subtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  exportBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10,
    backgroundColor: `${theme.colors.primary}15`,
    borderWidth: 1, borderColor: `${theme.colors.primary}40`,
  },
  exportBtnText: { fontSize: 13, fontWeight: '700', color: theme.colors.primary },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },
  sectionTitle: {
    fontSize: 13, fontWeight: '700', color: theme.colors.text,
    textTransform: 'uppercase', letterSpacing: 0.6,
    marginBottom: 12, marginTop: 6,
  },

  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { marginTop: 12, fontSize: 14, color: theme.colors.textSecondary },

  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  metricCard: {
    flex: 1, minWidth: '45%', backgroundColor: theme.colors.card,
    borderRadius: 12, padding: 14, borderWidth: 1, borderColor: theme.colors.border,
    alignItems: 'flex-start',
  },
  metricIcon: {
    width: 36, height: 36, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center', marginBottom: 10,
  },
  metricValue: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  metricLabel: { fontSize: 12, color: theme.colors.textSecondary, fontWeight: '600', marginTop: 2 },
  metricSub: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },

  metricsRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  metricLargeCard: {
    width: 120, backgroundColor: `${theme.colors.primary}10`,
    borderRadius: 14, padding: 14, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: `${theme.colors.primary}25`,
  },
  metricLargeIcon: {
    width: 52, height: 52, borderRadius: 14, backgroundColor: `${theme.colors.primary}20`,
    alignItems: 'center', justifyContent: 'center', marginBottom: 10,
  },
  metricLargeNum: { fontSize: 30, fontWeight: '800', letterSpacing: -1 },
  metricLargeLabel: { fontSize: 10, color: theme.colors.textSecondary, fontWeight: '600', textAlign: 'center', marginTop: 4 },
  smallMetric: {
    flex: 1, backgroundColor: theme.colors.card, borderRadius: 10, padding: 12,
    borderLeftWidth: 3, borderWidth: 1, borderColor: theme.colors.border,
  },
  smallMetricNum: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
  smallMetricLabel: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600', marginTop: 2 },

  ratesCard: {
    backgroundColor: theme.colors.card, borderRadius: 14, padding: 16,
    borderWidth: 1, borderColor: theme.colors.border, marginBottom: 20,
  },
  rateRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  rateLabel: { fontSize: 14, fontWeight: '600', color: theme.colors.text },
  ratePct: { fontSize: 16, fontWeight: '800' },
  rateTrack: { height: 8, backgroundColor: `${theme.colors.textSecondary}20`, borderRadius: 4, overflow: 'hidden' },
  rateFill: { height: '100%', borderRadius: 4 },

  barCard: {
    backgroundColor: theme.colors.card, borderRadius: 14, padding: 16,
    borderWidth: 1, borderColor: theme.colors.border, marginBottom: 20, gap: 10,
  },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  barLabel: { width: 100, fontSize: 12, color: theme.colors.text, fontWeight: '600' },
  barTrack: { flex: 1, height: 10, backgroundColor: `${theme.colors.textSecondary}15`, borderRadius: 5, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5 },
  barCount: { width: 24, textAlign: 'right', fontSize: 12, fontWeight: '700' },

  tableCard: {
    backgroundColor: theme.colors.card, borderRadius: 14, overflow: 'hidden',
    borderWidth: 1, borderColor: theme.colors.border, marginBottom: 20,
  },
  tableHeader: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10,
    backgroundColor: `${theme.colors.textSecondary}10`,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  tableHeaderCell: { flex: 1, fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.4 },
  tableRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  tableCell: { fontSize: 13, fontWeight: '600', color: theme.colors.text },
  tableCellSub: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 1 },
  tableStatusChip: { flex: 1, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 8, alignItems: 'center' },
  tableNumCell: { flex: 1, textAlign: 'center', fontSize: 14, fontWeight: '700' },

  quickRow: { flexDirection: 'row', gap: 10 },
  qBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    backgroundColor: theme.colors.card, borderRadius: 12, paddingVertical: 13,
    borderWidth: 1, borderColor: `${theme.colors.primary}30`,
  },
  qBtnText: { fontSize: 13, fontWeight: '700', color: theme.colors.primary },
});
