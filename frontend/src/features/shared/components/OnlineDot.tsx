import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useAppTheme } from '../../../theme/useAppTheme';
import { useGetOnlineUserIdsQuery } from '../../../state/features/apiSlice';

// Green = the person's app is open right now (the server counts someone online
// for 3 minutes after their last "I'm here"); grey = it is not. A grey dot does
// NOT mean the person has left - a phone sleeps a background app.

// Everyone online right now, refreshed once a minute. Skip it on screens with no
// people to mark.
export const useOnlineIds = (skip = false): Set<number> => {
  const { data } = useGetOnlineUserIdsQuery(undefined, { pollingInterval: 60000, skipPollingIfUnfocused: true, skip });
  return React.useMemo(() => new Set(data ?? []), [data]);
};

export const OnlineDot: React.FC<{ online: boolean; size?: number }> = ({ online, size = 10 }) => {
  const theme = useAppTheme();
  return (
    <View
      accessibilityLabel={online ? 'Online' : 'Offline'}
      style={[
        styles.dot,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: online ? theme.colors.success : theme.colors.textSecondary, opacity: online ? 1 : 0.5 },
      ]}
    />
  );
};

const styles = StyleSheet.create({
  dot: { marginHorizontal: 6 },
});
