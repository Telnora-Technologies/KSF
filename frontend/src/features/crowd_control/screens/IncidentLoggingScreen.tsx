import React, { useState , useMemo} from 'react';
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
import { User, Incident, CreateIncidentPayload } from '../../../types';
import { router } from 'expo-router';
import {
    useGetIncidentsQuery,
    useReportIncidentMutation,
    useUpdateIncidentStatusMutation,
    useGetZonesQuery
} from '../../../state/features/apiSlice';
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Reusable Components for this Screen ---

const Header = ({ user }: { user: User | null }) => (
    <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Incident Logging</Text>
        <View style={styles.headerRight}>
            <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
        </View>
    </View>
);

const StatCard = ({ count, label, isLoading }: { count: number, label: string, isLoading?: boolean }) => (
    <View style={styles.statCard}>
        {isLoading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
            <Text style={styles.statCount}>{count}</Text>
        )}
        <Text style={styles.statLabel}>{label}</Text>
    </View>
);

const PriorityButton = ({ title, color, isActive, onPress }: { title: string, color: string, isActive: boolean, onPress: () => void }) => (
    <TouchableOpacity 
        style={[styles.priorityButton, isActive && { backgroundColor: color, borderColor: color }]}
        onPress={onPress}
    >
        <Text style={[styles.priorityButtonText, isActive && styles.priorityButtonTextActive]}>{title}</Text>
    </TouchableOpacity>
);

interface ActiveIncidentCardProps {
    incident: Incident;
    onResolve: (id: number) => void;
    isResolving: boolean;
}

const ActiveIncidentCard = ({ incident, onResolve, isResolving }: ActiveIncidentCardProps) => {
    // Transform API data to match the UI structure
    const priority = incident.severity === 'critical' ? 'HIGH' : incident.severity === 'moderate' ? 'MEDIUM' : 'LOW';
    const status = incident.status || 'Open';
    const statusColor = status === 'Open' ? '#F59E0B' : status === 'Closed' ? '#10B981' : '#3B82F6';
    const color = priority === 'HIGH' ? '#EF4444' : priority === 'MEDIUM' ? '#F59E0B' : '#3B82F6';
    
    const actions = [
        { text: 'Call QRF', icon: 'call' as const, color: '#B91C1C', bgColor: '#FEE2E2', action: 'call' },
        { text: 'Resolve', icon: 'checkmark' as const, color: '#065F46', bgColor: '#D1FAE5', action: 'resolve' }
    ];

    const handleAction = (action: string) => {
        if (action === 'resolve') {
            onResolve(incident.id);
        } else if (action === 'call') {
            Alert.alert('Call QRF', 'Initiating call to Quick Response Force...');
        }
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
            <View style={styles.incidentActions}>
                {actions.map((action, index) => (
                    <TouchableOpacity 
                        key={index} 
                        style={[styles.actionButton, { backgroundColor: action.bgColor }]}
                        onPress={() => handleAction(action.action)}
                        disabled={action.action === 'resolve' && isResolving}
                    >
                        {action.action === 'resolve' && isResolving ? (
                            <ActivityIndicator size="small" color={action.color} />
                        ) : (
                            <>
                                <Ionicons name={action.icon} size={16} color={action.color} />
                                <Text style={[styles.actionButtonText, { color: action.color }]}>{action.text}</Text>
                            </>
                        )}
                    </TouchableOpacity>
                ))}
            </View>
        </View>
    );
};

interface RecentLog {
    title: string;
    time: string;
    color: string;
}

const RecentLogItem = ({ log }: { log: RecentLog }) => (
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
    'Security Breach',
    'Medical Emergency',
    'Fire Hazard',
    'Crowd Surge',
    'Suspicious Activity',
    'Equipment Failure',
    'Access Violation',
    'Other'
];

const IncidentLoggingScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
    const { user } = useSelector((state: RootState) => state.auth);
    const [priority, setPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
    const [selectedType, setSelectedType] = useState('');
    const [description, setDescription] = useState('');
    const [plateNumber, setPlateNumber] = useState('');
    const [selectedZone, setSelectedZone] = useState('');
    const [showTypeDropdown, setShowTypeDropdown] = useState(false);
    const [showZoneDropdown, setShowZoneDropdown] = useState(false);
    
    // API hooks
    const { data: incidentsData, isLoading, error, refetch } = useGetIncidentsQuery();
    const { data: zonesData } = useGetZonesQuery();
    const [reportIncident, { isLoading: isReporting }] = useReportIncidentMutation();
    const [updateIncidentStatus, { isLoading: isUpdating }] = useUpdateIncidentStatusMutation();

    // Calculate statistics from real data
    const activeIncidents = incidentsData?.filter(inc => inc.status !== 'Closed') || [];
    const pendingIncidents = incidentsData?.filter(inc => inc.status === 'Pending') || [];
    const resolvedToday = incidentsData?.filter(inc => {
        if (inc.status !== 'Closed') return false;
        const today = new Date().toDateString();
        const incidentDate = new Date(inc.updated_at || inc.created_at).toDateString();
        return today === incidentDate;
    }) || [];
    
    // Recent resolved incidents for logs
    const recentLogs: RecentLog[] = incidentsData
        ?.filter(inc => inc.status === 'Closed')
        ?.slice(0, 5)
        ?.map(inc => ({
            title: inc.description || inc.type || 'Incident',
            time: `Resolved • ${new Date(inc.updated_at || inc.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`,
            color: '#10B981'
        })) || [];

    // Handle incident submission
    const handleLogIncident = async () => {
        if (!selectedType) {
            Alert.alert('Error', 'Please select an incident type');
            return;
        }
        if (!description.trim()) {
            Alert.alert('Error', 'Please provide a description');
            return;
        }

        const severityMap: Record<string, 'minor' | 'moderate' | 'critical'> = {
            'Low': 'minor',
            'Medium': 'moderate',
            'High': 'critical'
        };

        const payload: CreateIncidentPayload = {
            type: selectedType,
            description: description.trim() + (plateNumber ? ` | Vehicle: ${plateNumber}` : ''),
            severity: severityMap[priority],
            incident_location: {
                address: selectedZone || 'Unknown location',
                region: selectedZone || 'Unknown'
            },
            media_urls: ''
        };

        try {
            await reportIncident({ payload }).unwrap();
            Alert.alert('Success', 'Incident logged successfully');
            // Reset form
            setSelectedType('');
            setDescription('');
            setPlateNumber('');
            setSelectedZone('');
            setPriority('Medium');
            refetch();
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to log incident');
        }
    };

    // Handle resolve incident
    const handleResolveIncident = async (incidentId: number) => {
        try {
            await updateIncidentStatus({ 
                id: incidentId, 
                payload: { 
                    status: 'Closed'
                } 
            }).unwrap();
            Alert.alert('Success', 'Incident resolved successfully');
            refetch();
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to resolve incident');
        }
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header user={user} />
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.statsContainer}>
                    <StatCard count={activeIncidents.length} label="Active Incidents" isLoading={isLoading} />
                    <StatCard count={pendingIncidents.length} label="Pending" isLoading={isLoading} />
                    <StatCard count={resolvedToday.length} label="Resolved Today" isLoading={isLoading} />
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Quick Incident Report</Text>
                    <View style={styles.card}>
                        <Text style={styles.label}>Incident Type</Text>
                        <TouchableOpacity 
                            style={styles.dropdown}
                            onPress={() => setShowTypeDropdown(!showTypeDropdown)}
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
                                    >
                                        <Text style={styles.dropdownItemText}>{type}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        )}
                        
                        <Text style={styles.label}>Vehicle Plate (if applicable)</Text>
                        <TextInput 
                            style={styles.input} 
                            placeholder="Enter plate number..." 
                            value={plateNumber}
                            onChangeText={setPlateNumber}
                        />
                        
                        <Text style={styles.label}>Location</Text>
                        <TouchableOpacity 
                            style={styles.dropdown}
                            onPress={() => setShowZoneDropdown(!showZoneDropdown)}
                        >
                            <Text style={selectedZone ? styles.dropdownTextSelected : styles.dropdownTextPlaceholder}>
                                {selectedZone || 'Select location...'}
                            </Text>
                            <Ionicons name="chevron-down" size={20} />
                        </TouchableOpacity>
                        {showZoneDropdown && (
                            <View style={styles.dropdownList}>
                                {zonesData && zonesData.length > 0 ? (
                                    zonesData.map((zone) => (
                                        <TouchableOpacity 
                                            key={zone.id}
                                            style={styles.dropdownItem}
                                            onPress={() => {
                                                setSelectedZone(zone.name);
                                                setShowZoneDropdown(false);
                                            }}
                                        >
                                            <Text style={styles.dropdownItemText}>{zone.name}</Text>
                                        </TouchableOpacity>
                                    ))
                                ) : (
                                    <Text style={styles.dropdownItemText}>No zones available</Text>
                                )}
                            </View>
                        )}
                        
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
                            <TouchableOpacity style={styles.evidenceButton}>
                                <Ionicons name="camera-outline" size={24}/>
                                <Text>Photo</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.evidenceButton}>
                                <Ionicons name="videocam-outline" size={24}/>
                                <Text>Video</Text>
                            </TouchableOpacity>
                        </View>
                        
                        <Text style={styles.label}>Priority Level</Text>
                        <View style={styles.priorityContainer}>
                            <PriorityButton title="Low" color="#10B981" isActive={priority === 'Low'} onPress={() => setPriority('Low')} />
                            <PriorityButton title="Medium" color="#F59E0B" isActive={priority === 'Medium'} onPress={() => setPriority('Medium')} />
                            <PriorityButton title="High" color="#EF4444" isActive={priority === 'High'} onPress={() => setPriority('High')} />
                        </View>
                        
                        <TouchableOpacity 
                            style={[styles.logButton, isReporting && styles.logButtonDisabled]}
                            onPress={handleLogIncident}
                            disabled={isReporting}
                        >
                            {isReporting ? (
                                <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                                <>
                                    <Ionicons name="add" size={20} color="#FFFFFF" />
                                    <Text style={styles.logButtonText}>Log Incident</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>

                <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>Active Incidents</Text>
                        <TouchableOpacity style={styles.refreshButton} onPress={() => refetch()}>
                            <Ionicons name="refresh" size={20} color="#3B82F6" />
                        </TouchableOpacity>
                    </View>
                    {isLoading ? (
                        <View style={styles.card}>
                            <ActivityIndicator size="large" color="#3B82F6" style={{ padding: 20 }} />
                            <Text style={{ textAlign: 'center', color: theme.colors.textSecondary, marginTop: 10 }}>Loading incidents...</Text>
                        </View>
                    ) : error ? (
                        <View style={styles.card}>
                            <Text style={{ textAlign: 'center', color: '#EF4444', padding: 20 }}>Failed to load incidents</Text>
                            <TouchableOpacity onPress={() => refetch()}>
                                <Text style={{ textAlign: 'center', color: '#3B82F6' }}>Tap to retry</Text>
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
                                isResolving={isUpdating}
                            />
                        ))
                    )}
                </View>

                <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>Recent Incident Logs</Text>
                        <TouchableOpacity onPress={() => router.push('/(app)/incidentHistory')}>
                            <Text style={styles.viewAllText}>View All</Text>
                        </TouchableOpacity>
                    </View>
                    <View style={styles.card}>
                        {recentLogs.length > 0 ? (
                            recentLogs.map((log, i) => <RecentLogItem key={i} log={log} />)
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
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#FFFFFF', marginLeft: 12, flex: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  statsContainer: { flexDirection: 'row', gap: 12, padding: 16, backgroundColor: theme.colors.background },
  statCard: { flex: 1, backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, alignItems: 'center' },
  statCount: { fontSize: 28, fontWeight: 'bold', color: '#FFFFFF' },
  statLabel: { color: theme.colors.textSecondary, marginTop: 4, fontSize: 13 },
  section: { marginTop: 16, paddingHorizontal: 16 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text },
  card: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16 },
  label: { fontSize: 14, fontWeight: '600', color: theme.colors.text, marginBottom: 8, marginTop: 12 },
  input: { backgroundColor: '#F9FAFB', borderRadius: 8, padding: 12, borderWidth: 1, borderColor: theme.colors.border },
  dropdown: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#F9FAFB', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border },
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
  priorityButtonTextActive: { color: '#FFFFFF' },
  logButton: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', backgroundColor: '#3B82F6', paddingVertical: 14, borderRadius: 8, marginTop: 16, gap: 8 },
  logButtonDisabled: { backgroundColor: '#93C5FD' },
  logButtonText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 16 },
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
  actionButtonText: { fontWeight: '600' },
  viewAllText: { color: '#3B82F6', fontWeight: '600' },
  logItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  logIndicator: { width: 4, height: 24, borderRadius: 2, marginRight: 12 },
  logInfo: { flex: 1 },
  logTitle: { fontWeight: '600', color: theme.colors.text },
  logTime: { color: theme.colors.textSecondary, fontSize: 12 },
  resolvedBadge: { backgroundColor: '#D1FAE5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  resolvedText: { color: '#065F46', fontSize: 12, fontWeight: 'bold' },
});

export default IncidentLoggingScreen;
