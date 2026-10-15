import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import {
  useGetQRFAssignedIncidentsQuery,
  useGetClosedTodayIncidentsQuery,
  useAcceptIncidentMutation,
  useReleaseIncidentMutation,
  useMarkEnRouteMutation,
  useMarkOnSceneMutation,
  useCloseIncidentMutation,
  useAddIncidentNoteMutation,
  useAttachIncidentMediaMutation,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import { ResolutionType } from '../../../types';

import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { TourTarget } from '../../tutor/TourTarget';
import { StatusBadge } from '../../shared/components/StatusBadge';

const QRFIncidentDetailScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { id } = useLocalSearchParams<{ id: string }>();
  const incidentId = parseInt(id || '0', 10);

  const { data: incidents, isLoading: isLoadingAssigned } = useGetQRFAssignedIncidentsQuery();
  // ClosedTodayScreen links here for closed incidents too, which never show
  // up in the "assigned" list above — without this fallback, opening one
  // from there left the screen spinning forever since `incident` could
  // never become truthy.
  const { data: closedToday, isLoading: isLoadingClosed } = useGetClosedTodayIncidentsQuery();
  const [acceptIncident, { isLoading: accepting }] = useAcceptIncidentMutation();
  const [releaseIncident, { isLoading: releasing }] = useReleaseIncidentMutation();
  const [markEnRoute, { isLoading: enRouting }] = useMarkEnRouteMutation();
  const [markOnScene, { isLoading: onScening }] = useMarkOnSceneMutation();
  const [closeIncident, { isLoading: closing }] = useCloseIncidentMutation();
  const [addNote, { isLoading: addingNote }] = useAddIncidentNoteMutation();
  const [attachMedia, { isLoading: attachingMedia }] = useAttachIncidentMediaMutation();

  const incident = incidents?.find(i => i.id === incidentId)
    ?? closedToday?.find(c => c.incident.id === incidentId)?.incident;
  const isLoadingIncident = isLoadingAssigned || isLoadingClosed;

  const [noteText, setNoteText] = useState('');
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [resolutionType, setResolutionType] = useState<ResolutionType>('');
  const [actionTaken, setActionTaken] = useState('');
  const [outcome, setOutcome] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  const getSeverityColor = (severity?: string) => {
    switch (severity?.toLowerCase()) {
      case 'critical': return theme.colors.error;
      case 'moderate': return theme.colors.warning;
      case 'minor': return theme.colors.success;
      default: return theme.colors.textSecondary;
    }
  };

  const getQRFStatusColor = (status?: string) => {
    switch (status) {
      case 'Pending': return theme.colors.textSecondary;
      case 'Accepted': return theme.colors.info;
      case 'EnRoute': return theme.colors.warning;
      case 'OnScene': return theme.colors.error;
      case 'Completed': return theme.colors.success;
      default: return theme.colors.textSecondary;
    }
  };

  const formatDateTime = (dateString?: string) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleString('en-US', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  };

  const handleAccept = async () => {
    try {
      await acceptIncident(incidentId).unwrap();
      Alert.alert('Success', 'Incident accepted');
    } catch {
      Alert.alert('Error', 'Failed to accept incident');
    }
  };

  // G2: an accepted-then-abandoned report had no way back to the shared
  // queue before this - it just sat stuck on whoever accepted it.
  const handleRelease = () => {
    Alert.alert(
      'Release Incident',
      'Send this incident back to the queue so someone else can pick it up?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Release', style: 'destructive', onPress: async () => {
            try {
              await releaseIncident(incidentId).unwrap();
              Alert.alert('Released', 'Incident sent back to the queue');
              router.back();
            } catch (err: any) {
              Alert.alert('Error', err?.data?.message || 'Failed to release incident');
            }
          }
        },
      ]
    );
  };

  const handleEnRoute = async () => {
    try {
      await markEnRoute(incidentId).unwrap();
      Alert.alert('Success', 'Marked as En Route');
    } catch {
      Alert.alert('Error', 'Failed to update status');
    }
  };

  const handleOnScene = async () => {
    try {
      await markOnScene(incidentId).unwrap();
      Alert.alert('Success', 'Marked as On Scene');
    } catch {
      Alert.alert('Error', 'Failed to update status');
    }
  };

  const handleClose = async () => {
    if (!resolutionType) {
      Alert.alert('Error', 'Please select a resolution type');
      return;
    }
    try {
      await closeIncident({
        id: incidentId,
        payload: {
          resolution_type: resolutionType,
          notes: closeNotes,
          action_taken: actionTaken,
          outcome: outcome,
        },
      }).unwrap();
      Alert.alert('Success', 'Incident closed');
      setShowCloseModal(false);
      router.back();
    } catch {
      Alert.alert('Error', 'Failed to close incident');
    }
  };

  const handleAddNote = async () => {
    if (!noteText.trim()) {
      Alert.alert('Error', 'Please enter a note');
      return;
    }
    try {
      await addNote({ incidentId, note: noteText }).unwrap();
      Alert.alert('Success', 'Note added');
      setNoteText('');
    } catch {
      Alert.alert('Error', 'Failed to add note');
    }
  };

  const attachFromPicker = async (mediaType: 'image' | 'video') => {
    // Everything is inside the try: a failed camera/file read used to throw with no
    // message at all, and the server's real reason (for example "too large") was hidden.
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Camera access is needed to capture evidence.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: mediaType === 'video' ? ['videos'] : ['images'],
        quality: mediaType === 'video' ? 0.5 : 0.7,
        // A long clip becomes a huge text string in memory; the server also refuses
        // anything over 25 MB.
        videoMaxDuration: 60,
        base64: mediaType === 'image',
      });
      if (result.canceled || !result.assets[0]) return;

      const asset = result.assets[0];
      let mediaBase64: string;
      if (mediaType === 'image' && asset.base64) {
        mediaBase64 = `data:image/jpeg;base64,${asset.base64}`;
      } else {
        // Video capture doesn't support the base64 option, so read the file
        // from its local URI instead.
        const fileBase64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
        mediaBase64 = `data:video/mp4;base64,${fileBase64}`;
      }

      await attachMedia({ incidentId, mediaBase64, mediaType }).unwrap();
      Alert.alert('Success', 'Evidence attached');
    } catch (err: any) {
      Alert.alert('Error', err?.data?.message || 'Failed to attach media');
    }
  };
  const canAccept = incident?.qrf_status === 'Pending' || !incident?.qrf_status;
  const canEnRoute = incident?.qrf_status === 'Accepted';
  const canOnScene = incident?.qrf_status === 'EnRoute';
  const canClose = incident?.qrf_status === 'OnScene' || incident?.qrf_status === 'Accepted' || incident?.qrf_status === 'EnRoute';
  const canRelease = canClose;
  const isClosed = incident?.status === 'Closed';

  if (isLoadingIncident) {
    return (
      <ScreenContainer edges={['top']}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading incident...</Text>
        </View>
      </ScreenContainer>
    );
  }

  if (!incident) {
    return (
      <ScreenContainer edges={['top']}>
        <View style={styles.loadingContainer}>
          <Ionicons name="alert-circle-outline" size={32} color={theme.colors.textSecondary} />
          <Text style={styles.loadingText}>Incident not found.</Text>
          <TouchableOpacity
            onPress={() => router.back()}
            style={{ marginTop: 12 }}
            accessibilityLabel="Go back"
            accessibilityRole="button"
          >
            <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Incident Details</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={[styles.severityBanner, { backgroundColor: getSeverityColor(incident.severity) }]}>
          <Text style={styles.severityText}>{incident.severity?.toUpperCase()} SEVERITY</Text>
        </View>

        <View style={styles.statusRow}>
          <View style={styles.statusItem}>
            <Text style={styles.statusLabel}>Status</Text>
            <StatusBadge label={incident.status} type={incident.severity === 'critical' ? 'error' : 'warning'} />
          </View>
          <View style={styles.statusItem}>
            <Text style={styles.statusLabel}>QRF Status</Text>
            <View style={[styles.qrfStatusBadge, { backgroundColor: getQRFStatusColor(incident.qrf_status) }]}>
              <Text style={styles.qrfStatusText}>{incident.qrf_status || 'Pending'}</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{incident.type}</Text>
          <Text style={styles.description}>{incident.description}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Details</Text>
          <View style={styles.detailRow}>
            <Ionicons name="code-slash" size={18} color={theme.colors.textSecondary} />
            <Text style={styles.detailLabel}>Code:</Text>
            <Text style={styles.detailValue}>{incident.incident_code}</Text>
          </View>
          <View style={styles.detailRow}>
            <Ionicons name="time-outline" size={18} color={theme.colors.textSecondary} />
            <Text style={styles.detailLabel}>Created:</Text>
            <Text style={styles.detailValue}>{formatDateTime(incident.created_at)}</Text>
          </View>
          <View style={styles.detailRow}>
            <Ionicons name="person-outline" size={18} color={theme.colors.textSecondary} />
            <Text style={styles.detailLabel}>Created By:</Text>
            <Text style={styles.detailValue}>{incident.creator?.firstname} {incident.creator?.lastname}</Text>
          </View>
          {incident.time_accepted && (
            <View style={styles.detailRow}>
              <Ionicons name="checkmark-circle-outline" size={18} color={theme.colors.textSecondary} />
              <Text style={styles.detailLabel}>Accepted:</Text>
              <Text style={styles.detailValue}>{formatDateTime(incident.time_accepted)}</Text>
            </View>
          )}
          {incident.time_en_route && (
            <View style={styles.detailRow}>
              <Ionicons name="car-outline" size={18} color={theme.colors.textSecondary} />
              <Text style={styles.detailLabel}>En Route:</Text>
              <Text style={styles.detailValue}>{formatDateTime(incident.time_en_route)}</Text>
            </View>
          )}
          {incident.time_on_scene && (
            <View style={styles.detailRow}>
              <Ionicons name="location-outline" size={18} color={theme.colors.textSecondary} />
              <Text style={styles.detailLabel}>On Scene:</Text>
              <Text style={styles.detailValue}>{formatDateTime(incident.time_on_scene)}</Text>
            </View>
          )}
          {incident.time_resolved && (
            <View style={styles.detailRow}>
              <Ionicons name="checkmark-done-outline" size={18} color={theme.colors.textSecondary} />
              <Text style={styles.detailLabel}>Resolved:</Text>
              <Text style={styles.detailValue}>{formatDateTime(incident.time_resolved)}</Text>
            </View>
          )}
        </View>

        {incident.incident_location && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Location</Text>
            {!!incident.incident_location.latitude && !!incident.incident_location.longitude ? (
            <View style={styles.mapContainer}>
              <MapView
                provider={PROVIDER_GOOGLE}
                style={styles.map}
                initialRegion={{
                  latitude: incident.incident_location.latitude || 9.0596301,
                  longitude: incident.incident_location.longitude || 7.4855197,
                  latitudeDelta: 0.01,
                  longitudeDelta: 0.01,
                }}
                // This map only ever shows one fixed marker - nobody needs to
                // pan or zoom it. Left interactive, it swallows a scroll that
                // starts with a finger over the map instead of letting this
                // screen's outer ScrollView handle it.
                scrollEnabled={false}
                zoomEnabled={false}
                rotateEnabled={false}
                pitchEnabled={false}
              >
                <Marker
                  coordinate={{
                    latitude: incident.incident_location.latitude || 9.0596301,
                    longitude: incident.incident_location.longitude || 7.4855197,
                  }}
                  title={incident.incident_location.address}
                />
              </MapView>
            </View>
            ) : (
              // Reports from some roles carry only an address, no map position: say so
              // instead of drawing a pin at a made-up spot.
              <Text style={styles.addressText}>No map position was recorded for this report.</Text>
            )}
            {incident.incident_location.address && (
              <Text style={styles.addressText}>{incident.incident_location.address}</Text>
            )}
          </View>
        )}

        {incident.notes && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Notes</Text>
            <Text style={styles.notesText}>{incident.notes}</Text>
          </View>
        )}

        {incident.resolution_type && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Resolution</Text>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Type:</Text>
              <Text style={styles.detailValue}>{incident.resolution_type}</Text>
            </View>
            {incident.action_taken && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Action Taken:</Text>
                <Text style={styles.detailValue}>{incident.action_taken}</Text>
              </View>
            )}
            {incident.outcome && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Outcome:</Text>
                <Text style={styles.detailValue}>{incident.outcome}</Text>
              </View>
            )}
          </View>
        )}

        {incident.media_urls && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Evidence</Text>
            <Text style={styles.notesText}>{incident.media_urls.split(',').length} file(s) attached</Text>
          </View>
        )}

        {!isClosed && (
          <>
            {/* G4: this used to show for ANY not-yet-closed incident,
                including one still sitting unclaimed in the shared queue -
                tapping Photo/Video there always failed with a permission
                error, since the server (rightly) only lets the incident's
                actual assigned responder attach evidence to it. Now only
                shown once accepted, matching the same rule the other
                per-assignee actions below already follow. */}
            {canClose && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Attach Evidence</Text>
                <View style={styles.buttonGrid}>
                  <TouchableOpacity
                    style={[styles.workflowButton, { backgroundColor: theme.colors.info }]}
                    onPress={() => attachFromPicker('image')}
                    disabled={attachingMedia}
                    accessibilityLabel="Attach photo evidence"
                    accessibilityRole="button"
                  >
                    {attachingMedia ? <ActivityIndicator color={theme.colors.white} /> : <Ionicons name="camera" size={20} color={theme.colors.white} />}
                    <Text style={styles.buttonLabel}>Photo</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    // #8B5CF6 (violet) is a genuine one-off decorative accent used only
                    // to visually distinguish the Video action from the Photo action
                    // above (theme.colors.info) - no semantic token fits a "video" concept.
                    style={[styles.workflowButton, { backgroundColor: '#8B5CF6' }]}
                    onPress={() => attachFromPicker('video')}
                    disabled={attachingMedia}
                    accessibilityLabel="Attach video evidence"
                    accessibilityRole="button"
                  >
                    {attachingMedia ? <ActivityIndicator color={theme.colors.white} /> : <Ionicons name="videocam" size={20} color={theme.colors.white} />}
                    <Text style={styles.buttonLabel}>Video</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <TourTarget id="qrf.workflow">
            <View style={styles.workflowSection}>
              <Text style={styles.sectionTitle}>Workflow Actions</Text>
              <View style={styles.buttonGrid}>
                {canAccept && (
                  <TouchableOpacity
                    style={[styles.workflowButton, { backgroundColor: theme.colors.info }]}
                    onPress={handleAccept}
                    disabled={accepting}
                    accessibilityLabel="Accept incident"
                    accessibilityRole="button"
                  >
                    {accepting ? <ActivityIndicator color={theme.colors.white} /> : <Ionicons name="checkmark" size={20} color={theme.colors.white} />}
                    <Text style={styles.buttonLabel}>Accept</Text>
                  </TouchableOpacity>
                )}
                {canEnRoute && (
                  <TouchableOpacity
                    style={[styles.workflowButton, { backgroundColor: theme.colors.warning }]}
                    onPress={handleEnRoute}
                    disabled={enRouting}
                    accessibilityLabel="Mark en route"
                    accessibilityRole="button"
                  >
                    {enRouting ? <ActivityIndicator color={theme.colors.white} /> : <Ionicons name="car" size={20} color={theme.colors.white} />}
                    <Text style={styles.buttonLabel}>En Route</Text>
                  </TouchableOpacity>
                )}
                {canOnScene && (
                  <TouchableOpacity
                    style={[styles.workflowButton, { backgroundColor: theme.colors.error }]}
                    onPress={handleOnScene}
                    disabled={onScening}
                    accessibilityLabel="Mark on scene"
                    accessibilityRole="button"
                  >
                    {onScening ? <ActivityIndicator color={theme.colors.white} /> : <Ionicons name="location" size={20} color={theme.colors.white} />}
                    <Text style={styles.buttonLabel}>On Scene</Text>
                  </TouchableOpacity>
                )}
                {canClose && (
                  <TouchableOpacity
                    style={[styles.workflowButton, { backgroundColor: theme.colors.success }]}
                    onPress={() => setShowCloseModal(true)}
                    disabled={closing}
                    accessibilityLabel="Close incident"
                    accessibilityRole="button"
                  >
                    <Ionicons name="close-circle" size={20} color={theme.colors.white} />
                    <Text style={styles.buttonLabel}>Close</Text>
                  </TouchableOpacity>
                )}
                {canRelease && (
                  <TouchableOpacity
                    style={[styles.workflowButton, { backgroundColor: theme.colors.textSecondary }]}
                    onPress={handleRelease}
                    disabled={releasing}
                    accessibilityLabel="Release incident"
                    accessibilityRole="button"
                  >
                    {releasing ? <ActivityIndicator color={theme.colors.white} /> : <Ionicons name="arrow-undo" size={20} color={theme.colors.white} />}
                    <Text style={styles.buttonLabel}>Release</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
            </TourTarget>

            {/* G4: found alongside the Attach Evidence fix - Add Note shares
                the exact same server-side rule (only the assigned responder
                may act on an incident), so it had the same silent-failure
                gap for a not-yet-accepted report. */}
            {canClose && (
              <View style={styles.noteSection}>
                <Text style={styles.sectionTitle}>Add Note</Text>
                <TextInput
                  style={styles.noteInput}
                  placeholder="Enter note..."
                  placeholderTextColor={theme.colors.textSecondary}
                  value={noteText}
                  onChangeText={setNoteText}
                  multiline
                />
                <TouchableOpacity
                  style={styles.addNoteButton}
                  onPress={handleAddNote}
                  disabled={addingNote}
                  accessibilityLabel="Add note"
                  accessibilityRole="button"
                >
                  {addingNote ? (
                    <ActivityIndicator color={theme.colors.white} />
                  ) : (
                    <>
                      <Ionicons name="add" size={20} color={theme.colors.white} />
                      <Text style={styles.addNoteText}>Add Note</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </>
        )}

        {isClosed && (
          <View style={styles.closedBanner}>
            <Ionicons name="checkmark-done-circle" size={24} color={theme.colors.success} />
            <Text style={styles.closedText}>This incident has been closed</Text>
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      <Modal visible={showCloseModal} animationType="slide" transparent onRequestClose={() => setShowCloseModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Close Incident</Text>

            <Text style={styles.inputLabel}>Resolution Type *</Text>
            <View style={styles.resolutionOptions}>
              {(['Resolved', 'Transferred', 'False Alarm'] as ResolutionType[]).map((type) => (
                <TouchableOpacity
                  key={type}
                  style={[styles.resolutionOption, resolutionType === type && styles.resolutionOptionSelected]}
                  onPress={() => setResolutionType(type)}
                  accessibilityLabel={type}
                  accessibilityRole="button"
                  accessibilityState={{ selected: resolutionType === type }}
                >
                  <Text style={[styles.resolutionOptionText, resolutionType === type && styles.resolutionOptionTextSelected]}>
                    {type}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.inputLabel}>Action Taken</Text>
            <TextInput
              style={styles.input}
              placeholder="Describe actions taken..."
              placeholderTextColor={theme.colors.textSecondary}
              value={actionTaken}
              onChangeText={setActionTaken}
            />

            <Text style={styles.inputLabel}>Outcome</Text>
            <TextInput
              style={styles.input}
              placeholder="Describe outcome..."
              placeholderTextColor={theme.colors.textSecondary}
              value={outcome}
              onChangeText={setOutcome}
            />

            <Text style={styles.inputLabel}>Notes</Text>
            <TextInput
              style={[styles.input, styles.noteInputField]}
              placeholder="Additional notes..."
              placeholderTextColor={theme.colors.textSecondary}
              value={closeNotes}
              onChangeText={setCloseNotes}
              multiline
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setShowCloseModal(false)}
                accessibilityLabel="Cancel"
                accessibilityRole="button"
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmButton}
                onPress={handleClose}
                disabled={closing}
                accessibilityLabel="Confirm close incident"
                accessibilityRole="button"
              >
                {closing ? (
                  <ActivityIndicator color={theme.colors.white} />
                ) : (
                  <Text style={styles.confirmButtonText}>Close Incident</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  backButton: { padding: 8 },
  headerTitle: { fontSize: 18, fontWeight: '700', color: theme.colors.text },
  content: { flex: 1, paddingHorizontal: 16 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 12, color: theme.colors.textSecondary },
  severityBanner: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 8, marginVertical: 16, alignItems: 'center' },
  severityText: { color: theme.colors.white, fontWeight: '700', fontSize: 14 },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  statusItem: { flex: 1 },
  statusLabel: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 4 },
  qrfStatusBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, alignSelf: 'flex-start' },
  qrfStatusText: { color: theme.colors.white, fontWeight: '600', fontSize: 12 },
  section: { marginBottom: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text, marginBottom: 12 },
  description: { fontSize: 14, color: theme.colors.textSecondary, lineHeight: 20 },
  detailRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  detailLabel: { fontSize: 14, color: theme.colors.textSecondary, marginLeft: 8, width: 90 },
  detailValue: { fontSize: 14, color: theme.colors.text, flex: 1 },
  mapContainer: { height: 150, borderRadius: 12, overflow: 'hidden', marginBottom: 8 },
  map: { ...StyleSheet.absoluteFillObject },
  addressText: { fontSize: 13, color: theme.colors.textSecondary },
  notesText: { fontSize: 14, color: theme.colors.text, lineHeight: 20 },
  workflowSection: { marginBottom: 20 },
  buttonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  workflowButton: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, gap: 8 },
  buttonLabel: { color: theme.colors.white, fontWeight: '600', fontSize: 14 },
  noteSection: { marginBottom: 20 },
  noteInput: { backgroundColor: theme.colors.card, borderRadius: 8, padding: 12, color: theme.colors.text, minHeight: 80, textAlignVertical: 'top', borderWidth: 1, borderColor: theme.colors.border },
  addNoteButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primary, padding: 12, borderRadius: 8, marginTop: 12, gap: 8 },
  addNoteText: { color: theme.colors.white, fontWeight: '600' },
  // Fixed light-green banner, same fixed-contrast pattern as other status
  // badges in this app - intentionally not theme-adaptive; text is the
  // real theme.colors.success token (invariant across light/dark anyway).
  closedBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#ECFDF5', padding: 16, borderRadius: 8, gap: 8, marginBottom: 20 },
  closedText: { color: theme.colors.success, fontWeight: '600' },
  // rgba(0,0,0,0.5) is a fixed-contrast dark scrim behind the modal sheet,
  // intentionally the same black-tinted overlay in both light/dark themes -
  // no theme token represents a translucent backdrop.
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '80%' },
  modalTitle: { fontSize: 20, fontWeight: '700', color: theme.colors.text, marginBottom: 20, textAlign: 'center' },
  inputLabel: { fontSize: 14, fontWeight: '600', color: theme.colors.text, marginBottom: 8, marginTop: 12 },
  input: { backgroundColor: theme.colors.card, borderRadius: 8, padding: 12, color: theme.colors.text, borderWidth: 1, borderColor: theme.colors.border },
  noteInputField: { minHeight: 80, textAlignVertical: 'top' },
  resolutionOptions: { flexDirection: 'row', gap: 8 },
  resolutionOption: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  resolutionOptionSelected: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  resolutionOptionText: { fontSize: 12, color: theme.colors.text },
  resolutionOptionTextSelected: { color: theme.colors.white, fontWeight: '600' },
  modalButtons: { flexDirection: 'row', gap: 12, marginTop: 24 },
  cancelButton: { flex: 1, padding: 14, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  cancelButtonText: { color: theme.colors.text, fontWeight: '600' },
  confirmButton: { flex: 1, padding: 14, borderRadius: 8, backgroundColor: theme.colors.success, alignItems: 'center' },
  confirmButtonText: { color: theme.colors.white, fontWeight: '600' },
});

export default QRFIncidentDetailScreen;
