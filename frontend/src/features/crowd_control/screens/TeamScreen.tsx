import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, ScrollView, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSelector } from 'react-redux';

import { RootState } from '../../../state/store';
import { useGetMyTeammatesQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { LeadershipGroup } from '../../../types';

import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { OnlineDot, useOnlineIds } from '../../shared/components/OnlineDot';

// "See All Personnel" for Crowd Control: everyone on the person's own team(s) -
// each operation they are rostered on, with the people sharing their role there.
// Names, who leads, and whether their app is open right now (green = online). No
// contact details and no positions: the server only sends names for a team list.

const ROLE_LABELS: Record<string, string> = {
  surveillance: 'Surveillance',
  access_control: 'Access Control',
  traffic_unit: 'Traffic Unit',
  crowd_control: 'Crowd Control',
  quick_response: 'Quick Response',
};
const roleLabel = (role: string) => ROLE_LABELS[role] || role.replace(/_/g, ' ');

const TeamScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const user = useSelector((state: RootState) => state.auth.user);
  const { data: groups = [], isLoading, isError, isFetching, refetch } = useGetMyTeammatesQuery(undefined, {
    pollingInterval: 60000,
    skipPollingIfUnfocused: true,
  });
  const online = useOnlineIds();

  const totalPeople = new Set(groups.flatMap((g: LeadershipGroup) => g.members.map((m) => m.user_id))).size;
  const onlineNow = new Set(
    groups.flatMap((g: LeadershipGroup) => g.members.filter((m) => online.has(m.user_id)).map((m) => m.user_id)),
  ).size;

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="My Team" subtitle="All personnel" icon="people" showBackButton userAvatar={user?.avatar} />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 60 }} color={theme.colors.primary} />
      ) : isError ? (
        <TouchableOpacity onPress={() => refetch()} accessibilityRole="button" accessibilityLabel="Retry loading the team">
          <Text style={styles.empty}>Could not load your team. Tap to retry.</Text>
        </TouchableOpacity>
      ) : groups.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Ionicons name="people-outline" size={44} color={theme.colors.textSecondary} />
          <Text style={styles.empty}>
            You are not on a running operation&apos;s team right now, so there is nobody to list. Your team appears here when an Admin
            adds you to an operation.
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={isFetching} onRefresh={refetch} tintColor={theme.colors.primary} />}
        >
          <View style={styles.summary}>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryNumber}>{totalPeople}</Text>
              <Text style={styles.summaryLabel}>People</Text>
            </View>
            <View style={styles.summaryBox}>
              <Text style={[styles.summaryNumber, { color: theme.colors.success }]}>{onlineNow}</Text>
              <Text style={styles.summaryLabel}>Online now</Text>
            </View>
          </View>

          {groups.map((group: LeadershipGroup) => (
            <View key={`${group.operation_id}-${group.role}`} style={styles.group}>
              <Text style={styles.groupTitle}>{group.operation_name}</Text>
              <Text style={styles.groupSub}>
                {roleLabel(group.role)} · {group.members.length} {group.members.length === 1 ? 'person' : 'people'}
              </Text>
              {[...group.members]
                // Lead first, then online people, then by name.
                .sort((a, b) => Number(b.is_lead) - Number(a.is_lead) || Number(online.has(b.user_id)) - Number(online.has(a.user_id)) || a.name.localeCompare(b.name))
                .map((member) => (
                  <View key={member.user_id} style={styles.row}>
                    <OnlineDot online={online.has(member.user_id)} size={10} userId={member.user_id} />
                    <Text style={styles.name}>{member.name || `User #${member.user_id}`}</Text>
                    {member.is_lead && (
                      <View style={styles.leadBadge}>
                        <Ionicons name="star" size={12} color={theme.colors.warning} />
                        <Text style={styles.leadText}>Team lead</Text>
                      </View>
                    )}
                    {member.user_id !== Number(user?.id) && (
                      <TouchableOpacity
                        onPress={() => router.push({ pathname: '/(app)/chat', params: { startUserId: String(member.user_id) } })}
                        accessibilityRole="button"
                        accessibilityLabel={`Message ${member.name}`}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      >
                        <Ionicons name="chatbubble-ellipses-outline" size={20} color={theme.colors.primary} />
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
            </View>
          ))}
        </ScrollView>
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    content: { paddingHorizontal: 20, paddingBottom: 40 },
    emptyWrap: { alignItems: 'center', paddingHorizontal: 30, marginTop: 60, gap: 14 },
    empty: { fontSize: 14, color: theme.colors.textSecondary, textAlign: 'center', marginTop: 20 },
    summary: { flexDirection: 'row', gap: 12, marginTop: 12, marginBottom: 6 },
    summaryBox: { flex: 1, backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, paddingVertical: 14, alignItems: 'center' },
    summaryNumber: { fontSize: 26, fontWeight: '900', color: theme.colors.text },
    summaryLabel: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary, marginTop: 2 },
    group: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 16, marginTop: 14 },
    groupTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
    groupSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2, marginBottom: 8 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderTopWidth: 1, borderTopColor: theme.colors.border },
    name: { flex: 1, fontSize: 15, fontWeight: '700', color: theme.colors.text },
    leadBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    leadText: { fontSize: 11, fontWeight: '800', color: theme.colors.warning },
  });

export default TeamScreen;
