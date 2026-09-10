import React, { useState , useMemo} from 'react';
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
import { useGetBroadcastsQuery, useReportIncidentMutation } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import * as ImagePicker from 'expo-image-picker';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatusBadge } from '../../shared/components/StatusBadge';

const TrafficIncidentScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const [severity, setSeverity] = useState('moderate');
    const [description, setDescription] = useState('');
    const [incidentType, setIncidentType] = useState('Traffic Violation');
    const { data: broadcasts } = useGetBroadcastsQuery();
    const [reportIncident, { isLoading: isCreating }] = useReportIncidentMutation();
    const [mediaFiles, setMediaFiles] = useState<string[]>([]);

    const broadcastCount = broadcasts?.length || 0;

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

    const handleSubmitReport = async () => {
        if (!description) return Alert.alert('Error', 'Provide description');
        try {
            await reportIncident({ payload: {
                title: incidentType,
                report_type: 'traffic',
                type: incidentType,
                description,
                severity: severity as any,
                incident_location: { address: 'Traffic Sector', region: 'Field' },
                media_urls: mediaFiles.join(',')
            }}).unwrap();
            Alert.alert('Success', 'Report filed');
            setMediaFiles([]);
            router.back();
        } catch (error) { Alert.alert('Error', 'Failed to submit'); }
    };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Incident Capture" subtitle="Evidence & Reporting" icon="camera" showBackButton userAvatar={user?.avatar} notificationCount={broadcastCount} />

      <DashboardSection title="Incident Type" containerStyle={{ marginTop: -20 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeScroll}>
            {['Traffic', 'Medical', 'Security', 'Accident', 'Fire'].map(t => (
                <TouchableOpacity key={t} style={[styles.typeChip, incidentType === t && styles.chipActive]} onPress={() => setIncidentType(t)}>
                    <Text style={[styles.chipText, incidentType === t && styles.chipTextActive]}>{t.toUpperCase()}</Text>
                </TouchableOpacity>
            ))}
        </ScrollView>
      </DashboardSection>

      <DashboardSection title="Evidence Capture">
        <View style={styles.captureGrid}>
            <TouchableOpacity style={styles.captureBtn} onPress={capturePhoto}><Ionicons name="camera" size={24} color="#3B82F6" /><Text style={styles.captureText}>Photo</Text></TouchableOpacity>
            <TouchableOpacity style={styles.captureBtn} onPress={captureVideo}><Ionicons name="videocam" size={24} color="#8B5CF6" /><Text style={styles.captureText}>Video</Text></TouchableOpacity>
            <TouchableOpacity style={styles.captureBtn} onPress={() => Alert.alert('Not Available Yet', 'Audio recording is not built yet.')}><Ionicons name="mic" size={24} color="#10B981" /><Text style={styles.captureText}>Audio</Text></TouchableOpacity>
            <TouchableOpacity style={styles.captureBtn} onPress={() => Alert.alert('Not Available Yet', 'ID scanning is not built yet.')}><Ionicons name="qr-code" size={24} color="#F59E0B" /><Text style={styles.captureText}>Scan ID</Text></TouchableOpacity>
        </View>
        {mediaFiles.length > 0 && (
            <Text style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: 8 }}>
                {mediaFiles.length} file{mediaFiles.length > 1 ? 's' : ''} attached
            </Text>
        )}
      </DashboardSection>

      <DashboardSection title="Report Details">
        <Text style={styles.label}>Severity Level</Text>
        <View style={styles.prioRow}>
            {['minor', 'moderate', 'critical'].map(s => (
                <TouchableOpacity key={s} style={[styles.prioBtn, severity === s && { backgroundColor: s === 'critical' ? '#EF4444' : s === 'moderate' ? '#F59E0B' : '#10B981' }]} onPress={() => setSeverity(s)}>
                    <Text style={[styles.prioText, severity === s && { color: '#FFFFFF' }]}>{s.toUpperCase()}</Text>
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
          <TouchableOpacity style={[styles.submitBtn, isCreating && { opacity: 0.6 }]} onPress={handleSubmitReport} disabled={isCreating}>
              {isCreating ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="send" size={20} color="#FFFFFF" /><Text style={styles.submitBtnText}>PROCEED TO COMMAND</Text></>}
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
  chipTextActive: { color: '#FFFFFF' },
  captureGrid: { flexDirection: 'row', gap: 12 },
  captureBtn: { flex: 1, backgroundColor: theme.colors.card, padding: 16, borderRadius: 16, alignItems: 'center', gap: 8, borderWidth: 1, borderColor: theme.colors.border },
  captureText: { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary },
  label: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary, marginBottom: 12, textTransform: 'uppercase' },
  prioRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  prioBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  prioText: { fontSize: 10, fontWeight: '800', color: theme.colors.textSecondary },
  textInput: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, height: 120, textAlignVertical: 'top', borderWidth: 1, borderColor: theme.colors.border, fontSize: 15, color: theme.colors.text },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.isDark ? theme.colors.primary : '#111827', padding: 18, borderRadius: 16 },
  submitBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});

export default TrafficIncidentScreen;
