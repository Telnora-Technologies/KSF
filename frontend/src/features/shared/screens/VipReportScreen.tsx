import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useGetVipVisitReportQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import { ScreenContainer } from '../components/ScreenContainer';
import { AppHeader } from '../components/AppHeader';
import { StatusBadge } from '../components/StatusBadge';
import { TourTarget } from '../../tutor/TourTarget';

// Admin + M&E only (see rolePermissions.ts 'vipReport'). Answers the
// question neither role had a way to answer before: how often has this VIP
// actually come in, and did their last visit end with a safe check-out.
const VipReportScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth);
  const { data: report, isLoading, isFetching, refetch } = useGetVipVisitReportQuery();
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const list = report ?? [];
    const filtered = search.trim()
      ? list.filter((r) => `${r.first_name} ${r.last_name}`.toLowerCase().includes(search.trim().toLowerCase()))
      : list;
    return [...filtered].sort((a, b) => b.visit_count - a.visit_count);
  }, [report, search]);

  const totals = useMemo(() => {
    const list = report ?? [];
    return {
      totalVips: list.length,
      present: list.filter((r) => r.present).length,
      totalVisits: list.reduce((sum, r) => sum + r.visit_count, 0),
    };
  }, [report]);

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="VIP Report" subtitle="Visit frequency & attendance" icon="bar-chart" userAvatar={user?.avatar} showBackButton />

      <TourTarget id="me.vip_stats"><View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{totals.totalVips}</Text>
          <Text style={styles.statLabel}>VIPs</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={[styles.statValue, { color: theme.colors.success }]}>{totals.present}</Text>
          <Text style={styles.statLabel}>On Site Now</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{totals.totalVisits}</Text>
          <Text style={styles.statLabel}>Total Visits</Text>
        </View>
      </View></TourTarget>

      <TourTarget id="me.vip_search"><View style={styles.searchBar}>
        <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search VIP name..."
          placeholderTextColor={theme.colors.textSecondary}
          value={search}
          onChangeText={setSearch}
        />
        <TouchableOpacity onPress={() => refetch()} accessibilityLabel="Refresh report" accessibilityRole="button" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="refresh" size={20} color={theme.colors.primary} />
        </TouchableOpacity>
      </View></TourTarget>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.primary} />
      ) : rows.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="bar-chart-outline" size={56} color={theme.colors.textSecondary} />
          <Text style={styles.emptyText}>{search ? `No VIPs match "${search}"` : 'No visit data yet'}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
          {isFetching && <ActivityIndicator style={{ marginBottom: 8 }} color={theme.colors.primary} />}
          {rows.map((r) => (
            <View key={r.vip_member_id} style={styles.row}>
              <View style={styles.rowTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{r.first_name} {r.last_name}</Text>
                  {!!r.title && <Text style={styles.title}>{r.title}</Text>}
                </View>
                <StatusBadge label={r.present ? 'On Site' : 'Away'} type={r.present ? 'success' : 'neutral'} />
              </View>
              <View style={styles.metricsRow}>
                <View style={styles.metric}>
                  <Text style={styles.metricValue}>{r.visit_count}</Text>
                  <Text style={styles.metricLabel}>Visits</Text>
                </View>
                <View style={styles.metric}>
                  <Text style={styles.metricValueSmall}>
                    {r.last_check_in ? new Date(r.last_check_in).toLocaleDateString([], { dateStyle: 'medium' }) : '—'}
                  </Text>
                  <Text style={styles.metricLabel}>Last Arrival</Text>
                </View>
                <View style={styles.metric}>
                  <Text style={styles.metricValueSmall}>
                    {r.last_check_out
                      ? new Date(r.last_check_out).toLocaleDateString([], { dateStyle: 'medium' })
                      : (r.visit_count > 0 ? 'Still on site' : '—')}
                  </Text>
                  <Text style={styles.metricLabel}>Last Safe Exit</Text>
                </View>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginBottom: 12 },
  statCard: { flex: 1, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 12, alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
  statLabel: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2, fontWeight: '600' },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 12, backgroundColor: theme.colors.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: theme.colors.border },
  searchInput: { flex: 1, paddingVertical: 12, fontSize: 15, color: theme.colors.text },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingTop: 60 },
  emptyText: { color: theme.colors.textSecondary, marginTop: 12, fontSize: 15 },
  listContent: { paddingHorizontal: 16, paddingBottom: 40, gap: 12 },
  row: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 14 },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  name: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  title: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  metricsRow: { flexDirection: 'row', marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.colors.border },
  metric: { flex: 1, alignItems: 'center' },
  metricValue: { fontSize: 18, fontWeight: '800', color: theme.colors.primary },
  metricValueSmall: { fontSize: 12, fontWeight: '700', color: theme.colors.text, textAlign: 'center' },
  metricLabel: { fontSize: 10, color: theme.colors.textSecondary, marginTop: 4, fontWeight: '600' },
});

export default VipReportScreen;
