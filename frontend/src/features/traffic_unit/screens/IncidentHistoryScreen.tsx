import React, { useState, useMemo } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  TextInput,
  ActivityIndicator,
  RefreshControl,
  ScrollView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { useGetIncidentsQuery } from '../../../state/features/apiSlice';
import { Incident } from '../../../types';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { TourTarget } from '../../tutor/TourTarget';

const IncidentHistoryCard = ({ incident, theme, styles }: { incident: Incident, theme: any, styles: any }) => {
    const isResolved = (incident.status || '').toLowerCase() === 'closed';
    const severityType = incident.severity === 'critical' ? 'error' : incident.severity === 'moderate' ? 'warning' : 'info';

    return (
        <View style={[styles.incidentCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.cardHeader}>
                <StatusBadge label={incident.severity} type={severityType as any} />
                <Text style={[styles.incidentId, { color: theme.colors.textSecondary }]} numberOfLines={1}>#{incident.incident_code}</Text>
                {isResolved && <StatusBadge label="RESOLVED" type="success" />}
            </View>
            
            <Text style={[styles.incidentTitle, { color: theme.colors.text }]} numberOfLines={2}>{incident.type}</Text>
            <Text style={[styles.incidentDescription, { color: theme.colors.textSecondary }]} numberOfLines={3}>{incident.description}</Text>
            
            <View style={[styles.cardFooter, { borderTopColor: theme.colors.border }]}>
                <View style={styles.footerItem}>
                    <Ionicons name="time-outline" size={14} color={theme.colors.textSecondary} />
                    <Text style={[styles.footerText, { color: theme.colors.textSecondary }]}>
                        {new Date(incident.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                </View>
                {(incident.creator?.firstname || incident.creator?.lastname) && (
                    <View style={styles.footerItem}>
                        <Ionicons name="create-outline" size={14} color={theme.colors.textSecondary} />
                        <Text style={[styles.footerText, { color: theme.colors.textSecondary }]}>
                            Reported by {[incident.creator?.firstname, incident.creator?.lastname].filter(Boolean).join(' ')}
                        </Text>
                    </View>
                )}
                {incident.name_of_responder && (
                    <View style={styles.footerItem}>
                        <Ionicons name="person-outline" size={14} color={theme.colors.textSecondary} />
                        <Text style={[styles.footerText, { color: theme.colors.textSecondary }]}>{incident.name_of_responder}</Text>
                    </View>
                )}
            </View>
        </View>
    );
};

const IncidentHistoryScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { data: incidentsData, isLoading, refetch } = useGetIncidentsQuery();
    const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);
    const isTrafficUnit = selectedRole === 'traffic_unit';
    const isSurveillance = selectedRole === 'surveillance';

    const [searchQuery, setSearchQuery] = useState('');
    const [filterSeverity, setFilterSeverity] = useState<string | null>(null);

    const filteredIncidents = useMemo(() => {
        if (!incidentsData) return [];
        const lowerSearch = searchQuery.toLowerCase();
        return incidentsData.filter(inc => {
            const unitMatch = (!isTrafficUnit || inc.report_type === 'traffic')
                && (!isSurveillance || inc.report_type === 'surveillance');
            const severityMatch = !filterSeverity || inc.severity === filterSeverity;
            const searchMatch = !lowerSearch ||
                (inc.incident_code || '').toLowerCase().includes(lowerSearch) ||
                (inc.type || '').toLowerCase().includes(lowerSearch) ||
                (inc.description || '').toLowerCase().includes(lowerSearch);
            return unitMatch && severityMatch && searchMatch;
        });
    }, [incidentsData, searchQuery, filterSeverity, isTrafficUnit, isSurveillance]);

    const subtitle = isTrafficUnit ? "Traffic Reports" : isSurveillance ? "Surveillance Reports" : "Full Force Audit";

    return (
        <ScreenContainer
            edges={['top']}
            scrollViewProps={{ refreshControl: <RefreshControl refreshing={isLoading} onRefresh={refetch} /> }}
        >
            <AppHeader title="Incident History" subtitle={subtitle} icon="warning" showBackButton />

            <TourTarget id="me.incident_search"><View style={styles.searchSection}>
                <View style={styles.searchBar}>
                    <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Search incident logs..."
                        placeholderTextColor={theme.colors.textSecondary}
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                    />
                </View>
            </View></TourTarget>

            <TourTarget id="me.incident_severity"><View style={styles.filterSection}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll} keyboardShouldPersistTaps="handled">
                    <TouchableOpacity
                        style={[styles.filterChip, !filterSeverity && styles.filterChipActive]}
                        onPress={() => setFilterSeverity(null)}
                        accessibilityLabel={`Filter: all severities${!filterSeverity ? ', selected' : ''}`}
                        accessibilityRole="button"
                    >
                        <Text style={[styles.filterChipText, !filterSeverity && styles.filterChipTextActive]}>ALL</Text>
                    </TouchableOpacity>
                    {['critical', 'moderate', 'minor'].map((sev) => (
                        <TouchableOpacity
                            key={sev}
                            style={[styles.filterChip, filterSeverity === sev && styles.filterChipActive]}
                            onPress={() => setFilterSeverity(sev)}
                            accessibilityLabel={`Filter: ${sev} severity${filterSeverity === sev ? ', selected' : ''}`}
                            accessibilityRole="button"
                        >
                            <Text style={[styles.filterChipText, filterSeverity === sev && styles.filterChipTextActive]}>
                                {sev.toUpperCase()}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>
            </View></TourTarget>

            <DashboardSection title={`Incidents (${filteredIncidents.length})`}>
                {isLoading ? (
                    <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 20 }} />
                ) : filteredIncidents.length > 0 ? (
                    filteredIncidents.map((inc) => (
                        <IncidentHistoryCard key={inc.id} incident={inc} theme={theme} styles={styles} />
                    ))
                ) : (
                    <View style={styles.emptyContainer}>
                        <Ionicons name="shield-checkmark" size={48} color={theme.colors.textSecondary} />
                        <Text style={styles.emptyText}>No logs matching search criteria</Text>
                    </View>
                )}
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  searchSection: { padding: 20, marginTop: -30 },
  searchBar: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    backgroundColor: theme.colors.card, 
    borderRadius: 12, 
    paddingHorizontal: 12, 
    height: 48,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchInput: { flex: 1, marginLeft: 10, fontSize: 15, color: theme.colors.text },
  filterSection: { marginBottom: 16 },
  filterScroll: { paddingHorizontal: 20, gap: 8 },
  filterChip: { 
    paddingHorizontal: 16, 
    paddingVertical: 8, 
    borderRadius: 20, 
    backgroundColor: theme.colors.card, 
    borderWidth: 1, 
    borderColor: theme.colors.border 
  },
  filterChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  filterChipText: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary },
  filterChipTextActive: { color: theme.colors.white },
  incidentCard: { borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, overflow: 'hidden' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 },
  incidentId: { fontSize: 11, fontWeight: '800', flexShrink: 1, maxWidth: '40%' },
  incidentTitle: { fontSize: 16, fontWeight: '800', marginBottom: 6, flexShrink: 1 },
  incidentDescription: { fontSize: 14, lineHeight: 20, flexShrink: 1 },
  cardFooter: { flexDirection: 'row', gap: 16, marginTop: 12, paddingTop: 12, borderTopWidth: 1, flexWrap: 'wrap' },
  footerItem: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  footerText: { fontSize: 11, fontWeight: '700', flexShrink: 1 },
  emptyContainer: { alignItems: 'center', padding: 40, gap: 12 },
  emptyText: { color: theme.colors.textSecondary, fontWeight: '700', textAlign: 'center' },
});

export default IncidentHistoryScreen;
