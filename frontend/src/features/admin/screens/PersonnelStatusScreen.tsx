import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Image,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../../../theme/useAppTheme';
import { useGetUsersLocationsQuery } from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

// C7b: a real, org-wide "who's online right now" view for Admin. Nothing
// else in the app already does this cleanly - the closest existing things
// (Tracking's own Active/Idle list, the Users screen's account-status
// badges, a shift picker's plain "has a location or not") each use a
// different, narrower rule for a different purpose. This screen defines its
// own explicit three-state picture instead of reusing any of them:
//   Online  - a location update within the last 5 minutes
//   Idle    - a location update within the last 15 minutes (but over 5)
//   Offline - no location on file at all, or nothing in the last 15 minutes
const ONLINE_MINUTES = 5;
const IDLE_MINUTES = 15;

type PresenceStatus = 'Online' | 'Idle' | 'Offline';

const statusFor = (updatedAt?: string): { status: PresenceStatus; lastSeen: string } => {
  if (!updatedAt) return { status: 'Offline', lastSeen: 'No location on file' };
  const diffMinutes = (Date.now() - new Date(updatedAt).getTime()) / (1000 * 60);
  const lastSeen = diffMinutes < 1 ? 'Just now' : diffMinutes < 60 ? `${Math.floor(diffMinutes)}m ago` : `${Math.floor(diffMinutes / 60)}h ago`;
  if (diffMinutes <= ONLINE_MINUTES) return { status: 'Online', lastSeen };
  if (diffMinutes <= IDLE_MINUTES) return { status: 'Idle', lastSeen };
  return { status: 'Offline', lastSeen };
};

const badgeTypeFor = (status: PresenceStatus): 'success' | 'warning' | 'neutral' =>
  status === 'Online' ? 'success' : status === 'Idle' ? 'warning' : 'neutral';

const PersonnelStatusScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [search, setSearch] = useState('');

  // Same 10s cadence as the Tracking screen's own live list - this data is
  // already being polled that often elsewhere, so nothing new is added to
  // how often the server gets asked.
  const { data: usersData, isLoading } = useGetUsersLocationsQuery(undefined, { pollingInterval: 10000, skipPollingIfUnfocused: true});

  const personnel = useMemo(() => {
    const rows = (usersData || []).map((u) => {
      const { status, lastSeen } = statusFor(u.current_location?.updated_at);
      return { ...u, presenceStatus: status, lastSeen };
    });
    const order: Record<PresenceStatus, number> = { Online: 0, Idle: 1, Offline: 2 };
    return rows
      .filter((u) => !search.trim() || u.name.toLowerCase().includes(search.trim().toLowerCase()))
      .sort((a, b) => order[a.presenceStatus] - order[b.presenceStatus] || a.name.localeCompare(b.name));
  }, [usersData, search]);

  const counts = useMemo(() => {
    const base = { Online: 0, Idle: 0, Offline: 0 };
    (usersData || []).forEach((u) => {
      base[statusFor(u.current_location?.updated_at).status] += 1;
    });
    return base;
  }, [usersData]);

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Live Status" subtitle="Who's online right now" icon="pulse" showBackButton />

      <View style={styles.statsRow}>
        <StatCard count={counts.Online} label="Online" color={theme.colors.success} />
        <StatCard count={counts.Idle} label="Idle" color={theme.colors.warning} />
        <StatCard count={counts.Offline} label="Offline" color={theme.colors.textSecondary} />
      </View>

      <View style={styles.searchContainer}>
        <View style={[styles.searchBar, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
          <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
          <TextInput
            style={[styles.searchInput, { color: theme.colors.text }]}
            placeholder="Search personnel..."
            placeholderTextColor={theme.colors.textSecondary}
            value={search}
            onChangeText={setSearch}
          />
        </View>
      </View>

      <DashboardSection title="Personnel" actionText={`${personnel.length} of ${usersData?.length || 0}`}>
        {isLoading ? (
          <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 12 }} />
        ) : personnel.length === 0 ? (
          <Text style={styles.emptyText}>No personnel match this search.</Text>
        ) : (
          personnel.map((p) => (
            <View key={p.id} style={[styles.row, { borderBottomColor: theme.colors.border }]}>
              <Image source={{ uri: p.avatar }} style={styles.avatar} />
              <View style={styles.rowInfo}>
                <Text style={[styles.name, { color: theme.colors.text }]}>{p.name}</Text>
                <Text style={[styles.meta, { color: theme.colors.textSecondary }]}>
                  {(p.role ? p.role.replace(/_/g, ' ') : 'No role')} • {p.lastSeen}
                </Text>
              </View>
              <StatusBadge label={p.presenceStatus} type={badgeTypeFor(p.presenceStatus)} />
            </View>
          ))
        )}
      </DashboardSection>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) =>
  StyleSheet.create({
    statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginBottom: 12 },
    searchContainer: { paddingHorizontal: 20, marginBottom: 8 },
    searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
    searchInput: { flex: 1, fontSize: 14 },
    emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
    row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1 },
    avatar: { width: 40, height: 40, borderRadius: 20, marginRight: 12 },
    rowInfo: { flex: 1 },
    name: { fontSize: 15, fontWeight: '700' },
    meta: { fontSize: 12, marginTop: 2, textTransform: 'capitalize' },
  });

export default PersonnelStatusScreen;
