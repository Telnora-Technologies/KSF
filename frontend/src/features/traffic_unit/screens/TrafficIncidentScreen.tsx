import React, { useState, useEffect , useRef } from 'react';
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
import { router } from 'expo-router';
import { useGetBroadcastsQuery, useReportIncidentMutation, useUploadIncidentMediaMutation } from '../../../state/features/apiSlice';
import { reportAlreadyExplained } from '../../../utils/operationChoice';
import { REPORT_SAVED_TITLE, saveFailureText } from '../../../utils/reportFlow';
import { useAppTheme } from '../../../theme/useAppTheme';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system';
import { Audio } from 'expo-av';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { TourTarget } from '../../tutor/TourTarget'

const TrafficIncidentScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const [severity, setSeverity] = useState('moderate');
    const [description, setDescription] = useState('');
    const [incidentType, setIncidentType] = useState('Traffic');
    const { data: broadcasts } = useGetBroadcastsQuery();
    const [reportIncident, { isLoading: isCreating }] = useReportIncidentMutation();
    const [uploadIncidentMedia] = useUploadIncidentMediaMutation();
    const [mediaFiles, setMediaFiles] = useState<string[]>([]);
    const [currentLocation, setCurrentLocation] = useState<{ address: string; region: string; latitude?: number; longitude?: number } | null>(null);
    const [recording, setRecording] = useState<Audio.Recording | null>(null);
    const [permissionResponse, requestAudioPermission] = Audio.usePermissions();

    const broadcastCount = broadcasts?.length || 0;

    useEffect(() => {
        const fetchLocation = async () => {
            try {
                const { status } = await Location.requestForegroundPermissionsAsync();
                if (status !== 'granted') {
                    setCurrentLocation({ address: 'Location unavailable', region: 'Unknown Zone' });
                    return;
                }
                const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
                const [geocode] = await Location.reverseGeocodeAsync({
                    latitude: location.coords.latitude,
                    longitude: location.coords.longitude,
                });
                const address = geocode
                    ? `${geocode.street || ''} ${geocode.name || ''}, ${geocode.city || geocode.subregion || ''}`.trim()
                    : `${location.coords.latitude.toFixed(6)}, ${location.coords.longitude.toFixed(6)}`;
                const region = geocode?.district || geocode?.subregion || geocode?.city || 'Traffic Sector';
                setCurrentLocation({ address: address || 'Current Position', region, latitude: location.coords.latitude, longitude: location.coords.longitude });
            } catch {
                setCurrentLocation({ address: 'Location unavailable', region: 'Unknown Zone' });
            }
        };
        fetchLocation();
    }, []);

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

    const startRecording = async () => {
        try {
            if (permissionResponse?.status !== 'granted') {
                const permission = await requestAudioPermission();
                if (!permission.granted) return Alert.alert('Permission Required', 'Microphone access is needed to record audio.');
            }
            await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
            const { recording: newRecording } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
            setRecording(newRecording);
        } catch {
            Alert.alert('Error', 'Failed to start audio recording.');
        }
    };

    const stopRecording = async () => {
        if (!recording) return;
        try {
            await recording.stopAndUnloadAsync();
            await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
            const uri = recording.getURI();
            if (uri) setMediaFiles(prev => [...prev, uri]);
        } catch {
            Alert.alert('Recording Error', 'Could not finish the recording. Please record it again.');
        } finally {
            setRecording(null);
        }
    };

    // G3: this used to join the phone's own local, temporary file paths
    // straight into media_urls as if they were already real links - they
    // looked fine in the confirmation, then led nowhere for anyone else,
    // since that path only ever existed on this one device. Uploads each
    // captured file to real storage first and submits the real URLs
    // instead, the same fix already made for crowd_control's own report
    // screens.
    const uploadMediaFiles = async (uris: string[]): Promise<string[]> => {
        const urls: string[] = [];
        for (const uri of uris) {
            const isVideo = /\.(mp4|mov|m4v)$/i.test(uri);
            const isAudio = /\.(m4a|mp3|aac|wav|caf)$/i.test(uri);
            const mimeType = isVideo ? 'video/mp4' : isAudio ? 'audio/m4a' : 'image/jpeg';
            const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
            const result = await uploadIncidentMedia({ media: `data:${mimeType};base64,${base64}` }).unwrap();
            urls.push(result.url);
        }
        return urls;
    };

        // A second tap while the photos/videos are still uploading used to file the report twice.
    const submitGuard = useRef(false);
    const handleSubmitReport = async () => {
      if (submitGuard.current) return;
      submitGuard.current = true;
      try {
        await handleSubmitReportInner();
      } finally {
        submitGuard.current = false;
      }
    };
    const handleSubmitReportInner = async () => {
        if (!description) return Alert.alert('Error', 'Provide description');
        try {
            const uploadedMediaUrls = mediaFiles.length > 0 ? await uploadMediaFiles(mediaFiles) : [];
            await reportIncident({ payload: {
                title: incidentType,
                report_type: 'traffic',
                type: incidentType,
                description,
                severity: severity as any,
                incident_location: currentLocation || { address: 'Location unavailable', region: 'Unknown Zone' },
                media_urls: uploadedMediaUrls.join(',')
            }}).unwrap();
            Alert.alert(REPORT_SAVED_TITLE, 'Your report is saved.');
            setMediaFiles([]);
            // Going back can throw when there is no screen to return to; the report is already saved.
            try {
                if (router.canGoBack()) router.back();
                else router.replace('/(app)/dashboard');
            } catch (e) {
                console.warn('Traffic report: could not leave the screen after submitting:', e);
            }
        } catch (error: any) {
            if (reportAlreadyExplained(error)) return;
            const { title, message } = saveFailureText(error);
            Alert.alert(title, error?.data?.message || message);
        }
    };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Incident Capture" subtitle="Evidence & Reporting" icon="camera" showBackButton userAvatar={user?.avatar} notificationCount={broadcastCount} />

      <DashboardSection title="Incident Type" containerStyle={{ marginTop: -20 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeScroll} keyboardShouldPersistTaps="handled">
            {['Traffic', 'Medical', 'Security', 'Accident', 'Fire'].map(t => (
                <TouchableOpacity
                    key={t}
                    style={[styles.typeChip, incidentType === t && styles.chipActive]}
                    onPress={() => setIncidentType(t)}
                    accessibilityLabel={`Select incident type: ${t}`}
                    accessibilityRole="button"
                >
                    <Text style={[styles.chipText, incidentType === t && styles.chipTextActive]}>{t.toUpperCase()}</Text>
                </TouchableOpacity>
            ))}
        </ScrollView>
      </DashboardSection>

      <DashboardSection title="Evidence Capture">
        <View style={styles.captureGrid}>
            <TouchableOpacity style={styles.captureBtn} onPress={capturePhoto} accessibilityLabel="Take photo" accessibilityRole="button"><Ionicons name="camera" size={24} color={theme.colors.info} /><Text style={styles.captureText}>Photo</Text></TouchableOpacity>
            <TouchableOpacity style={styles.captureBtn} onPress={captureVideo} accessibilityLabel="Record video" accessibilityRole="button"><Ionicons name="videocam" size={24} color="#8B5CF6" /><Text style={styles.captureText}>Video</Text></TouchableOpacity>{/* #8B5CF6 (violet) has no matching theme token and isn't a status color - left as a deliberate decorative accent */}
            <TouchableOpacity
                style={[styles.captureBtn, recording && { borderColor: theme.colors.error }]}
                onPress={recording ? stopRecording : startRecording}
                accessibilityLabel={recording ? "Stop audio recording" : "Start audio recording"}
                accessibilityRole="button"
            >
                <Ionicons name={recording ? "stop-circle" : "mic"} size={24} color={recording ? theme.colors.error : theme.colors.success} />
                <Text style={styles.captureText}>{recording ? "Stop" : "Audio"}</Text>
            </TouchableOpacity>
        </View>
        {mediaFiles.length > 0 && (
            <Text style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: 8 }}>
                {mediaFiles.length} file{mediaFiles.length > 1 ? 's' : ''} attached
            </Text>
        )}
      </DashboardSection>

      <DashboardSection title="Report Details">
        <Text style={styles.label}>Location</Text>
        <View style={styles.locationRow}>
            <Ionicons name="location" size={16} color={theme.colors.primary} />
            <Text style={styles.locationText} numberOfLines={2}>
                {currentLocation ? currentLocation.address : 'Fetching location...'}
            </Text>
        </View>

        <Text style={styles.label}>Severity Level</Text>
        <View style={styles.prioRow}>
            {['minor', 'moderate', 'critical'].map(s => (
                <TouchableOpacity
                    key={s}
                    style={[styles.prioBtn, severity === s && { backgroundColor: s === 'critical' ? theme.colors.error : s === 'moderate' ? theme.colors.warning : theme.colors.success }]}
                    onPress={() => setSeverity(s)}
                    accessibilityLabel={`Set severity: ${s}`}
                    accessibilityRole="button"
                >
                    <Text style={[styles.prioText, severity === s && { color: theme.colors.white }]}>{s.toUpperCase()}</Text>
                </TouchableOpacity>
            ))}
        </View>

        <Text style={styles.label}>Detailed Description</Text>
        <TextInput 
            style={styles.textInput} 
            placeholder="Describe the incident precisely..." 
            multiline 
            value={description} 
            onChangeText={setDescription} 
        />
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TourTarget id="incident.report_button">
          <TouchableOpacity
              style={[styles.submitBtn, isCreating && { opacity: 0.6 }]}
              onPress={handleSubmitReport}
              disabled={isCreating}
              accessibilityLabel="Proceed to command"
              accessibilityRole="button"
          >
              {isCreating ? <ActivityIndicator color={theme.colors.white} /> : <><Ionicons name="send" size={20} color={theme.colors.white} /><Text style={styles.submitBtnText}>PROCEED TO COMMAND</Text></>}
          </TouchableOpacity>
          </TourTarget>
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
  captureGrid: { flexDirection: 'row', gap: 12 },
  captureBtn: { flex: 1, backgroundColor: theme.colors.card, padding: 16, borderRadius: 16, alignItems: 'center', gap: 8, borderWidth: 1, borderColor: theme.colors.border },
  captureText: { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary },
  label: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary, marginBottom: 12, textTransform: 'uppercase' },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 20, backgroundColor: theme.colors.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: theme.colors.border },
  locationText: { flex: 1, fontSize: 13, color: theme.colors.text },
  prioRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  prioBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  prioText: { fontSize: 10, fontWeight: '800', color: theme.colors.textSecondary },
  textInput: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, height: 120, textAlignVertical: 'top', borderWidth: 1, borderColor: theme.colors.border, fontSize: 15, color: theme.colors.text },
  // '#111827' is a fixed near-black used only in light mode (dark mode already uses theme.colors.primary here) - no theme token maps to this exact fixed-contrast shade, so it's left as a deliberate literal for this specific button treatment.
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.isDark ? theme.colors.primary : '#111827', padding: 18, borderRadius: 16 },
  submitBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});

export default TrafficIncidentScreen;
