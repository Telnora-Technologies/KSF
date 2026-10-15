import React, { useState , useMemo, useRef } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  SafeAreaView, 
  TouchableOpacity, 
  ScrollView,
  TextInput,
  Image,
  ActivityIndicator,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { getReportPosition } from '../../../utils/reportPosition';
import { User, Incident, CreateIncidentPayload } from '../../../types';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import {
    useGetIncidentsQuery,
    useReportIncidentMutation,
    useUpdateIncidentStatusMutation,
    useEscalateIncidentToQRFMutation,
    useEscalateCrowdControlSeverityMutation,
    useAddCrowdControlNoteMutation,
    useUploadCrowdControlMediaMutation,
} from '../../../state/features/apiSlice';
import { reportAlreadyExplained } from '../../../utils/operationChoice';
import { saveFailureText } from '../../../utils/reportFlow';
import { useAppTheme, AppTheme } from '../../../theme/useAppTheme';
import { TourTarget } from '../../tutor/TourTarget';


// --- Reusable Components for this Screen ---

type Styles = ReturnType<typeof createStyles>;

const Header = ({ user, styles, theme }: { user: User | null; styles: Styles; theme: AppTheme }) => (
    <View style={styles.header}>
        <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
            <Ionicons name="arrow-back" size={24} color={theme.colors.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Incident Logging</Text>
        <View style={styles.headerRight}>
            <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
        </View>
    </View>
);

const StatCard = ({ count, label, isLoading, styles, theme }: { count: number, label: string, isLoading?: boolean; styles: Styles; theme: AppTheme }) => (
    <View style={styles.statCard}>
        {isLoading ? (
            <ActivityIndicator size="small" color={theme.colors.white} />
        ) : (
            <Text style={styles.statCount}>{count}</Text>
        )}
        <Text style={styles.statLabel}>{label}</Text>
    </View>
);

const PriorityButton = ({ title, color, isActive, onPress, styles }: { title: string, color: string, isActive: boolean, onPress: () => void; styles: Styles }) => (
    <TouchableOpacity
        style={[styles.priorityButton, isActive && { backgroundColor: color, borderColor: color }]}
        onPress={onPress}
        accessibilityLabel={`${title} priority`}
        accessibilityRole="button"
    >
        <Text style={[styles.priorityButtonText, isActive && styles.priorityButtonTextActive]}>{title}</Text>
    </TouchableOpacity>
);

interface ActiveIncidentCardProps {
    incident: Incident;
    onResolve: (id: number, note: string) => void;
    onAddNote: (id: number, note: string) => void;
    onEscalate: (id: number) => void;
    onEscalateToQRF: (id: number) => void;
    isResolving: boolean;
    isAddingNote: boolean;
    isEscalating: boolean;
    isEscalatingToQRF: boolean;
    styles: Styles;
    theme: AppTheme;
}

const ActiveIncidentCard = ({ incident, onResolve, onAddNote, onEscalate, onEscalateToQRF, isResolving, isAddingNote, isEscalating, isEscalatingToQRF, styles, theme }: ActiveIncidentCardProps) => {
    const [showNoteInput, setShowNoteInput] = useState(false);
    const [noteText, setNoteText] = useState('');
    const [showResolveInput, setShowResolveInput] = useState(false);
    const [resolveNote, setResolveNote] = useState('');

    // Transform API data to match the UI structure
    const priority = incident.severity === 'critical' ? 'HIGH' : incident.severity === 'moderate' ? 'MEDIUM' : 'LOW';
    const status = incident.status || 'Open';
    const statusColor = status === 'Open' ? theme.colors.warning : status === 'Closed' ? theme.colors.success : theme.colors.info;
    const color = priority === 'HIGH' ? theme.colors.error : priority === 'MEDIUM' ? theme.colors.warning : theme.colors.info;

    const handleAddNote = () => {
        if (!noteText.trim()) {
            Alert.alert('Error', 'Please enter a note');
            return;
        }
        onAddNote(incident.id, noteText.trim());
        setNoteText('');
        setShowNoteInput(false);
    };

    const handleResolve = () => {
        if (!resolveNote.trim()) {
            Alert.alert('Error', 'Resolution note is required');
            return;
        }
        onResolve(incident.id, resolveNote.trim());
        setResolveNote('');
        setShowResolveInput(false);
    };

    const handleEscalateToQRF = () => {
        Alert.alert(
            'Escalate to QRF',
            `Send "${incident.type}" to the Quick Response queue?`,
            [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Escalate', style: 'destructive', onPress: () => onEscalateToQRF(incident.id) }
            ]
        );
    };

    const handleEscalate = () => {
        Alert.alert(
            'Escalate Severity',
            `Escalate "${incident.type}" to higher severity?`,
            [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Escalate', style: 'destructive', onPress: () => onEscalate(incident.id) }
            ]
        );
    };

    return (
        <View style={[styles.activeIncidentCard, { borderLeftColor: color }]}>
            <View style={styles.activeIncidentHeader}>
                <Text style={[styles.priorityText, { color }]}>{priority}</Text>
                <Text style={styles.incidentId}>#{incident.incident_code || incident.id}</Text>
                <View style={[styles.statusBadge, { backgroundColor: statusColor + '20'}]}>
                    <Text style={[styles.statusBadgeText, { color: statusColor }]}>{status}</Text>
                </View>
            </View>
            <Text style={styles.incidentTitle}>{incident.type || 'Incident'}</Text>
            <Text style={styles.incidentDetails}>
                Reported: {new Date(incident.created_at).toLocaleTimeString()} • {incident.incident_location?.address || 'Unknown location'}
            </Text>
            
            {/* Note Input */}
            {showNoteInput && (
                <View style={styles.noteInputContainer}>
                    <TextInput
                        style={styles.noteInput}
                        placeholder="Enter follow-up note..."
                        value={noteText}
                        onChangeText={setNoteText}
                        multiline
                    />
                    <View style={styles.noteInputActions}>
                        <TouchableOpacity
                            style={styles.cancelNoteBtn}
                            onPress={() => setShowNoteInput(false)}
                            accessibilityLabel={`Cancel note for ${incident.type || 'incident'}`}
                            accessibilityRole="button"
                            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        >
                            <Text style={styles.cancelNoteText}>Cancel</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={styles.submitNoteBtn}
                            onPress={handleAddNote}
                            disabled={isAddingNote}
                            accessibilityLabel={`Submit note for ${incident.type || 'incident'}`}
                            accessibilityRole="button"
                            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        >
                            {isAddingNote ? <ActivityIndicator size="small" color={theme.colors.white} /> : <Text style={styles.submitNoteText}>Add Note</Text>}
                        </TouchableOpacity>
                    </View>
                </View>
            )}

            {/* Resolve Input */}
            {showResolveInput && (
                <View style={styles.noteInputContainer}>
                    <TextInput
                        style={styles.noteInput}
                        placeholder="Resolution note (required)..."
                        value={resolveNote}
                        onChangeText={setResolveNote}
                        multiline
                    />
                    <View style={styles.noteInputActions}>
                        <TouchableOpacity
                            style={styles.cancelNoteBtn}
                            onPress={() => setShowResolveInput(false)}
                            accessibilityLabel={`Cancel resolving ${incident.type || 'incident'}`}
                            accessibilityRole="button"
                            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        >
                            <Text style={styles.cancelNoteText}>Cancel</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.submitNoteBtn, { backgroundColor: theme.colors.success }]}
                            onPress={handleResolve}
                            disabled={isResolving}
                            accessibilityLabel={`Close ${incident.type || 'incident'}`}
                            accessibilityRole="button"
                            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        >
                            {isResolving ? <ActivityIndicator size="small" color={theme.colors.white} /> : <Text style={styles.submitNoteText}>Close Incident</Text>}
                        </TouchableOpacity>
                    </View>
                </View>
            )}
            
            {/* Actions */}
            {!showNoteInput && !showResolveInput && (
                <View style={styles.incidentActions}>
                    <TouchableOpacity
                        // Pastel tint background paired with dark text of the same semantic
                        // color; no dedicated "info tint" token exists yet, so the background
                        // stays literal while the icon/text below use theme.colors.info.
                        style={[styles.actionButton, { backgroundColor: '#DBEAFE' }]}
                        onPress={() => setShowNoteInput(true)}
                        accessibilityLabel={`Add note for ${incident.type || 'incident'}`}
                        accessibilityRole="button"
                    >
                        <Ionicons name="create" size={16} color={theme.colors.info} />
                        <Text style={[styles.actionButtonText, { color: theme.colors.info }]}>Add Note</Text>
                    </TouchableOpacity>
                    {incident.severity !== 'critical' && (
                        <TouchableOpacity
                            // Pastel amber tint background; no "warning tint" token exists,
                            // paired icon/text below use theme.colors.warning.
                            style={[styles.actionButton, { backgroundColor: '#FEF3C7' }]}
                            onPress={handleEscalate}
                            disabled={isEscalating}
                            accessibilityLabel={`Escalate ${incident.type || 'incident'}`}
                            accessibilityRole="button"
                        >
                            {isEscalating ? (
                                <ActivityIndicator size="small" color={theme.colors.warning} />
                            ) : (
                                <>
                                    <Ionicons name="arrow-up" size={16} color={theme.colors.warning} />
                                    <Text style={[styles.actionButtonText, { color: theme.colors.warning }]}>Escalate</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    )}
                    {!incident.escalated_to_qrf && (
                        <TouchableOpacity
                            // Pastel red tint background; no "error tint" token exists,
                            // paired icon/text below use theme.colors.error.
                            style={[styles.actionButton, { backgroundColor: '#FEE2E2' }]}
                            onPress={handleEscalateToQRF}
                            disabled={isEscalatingToQRF}
                            accessibilityLabel={`Escalate ${incident.type || 'incident'} to QRF`}
                            accessibilityRole="button"
                        >
                            {isEscalatingToQRF ? (
                                <ActivityIndicator size="small" color={theme.colors.error} />
                            ) : (
                                <>
                                    <Ionicons name="shield" size={16} color={theme.colors.error} />
                                    <Text style={[styles.actionButtonText, { color: theme.colors.error }]}>To QRF</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    )}
                    <TouchableOpacity
                        // Pastel green tint background; no "success tint" token exists,
                        // paired icon/text below use theme.colors.success.
                        style={[styles.actionButton, { backgroundColor: '#D1FAE5' }]}
                        onPress={() => setShowResolveInput(true)}
                        accessibilityLabel={`Resolve ${incident.type || 'incident'}`}
                        accessibilityRole="button"
                    >
                        <Ionicons name="checkmark" size={16} color={theme.colors.success} />
                        <Text style={[styles.actionButtonText, { color: theme.colors.success }]}>Resolve</Text>
                    </TouchableOpacity>
                </View>
            )}
        </View>
    );
};

interface RecentLog {
    title: string;
    time: string;
    color: string;
}

const RecentLogItem = ({ log, styles }: { log: RecentLog; styles: Styles }) => (
    <View style={styles.logItem}>
        <View style={[styles.logIndicator, { backgroundColor: log.color }]} />
        <View style={styles.logInfo}>
            <Text style={styles.logTitle}>{log.title}</Text>
            <Text style={styles.logTime}>{log.time}</Text>
        </View>
        <View style={styles.resolvedBadge}>
            <Text style={styles.resolvedText}>Resolved</Text>
        </View>
    </View>
);

const INCIDENT_TYPES = [
    'Stampede Risk',
    'Aggression',
    'Blocking Access',
    'Congestion',
    'Medical Emergency',
    'Suspicious Activity',
    'Other'
];

const IncidentLoggingScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
    const { user } = useSelector((state: RootState) => state.auth);
    const [priority, setPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
    const [selectedType, setSelectedType] = useState('');
    const [description, setDescription] = useState('');
    // Zones are not part of APK 1's UI — the officer now types the location
    // directly. It's still written into the exact same backend fields
    // (incident_location.address / .region) a zone selection used to fill.
    const [incidentLocation, setIncidentLocation] = useState('');
    const [showTypeDropdown, setShowTypeDropdown] = useState(false);
    const [mediaFiles, setMediaFiles] = useState<string[]>([]);

    const capturePhoto = async () => {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
            Alert.alert('Permission Required', 'Camera access is needed to take photos.');
            return;
        }
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
        if (!result.canceled && result.assets[0]) {
            setMediaFiles(prev => [...prev, result.assets[0].uri]);
        }
    };

    const captureVideo = async () => {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
            Alert.alert('Permission Required', 'Camera access is needed to record video.');
            return;
        }
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['videos'], quality: 0.8 });
        if (!result.canceled && result.assets[0]) {
            setMediaFiles(prev => [...prev, result.assets[0].uri]);
        }
    };
    
    // API hooks
    const { data: incidentsData, isLoading, error, refetch } = useGetIncidentsQuery();
    const [reportIncident, { isLoading: isReporting }] = useReportIncidentMutation();
    const [updateIncidentStatus, { isLoading: isUpdating }] = useUpdateIncidentStatusMutation();
    const [addCrowdControlNote, { isLoading: isAddingNote }] = useAddCrowdControlNoteMutation();
    const [escalateCrowdControlSeverity, { isLoading: isEscalating }] = useEscalateCrowdControlSeverityMutation();
    const [escalateIncidentToQRF, { isLoading: isEscalatingToQRF }] = useEscalateIncidentToQRFMutation();
    const [uploadCrowdControlMedia] = useUploadCrowdControlMediaMutation();

    // Uploads each locally-captured photo/video to S3 and returns the
    // resulting public URLs — replaces sending raw, unreachable device URIs
    // in media_urls (which were never uploaded anywhere).
    const uploadMediaFiles = async (uris: string[]): Promise<string[]> => {
        const urls: string[] = [];
        for (const uri of uris) {
            const isVideo = /\.(mp4|mov|m4v)$/i.test(uri);
            const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
            const mediaDataUri = isVideo ? `data:video/mp4;base64,${base64}` : `data:image/jpeg;base64,${base64}`;
            const result = await uploadCrowdControlMedia({ media: mediaDataUri }).unwrap();
            urls.push(result.url);
        }
        return urls;
    };

    // Crowd Control's own incidents only, not every unit's
    const crowdControlIncidents = incidentsData?.filter(inc => inc.report_type === 'crowd_control') || [];

    // Calculate statistics from real data
    const activeIncidents = crowdControlIncidents.filter(inc => inc.status !== 'Closed');
    const pendingIncidents = crowdControlIncidents.filter(inc => inc.status === 'Open');
    const resolvedToday = crowdControlIncidents.filter(inc => {
        if (inc.status !== 'Closed') return false;
        const today = new Date().toDateString();
        const incidentDate = new Date(inc.updated_at || inc.created_at).toDateString();
        return today === incidentDate;
    });

    // Recent resolved incidents for logs
    const recentLogs: RecentLog[] = crowdControlIncidents
        .filter(inc => inc.status === 'Closed')
        .slice(0, 5)
        ?.map(inc => ({
            title: inc.description || inc.type || 'Incident',
            time: `Resolved • ${new Date(inc.updated_at || inc.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`,
            color: theme.colors.success
        })) || [];

    // Handle incident submission
        // A second tap while the photos/videos are still uploading used to file the report twice.
    const submitGuard = useRef(false);
    const handleLogIncident = async () => {
      if (submitGuard.current) return;
      submitGuard.current = true;
      try {
        await handleLogIncidentInner();
      } finally {
        submitGuard.current = false;
      }
    };
    const handleLogIncidentInner = async () => {
        if (!selectedType) {
            Alert.alert('Error', 'Please select an incident type');
            return;
        }
        if (!description.trim()) {
            Alert.alert('Error', 'Please provide a description');
            return;
        }
        if (!incidentLocation.trim()) {
            Alert.alert('Error', 'Please enter where the incident occurred');
            return;
        }

        const severityMap: Record<string, 'minor' | 'moderate' | 'critical'> = {
            'Low': 'minor',
            'Medium': 'moderate',
            'High': 'critical'
        };

        try {
            const uploadedMediaUrls = mediaFiles.length > 0 ? await uploadMediaFiles(mediaFiles) : [];

            const payload: CreateIncidentPayload = {
                type: selectedType,
                report_type: 'crowd_control',
                description: description.trim(),
                severity: severityMap[priority],
                incident_location: {
                    address: incidentLocation.trim(),
                    region: incidentLocation.trim(),
                    ...(await getReportPosition() ?? {}),
                },
                media_urls: uploadedMediaUrls.join(',')
            };

            await reportIncident({ payload }).unwrap();
            Alert.alert('Success', 'Incident logged successfully');
            // Reset form
            setSelectedType('');
            setDescription('');
            setIncidentLocation('');
            setMediaFiles([]);
            setPriority('Medium');
            refetch();
        } catch (err: any) {
            if (reportAlreadyExplained(err)) return;
            // A definite server refusal (err?.data?.message) means it was
            // never logged - safe to say so. A response that never arrived
            // (saveFailureText's ambiguous case) may have saved anyway -
            // never call that one a flat "failed", or a resubmit risks a
            // duplicate.
            const { title, message } = saveFailureText(err);
            Alert.alert(title, err?.data?.message || message);
        }
    };

    // Handle resolve incident with mandatory resolution note
    const handleResolveIncident = async (incidentId: number, resolutionNote: string) => {
        try {
            await updateIncidentStatus({ 
                id: incidentId, 
                payload: { 
                    status: 'Closed'
                } 
            }).unwrap();
            // Also add the resolution note
            if (resolutionNote) {
                await addCrowdControlNote({ incidentId, note: `[RESOLUTION] ${resolutionNote}` }).unwrap();
            }
            Alert.alert('Success', 'Incident closed with resolution note');
            refetch();
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to resolve incident');
        }
    };

    // Handle add follow-up note
    const handleAddNote = async (incidentId: number, note: string) => {
        try {
            await addCrowdControlNote({ incidentId, note }).unwrap();
            Alert.alert('Success', 'Follow-up note added');
            refetch();
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to add note');
        }
    };

    // Handle escalate severity
    const handleEscalate = async (incidentId: number) => {
        const incident = activeIncidents.find(i => i.id === incidentId);
        if (!incident) return;
        if (incident.severity === 'critical') {
            Alert.alert('Already Critical', 'This incident is already at the highest severity.');
            return;
        }

        const newSeverity = incident.severity === 'minor' ? 'moderate' : 'critical';
        try {
            await escalateCrowdControlSeverity({ incidentId, severity: newSeverity }).unwrap();
            Alert.alert('Success', `Incident escalated to ${newSeverity} severity`);
            refetch();
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to escalate incident');
        }
    };

    // Handle escalate to the shared QRF queue
    const handleEscalateToQRF = async (incidentId: number) => {
        try {
            await escalateIncidentToQRF(incidentId).unwrap();
            Alert.alert('Success', 'Incident sent to the QRF queue');
            refetch();
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to escalate to QRF');
        }
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header user={user} styles={styles} theme={theme} />
            <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
                <View style={styles.statsContainer}>
                    <StatCard count={activeIncidents.length} label="Active Incidents" isLoading={isLoading} styles={styles} theme={theme} />
                    <StatCard count={pendingIncidents.length} label="Pending" isLoading={isLoading} styles={styles} theme={theme} />
                    <StatCard count={resolvedToday.length} label="Resolved Today" isLoading={isLoading} styles={styles} theme={theme} />
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Quick Incident Report</Text>
                    <TourTarget id="cc.quick_report">
                    <View style={styles.card}>
                        <Text style={styles.label}>Incident Type</Text>
                        <TouchableOpacity
                            style={styles.dropdown}
                            onPress={() => setShowTypeDropdown(!showTypeDropdown)}
                            accessibilityLabel={selectedType ? `Incident type, ${selectedType}` : 'Select incident type'}
                            accessibilityRole="button"
                        >
                            <Text style={selectedType ? styles.dropdownTextSelected : styles.dropdownTextPlaceholder}>
                                {selectedType || 'Select incident type...'}
                            </Text>
                            <Ionicons name="chevron-down" size={20} />
                        </TouchableOpacity>
                        {showTypeDropdown && (
                            <View style={styles.dropdownList}>
                                {INCIDENT_TYPES.map((type) => (
                                    <TouchableOpacity
                                        key={type}
                                        style={styles.dropdownItem}
                                        onPress={() => {
                                            setSelectedType(type);
                                            setShowTypeDropdown(false);
                                        }}
                                        accessibilityLabel={type}
                                        accessibilityRole="button"
                                    >
                                        <Text style={styles.dropdownItemText}>{type}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        )}
                        
                        <Text style={styles.label}>Incident Location</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="e.g. Main Gate, Wuse Market, Stadium Road"
                            placeholderTextColor={theme.colors.textSecondary}
                            value={incidentLocation}
                            onChangeText={setIncidentLocation}
                        />
                        
                        <Text style={styles.label}>Description</Text>
                        <TextInput 
                            style={[styles.input, {height: 80, textAlignVertical: 'top'}]} 
                            placeholder="Describe the incident..." 
                            multiline 
                            value={description}
                            onChangeText={setDescription}
                        />
                        
                        <Text style={styles.label}>Attach Evidence</Text>
                        <View style={styles.evidenceButtons}>
                            <TouchableOpacity
                                style={styles.evidenceButton}
                                onPress={capturePhoto}
                                accessibilityLabel="Attach photo"
                                accessibilityRole="button"
                            >
                                <Ionicons name="camera-outline" size={24}/>
                                <Text>Photo</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={styles.evidenceButton}
                                onPress={captureVideo}
                                accessibilityLabel="Attach video"
                                accessibilityRole="button"
                            >
                                <Ionicons name="videocam-outline" size={24}/>
                                <Text>Video</Text>
                            </TouchableOpacity>
                        </View>
                        {mediaFiles.length > 0 && (
                            <Text style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: -8, marginBottom: 12 }}>
                                {mediaFiles.length} file{mediaFiles.length > 1 ? 's' : ''} attached
                            </Text>
                        )}
                        
                        <Text style={styles.label}>Priority Level</Text>
                        <View style={styles.priorityContainer}>
                            <PriorityButton title="Low" color={theme.colors.success} isActive={priority === 'Low'} onPress={() => setPriority('Low')} styles={styles} />
                            <PriorityButton title="Medium" color={theme.colors.warning} isActive={priority === 'Medium'} onPress={() => setPriority('Medium')} styles={styles} />
                            <PriorityButton title="High" color={theme.colors.error} isActive={priority === 'High'} onPress={() => setPriority('High')} styles={styles} />
                        </View>

                        <TouchableOpacity
                            style={[styles.logButton, isReporting && styles.logButtonDisabled]}
                            onPress={handleLogIncident}
                            disabled={isReporting}
                            accessibilityLabel="Log incident"
                            accessibilityRole="button"
                        >
                            {isReporting ? (
                                <ActivityIndicator size="small" color={theme.colors.white} />
                            ) : (
                                <>
                                    <Ionicons name="add" size={20} color={theme.colors.white} />
                                    <Text style={styles.logButtonText}>Log Incident</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>
                    </TourTarget>
                </View>

                <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>Active Incidents</Text>
                        <TouchableOpacity
                            style={styles.refreshButton}
                            onPress={() => refetch()}
                            accessibilityLabel="Refresh incidents"
                            accessibilityRole="button"
                            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        >
                            <Ionicons name="refresh" size={20} color={theme.colors.info} />
                        </TouchableOpacity>
                    </View>
                    {isLoading ? (
                        <View style={styles.card}>
                            <ActivityIndicator size="large" color={theme.colors.info} style={{ padding: 20 }} />
                            <Text style={{ textAlign: 'center', color: theme.colors.textSecondary, marginTop: 10 }}>Loading incidents...</Text>
                        </View>
                    ) : error ? (
                        <View style={styles.card}>
                            <Text style={{ textAlign: 'center', color: theme.colors.error, padding: 20 }}>Failed to load incidents</Text>
                            <TouchableOpacity
                                onPress={() => refetch()}
                                accessibilityLabel="Tap to retry"
                                accessibilityRole="button"
                                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                            >
                                <Text style={{ textAlign: 'center', color: theme.colors.info }}>Tap to retry</Text>
                            </TouchableOpacity>
                        </View>
                    ) : activeIncidents.length === 0 ? (
                        <View style={styles.card}>
                            <Text style={{ textAlign: 'center', color: theme.colors.textSecondary, padding: 20 }}>No active incidents</Text>
                        </View>
                    ) : (
                        activeIncidents.map((inc) => (
                            <ActiveIncidentCard
                                key={inc.id}
                                incident={inc}
                                onResolve={handleResolveIncident}
                                onAddNote={handleAddNote}
                                onEscalate={handleEscalate}
                                onEscalateToQRF={handleEscalateToQRF}
                                isResolving={isUpdating}
                                isAddingNote={isAddingNote}
                                isEscalating={isEscalating}
                                isEscalatingToQRF={isEscalatingToQRF}
                                styles={styles}
                                theme={theme}
                            />
                        ))
                    )}
                </View>

                <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>Recent Incident Logs</Text>
                        <TouchableOpacity
                            onPress={() => router.push('/(app)/incidentHistory')}
                            accessibilityLabel="View all incident logs"
                            accessibilityRole="button"
                            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        >
                            <Text style={styles.viewAllText}>View All</Text>
                        </TouchableOpacity>
                    </View>
                    <View style={styles.card}>
                        {recentLogs.length > 0 ? (
                            recentLogs.map((log, i) => <RecentLogItem key={i} log={log} styles={styles} />)
                        ) : (
                            <Text style={{ textAlign: 'center', color: theme.colors.textSecondary, padding: 16 }}>No resolved incidents today</Text>
                        )}
                    </View>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  container: { backgroundColor: theme.colors.background, paddingBottom: 30 },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: { padding: 8 },
  // Header background follows theme.colors.background (adaptive), so the
  // title must use an adaptive text token too - was fixed white, invisible
  // against the light-mode background.
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: theme.colors.text, marginLeft: 12, flex: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  statsContainer: { flexDirection: 'row', gap: 12, padding: 16, backgroundColor: theme.colors.background },
  statCard: { flex: 1, backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, alignItems: 'center' },
  // statCard uses theme.colors.card (adaptive), so this must be adaptive too -
  // was fixed white, invisible against the light-mode card.
  statCount: { fontSize: 28, fontWeight: 'bold', color: theme.colors.text },
  statLabel: { color: theme.colors.textSecondary, marginTop: 4, fontSize: 13 },
  section: { marginTop: 16, paddingHorizontal: 16 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text },
  card: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16 },
  label: { fontSize: 14, fontWeight: '600', color: theme.colors.text, marginBottom: 8, marginTop: 12 },
  // Already theme-adaptive via the isDark branch (subtle white overlay in dark
  // mode, a slightly-off-white field tint in light mode); '#F9FAFB' has no
  // dedicated token and is deliberately a hair darker than card/background so
  // inputs stand out from the surrounding card in light mode.
  input: { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB', borderRadius: 8, padding: 12, borderWidth: 1, borderColor: theme.colors.border },
  dropdown: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border },
  dropdownTextPlaceholder: { color: theme.colors.textSecondary },
  dropdownTextSelected: { color: theme.colors.text },
  dropdownList: { backgroundColor: theme.colors.card, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border, marginTop: 4, maxHeight: 200 },
  dropdownItem: { padding: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  dropdownItemText: { color: theme.colors.text },
  evidenceButtons: { flexDirection: 'row', gap: 12 },
  evidenceButton: { flex: 1, alignItems: 'center', backgroundColor: theme.colors.card, paddingVertical: 16, borderRadius: 8, gap: 4 },
  priorityContainer: { flexDirection: 'row', justifyContent: 'space-between' },
  priorityButton: { flex: 1, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', margin: 4 },
  priorityButtonText: { fontWeight: '600', color: theme.colors.textSecondary },
  priorityButtonTextActive: { color: theme.colors.white },
  logButton: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.info, paddingVertical: 14, borderRadius: 8, marginTop: 16, gap: 8 },
  // Lighter disabled-state tint, distinct from the low-alpha "+'NN'" overlay
  // convention used elsewhere in this file - no theme token for it, left literal.
  logButtonDisabled: { backgroundColor: '#93C5FD' },
  logButtonText: { color: theme.colors.white, fontWeight: 'bold', fontSize: 16 },
  refreshButton: { padding: 4 },
  activeIncidentCard: { backgroundColor: theme.colors.card, borderRadius: 8, padding: 12, marginBottom: 12, borderLeftWidth: 4 },
  activeIncidentHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  priorityText: { fontWeight: 'bold', textTransform: 'uppercase' },
  incidentId: { color: theme.colors.textSecondary, marginLeft: 8 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, marginLeft: 'auto' },
  statusBadgeText: { fontSize: 12, fontWeight: 'bold' },
  incidentTitle: { fontSize: 16, fontWeight: 'bold', color: theme.colors.text },
  incidentDetails: { color: theme.colors.textSecondary, fontSize: 13, marginTop: 2 },
  incidentActions: { flexDirection: 'row', gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderColor: theme.colors.border },
  actionButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 8, gap: 6 },
  actionButtonText: { fontWeight: '600', fontSize: 12 },
  noteInputContainer: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderColor: theme.colors.border },
  // Same isDark-branched field tint as the `input`/`dropdown` styles above.
  noteInput: { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB', borderRadius: 8, padding: 12, borderWidth: 1, borderColor: theme.colors.border, minHeight: 60, textAlignVertical: 'top', color: theme.colors.text },
  noteInputActions: { flexDirection: 'row', gap: 8, marginTop: 8, justifyContent: 'flex-end' },
  cancelNoteBtn: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 8, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  cancelNoteText: { color: theme.colors.textSecondary, fontWeight: '600' },
  submitNoteBtn: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 8, backgroundColor: theme.colors.info },
  submitNoteText: { color: theme.colors.white, fontWeight: '600' },
  viewAllText: { color: theme.colors.info, fontWeight: '600' },
  logItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  logIndicator: { width: 4, height: 24, borderRadius: 2, marginRight: 12 },
  logInfo: { flex: 1 },
  logTitle: { fontWeight: '600', color: theme.colors.text },
  logTime: { color: theme.colors.textSecondary, fontSize: 12 },
  // Pastel green tint background paired with dark green text (same tint
  // pattern used above); no "success tint" token exists so the background
  // stays literal, but the text maps cleanly to the success semantic color.
  resolvedBadge: { backgroundColor: '#D1FAE5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  resolvedText: { color: theme.colors.success, fontSize: 12, fontWeight: 'bold' },
});

export default IncidentLoggingScreen;
