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

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatusBadge } from '../../shared/components/StatusBadge';

const ReportIncidentScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const [selectedType, setSelectedType] = useState('Stampede Risk');
    const [severity, setSeverity] = useState('moderate');
    const [description, setDescription] = useState('');
    const [location, setLocation] = useState('');
    
    const { data: broadcasts } = useGetBroadcastsQuery();
    const [reportIncident, { isLoading: isReporting }] = useReportIncidentMutation();

    const handleSubmit = async (asEmergency: boolean) => {
        if (!description.trim()) return Alert.alert('Error', 'Provide description');
        try {
            await reportIncident({ payload: {
                type: selectedType,
                description: description.trim(),
                severity: asEmergency ? 'critical' : severity as any,
                incident_location: { address: location || 'Crowd Sector', region: 'Field' },
                media_urls: ''
            }}).unwrap();
            Alert.alert('Success', 'Report filed');
            router.back();
        } catch (err) { Alert.alert('Error', 'Submission failed'); }
    };

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Incident Report" subtitle="Crowd Intelligence" icon="document-text" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

            <DashboardSection title="Incident Category" containerStyle={{ marginTop: -20 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeScroll}>
                    {['Stampede Risk', 'Aggression', 'Medical', 'Congestion'].map(t => (
                        <TouchableOpacity key={t} style={[styles.typeChip, selectedType === t && styles.chipActive]} onPress={() => setSelectedType(t)}>
                            <Text style={[styles.chipText, selectedType === t && styles.chipTextActive]}>{t.toUpperCase()}</Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>
            </DashboardSection>

            <DashboardSection title="Detailed Assessment">
                <Text style={styles.label}>Severity Level</Text>
                <View style={styles.prioRow}>
                    {['minor', 'moderate', 'critical'].map(s => (
                        <TouchableOpacity key={s} style={[styles.prioBtn, severity === s && { backgroundColor: s === 'critical' ? '#EF4444' : s === 'moderate' ? '#F59E0B' : '#10B981' }]} onPress={() => setSeverity(s)}>
                            <Text style={[styles.prioText, severity === s && { color: '#FFFFFF' }]}>{s.toUpperCase()}</Text>
                        </TouchableOpacity>
                    ))}
                </View>

                <Text style={styles.label}>Force Location / Sector</Text>
                <TextInput style={styles.input} value={location} onChangeText={setLocation} placeholder="e.g. Near North Gate" placeholderTextColor={theme.colors.textSecondary} />

                <Text style={styles.label}>Incident Narrative</Text>
                <TextInput style={[styles.input, styles.textArea]} value={description} onChangeText={setDescription} placeholder="Describe the crowd dynamics..." multiline placeholderTextColor={theme.colors.textSecondary} />
            </DashboardSection>

            <View style={{ padding: 20 }}>
                <TouchableOpacity style={[styles.submitBtn, isReporting && { opacity: 0.6 }]} onPress={() => handleSubmit(false)}>
                    {isReporting ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="send" size={20} color="#FFFFFF" /><Text style={styles.submitBtnText}>TRANSMIT REPORT</Text></>}
                </TouchableOpacity>
                <TouchableOpacity style={[styles.emergencyBtn, isReporting && { opacity: 0.6 }]} onPress={() => handleSubmit(true)}>
                    <Ionicons name="warning" size={20} color="#FFFFFF" />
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
  chipTextActive: { color: '#FFFFFF' },
  label: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary, marginBottom: 12, textTransform: 'uppercase' },
  prioRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  prioBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  prioText: { fontSize: 10, fontWeight: '800', color: theme.colors.textSecondary },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 16, fontSize: 15, color: theme.colors.text },
  textArea: { height: 100, textAlignVertical: 'top' },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#111827', padding: 18, borderRadius: 16, marginBottom: 12 },
  emergencyBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.error, padding: 18, borderRadius: 16 },
  submitBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});

export default ReportIncidentScreen;
