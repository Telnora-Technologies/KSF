import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useAppTheme } from '../../../theme/useAppTheme';
import { useGetOnlineUserIdsQuery, useGetLastActiveQuery } from '../../../state/features/apiSlice';

// Green = the person's app is open right now (the server counts someone online
// for 3 minutes after their last "I'm here"); grey = it is not. A grey dot does
// NOT mean the person has left - a phone sleeps a background app. For a grey dot
// we show "last seen ..." when the server knows when the person was last active.

// Everyone online right now, refreshed once a minute. Skip it on screens with no
// people to mark.
export const useOnlineIds = (skip = false): Set<number> => {
  const { data } = useGetOnlineUserIdsQuery(undefined, { pollingInterval: 60000, skipPollingIfUnfocused: true, skip });
  return React.useMemo(() => new Set(data ?? []), [data]);
};

export const timeAgo = (unixSeconds: number): string => {
  const mins = Math.max(0, Math.floor((Date.now() / 1000 - unixSeconds) / 60));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
};

// Shared by every offline dot on screen: one request, cached by RTK Query.
const LastSeenText: React.FC<{ userId: number }> = ({ userId }) => {
  const theme = useAppTheme();
  const { data } = useGetLastActiveQuery(undefined, { pollingInterval: 60000, skipPollingIfUnfocused: true });
  const last = data?.[String(userId)];
  if (!last) return null;
  return <Text style={[styles.seen, { color: theme.colors.textSecondary }]}>Last seen {timeAgo(last)}</Text>;
};

export const OnlineDot: React.FC<{ online: boolean; size?: number; userId?: number }> = ({ online, size = 10, userId }) => {
  const theme = useAppTheme();
  return (
    <>
      <View
        accessibilityLabel={online ? 'Online' : 'Offline'}
        style={[
          styles.dot,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: online ? theme.colors.success : theme.colors.textSecondary, opacity: online ? 1 : 0.5 },
        ]}
      />
      {!online && userId != null ? <LastSeenText userId={userId} /> : null}
    </>
  );
};

const styles = StyleSheet.create({
  dot: { marginHorizontal: 6 },
  seen: { fontSize: 11, marginRight: 6 },
});
