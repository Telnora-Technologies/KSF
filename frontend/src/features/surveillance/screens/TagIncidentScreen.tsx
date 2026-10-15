import React, { useState, useMemo, useRef } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  SafeAreaView, 
  TouchableOpacity, 
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { getReportPosition } from '../../../utils/reportPosition';
import { useReportIncidentMutation, useCreateBroadcastMutation, useUploadIncidentMediaMutation, type BroadcastTargetPayload } from '../../../state/features/apiSlice';
import { reportAlreadyExplained } from '../../../utils/operationChoice';
import { alertFailureText, createReportFlow, REPORT_SAVED_ALERT_UNKNOWN_TEXT, REPORT_SAVED_TITLE, saveFailureText, type FlowOutcome } from '../../../utils/reportFlow';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { TourTarget } from '../../tutor/TourTarget';

const IncidentTypeCard = ({ 
  type, 
  icon, 
  iconColor, 
  backgroundColor, 
  isSelected, 
  onPress,
  styles
}: { 
  type: string; 
  icon: keyof typeof Ionicons.glyphMap; 
  iconColor: string; 
  backgroundColor: string; 
  isSelected: boolean; 
  onPress: () => void;
  styles: any;
}) => (
  <TouchableOpacity
    style={[
      styles.incidentTypeCard,
      { backgroundColor },
      isSelected && styles.incidentTypeCardSelected
    ]}
    onPress={onPress}
    accessibilityLabel={`Incident type: ${type}`}
    accessibilityRole="button"
  >
    <Ionicons name={icon} size={24} color={iconColor} />
    <Text style={[styles.incidentTypeText, { color: iconColor }]}>{type}</Text>
  </TouchableOpacity>
);

const EscalationLevelRow = ({ level, isSelected, onPress, styles }: { level: any, isSelected: boolean, onPress: () => void, styles: any }) => (
    <TouchableOpacity
        style={[styles.escalationRow, isSelected && styles.escalationRowSelected]}
        onPress={onPress}
        accessibilityLabel={`Escalation level: ${level.title}`}
        accessibilityRole="button"
    >
        <View style={[styles.radioButton, isSelected && styles.radioButtonActive]}>
            {isSelected && <View style={styles.radioButtonInner} />}
        </View>
        <View style={{ flex: 1 }}>
            <Text style={styles.escalationTitle}>{level.title}</Text>
            <Text style={styles.escalationSubtitle}>{level.subtitle}</Text>
        </View>
    </TouchableOpacity>
);

const TagIncidentScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth);
  const [selectedIncidentType, setSelectedIncidentType] = useState('Suspicious Behavior');
  const [description, setDescription] = useState('');
  const [escalationLevel, setEscalationLevel] = useState(3);
  const [location, setLocation] = useState('');
  // Reporting officer details — name defaults from the logged-in account
  // (the authoritative source of who filed it), editable so they can
  // correct it or add a rank/badge number.
  const [officerName, setOfficerName] = useState(
      (user && `${user.firstname || ''} ${user.lastname || ''}`.trim()) || user?.name || ''
  );
  const [officerContact, setOfficerContact] = useState('');
  const [mediaFiles, setMediaFiles] = useState<string[]>([]);

  const capturePhoto = async () => {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') return Alert.alert('Permission Required', 'Camera access is needed to take photos.');
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (!result.canceled && result.assets[0]) setMediaFiles(prev => [...prev, result.assets[0].uri]);
  };

  const captureVideo = async () => {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') return Alert.alert('Permission Required', 'Camera access is needed to record video.');
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['videos'], quality: 0.8 });
      if (!result.canceled && result.assets[0]) setMediaFiles(prev => [...prev, result.assets[0].uri]);
  };

  const [reportIncident, { isLoading: isSubmitting }] = useReportIncidentMutation();
  const [createBroadcast] = useCreateBroadcastMutation();
  const [uploadIncidentMedia] = useUploadIncidentMediaMutation();

  // G3: this used to join the phone's own local, temporary file paths
  // straight into media_urls as if they were already real links - they
  // worked nowhere outside this one device. Uploads each captured file to
  // real storage first and submits the real URLs instead.
  const uploadMediaFiles = async (uris: string[]): Promise<string[]> => {
      const urls: string[] = [];
      for (const uri of uris) {
          const isVideo = /\.(mp4|mov|m4v)$/i.test(uri);
          const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
          const mediaDataUri = isVideo ? `data:video/mp4;base64,${base64}` : `data:image/jpeg;base64,${base64}`;
          const result = await uploadIncidentMedia({ media: mediaDataUri }).unwrap();
          urls.push(result.url);
      }
      return urls;
  };

  const incidentTypes = [
    {
      type: 'Suspicious Behavior',
      icon: 'people-outline' as const,
      // fixed dark-red icon on a fixed pale-red background — a deliberate
      // fixed-contrast pairing (matches the same pattern used for the
      // selected-card/selected-escalation-row highlight further below),
      // left literal
      iconColor: '#DC3545',
      backgroundColor: '#FEE2E2',
    },
    {
      type: 'Unattended Object',
      icon: 'briefcase-outline' as const,
      iconColor: theme.colors.warning,
      backgroundColor: theme.colors.card,
    },
    {
      type: 'Disturbance',
      icon: 'body-outline' as const,
      iconColor: theme.colors.warning,
      backgroundColor: theme.colors.card,
    },
    {
      type: 'Unauthorized Entry',
      icon: 'lock-closed-outline' as const,
      // no theme token for this purple — a distinct type-identifier color
      // (same convention as the role palette in SpecialRolesScreen), left literal
      iconColor: '#9333EA',
      backgroundColor: theme.colors.card,
    },
  ];

  const escalationLevels = [
      { id: 1, title: 'Level 1 - Info Only', subtitle: 'Send to Gideon for monitoring' },
      { id: 2, title: 'Level 2 - Alert Admin', subtitle: 'Requires attention and response' },
      { id: 3, title: 'Level 3 - Alert QRF & Admin', subtitle: 'Immediate response required' },
  ];

  const severityByEscalationLevel: Record<number, 'minor' | 'moderate' | 'critical'> = {
      1: 'minor',
      2: 'moderate',
      3: 'critical',
  };

  // Who actually gets notified at each level — matches the labels shown
  // above (Level 1: Gideon, Level 2: Admin, Level 3: QRF & Admin).
  const targetsByEscalationLevel: Record<number, BroadcastTargetPayload[]> = {
      1: [{ role_name: 'gideon' }],
      2: [{ role_name: 'admin' }],
      3: [{ role_name: 'quick_response' }, { role_name: 'admin' }],
  };

  // The report is filed once; trying again after a failed alert sends only the
  // alert (see utils/reportFlow.ts).
  const flow = useRef(createReportFlow()).current;
  const alertRoleNames: Record<string, string> = { gideon: 'Gideon', admin: 'Admin', quick_response: 'QRF' };
  const showAlertFailure = (o: FlowOutcome) => {
      const { title, message } = alertFailureText(o);
      Alert.alert(title, message, [
          {
              text: 'Try again',
              onPress: async () => {
                  const again = await flow.retryAlerts();
                  if (again.failed.length > 0) {
                      showAlertFailure(again);
                  } else {
                      Alert.alert('Alert sent', `The alert reached: ${again.sent.join(', ')}.`, [{ text: 'OK', onPress: () => router.back() }]);
                  }
              },
          },
          { text: 'Close', style: 'cancel', onPress: () => router.back() },
      ]);
  };

    // A second tap while the photos/videos are still uploading used to file the report twice.
  const submitGuard = useRef(false);
  const handleSubmit = async () => {
    if (submitGuard.current) return;
    submitGuard.current = true;
    try {
      await handleSubmitInner();
    } finally {
      submitGuard.current = false;
    }
  };
  const handleSubmitInner = async () => {
      if (!description.trim()) {
          Alert.alert('Error', 'Please enter a description');
          return;
      }
      if (!location.trim()) {
          Alert.alert('Error', 'Please enter the location of the incident');
          return;
      }
      if (!officerName.trim()) {
          Alert.alert('Error', 'Please enter the reporting officer name');
          return;
      }

      const severity = severityByEscalationLevel[escalationLevel] || 'critical';
      const targets = targetsByEscalationLevel[escalationLevel] || [];
      const levelInfo = escalationLevels.find(l => l.id === escalationLevel);

      try {
          const uploadedMediaUrls = mediaFiles.length > 0 ? await uploadMediaFiles(mediaFiles) : [];
          const outcome = await flow.submit(async () => {
              await reportIncident({
                  payload: {
                      title: selectedIncidentType,
                      report_type: 'surveillance',
                      type: selectedIncidentType,
                      description: description,
                      severity,
                      incident_location: {
                          address: location,
                          region: 'External Observation',
                          ...(await getReportPosition() ?? {}),
                      },
                      media_urls: uploadedMediaUrls.join(','),
                      notes: `Reporting Officer: ${officerName.trim()}${officerContact.trim() ? ` | Contact: ${officerContact.trim()}` : ''}`,
                  },
              }).unwrap();

              if (targets.length === 0) return [];
              return [{
                  label: targets.map(t => alertRoleNames[t.role_name || ''] || t.role_name).join(', '),
                  send: () => createBroadcast({
                      title: `Surveillance: ${selectedIncidentType}`,
                      type: severity === 'critical' ? 'emergency' : 'text',
                      message: `A surveillance report (${selectedIncidentType}, ${severity} severity) was logged at ${location}: ${description}`,
                      targets,
                  }).unwrap(),
              }];
          });

          if (outcome.failed.length > 0) {
              showAlertFailure(outcome);
              return;
          }
          Alert.alert(REPORT_SAVED_TITLE, `Your report is saved${levelInfo ? ` — ${levelInfo.subtitle}` : ''}`, [
              { text: 'OK', onPress: () => {
                  // Going back can throw when there is no screen to return to.
                  try {
                      if (router.canGoBack()) router.back();
                      else router.replace('/(app)/dashboard');
                  } catch (e) {
                      console.warn('Tag incident: could not leave the screen after submitting:', e);
                  }
              }}
          ]);
      } catch (error) {
          if (reportAlreadyExplained(error)) return;
          if (flow.isSaved()) {
              // Log the real cause - the dialog below cannot say what threw.
              console.warn('Surveillance report was saved but a later step failed:', error);
              // The report itself was already saved (flow.submit only reaches
              // runPending after `save()` returns); whatever threw happened
              // while sending the alert, past what runPending's own
              // Promise.allSettled could catch. Never call a saved report
              // "failed" - that is what pushes someone into refiling it.
              Alert.alert(REPORT_SAVED_TITLE, REPORT_SAVED_ALERT_UNKNOWN_TEXT);
              return;
          }
          const { title, message } = saveFailureText(error);
          Alert.alert(title, message);
      }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
              accessibilityLabel="Go back"
              accessibilityRole="button"
            >
              <Ionicons name="chevron-back" size={24} color={theme.colors.white} />
            </TouchableOpacity>
            <View>
              <Text style={styles.headerTitle}>Report Incident</Text>
              <Text style={styles.headerSubtitle}>Create field report</Text>
            </View>
          </View>
        </View>

        {/* Form Section */}
        <View style={styles.formSection}>
          {/* Location */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Incident Location *</Text>
            <TextInput
              style={styles.locationInput}
              value={location}
              onChangeText={setLocation}
              placeholder="e.g. Near Gate 1, Parking Lot B..."
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          {/* Incident Type */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Incident Type *</Text>
            <View style={styles.incidentTypesGrid}>
              {incidentTypes.map((incident) => (
                <IncidentTypeCard
                  key={incident.type}
                  type={incident.type}
                  icon={incident.icon}
                  iconColor={incident.iconColor}
                  backgroundColor={incident.backgroundColor}
                  isSelected={selectedIncidentType === incident.type}
                  onPress={() => setSelectedIncidentType(incident.type)}
                  styles={styles}
                />
              ))}
            </View>
          </View>

          {/* Description */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Observation Details *</Text>
            <TextInput
              style={styles.descriptionInput}
              value={description}
              onChangeText={setDescription}
              placeholder="Describe what you observed through external monitors or field view..."
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
            />
          </View>

          {/* Evidence Capture */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Attach Evidence</Text>
            <View style={styles.evidenceButtons}>
                <TouchableOpacity
                    style={styles.evidenceButton}
                    onPress={capturePhoto}
                    accessibilityLabel="Capture Photo Evidence"
                    accessibilityRole="button"
                >
                    <Ionicons name="camera-outline" size={22} color={theme.colors.primary} />
                    <Text style={styles.evidenceButtonText}>Photo</Text>
                </TouchableOpacity>
                <TouchableOpacity
                    style={styles.evidenceButton}
                    onPress={captureVideo}
                    accessibilityLabel="Capture Video Evidence"
                    accessibilityRole="button"
                >
                    <Ionicons name="videocam-outline" size={22} color={theme.colors.primary} />
                    <Text style={styles.evidenceButtonText}>Video</Text>
                </TouchableOpacity>
            </View>
            {mediaFiles.length > 0 && (
                <Text style={styles.mediaCountText}>
                    {mediaFiles.length} file{mediaFiles.length > 1 ? 's' : ''} attached
                </Text>
            )}
          </View>

          {/* Reporting Officer */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Reporting Officer *</Text>
            <TextInput
              style={styles.locationInput}
              value={officerName}
              onChangeText={setOfficerName}
              placeholder="Officer name"
              placeholderTextColor={theme.colors.textSecondary}
            />
            <View style={{ height: 12 }} />
            <TextInput
              style={styles.locationInput}
              value={officerContact}
              onChangeText={setOfficerContact}
              placeholder="Contact number (optional)"
              placeholderTextColor={theme.colors.textSecondary}
              keyboardType="phone-pad"
            />
          </View>

          {/* Escalation Level */}
          <TourTarget id="surv.escalation">
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Escalation Level</Text>
            {escalationLevels.map(level => (
                <EscalationLevelRow
                    key={level.id}
                    level={level}
                    isSelected={escalationLevel === level.id}
                    onPress={() => setEscalationLevel(level.id)}
                    styles={styles}
                />
            ))}
          </View>
          </TourTarget>
          
          {/* Action Buttons */}
          <View style={styles.actionButtons}>
            <TourTarget id="incident.report_button">
            <TouchableOpacity
                style={[styles.submitButton, isSubmitting && { opacity: 0.7 }]}
                onPress={handleSubmit}
                disabled={isSubmitting}
                accessibilityLabel={isSubmitting ? 'Submitting report' : 'Submit Report'}
                accessibilityRole="button"
            >
              {isSubmitting ? (
                  <ActivityIndicator size="small" color={theme.colors.white} />
              ) : (
                  <>
                      <Ionicons name="alert-circle-outline" size={20} color={theme.colors.white} />
                      <Text style={styles.submitButtonText}>Submit Report</Text>
                  </>
              )}
            </TouchableOpacity>
            </TourTarget>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flexGrow: 1,
  },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.white,
  },
  headerSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  formSection: {
    backgroundColor: theme.colors.background,
    paddingHorizontal: 20,
    paddingVertical: 24,
    flex: 1,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  inputGroup: {
    marginBottom: 24,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 12,
  },
  locationInput: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: theme.colors.text,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  incidentTypesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  incidentTypeCard: {
    width: '48%',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  incidentTypeCardSelected: {
    borderColor: theme.colors.primary,
    // no theme token for this pale-red highlight tint - intentional fixed accent, left literal
    backgroundColor: '#FEE2E2'
  },
  incidentTypeText: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 8,
    textAlign: 'center',
  },
  evidenceButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  evidenceButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.card,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  evidenceButtonText: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  mediaCountText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    marginTop: 8,
  },
  descriptionInput: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: theme.colors.text,
    minHeight: 120,
    borderWidth: 1,
    borderColor: theme.colors.border,
    textAlignVertical: 'top',
  },
  escalationRow: {
      backgroundColor: theme.colors.card,
      padding: 16,
      borderRadius: 12,
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 12,
      borderWidth: 2,
      borderColor: theme.colors.border,
  },
  escalationRowSelected: {
      borderColor: theme.colors.error,
      // no theme token for this pale-red highlight tint - intentional fixed accent, left literal
      backgroundColor: '#FEE2E2',
  },
  radioButton: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 2,
      borderColor: theme.colors.inactive,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 12,
  },
  radioButtonActive: {
      borderColor: theme.colors.error,
  },
  radioButtonInner: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: theme.colors.error,
  },
  escalationTitle: {
      fontSize: 14,
      fontWeight: 'bold',
      color: theme.colors.text,
  },
  escalationSubtitle: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      marginTop: 2,
  },
  actionButtons: {
    marginTop: 20,
  },
  submitButton: {
    backgroundColor: theme.colors.error,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.white,
  },
});

export default TagIncidentScreen;
