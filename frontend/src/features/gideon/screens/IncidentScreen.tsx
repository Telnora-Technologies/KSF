import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import {
    useGetBroadcastsQuery,
    useGetIncidentsQuery,
    useUpdateIncidentStatusMutation,
} from '../../../state/features/apiSlice';


// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const GideonIncidentScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const [activePriority, setActivePriority] = useState<'Critical' | 'Medium' | 'Low' | 'All'>('All');

    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: incidentsData, isLoading, refetch } = useGetIncidentsQuery();
    const [updateIncidentStatus] = useUpdateIncidentStatusMutation();

    const filteredIncidents = useMemo(() => {
        if (!incidentsData) return [];
        return incidentsData.filter(i => activePriority === 'All' || i.severity.toLowerCase() === activePriority.toLowerCase());
    }, [incidentsData, activePriority]);

    const activeCount = filteredIncidents.filter(i => i.status === 'Open').length;
    const resolvedCount = filteredIncidents.filter(i => i.status === 'Closed').length;

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Incident Oversight" subtitle="Force Crisis Review" icon="warning" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

            <View style={styles.filterBar}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
                    {['All', 'Critical', 'Medium', 'Low'].map(p => (
                        <TouchableOpacity
                            key={p}
                            onPress={() => setActivePriority(p as any)}
                            style={[styles.chip, activePriority === p && styles.chipActive]}
                            accessibilityLabel={`Filter by ${p}`}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: activePriority === p }}
                        >
                            <Text style={[styles.chipText, activePriority === p && styles.chipTextActive]}>{p.toUpperCase()}</Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>
            </View>

            <View style={styles.statsContainer}>
                <StatCard count={activeCount} label="Active" color={theme.colors.error} />
                <StatCard count={resolvedCount} label="Resolved" color={theme.colors.success} />
                <StatCard count={filteredIncidents.length} label="Total" color={theme.colors.info} />
            </View>

            <DashboardSection title="Real-time Feed">
                {isLoading ? <ActivityIndicator color={theme.colors.primary} /> :
                 filteredIncidents.filter(i => i.status === 'Open').map(inc => (
                    <View key={inc.id} style={styles.incidentCard}>
                        <View style={styles.cardTop}>
                            <View style={styles.cardMain}>
                                <Text style={styles.cardTitle}>{inc.type}</Text>
                                <Text style={styles.cardLocation}>{inc.incident_location?.address || 'Unknown location'}</Text>
                            </View>
                            <StatusBadge label={inc.severity} type={inc.severity === 'critical' ? 'error' : 'warning'} />
                        </View>
                        <Text style={styles.cardDesc} numberOfLines={2}>{inc.description}</Text>
                        <View style={styles.cardFooter}>
                            <Text style={styles.cardMeta}>By {inc.creator?.firstname || 'System'} • {new Date(inc.created_at).toLocaleTimeString()}</Text>
                            <TouchableOpacity
                                style={styles.resolveBtn}
                                onPress={() => updateIncidentStatus({ id: inc.id, payload: { status: 'Closed' } }).unwrap().then(() => refetch()).catch(() => Alert.alert('Error', 'Failed to resolve incident. Please try again.'))}
                                accessibilityLabel={`Resolve incident: ${inc.type}`}
                                accessibilityRole="button"
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                                <Text style={styles.resolveBtnText}>RESOLVE</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                 ))
                }
                {filteredIncidents.filter(i => i.status === 'Open').length === 0 && !isLoading && (
                    <Text style={styles.empty}>No active incidents matching filters</Text>
                )}
            </DashboardSection>

            <DashboardSection title="Recently Resolved">
                {filteredIncidents.filter(i => i.status === 'Closed').slice(0, 3).map(inc => (
                    <View key={inc.id} style={styles.resolvedRow}>
                        <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
                        <View style={{ flex: 1 }}>
                            <Text style={styles.resolvedTitle}>{inc.type}</Text>
                            <Text style={styles.resolvedMeta}>Resolved by {inc.name_of_responder || 'Field Unit'}</Text>
                        </View>
                        <StatusBadge label="CLOSED" />
                    </View>
                ))}
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  filterBar: { paddingHorizontal: 20, marginTop: -30, marginBottom: 12 },
  filterScroll: { gap: 10 },
  chip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary },
  chipTextActive: { color: theme.colors.white },
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginBottom: 20 },
  incidentCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  cardMain: { flex: 1, marginRight: 12 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  cardLocation: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  cardDesc: { fontSize: 14, color: theme.colors.textSecondary, lineHeight: 20 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.colors.border },
  cardMeta: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600' },
  // Success-tinted pill: no exact "success tint" token exists, so it's derived
  // from theme.colors.success itself (same technique used for primary tints
  // elsewhere in this app) rather than a hardcoded hex, so it still tracks the
  // token if success is ever restyled.
  resolveBtn: { backgroundColor: theme.isDark ? theme.colors.success + '1A' : theme.colors.success + '15', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  resolveBtnText: { color: theme.colors.success, fontSize: 11, fontWeight: '800' },
  resolvedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.colors.card, padding: 12, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  resolvedTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  resolvedMeta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
});

export default GideonIncidentScreen;
