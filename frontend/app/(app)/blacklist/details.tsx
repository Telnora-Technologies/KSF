import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native';

import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { useSelector } from 'react-redux';

import { useGetBlacklistQuery, useRemoveFromBlacklistMutation, useUpdateBlacklistMutation } from '@/src/state/features/apiSlice';
import { RootState } from '@/src/state/store';
import { User, BlacklistEntry } from '@/src/types';
import { canManageBlacklist } from '@/src/utils/rolePermissions';

// incident_images is stored as a JSON-encoded array of S3 URLs (see
// AddToBlacklist's async upload). Older/in-flight rows may hold "" while the
// upload is still running, or occasionally the pre-fix raw base64 array —
// both are handled gracefully by just skipping anything that isn't a URL.
const parseIncidentImages = (raw?: string): string[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => typeof item === 'string' && item.startsWith('http'));
  } catch {
    return [];
  }
};

const openIncidentVideo = async (url?: string) => {
  if (!url) {
    Alert.alert('Still Processing', 'This video is still being uploaded. Please check back shortly.');
    return;
  }
  if (!url.startsWith('http')) {
    Alert.alert('Still Processing', 'This video is still being uploaded. Please check back shortly.');
    return;
  }
  const canOpen = await Linking.canOpenURL(url);
  if (canOpen) {
    await Linking.openURL(url);
  } else {
    Alert.alert('Error', 'Unable to open this video link.');
  }
};

const Header = ({ user, onBack }: { user: User | null, onBack: () => void }) => (
    <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Blacklist Details</Text>
        <View style={styles.headerRight}>
            <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
        </View>
    </View>
);

const BlacklistDetailScreen = () => {
    const { id } = useLocalSearchParams<{ id: string }>();
    const { user } = useSelector((state: RootState) => state.auth);
    // Everyone may SEE an entry; only Admin and M&E may edit or remove it.
    const canManage = canManageBlacklist(user?.roles);
    const { data: blacklistData, isLoading } = useGetBlacklistQuery();
    const [removeFromBlacklist] = useRemoveFromBlacklistMutation();
    const [updateBlacklist, { isLoading: isTogglingActive }] = useUpdateBlacklistMutation();

    const person = blacklistData?.find((item: any) => item.id === Number(id)) as BlacklistEntry | undefined;

    // Deactivate/reactivate an entry without hard-deleting it (a soft
    // alternative alongside the existing hard "Remove" below — mirrors
    // VIPVehiclesScreen's handleToggleBlock Block/Unblock pattern).
    const handleToggleActive = () => {
        if (!person) return;
        const isActive = person.is_active !== false;
        Alert.alert(
            isActive ? 'Deactivate Entry' : 'Reactivate Entry',
            isActive
                ? 'This entry will stop counting as an active match on blacklist checks, but stays on record. Continue?'
                : 'This entry will start counting as an active match on blacklist checks again. Continue?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: isActive ? 'Deactivate' : 'Reactivate',
                    style: isActive ? 'destructive' : 'default',
                    onPress: async () => {
                        try {
                            await updateBlacklist({ id: Number(id), body: { is_active: !isActive } }).unwrap();
                            Alert.alert('Success', isActive ? 'Entry deactivated' : 'Entry reactivated');
                        } catch {
                            Alert.alert('Error', 'Failed to update entry status');
                        }
                    },
                },
            ]
        );
    };

    const handleRemove = () => {
        Alert.alert(
            'Remove from Blacklist',
            'Are you sure you want to remove this entry from the blacklist?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await removeFromBlacklist(Number(id)).unwrap();
                            Alert.alert('Success', 'Entry removed successfully');
                            router.back();
                        } catch {
                            Alert.alert('Error', 'Failed to remove entry');
                        }
                    }
                }
            ]
        );
    };

    if (isLoading) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color="#3B82F6" />
                </View>
            </SafeAreaView>
        );
    }

    if (!person) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <Header user={user} onBack={() => router.back()} />
                <View style={styles.errorContainer}>
                    <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
                    <Text style={styles.errorText}>Entry not found</Text>
                </View>
            </SafeAreaView>
        );
    }

    const threatColors: Record<string, { bg: string; text: string }> = {
        High: { bg: '#FEE2E2', text: '#DC2626' },
        Critical: { bg: '#FEE2E2', text: '#DC2626' },
        Medium: { bg: '#FFFBEB', text: '#D97706' },
        Med: { bg: '#FFFBEB', text: '#D97706' },
        Low: { bg: '#EFF6FF', text: '#2563EB' },
    };
    const threat = threatColors[person.threat_level as string] || threatColors.Low;

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header user={user} onBack={() => router.back()} />
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.profileCard}>
                    <Image 
                        source={{ uri: (person as any).photo || person.other_user?.photo || 'https://via.placeholder.com/150' }} 
                        style={styles.avatar} 
                    />
                    <Text style={styles.name}>{person.name || person.other_user?.name || 'Unknown'}</Text>
                    <View style={styles.badgeRow}>
                        <View style={[styles.priorityBadge, { backgroundColor: threat.bg }]}>
                            <Text style={[styles.priorityText, { color: threat.text }]}>
                                {person.threat_level || 'Low'} THREAT
                            </Text>
                        </View>
                        <View style={[styles.priorityBadge, person.is_active === false ? styles.inactiveBadge : styles.activeBadge]}>
                            <Text style={[styles.priorityText, person.is_active === false ? styles.inactiveBadgeText : styles.activeBadgeText]}>
                                {person.is_active === false ? 'INACTIVE' : 'ACTIVE'}
                            </Text>
                        </View>
                    </View>
                </View>

                <View style={styles.detailsCard}>
                    <Text style={styles.sectionTitle}>Details</Text>
                    
                    <View style={styles.detailRow}>
                        <Ionicons name="id-card-outline" size={20} color="#6B7280" />
                        <View style={styles.detailInfo}>
                            <Text style={styles.detailLabel}>Identification</Text>
                            <Text style={styles.detailValue}>{person.identification || 'Not provided'}</Text>
                        </View>
                    </View>

                    <View style={styles.detailRow}>
                        <Ionicons name="call-outline" size={20} color="#6B7280" />
                        <View style={styles.detailInfo}>
                            <Text style={styles.detailLabel}>Contact</Text>
                            <Text style={styles.detailValue}>{person.contact || 'Not provided'}</Text>
                        </View>
                    </View>

                    <View style={styles.detailRow}>
                        <Ionicons name="document-text-outline" size={20} color="#6B7280" />
                        <View style={styles.detailInfo}>
                            <Text style={styles.detailLabel}>Type</Text>
                            <Text style={styles.detailValue}>{person.blacklist_type || 'Person'}</Text>
                        </View>
                    </View>
                </View>

                <View style={styles.detailsCard}>
                    <Text style={styles.sectionTitle}>Reason</Text>
                    <Text style={styles.reasonText}>{person.reason || 'No reason provided'}</Text>
                </View>

                {person.notes && (
                    <View style={styles.detailsCard}>
                        <Text style={styles.sectionTitle}>Notes</Text>
                        <Text style={styles.reasonText}>{person.notes}</Text>
                    </View>
                )}

                {(person.incident_date || person.incident_location) && (
                    <View style={styles.detailsCard}>
                        <Text style={styles.sectionTitle}>Incident Details</Text>
                        {person.incident_date && (
                            <View style={styles.detailRow}>
                                <Ionicons name="calendar-outline" size={20} color="#6B7280" />
                                <View style={styles.detailInfo}>
                                    <Text style={styles.detailLabel}>Date</Text>
                                    <Text style={styles.detailValue}>
                                        {new Date(person.incident_date).toLocaleDateString()}
                                    </Text>
                                </View>
                            </View>
                        )}
                        {person.incident_location && (
                            <View style={styles.detailRow}>
                                <Ionicons name="location-outline" size={20} color="#6B7280" />
                                <View style={styles.detailInfo}>
                                    <Text style={styles.detailLabel}>Location</Text>
                                    <Text style={styles.detailValue}>{person.incident_location}</Text>
                                </View>
                            </View>
                        )}
                    </View>
                )}

                {(parseIncidentImages(person.incident_images).length > 0 || !!person.incident_video) && (
                    <View style={styles.detailsCard}>
                        <Text style={styles.sectionTitle}>Evidence</Text>
                        {parseIncidentImages(person.incident_images).length > 0 && (
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.evidenceImagesRow}>
                                {parseIncidentImages(person.incident_images).map((url, index) => (
                                    <Image key={index} source={{ uri: url }} style={styles.evidenceImage} />
                                ))}
                            </ScrollView>
                        )}
                        {!!person.incident_video && (
                            <TouchableOpacity style={styles.evidenceVideoButton} onPress={() => openIncidentVideo(person.incident_video)}>
                                <Ionicons name="videocam-outline" size={20} color="#3B82F6" />
                                <Text style={styles.evidenceVideoText}>
                                    {person.incident_video.startsWith('http') ? 'Play Incident Video' : 'Video still uploading...'}
                                </Text>
                            </TouchableOpacity>
                        )}
                    </View>
                )}

                <View style={styles.detailsCard}>
                    <Text style={styles.sectionTitle}>Activity</Text>
                    <View style={styles.detailRow}>
                        <Ionicons name="time-outline" size={20} color="#6B7280" />
                        <View style={styles.detailInfo}>
                            <Text style={styles.detailLabel}>Added</Text>
                            <Text style={styles.detailValue}>
                                {person.created_at ? new Date(person.created_at).toLocaleDateString() : 'Unknown'}
                            </Text>
                        </View>
                    </View>
                    <View style={styles.detailRow}>
                        <Ionicons name="sync-outline" size={20} color="#6B7280" />
                        <View style={styles.detailInfo}>
                            <Text style={styles.detailLabel}>Last Updated</Text>
                            <Text style={styles.detailValue}>
                                {person.updated_at ? new Date(person.updated_at).toLocaleDateString() : 'Unknown'}
                            </Text>
                        </View>
                    </View>
                </View>

                {canManage && (
                <View style={styles.actionsContainer}>
                    <TouchableOpacity
                        style={styles.editButton}
                        onPress={() => router.push({ pathname: '/(app)/blacklist/edit', params: { id } } as any)}
                    >
                        <Ionicons name="create-outline" size={20} color="#FFFFFF" />
                        <Text style={styles.editButtonText}>Edit Entry</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.toggleActiveButton}
                        onPress={handleToggleActive}
                        disabled={isTogglingActive}
                    >
                        <Ionicons name={person.is_active === false ? 'checkmark-circle-outline' : 'pause-circle-outline'} size={20} color="#FFFFFF" />
                        <Text style={styles.toggleActiveButtonText}>{person.is_active === false ? 'Reactivate' : 'Deactivate'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.removeButton}
                        onPress={handleRemove}
                    >
                        <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
                        <Text style={styles.removeButtonText}>Remove</Text>
                    </TouchableOpacity>
                </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#1C1F24' },
    container: { paddingBottom: 30 },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1C1F24' },
    errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1C1F24', padding: 20 },
    errorText: { color: '#EF4444', marginTop: 16, fontSize: 16 },
    header: { backgroundColor: '#1C1F24', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
    backButton: { padding: 4, marginRight: 12 },
    headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: '#FFFFFF' },
    headerRight: { flexDirection: 'row', alignItems: 'center' },
    headerAvatar: { width: 40, height: 40, borderRadius: 20 },
    profileCard: { backgroundColor: '#FFFFFF', padding: 24, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#E5E7EB' },
    avatar: { width: 100, height: 100, borderRadius: 50, marginBottom: 16 },
    name: { fontSize: 24, fontWeight: 'bold', color: '#111827', marginBottom: 8 },
    badgeRow: { flexDirection: 'row', gap: 8 },
    priorityBadge: { paddingHorizontal: 16, paddingVertical: 6, borderRadius: 20 },
    priorityText: { fontSize: 12, fontWeight: 'bold' },
    activeBadge: { backgroundColor: '#DCFCE7' },
    activeBadgeText: { color: '#16A34A' },
    inactiveBadge: { backgroundColor: '#F3F4F6' },
    inactiveBadgeText: { color: '#6B7280' },
    evidenceImagesRow: { marginBottom: 12 },
    evidenceImage: { width: 100, height: 100, borderRadius: 12, marginRight: 10 },
    evidenceVideoButton: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#EFF6FF', padding: 12, borderRadius: 10 },
    evidenceVideoText: { color: '#2563EB', fontWeight: '600' },
    detailsCard: { backgroundColor: '#FFFFFF', padding: 16, marginTop: 12, marginHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB' },
    sectionTitle: { fontSize: 16, fontWeight: 'bold', color: '#111827', marginBottom: 16 },
    detailRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
    detailInfo: { marginLeft: 12, flex: 1 },
    detailLabel: { color: '#6B7280', fontSize: 12 },
    detailValue: { color: '#111827', fontSize: 15, fontWeight: '500' },
    reasonText: { color: '#374151', lineHeight: 22 },
    actionsContainer: { flexDirection: 'row', flexWrap: 'wrap', padding: 16, gap: 12, marginTop: 12 },
    editButton: { flex: 1, minWidth: 100, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#3B82F6', padding: 16, borderRadius: 12, gap: 8 },
    editButtonText: { color: '#FFFFFF', fontWeight: 'bold' },
    toggleActiveButton: { flex: 1, minWidth: 100, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#D97706', padding: 16, borderRadius: 12, gap: 8 },
    toggleActiveButtonText: { color: '#FFFFFF', fontWeight: 'bold' },
    removeButton: { flex: 1, minWidth: 100, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#EF4444', padding: 16, borderRadius: 12, gap: 8 },
    removeButtonText: { color: '#FFFFFF', fontWeight: 'bold' },
});

export default BlacklistDetailScreen;
