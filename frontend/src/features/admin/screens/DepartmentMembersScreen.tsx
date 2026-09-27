import React, { useMemo, useEffect, useState } from 'react';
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
import { useDispatch } from 'react-redux';
import { apiSlice, useDeleteWorkforceMutation, useGetWorkforceQuery, useGetBroadcastsQuery, useGetRegionsQuery, useUploadWorkforceCsvMutation, useGetWorkforceUploadJobQuery } from '../../../state/features/apiSlice';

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

  const { data: workforceData = [], isLoading, refetch: refetchWorkforce } = useGetWorkforceQuery();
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
    // Revoked (inactive) people are kept on the server for ID history but
    // aren't current members, so they don't belong in this list.
    return workforceData.filter(member => member.department_id === departmentId && member.is_active);
  }, [workforceData, departmentId]);

  const [uploadWorkforceCsv, { isLoading: isUploadingCsv }] = useUploadWorkforceCsvMutation();
  const dispatch = useDispatch();
  const [activeJobId, setActiveJobId] = useState<number | null>(null);
  const [jobDone, setJobDone] = useState(false);

  // Assigning IDs is a per-row DB transaction (see AssignWorkforceID) — for
  // a large CSV that's too slow to do inside one HTTP request, so the
  // upload just starts a background job and this polls it every 2s until
  // it's done.
  const { data: uploadJob, isError: jobLookupFailed } = useGetWorkforceUploadJobQuery(activeJobId as number, {
    skip: activeJobId === null,
    pollingInterval: jobDone ? 0 : 2000,
  });

  useEffect(() => {
    if (jobLookupFailed && !jobDone) {
      setJobDone(true);
      Alert.alert('Lost Contact', 'Could not check on the upload. It may still be running — refresh this list before uploading again.');
    }
  }, [jobLookupFailed]);

  useEffect(() => {
    if (!uploadJob || uploadJob.status === 'processing') return;
    setJobDone(true);
    if (uploadJob.status === 'completed') {
      refetchWorkforce();
      dispatch(apiSlice.util.invalidateTags(['Workforce', 'WorkforceIdSlot']));
      const createdCount = uploadJob.success_count;
      const failedCount = uploadJob.failed_count;
      if (failedCount > 0) {
        const failedDetail = ((uploadJob.results?.failed || []) as any[])
          .map((f) => `Row ${f.row}${f.name ? ` (${f.name})` : ''}: ${f.error}`)
          .join('\n');
        Alert.alert(
          'Upload Completed With Errors',
          `${createdCount} ID(s) assigned, ${failedCount} row(s) failed.\n\n${failedDetail}`
        );
      } else {
        Alert.alert('Success', `${createdCount} workforce ID(s) assigned successfully.`);
      }
    } else {
      Alert.alert('Upload Failed', uploadJob.error || 'The import job failed.');
    }
  }, [uploadJob]);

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

          const startedJob = await uploadWorkforceCsv(formData).unwrap();
          setJobDone(false);
          setActiveJobId(startedJob.id);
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
      Alert.alert('Select a Branch', 'Choose a branch before uploading.');
      return;
    }
    setShowLocationPicker(false);
    pickAndUploadCsv(csvLocationId);
  };

  const handleDeleteMember = (memberId: number, memberName: string) => {
    Alert.alert(
      'Revoke ID Badge',
      `Revoke ${memberName}'s ID badge and remove them from this list? Their badge number stays locked for 72 hours before it can be reissued.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteWorkforce(memberId).unwrap();
            } catch (err: any) {
              Alert.alert('Error', err?.data?.message || 'Failed to revoke the ID badge.');
            }
          },
        },
      ]
    );
  };

  const renderMember = ({ item }: any) => {
    // An outside person: their own name. (Older records were linked to an app user.)
    const name = item.name || (item.user ? `${item.user.firstname} ${item.user.lastname}` : item.label || 'Unnamed');
    const branch = item.location?.name || item.Location?.name;
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => router.push({ pathname: '/editWorkforce', params: { id: String(item.id), name: item.name || '', age: item.age ? String(item.age) : '', phone: item.phone_number || '', label: item.label || '' } })}
        style={[styles.itemCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
        accessibilityLabel={`Edit ${name}`}
        accessibilityRole="button"
      >
        <View style={styles.itemMain}>
          <Ionicons name="person" size={22} color={theme.colors.textSecondary} />
          <View style={styles.itemInfo}>
            <Text style={[styles.itemTitle, { color: theme.colors.text }]}>{name}</Text>
            <Text style={[styles.itemSub, { color: theme.colors.textSecondary }]}>
              {[item.label, branch, item.phone_number].filter(Boolean).join(' · ') || item.department?.name || 'Department member'}
            </Text>
          </View>
        </View>
        <View style={styles.itemActions}>
          <StatusBadge label={item.is_active ? 'ACTIVE' : 'IDLE'} type="info" />
          <TouchableOpacity
            style={styles.trashButton}
            onPress={() => handleDeleteMember(item.id, name)}
            disabled={isDeleting}
            accessibilityLabel={`Revoke ID badge for ${name}`}
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="trash-outline" size={18} color={theme.colors.error} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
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
        <TouchableOpacity
          style={[styles.actionCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
          onPress={handleAddMember}
          accessibilityLabel="Add Person"
          accessibilityRole="button"
        >
          <Ionicons name="person-add" size={20} color={theme.colors.primary} />
          <Text style={[styles.actionText, { color: theme.colors.text }]}>Add Person</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
          onPress={handleUploadCsvPress}
          disabled={isUploadingCsv}
          accessibilityLabel={isUploadingCsv ? 'Uploading CSV' : 'Upload CSV'}
          accessibilityRole="button"
        >
          <Ionicons name="cloud-upload-outline" size={20} color={theme.colors.primary} />
          <Text style={[styles.actionText, { color: theme.colors.text }]}>{isUploadingCsv ? 'Uploading…' : 'Upload CSV'}</Text>
        </TouchableOpacity>
      </View>

      {uploadJob && uploadJob.status === 'processing' && (
        <View style={styles.locationPickerRow}>
          <Text style={[styles.actionText, { color: theme.colors.text, marginBottom: 6 }]}>
            Assigning IDs… {uploadJob.processed} of {uploadJob.total}
          </Text>
          <View style={[styles.progressTrack, { backgroundColor: theme.colors.border }]}>
            <View style={[styles.progressFill, { backgroundColor: theme.colors.primary, width: `${uploadJob.total ? Math.round((uploadJob.processed / uploadJob.total) * 100) : 0}%` }]} />
          </View>
        </View>
      )}

      {showLocationPicker && (
        <View style={styles.locationPickerRow}>
          <Text style={[styles.actionText, { color: theme.colors.text, marginBottom: 6 }]}>Upload people to which branch?</Text>
          <View style={[styles.pickerBox, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <Picker selectedValue={csvLocationId} onValueChange={setCsvLocationId} mode="dropdown">
              <Picker.Item label="-- Select Branch --" value={null} />
              {locations.map(loc => <Picker.Item key={loc.id} label={loc.name} value={loc.id} />)}
            </Picker>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <TouchableOpacity
              style={styles.pickerConfirmBtn}
              onPress={handleConfirmCsvLocation}
              accessibilityLabel="Continue"
              accessibilityRole="button"
            >
              <Text style={styles.pickerConfirmText}>Continue</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.pickerConfirmBtn, { backgroundColor: theme.colors.border }]}
              onPress={() => setShowLocationPicker(false)}
              accessibilityLabel="Cancel"
              accessibilityRole="button"
            >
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
              <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Add a person, or upload a CSV file with the columns name, age and phone, to populate this department.</Text>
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
  progressTrack: { height: 5, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  pickerBox: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  // '#111827' is a deliberate fixed near-black CTA background paired with white
  // text - no theme token maps to this exact fixed-contrast shade, matching the
  // same convention used elsewhere (e.g. AddVipScreen, ReportIncidentScreen).
  pickerConfirmBtn: { flex: 1, backgroundColor: '#111827', padding: 12, borderRadius: 10, alignItems: 'center' },
  pickerConfirmText: { color: theme.colors.white, fontWeight: '700' },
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
