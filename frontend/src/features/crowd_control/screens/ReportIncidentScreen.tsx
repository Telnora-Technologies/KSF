import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  ScrollView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { getReportPosition } from '../../../utils/reportPosition';
import { router } from 'expo-router';
import { useGetBroadcastsQuery, useReportIncidentMutation, useCreateBroadcastMutation, useReportCrowdControlIncidentMutation, useUploadCrowdControlMediaMutation, useUploadIncidentMediaMutation, type BroadcastTargetPayload } from '../../../state/features/apiSlice';
import { reportAlreadyExplained } from '../../../utils/operationChoice';
import { alertFailureText, createReportFlow, REPORT_SAVED_ALERT_UNKNOWN_TEXT, REPORT_SAVED_TITLE, reportSuccessText, saveFailureText, type FlowOutcome, type PendingAlert } from '../../../utils/reportFlow';
import { useAppTheme } from '../../../theme/useAppTheme';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { TourTarget } from '../../tutor/TourTarget';

// Incident types per spec: stampede risk, aggression, blocking access, congestion, other
const INCIDENT_TYPES = ['Stampede Risk', 'Aggression', 'Blocking Access', 'Congestion', 'Other'];

const ReportIncidentScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user, selectedRole } = useSelector((state: RootState) => state.auth);
    const [selectedType, setSelectedType] = useState('Stampede Risk');
    const [severity, setSeverity] = useState('moderate');
    const [description, setDescription] = useState('');
    const [location, setLocation] = useState('');
    const [region, setRegion] = useState('');
    // Reporting officer details — name defaults from the logged-in account
    // (which is what actually ties the report to them server-side), but is
    // editable so they can correct it or add a rank/badge number.
    const [officerName, setOfficerName] = useState(
        (user && `${user.firstname || ''} ${user.lastname || ''}`.trim()) || user?.name || ''
    );
    const [officerContact, setOfficerContact] = useState('');
    const [mediaFiles, setMediaFiles] = useState<string[]>([]);
    // Notification options
    const [notifyQRF, setNotifyQRF] = useState(false);
    const [notifyGideon, setNotifyGideon] = useState(false);
    const [notifyAdmin, setNotifyAdmin] = useState(false);
    
    const { data: broadcasts } = useGetBroadcastsQuery();
    const [reportIncident, { isLoading: isReportingGeneric }] = useReportIncidentMutation();
    const [createBroadcast] = useCreateBroadcastMutation();
    // The atomic report+notify endpoint is Crowd Control's own
    // (Admin/Gideon/Crowd Control gated server-side) — this screen is also
    // used by Quick Response via the same reports.tsx route, so only use it
    // when the active session role is actually Crowd Control; otherwise fall
    // back to the original two-step incident+broadcast flow below.
    const [reportCrowdControlIncident, { isLoading: isReportingCC }] = useReportCrowdControlIncidentMutation();
    const [uploadCrowdControlMedia] = useUploadCrowdControlMediaMutation();
    // The crowd-control upload route only accepts Crowd Control, Gideon and Admin; Quick
    // Response files its reports through the general incident route and must upload there.
    const [uploadIncidentMedia] = useUploadIncidentMediaMutation();
    const isCrowdControl = selectedRole === 'crowd_control';
    const isReporting = isReportingGeneric || isReportingCC;

    const capturePhoto = async () => {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') return Alert.alert('Permission Required', 'Camera access is needed to take photos.');
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
        if (!result.canceled && result.assets[0]) setMediaFiles(prev => [...prev, result.assets[0].uri]);
    };

    const captureVideo = async () => {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') return Alert.alert('Permission Required', 'Camera access is needed to record video.');
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['videos'], quality: 0.5, videoMaxDuration: 60 });
        if (!result.canceled && result.assets[0]) setMediaFiles(prev => [...prev, result.assets[0].uri]);
    };

    // Uploads each locally-captured photo/video to S3 and returns the
    // resulting public URLs — the frontend previously joined raw, never-
    // uploaded device URIs into media_urls.
    const uploadMediaFiles = async (uris: string[]): Promise<string[]> => {
        const urls: string[] = [];
        for (const uri of uris) {
            const isVideo = /\.(mp4|mov|m4v)$/i.test(uri);
            const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
            const mediaDataUri = isVideo ? `data:video/mp4;base64,${base64}` : `data:image/jpeg;base64,${base64}`;
            const result = isCrowdControl
                ? await uploadCrowdControlMedia({ media: mediaDataUri }).unwrap()
                : await uploadIncidentMedia({ media: mediaDataUri }).unwrap();
            urls.push(result.url);
        }
        return urls;
    };

    // One flow for the life of this screen: the report is filed once, and trying
    // again after a failed alert sends only the alert (see utils/reportFlow.ts).
    const flow = useRef(createReportFlow()).current;
    // Going back can throw when there is no screen to return to (e.g. the app was
    // restarted on this screen). That must never turn a saved report into an error.
    const safeBack = () => {
        try {
            if (router.canGoBack()) router.back();
            else router.replace('/(app)/dashboard');
        } catch (e) {
            console.warn('Report screen: could not leave the screen after submitting:', e);
        }
    };
    const showOutcome = (o: FlowOutcome) => {
        if (o.failed.length === 0) {
            Alert.alert(REPORT_SAVED_TITLE, reportSuccessText(o.sent));
            safeBack();
            return;
        }
        const { title, message } = alertFailureText(o);
        Alert.alert(title, message, [
            { text: 'Try again', onPress: async () => showOutcome(await flow.retryAlerts()) },
            { text: 'Close', style: 'cancel', onPress: () => safeBack() },
        ]);
    };

    const handleSubmit = async (asEmergency: boolean) => {
        if (!description.trim()) return Alert.alert('Error', 'Provide description');
        if (!location.trim()) return Alert.alert('Error', 'Provide location');
        if (!officerName.trim()) return Alert.alert('Error', 'Provide reporting officer name');

        // An SOS must reach people: QRF, Gideon and Admin are always alerted for it,
        // whatever was ticked (it used to alert nobody unless the boxes were ticked first).
        const sendQRF = notifyQRF || asEmergency;
        const sendGideon = notifyGideon || asEmergency;
        const sendAdmin = notifyAdmin || asEmergency;
        const notifications: string[] = [];
        if (sendQRF) notifications.push('QRF');
        if (sendGideon) notifications.push('Gideon');
        if (sendAdmin) notifications.push('Admin');

        const finalSeverity = asEmergency ? 'critical' : severity;

        try {
            const uploadedMediaUrls = mediaFiles.length > 0 ? await uploadMediaFiles(mediaFiles) : [];

            const targets: BroadcastTargetPayload[] = [];
            if (sendQRF) targets.push({ role_name: 'quick_response' });
            if (sendGideon) targets.push({ role_name: 'gideon' });
            if (sendAdmin) targets.push({ role_name: 'admin' });
            const alertLabel = notifications.join(', ');
            const pendingAlert: PendingAlert = {
                label: alertLabel,
                send: () => createBroadcast({
                    title: `Crowd Control: ${selectedType}`,
                    type: asEmergency ? 'emergency' : 'text',
                    message: `A crowd control report (${selectedType}, ${finalSeverity} severity) was filed at ${location.trim()}: ${description.trim()}`,
                    targets,
                }).unwrap(),
            };

            const outcome = await flow.submit(async () => {
                if (isCrowdControl) {
                    // One request files the report and asks the server to send the
                    // alert. If the server could not send it, the answer says so and
                    // the alert is tried once more here, so what the person is told
                    // below is what really happened.
                    const saved = await reportCrowdControlIncident({
                        type: selectedType,
                        description: description.trim(),
                        severity: finalSeverity as 'minor' | 'moderate' | 'critical',
                        location: location.trim(),
                        region: region.trim() || 'Field',
                        media_urls: uploadedMediaUrls,
                        reporting_officer: officerName.trim(),
                        officer_contact: officerContact.trim() || undefined,
                        notify_qrf: sendQRF,
                        notify_gideon: sendGideon,
                        notify_admin: sendAdmin,
                        emergency: asEmergency,
                    }).unwrap();
                    if (targets.length === 0) return [];
                    if (saved.alertNotSent) return [pendingAlert];
                    flow.markSent([alertLabel]);
                    return [];
                }
                // Quick Response uses this same screen but has no
                // crowd_control-role access to the atomic endpoint — the report is
                // filed first and the alert sent after it.
                await reportIncident({ payload: {
                    title: selectedType,
                    report_type: 'crowd_control',
                    type: selectedType,
                    description: description.trim(),
                    severity: finalSeverity as any,
                    incident_location: {
                        address: location.trim(),
                        region: region.trim() || 'Field',
                        ...(await getReportPosition() ?? {}),
                    },
                    media_urls: uploadedMediaUrls.join(','),
                    notes: `Reporting Officer: ${officerName.trim()}${officerContact.trim() ? ` | Contact: ${officerContact.trim()}` : ''}`
                }}).unwrap();
                return targets.length > 0 ? [pendingAlert] : [];
            });
            showOutcome(outcome);
        } catch (err: any) {
            if (reportAlreadyExplained(err)) return;
            if (flow.isSaved()) {
                // Log the real cause - the dialog below cannot say what threw.
                console.warn('Crowd control report was saved but a later step failed:', err);
                // The report itself was already saved; whatever threw happened
                // sending the alert, past what runPending's own
                // Promise.allSettled could catch. Never call a saved report
                // "failed" - that is what pushes someone into refiling it.
                Alert.alert(REPORT_SAVED_TITLE, REPORT_SAVED_ALERT_UNKNOWN_TEXT);
                return;
            }
            const { title, message } = saveFailureText(err);
            Alert.alert(title, message);
        }
    };

    const NotifyCheckbox = ({ label, value, onToggle, color }: { label: string; value: boolean; onToggle: () => void; color: string }) => (
        <TouchableOpacity
            style={[styles.notifyItem, value && { borderColor: color, backgroundColor: color + '15' }]}
            onPress={onToggle}
            accessibilityLabel={`Notify ${label}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: value }}
        >
            <Ionicons name={value ? 'checkbox' : 'square-outline'} size={20} color={value ? color : theme.colors.textSecondary} />
            <Text style={[styles.notifyLabel, value && { color }]}>{label}</Text>
        </TouchableOpacity>
    );

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Incident Report" subtitle="Crowd Intelligence" icon="document-text" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

            <DashboardSection title="Incident Category" containerStyle={{ marginTop: -20 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeScroll} keyboardShouldPersistTaps="handled">
                    {INCIDENT_TYPES.map(t => (
                        <TouchableOpacity
                            key={t}
                            style={[styles.typeChip, selectedType === t && styles.chipActive]}
                            onPress={() => setSelectedType(t)}
                            accessibilityLabel={t}
                            accessibilityRole="button"
                        >
                            <Text style={[styles.chipText, selectedType === t && styles.chipTextActive]}>{t.toUpperCase()}</Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>
            </DashboardSection>

            <DashboardSection title="Detailed Assessment">
                <Text style={styles.label}>Severity Level</Text>
                <View style={styles.prioRow}>
                    {['minor', 'moderate', 'critical'].map(s => (
                        <TouchableOpacity
                            key={s}
                            style={[styles.prioBtn, severity === s && { backgroundColor: s === 'critical' ? theme.colors.error : s === 'moderate' ? theme.colors.warning : theme.colors.success }]}
                            onPress={() => setSeverity(s)}
                            accessibilityLabel={`${s} severity`}
                            accessibilityRole="button"
                        >
                            <Text style={[styles.prioText, severity === s && { color: theme.colors.white }]}>{s.toUpperCase()}</Text>
                        </TouchableOpacity>
                    ))}
                </View>

                <Text style={styles.label}>Force Location / Sector</Text>
                <TextInput style={styles.input} value={location} onChangeText={setLocation} placeholder="e.g. Near North Gate" placeholderTextColor={theme.colors.textSecondary} />

                <Text style={styles.label}>Region / Zone</Text>
                <TextInput style={styles.input} value={region} onChangeText={setRegion} placeholder="e.g. Main Arena" placeholderTextColor={theme.colors.textSecondary} />

                <Text style={styles.label}>Incident Narrative</Text>
                <TextInput style={[styles.input, styles.textArea]} value={description} onChangeText={setDescription} placeholder="Describe the crowd dynamics..." multiline placeholderTextColor={theme.colors.textSecondary} />
            </DashboardSection>

            <DashboardSection title="Attach Evidence">
                <View style={styles.evidenceButtons}>
                    <TouchableOpacity
                        style={styles.evidenceButton}
                        onPress={capturePhoto}
                        accessibilityLabel="Attach photo"
                        accessibilityRole="button"
                    >
                        <Ionicons name="camera-outline" size={22} color={theme.colors.primary} />
                        <Text style={styles.evidenceButtonText}>Photo</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.evidenceButton}
                        onPress={captureVideo}
                        accessibilityLabel="Attach video"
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
            </DashboardSection>

            <DashboardSection title="Reporting Officer">
                <Text style={styles.label}>Name</Text>
                <TextInput style={styles.input} value={officerName} onChangeText={setOfficerName} placeholder="Officer name" placeholderTextColor={theme.colors.textSecondary} />

                <Text style={styles.label}>Contact Number (Optional)</Text>
                <TextInput style={styles.input} value={officerContact} onChangeText={setOfficerContact} placeholder="Phone number" keyboardType="phone-pad" placeholderTextColor={theme.colors.textSecondary} />
            </DashboardSection>

            <DashboardSection title="Notify Teams">
                <View style={styles.notifyRow}>
                    <NotifyCheckbox label="QRF" value={notifyQRF} onToggle={() => setNotifyQRF(!notifyQRF)} color={theme.colors.error} />
                    <NotifyCheckbox label="Gideon" value={notifyGideon} onToggle={() => setNotifyGideon(!notifyGideon)} color={theme.colors.warning} />
                    <NotifyCheckbox label="Admin" value={notifyAdmin} onToggle={() => setNotifyAdmin(!notifyAdmin)} color={theme.colors.info} />
                </View>
            </DashboardSection>

            <View style={{ padding: 20 }}>
                {/* G8: these two used to only dim to 60% opacity while
                    sending, with no `disabled` prop - a fast double-tap
                    still fired twice and filed the same report twice. This
                    is also the app's highest-pressure screen, exactly where
                    a double-tap is most likely. */}
                <TourTarget id="incident.report_button">
                <TouchableOpacity
                    style={[styles.submitBtn, isReporting && { opacity: 0.6 }]}
                    onPress={() => handleSubmit(false)}
                    disabled={isReporting}
                    accessibilityLabel="Transmit report"
                    accessibilityRole="button"
                >
                    {isReporting ? <ActivityIndicator color={theme.colors.white} /> : <><Ionicons name="send" size={20} color={theme.colors.white} /><Text style={styles.submitBtnText}>TRANSMIT REPORT</Text></>}
                </TouchableOpacity>
                </TourTarget>
                <TouchableOpacity
                    style={[styles.emergencyBtn, isReporting && { opacity: 0.6 }]}
                    onPress={() => handleSubmit(true)}
                    disabled={isReporting}
                    accessibilityLabel="SOS, crowd emergency"
                    accessibilityRole="button"
                >
                    <Ionicons name="warning" size={20} color={theme.colors.white} />
                    <Text style={styles.submitBtnText}>SOS: CROWD EMERGENCY</Text>
                </TouchableOpacity>
            </View>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  typeScroll: { gap: 10, paddingBottom: 10 },
  typeChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary },
  chipTextActive: { color: theme.colors.white },
  label: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary, marginBottom: 12, textTransform: 'uppercase' },
  prioRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  prioBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  prioText: { fontSize: 10, fontWeight: '800', color: theme.colors.textSecondary },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 16, fontSize: 15, color: theme.colors.text },
  textArea: { height: 100, textAlignVertical: 'top' },
  evidenceButtons: { flexDirection: 'row', gap: 12 },
  evidenceButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: theme.colors.card, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border },
  evidenceButtonText: { color: theme.colors.text, fontSize: 14, fontWeight: '600' },
  mediaCountText: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 8 },
  notifyRow: { flexDirection: 'row', gap: 10 },
  notifyItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  notifyLabel: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  // '#111827' is a fixed near-black CTA background paired with white text —
  // theme.colors.black flips to white in light mode, which would break this
  // button's contrast, so it's deliberately left as a literal
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#111827', padding: 18, borderRadius: 16, marginBottom: 12 },
  emergencyBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.error, padding: 18, borderRadius: 16 },
  submitBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});

export default ReportIncidentScreen;
