import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Picker } from '@react-native-picker/picker';
import { router, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { useAppTheme } from '../../../theme/useAppTheme';
import { useDeleteWorkforceMutation, useGetWorkforceQuery, useGetBroadcastsQuery, useGetRegionsQuery, useUploadWorkforceCsvMutation } from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatusBadge } from '../../shared/components/StatusBadge';

const DepartmentMembersScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const params = useLocalSearchParams<{ departmentId?: string | string[]; departmentName?: string | string[]; regionId?: string | string[] }>();
  const parseNumberParam = (value?: string | string[]) => {
    if (!value) return null;
    const rawValue = Array.isArray(value) ? value[0] : value;
    const parsed = parseInt(rawValue, 10);
    return Number.isNaN(parsed) ? null : parsed;
  };
  const departmentId = parseNumberParam(params.departmentId);
  const regionId = parseNumberParam(params.regionId);
  const departmentName = Array.isArray(params.departmentName) ? params.departmentName[0] : params.departmentName;

  const { data: workforceData = [], isLoading } = useGetWorkforceQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();
  const { data: locations = [] } = useGetRegionsQuery();
  const [deleteWorkforce, { isLoading: isDeleting }] = useDeleteWorkforceMutation();
  // CSV upload needs a location — DepartmentMembersScreen is opened without
  // one by default (a department can span many locations), so fall back to
  // a param only a deep link would supply and otherwise ask the admin to
  // pick one via csvLocationId before uploading.
  const [csvLocationId, setCsvLocationId] = React.useState<number | null>(regionId);
  const [showLocationPicker, setShowLocationPicker] = React.useState(false);

  const members = useMemo(() => {
    if (!departmentId) return [];
    return workforceData.filter(member => member.department_id === departmentId);
  }, [workforceData, departmentId]);

  const [uploadWorkforceCsv, { isLoading: isUploadingCsv }] = useUploadWorkforceCsvMutation();

  const handleAddMember = () => {

    if (!departmentId) return;
    // Departments can operate in multiple locations, so the location is no
    // longer inherited from the previous screen — the admin picks it on
    // the add-member screen itself.
    router.push({
      pathname: '/(app)/addWorkforce',
      params: {
        departmentId: String(departmentId),
      },
    });
  };

  const handleUploadCsvPress = () => {
    if (!departmentId) return;
    if (!csvLocationId) {
      setShowLocationPicker(true);
      return;
    }
    pickAndUploadCsv(csvLocationId);
  };

  const pickAndUploadCsv = async (locationId: number) => {
    if (!departmentId) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/csv'],
      });
      if (!result.canceled && result.assets?.[0]) {
        try {
          const formData = new FormData();
          formData.append('csvFile', {
            uri: result.assets[0].uri,
            name: 'workforce.csv',
            type: 'text/csv',
          } as any);
          formData.append('department_id', String(departmentId));
          formData.append('location_id', String(locationId));

          const uploadResult: any = await uploadWorkforceCsv(formData).unwrap();
          const createdCount = uploadResult?.data?.created_count ?? 0;
          const failedCount = uploadResult?.data?.failed_count ?? 0;
          if (failedCount > 0) {
            const failedDetail = (uploadResult?.data?.failed || [])
              .map((f: any) => `user ${f.user_id}: ${f.error}`)
              .join('\n');
            Alert.alert(
              'Upload Completed With Errors',
              `${createdCount} ID(s) assigned, ${failedCount} row(s) failed.\n\n${failedDetail}`
            );
          } else {
            Alert.alert('Success', `${createdCount} workforce ID(s) assigned successfully.`);
          }
        } catch (err: any) {
          Alert.alert('Upload Failed', err?.data?.message || 'Could not upload the file. Please try again.');
        }
      }
    } catch {
      Alert.alert('Error', 'Failed to select file.');
    }
  };

  const handleConfirmCsvLocation = () => {
    if (!csvLocationId) {
      Alert.alert('Select a Location', 'Choose a location before uploading.');
      return;
    }
    setShowLocationPicker(false);
    pickAndUploadCsv(csvLocationId);
  };

  const handleDeleteMember = (memberId: number, memberName: string) => {
    Alert.alert(
      'Remove Member',
      `Remove ${memberName} from this department?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteWorkforce(memberId).unwrap();
            } catch {
              Alert.alert('Error', 'Failed to remove member.');
            }
          },
        },
      ]
    );
  };

  const renderMember = ({ item }: any) => {
    const name = item.user ? `${item.user.firstname} ${item.user.lastname}` : item.label || 'Unnamed';
    return (
      <View style={[styles.itemCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
      >
        <View style={styles.itemMain}>
          <Ionicons name="person" size={22} color={theme.colors.textSecondary} />
          <View style={styles.itemInfo}>
            <Text style={[styles.itemTitle, { color: theme.colors.text }]}>{name}</Text>
            <Text style={[styles.itemSub, { color: theme.colors.textSecondary }]}>{item.department?.name || 'Department member'}</Text>
          </View>
        </View>
        <View style={styles.itemActions}>
          <StatusBadge label={item.is_active ? 'ACTIVE' : 'IDLE'} type="info" />
          <TouchableOpacity
            style={styles.trashButton}
            onPress={() => handleDeleteMember(item.id, name)}
            disabled={isDeleting}
          >
            <Ionicons name="trash-outline" size={18} color="#EF4444" />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader
        title={departmentName || 'Department'}
        subtitle="Members"
        icon="people"
        showBackButton
        userAvatar={undefined}
        notificationCount={broadcasts?.length}
      />

      <View style={styles.actionsRow}>
        <TouchableOpacity style={[styles.actionCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]} onPress={handleAddMember}>
          <Ionicons name="person-add" size={20} color={theme.colors.primary} />
          <Text style={[styles.actionText, { color: theme.colors.text }]}>Add Member</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.actionCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]} onPress={handleUploadCsvPress} disabled={isUploadingCsv}>
          <Ionicons name="cloud-upload-outline" size={20} color={theme.colors.primary} />
          <Text style={[styles.actionText, { color: theme.colors.text }]}>{isUploadingCsv ? 'Uploading…' : 'Upload CSV'}</Text>
        </TouchableOpacity>
      </View>

      {showLocationPicker && (
        <View style={styles.locationPickerRow}>
          <Text style={[styles.actionText, { color: theme.colors.text, marginBottom: 6 }]}>Upload members to which location?</Text>
          <View style={[styles.pickerBox, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <Picker selectedValue={csvLocationId} onValueChange={setCsvLocationId} mode="dropdown">
              <Picker.Item label="-- Select Location --" value={null} />
              {locations.map(loc => <Picker.Item key={loc.id} label={loc.name} value={loc.id} />)}
            </Picker>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <TouchableOpacity style={styles.pickerConfirmBtn} onPress={handleConfirmCsvLocation}>
              <Text style={styles.pickerConfirmText}>Continue</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.pickerConfirmBtn, { backgroundColor: theme.colors.border }]} onPress={() => setShowLocationPicker(false)}>
              <Text style={[styles.pickerConfirmText, { color: theme.colors.text }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.primary} />
      ) : (
        <FlatList
          data={members}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="people-outline" size={32} color={theme.colors.textSecondary} />
              <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>No members yet</Text>
              <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Add members or upload a CSV file to populate this department.</Text>
            </View>
          }
          renderItem={renderMember}
        />
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  actionsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -20, marginBottom: 12 },
  actionCard: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 14, borderRadius: 14, borderWidth: 1 },
  actionText: { fontSize: 13, fontWeight: '700' },
  locationPickerRow: { paddingHorizontal: 20, marginBottom: 12 },
  pickerBox: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  pickerConfirmBtn: { flex: 1, backgroundColor: '#111827', padding: 12, borderRadius: 10, alignItems: 'center' },
  pickerConfirmText: { color: '#FFFFFF', fontWeight: '700' },
  list: { padding: 20, paddingBottom: 100 },
  itemCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1 },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemInfo: { flex: 1 },
  itemTitle: { fontSize: 15, fontWeight: '700' },
  itemSub: { fontSize: 12, marginTop: 2 },
  itemActions: { alignItems: 'flex-end', gap: 8 },
  trashButton: { padding: 6, borderRadius: 10 },
  emptyState: { alignItems: 'center', padding: 32, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptySubtitle: { fontSize: 12, textAlign: 'center' },
});

export default DepartmentMembersScreen;
