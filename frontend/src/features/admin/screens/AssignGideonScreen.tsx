import { useGetActiveUsersQuery } from '../../../state/hooks/useGetActiveUsersQuery';
import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router, useLocalSearchParams } from 'expo-router';
import {
    useGetOperationsQuery,
    useAttachGideonToOperationMutation,
    useGetBroadcastsQuery
} from '../../../state/features/apiSlice';
import { Picker } from '@react-native-picker/picker';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const AssignGideonScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const params = useLocalSearchParams<{ operationId?: string | string[]; operationTitle?: string | string[] }>();
  const initialOperationId = (Array.isArray(params.operationId) ? params.operationId[0] : params.operationId) || null;
  const [selectedGideonId, setSelectedGideonId] = useState<string | null>(null);
  const [selectedOperationId, setSelectedOperationId] = useState<string | null>(initialOperationId);
  const lockOperation = initialOperationId !== null;
  const { user } = useSelector((state: RootState) => state.auth);

  // The screen stays mounted in the background when you navigate away (shared
  // tab navigator), so reopening it for a different operation would otherwise
  // keep showing the previous operation/leader. Reset whenever the operation
  // this screen was opened for changes.
  useEffect(() => {
    setSelectedOperationId(initialOperationId);
    setSelectedGideonId(null);
  }, [initialOperationId]);

  const { data: usersData } = useGetActiveUsersQuery();
  const { data: operationsData } = useGetOperationsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();
  const [attachGideon, { isLoading: isAssigning }] = useAttachGideonToOperationMutation();

  // Any user can be picked to command an operation — the "gideon" role is no
  // longer something Admin grants separately beforehand, it's granted
  // automatically the moment someone is assigned here (and taken back once
  // they're no longer commanding any active operation).
  const eligibleUsers = useMemo(() => usersData || [], [usersData]);

  const doAssignGideon = async () => {
    if (!selectedGideonId || !selectedOperationId) return;
    try {
      await attachGideon({ operation_id: parseInt(selectedOperationId, 10), user_id: parseInt(selectedGideonId, 10) }).unwrap();
      Alert.alert('Success', 'Commander assigned.');
      router.back();
    } catch (error: any) { Alert.alert('Error', error?.data?.message || 'Assignment failed'); }
  };

  const handleAssignGideon = () => {
    if (!selectedGideonId || !selectedOperationId) return Alert.alert('Error', 'Selection required');
    const operation = operationsData?.find(op => op.id === selectedOperationId);
    const newGideon = eligibleUsers.find(u => String(u.id) === selectedGideonId);
    const newGideonName = newGideon?.name || 'this person';
    const message = operation?.gideon_id
      ? `Assign ${newGideonName} as commander of ${operation.title}? This will remove ${operation.gideon} as the current commander and revoke their Gideon access.`
      : `Assign ${newGideonName} as commander of ${operation?.title || 'this operation'}?`;
    Alert.alert('Confirm commander assignment', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Assign', onPress: doAssignGideon },
    ]);
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Assign Commander" subtitle="Operation Gideon" icon="ribbon" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Leader Selection" containerStyle={{ marginTop: -20 }}>
        <Text style={styles.label}>Select Gideon Officer</Text>
        <View style={styles.pickerBox}>
            <Picker selectedValue={selectedGideonId} onValueChange={setSelectedGideonId} mode="dropdown" dropdownIconColor={theme.colors.text} style={{ color: theme.colors.text, backgroundColor: theme.colors.card }} itemStyle={{ color: theme.colors.text }}>
                <Picker.Item label="-- Choose Leader --" value={null} color={theme.colors.text} />
                {eligibleUsers.map(u => <Picker.Item key={u.id} label={u.name} value={u.id} color={theme.colors.text} />)}
            </Picker>
        </View>
      </DashboardSection>

      <DashboardSection title="Operation Target">
        <Text style={styles.label}>Operational Command</Text>
        <View style={styles.pickerBox}>
            <Picker selectedValue={selectedOperationId} onValueChange={setSelectedOperationId} enabled={!lockOperation} mode="dropdown" dropdownIconColor={theme.colors.text} style={{ color: theme.colors.text, backgroundColor: theme.colors.card }} itemStyle={{ color: theme.colors.text }}>
                <Picker.Item label="-- Choose Operation --" value={null} color={theme.colors.text} />
                {operationsData?.map(op => <Picker.Item key={op.id} label={op.title} value={op.id} color={theme.colors.text} />)}
            </Picker>
        </View>
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity
            style={[styles.submitBtn, (!selectedGideonId || !selectedOperationId || isAssigning) && { opacity: 0.6 }]}
            onPress={handleAssignGideon}
            disabled={!selectedGideonId || !selectedOperationId || isAssigning}
            accessibilityLabel={isAssigning ? 'Assigning commander' : 'Confirm commander assignment'}
            accessibilityRole="button"
          >
              {isAssigning ? <ActivityIndicator color={theme.colors.white} /> : <><Ionicons name="diamond" size={20} color={theme.colors.white} /><Text style={styles.submitBtnText}>CONFIRM COMMANDER</Text></>}
          </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  pickerBox: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 24, overflow: 'hidden' },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  submitBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});

export default AssignGideonScreen;
