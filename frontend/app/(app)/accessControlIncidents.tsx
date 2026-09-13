import React, { useState, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useSelector } from 'react-redux'
import { RootState } from '../../src/state/store'
import { useGetIncidentsQuery, useGetIncidentsByUserQuery } from '../../src/state/features/apiSlice'
import { useAppTheme } from '../../src/theme/useAppTheme'
import type { AppTheme } from '../../src/theme/theme'

const IncidentHistoryScreen = () => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const { user } = useSelector((state: RootState) => state.auth)
  const currentUserId = user?.id ? Number(user.id) : undefined

  // "Mine" shows only reports this user personally submitted (creator_id-filtered
  // server-side); "All" shows everything assigned to the Access Control role,
  // which is what this screen showed before and can include teammates' reports.
  const [viewMode, setViewMode] = useState<'mine' | 'all'>('mine')

  const { data: myIncidents, isLoading: isLoadingMine, refetch: refetchMine } =
    useGetIncidentsByUserQuery(currentUserId as number, { skip: !currentUserId || viewMode !== 'mine' })
  const { data: allIncidents, isLoading: isLoadingAll, refetch: refetchAll } =
    useGetIncidentsQuery(undefined, { skip: viewMode !== 'all' })

  const incidentsData = viewMode === 'mine' ? myIncidents : allIncidents
  const isLoading = viewMode === 'mine' ? isLoadingMine : isLoadingAll
  const refetch = viewMode === 'mine' ? refetchMine : refetchAll

  const [searchQuery, setSearchQuery] = useState('')
  const [filterSeverity, setFilterSeverity] = useState<string | null>(null)

  const filteredIncidents = useMemo(() => {
    if (!incidentsData) return []
    const lowerSearch = searchQuery.toLowerCase()
    return incidentsData.filter((inc: any) => {
      const severityMatch = !filterSeverity || inc.severity === filterSeverity
      const searchMatch =
        !lowerSearch ||
        (inc.incident_code?.toLowerCase().includes(lowerSearch)) ||
        (inc.type?.toLowerCase().includes(lowerSearch)) ||
        (inc.description?.toLowerCase().includes(lowerSearch))
      return severityMatch && searchMatch
    })
  }, [incidentsData, searchQuery, filterSeverity])

  const severityColors: Record<string, string> = {
    critical: '#EF4444',
    moderate: '#F59E0B',
    minor: '#10B981',
  }

  const statusColors: Record<string, string> = {
    Open: '#3B82F6',
    'In Progress': '#F59E0B',
    Resolved: '#10B981',
    Closed: '#6B7280',
  }

  const StatusBadge = ({ label, color }: { label: string; color: string }) => (
    <View style={[styles.statusBadge, { backgroundColor: color + '20' }]}>
      <Text style={[styles.statusBadgeText, { color }]}>{label.toUpperCase()}</Text>
    </View>
  )

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Incident History</Text>
        <TouchableOpacity onPress={refetch}>
          <Ionicons name="refresh" size={24} color={theme.colors.text} />
        </TouchableOpacity>
      </View>

      <View style={styles.viewModeRow}>
        {(['mine', 'all'] as const).map((mode) => (
          <TouchableOpacity
            key={mode}
            style={[styles.viewModeChip, viewMode === mode && styles.viewModeChipSelected]}
            onPress={() => setViewMode(mode)}
          >
            <Text style={[styles.viewModeChipText, viewMode === mode && styles.viewModeChipTextSelected]}>
              {mode === 'mine' ? 'My Reports' : 'All (Access Control)'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search incidents..."
            placeholderTextColor={theme.colors.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.filterRow}>
        {(['all', 'critical', 'moderate', 'minor'] as const).map((severity) => {
          const selected = (severity === 'all' ? !filterSeverity : filterSeverity === severity)
          return (
            <TouchableOpacity
              key={severity}
              style={[styles.filterChip, selected && styles.filterChipSelected]}
              onPress={() => setFilterSeverity(severity === 'all' ? null : severity)}
            >
              <Text style={[styles.filterChipText, selected && styles.filterChipTextSelected]}>
                {severity === 'all' ? 'All' : severity}
              </Text>
            </TouchableOpacity>
          )
        })}
      </View>

      <Text style={styles.resultCount}>
        Showing {filteredIncidents.length} of {incidentsData?.length || 0}{' '}
        {viewMode === 'mine' ? 'of your incidents' : 'incidents'}
      </Text>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : filteredIncidents.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="document-text-outline" size={64} color={theme.colors.textSecondary} />
          <Text style={styles.emptyText}>No incidents found</Text>
          <Text style={styles.emptySubtext}>
            {searchQuery || filterSeverity ? 'Try adjusting your filters' : 'Create your first incident report'}
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.listContainer}
          refreshControl={<RefreshControl refreshing={isLoading} onRefresh={refetch} />}
        >
          {filteredIncidents.map((incident: any) => (
            <View key={incident.id} style={styles.incidentCard}>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderBadges}>
                  <StatusBadge
                    label={incident.severity || 'unknown'}
                    color={severityColors[incident.severity] || theme.colors.textSecondary}
                  />
                  <StatusBadge
                    label={incident.status || 'Open'}
                    color={statusColors[incident.status] || theme.colors.textSecondary}
                  />
                </View>
                <Text style={styles.incidentCode}>
                  #{incident.incident_code || incident.id?.slice(0, 8)}
                </Text>
              </View>

              <Text style={styles.incidentType}>
                {(incident.type || '').replace(/_/g, ' ').toUpperCase()}
              </Text>

              <Text style={styles.incidentDescription} numberOfLines={3}>
                {incident.description || 'No description'}
              </Text>

              {incident.incident_location?.address && (
                <View style={styles.locationRow}>
                  <Ionicons name="location" size={14} color={theme.colors.primary} />
                  <Text style={styles.locationText} numberOfLines={1}>
                    {incident.incident_location.address}
                  </Text>
                </View>
              )}

              {incident.creator && (
                <View style={styles.submitterRow}>
                  <Ionicons name="person-circle-outline" size={14} color={theme.colors.textSecondary} />
                  <Text style={styles.submitterText} numberOfLines={1}>
                    Reported by {incident.creator.firstname} {incident.creator.lastname}
                  </Text>
                </View>
              )}

              <View style={styles.cardFooter}>
                <View style={styles.footerItem}>
                  <Ionicons name="time-outline" size={14} color={theme.colors.textSecondary} />
                  <Text style={styles.footerText}>
                    {incident.created_at
                      ? new Date(incident.created_at).toLocaleString()
                      : 'Unknown time'}
                  </Text>
                </View>
                {incident.media_urls && (
                  <View style={styles.footerItem}>
                    <Ionicons name="image-outline" size={14} color={theme.colors.primary} />
                    <Text style={styles.footerText}>Has Media</Text>
                  </View>
                )}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    backButton: { marginRight: 12, padding: 4 },
    headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
    searchContainer: { padding: 16, paddingBottom: 8 },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    searchInput: {
      flex: 1,
      paddingVertical: 12,
      paddingHorizontal: 8,
      fontSize: 16,
      color: theme.colors.text,
    },
    viewModeRow: {
      flexDirection: 'row',
      paddingHorizontal: 16,
      paddingTop: 12,
      gap: 8,
    },
    viewModeChip: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 10,
      borderRadius: 10,
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    viewModeChipSelected: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    viewModeChipText: {
      color: theme.colors.textSecondary,
      fontWeight: '700',
      fontSize: 13,
    },
    viewModeChipTextSelected: {
      color: theme.colors.white,
    },
    filterRow: {
      flexDirection: 'row',
      paddingHorizontal: 16,
      gap: 8,
      marginBottom: 8,
    },
    filterChip: {
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 20,
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    filterChipSelected: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    filterChipText: {
      color: theme.colors.textSecondary,
      fontWeight: '600',
      fontSize: 13,
      textTransform: 'capitalize',
    },
    filterChipTextSelected: { color: theme.colors.white },
    resultCount: {
      paddingHorizontal: 16,
      paddingBottom: 8,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingBottom: 100,
    },
    emptyText: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text, marginTop: 16 },
    emptySubtext: { fontSize: 14, color: theme.colors.textSecondary, marginTop: 4 },
    listContainer: { padding: 16, paddingTop: 0, gap: 12 },
    incidentCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      padding: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    cardHeaderBadges: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    statusBadge: {
      paddingVertical: 4,
      paddingHorizontal: 10,
      borderRadius: 6,
    },
    statusBadgeText: { fontSize: 11, fontWeight: 'bold' },
    incidentCode: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      fontFamily: 'monospace',
    },
    incidentType: {
      fontSize: 16,
      fontWeight: 'bold',
      color: theme.colors.text,
      marginBottom: 6,
    },
    incidentDescription: {
      fontSize: 14,
      color: theme.colors.textSecondary,
      lineHeight: 20,
      marginBottom: 8,
    },
    locationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginBottom: 8,
    },
    locationText: {
      flex: 1,
      fontSize: 13,
      color: theme.colors.primary,
    },
    submitterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginBottom: 8,
    },
    submitterText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    cardFooter: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      paddingTop: 10,
      marginTop: 4,
    },
    footerItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    footerText: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
  })

export default IncidentHistoryScreen