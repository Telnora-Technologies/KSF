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
import { router, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { useAppTheme } from '../../../theme/useAppTheme';
import { useDeleteWorkforceMutation, useGetWorkforceQuery, useGetBroadcastsQuery , useUploadWorkforceCsvMutation } from '../../../state/features/apiSlice';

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
  const [deleteWorkforce, { isLoading: isDeleting }] = useDeleteWorkforceMutation();
  const [isUploading, setIsUploading] = React.useState(false);

  const members = useMemo(() => {
    if (!departmentId) return [];
    return workforceData.filter(member => member.department_id === departmentId);
  }, [workforceData, departmentId]);

  const [uploadWorkforceCsv, { isLoading: isUploadingCsv }] = useUploadWorkforceCsvMutation();

  const handleAddMember = () => {

    if (!departmentId || !regionId) return;
    router.push({
      pathname: '/(app)/addWorkforce',
      params: {
        departmentId: String(departmentId),
        regionId: String(regionId),
      },
    });
  };

  const handleUploadCsv = async () => {
    if (!departmentId || !regionId) return;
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
          formData.append('workforce_region_id', String(regionId));
          
          await uploadWorkforceCsv(formData).unwrap();
          Alert.alert('Success', 'Workforce CSV uploaded successfully.');
        } catch (err: any) {
          Alert.alert('Upload Failed', err?.data?.message || 'Could not upload the file. Please try again.');
        }
      }
    } catch {
      Alert.alert('Error', 'Failed to select file.');
    }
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
        <TouchableOpacity style={[styles.actionCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]} onPress={handleUploadCsv} disabled={isUploading}>
          <Ionicons name="cloud-upload-outline" size={20} color={theme.colors.primary} />
          <Text style={[styles.actionText, { color: theme.colors.text }]}>{isUploading ? 'Uploading…' : 'Upload CSV'}</Text>
        </TouchableOpacity>
      </View>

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
