import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Modal,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  useGetEscalationsQuery,
  useEscalateIncidentToAdminMutation,
  useReassignIncidentMutation
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

// Reassigning hands an incident to a function that should work it, not a
// permanent organizational Unit — the same 5 shared queues the rest of the
// app already supports (QRF's queue, plus the 4 field-response roles).
const REASSIGN_ROLES: { role: string; label: string }[] = [
  { role: 'qrf', label: 'Quick Response (QRF)' },
  { role: 'access_control', label: 'Access Control' },
  { role: 'surveillance', label: 'Surveillance' },
  { role: 'crowd_control', label: 'Crowd Control' },
  { role: 'traffic', label: 'Traffic Unit' },
];

type Styles = ReturnType<typeof createStyles>;

const StatCard = ({ count, label, styles }: { count: number; label: string; styles: Styles }) => (
  <View style={styles.statCard}>
    <Text style={styles.statCount}>{count}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
);

const FilterTab = ({ 
  title, 
  isActive, 
  onPress,
  styles
}: { 
  title: string; 
  isActive: boolean; 
  onPress: () => void;
  styles: Styles;
}) => (
  <TouchableOpacity
    style={[styles.filterTab, isActive && styles.filterTabActive]}
    onPress={onPress}
    accessibilityLabel={title}
    accessibilityRole="button"
  >
    <Text style={[styles.filterTabText, isActive && styles.filterTabTextActive]}>
      {title}
    </Text>
  </TouchableOpacity>
);

const EscalationCard = ({
  escalation,
  onEscalate,
  onReassign,
  styles,
  theme
}: {
  escalation: {
    id: number;
    title: string;
    description: string;
    time: string;
    timeAgo: string;
    status: 'Open' | 'In Progress' | 'Resolved' | 'Closed';
    source: string;
    details: { icon: keyof typeof Ionicons.glyphMap; text: string }[];
    actions: { text: string; style: 'primary' | 'secondary'; action: string }[];
    iconName: keyof typeof Ionicons.glyphMap;
    iconColor: string;
    iconBg: string;
  };
  onEscalate: (id: number, title: string) => void;
  onReassign: (id: number) => void;
  styles: Styles;
  theme: AppTheme;
}) => (
  <View style={styles.escalationCard}>
    <View style={styles.escalationHeader}>
      <View style={styles.escalationLeft}>
        <View style={[styles.escalationIcon, { backgroundColor: escalation.iconBg }]}>
          <Ionicons name={escalation.iconName} size={20} color={escalation.iconColor} />
        </View>
        <View style={styles.escalationInfo}>
          <View style={styles.escalationTitleRow}>
            <Text style={styles.escalationTitle}>{escalation.title}</Text>
            <Text style={styles.escalationTime}>{escalation.time}</Text>
          </View>
          <Text style={styles.escalationDescription}>{escalation.description}</Text>
          <Text style={styles.escalationTimeAgo}>{escalation.timeAgo}</Text>
          <View style={styles.escalationTags}>
            <View style={[
              styles.priorityTag,
              {
                backgroundColor:
                    escalation.status === 'Open' ? theme.colors.error + '20' :
                    escalation.status === 'In Progress' ? theme.colors.warning + '20' :
                    escalation.status === 'Resolved' ? theme.colors.success + '20' : theme.colors.primary + '20'
              }
            ]}>
              <Text style={[
                styles.priorityTagText,
                {
                  color:
                    escalation.status === 'Open' ? theme.colors.error :
                    escalation.status === 'In Progress' ? theme.colors.warning :
                    escalation.status === 'Resolved' ? theme.colors.success : theme.colors.primary
                }
              ]}>
                {escalation.status.toUpperCase()}
              </Text>
            </View>
            <View style={styles.sourceTag}>
              <Text style={styles.sourceTagText}>{escalation.source}</Text>
            </View>
          </View>
        </View>
      </View>
    </View>

    <View style={styles.escalationDetails}>
        {escalation.details.map((detail, index) => (
            <View style={styles.detailRow} key={index}>
                <Ionicons name={detail.icon} size={16} color={theme.colors.textSecondary} />
                <Text style={styles.detailText}>{detail.text}</Text>
            </View>
        ))}
    </View>

    <View style={styles.escalationActions}>
        {escalation.actions.map((action, index) => (
            <TouchableOpacity
                key={index}
                style={action.style === 'primary' ? styles.actionButtonPrimary : styles.actionButtonSecondary}
                onPress={() => {
                    if (action.action === 'escalate') {
                        onEscalate(escalation.id, escalation.title);
                    } else if (action.action === 'reassign') {
                        onReassign(escalation.id);
                    }
                }}
                accessibilityLabel={`${action.text} for ${escalation.title}`}
                accessibilityRole="button"
            >
                <Text style={action.style === 'primary' ? styles.actionButtonTextPrimary : styles.actionButtonTextSecondary}>
                    {action.text}
                </Text>
            </TouchableOpacity>
        ))}
    </View>
  </View>
);

const GideonEscalationScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [activeFilter, setActiveFilter] = useState('All');
  const [reassignModalVisible, setReassignModalVisible] = useState(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState<number | null>(null);

  const filters = ['All', 'Open', 'In Progress', 'Resolved'];

  const { data: escalationsData, isLoading, refetch } = useGetEscalationsQuery();
  const [escalateToAdmin] = useEscalateIncidentToAdminMutation();
  const [reassignIncident, { isLoading: isReassigning }] = useReassignIncidentMutation();

  const handleEscalateToAdmin = async (incidentId: number, incidentTitle: string) => {
    Alert.alert(
      'Escalate to Admin',
      `Are you sure you want to escalate "${incidentTitle}" to Admin for immediate review?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Escalate',
          style: 'destructive',
          onPress: async () => {
            try {
              await escalateToAdmin(incidentId).unwrap();
              Alert.alert('Success', 'Incident has been escalated to Admin.');
              refetch();
            } catch {
              Alert.alert('Error', 'Failed to escalate incident. Please try again.');
            }
          },
        },
      ]
    );
  };

  const handleOpenReassignModal = (incidentId: number) => {
    setSelectedIncidentId(incidentId);
    setReassignModalVisible(true);
  };

  const handleReassignToRole = async (role: string, roleLabel: string) => {
    if (!selectedIncidentId) return;

    try {
      await reassignIncident({ incidentId: selectedIncidentId, role }).unwrap();
      Alert.alert('Success', `Incident has been reassigned to ${roleLabel}.`);
      setReassignModalVisible(false);
      setSelectedIncidentId(null);
      refetch();
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to reassign incident. Please try again.');
    }
  };

  const formatTimeAgo = (dateString?: string) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return 'N/A';
    const diffMs = Date.now() - date.getTime();
    const minutes = Math.floor(diffMs / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  const allEscalations = (escalationsData || []).map((item: any) => {
    const status = item.status || 'Open';
    const iconByStatus: Record<string, { iconName: keyof typeof Ionicons.glyphMap; iconColor: string; iconBg: string }> = {
      'Open': { iconName: 'alert-circle', iconColor: theme.colors.error, iconBg: theme.colors.error + '20' },
      'In Progress': { iconName: 'time', iconColor: theme.colors.warning, iconBg: theme.colors.warning + '20' },
      'Resolved': { iconName: 'checkmark-circle', iconColor: theme.colors.success, iconBg: theme.colors.success + '20' },
      'Closed': { iconName: 'lock-closed', iconColor: theme.colors.primary, iconBg: theme.colors.primary + '20' },
    };
    const icons = iconByStatus[status] || iconByStatus['Open'];
    const createdAt = item.created_at ? new Date(item.created_at) : null;
    return {
      id: item.id || 0,
      title: item.title || item.type || 'Alert',
      description: item.description || 'Description not available',
      time: createdAt && !Number.isNaN(createdAt.getTime())
        ? createdAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : 'N/A',
      timeAgo: formatTimeAgo(item.created_at),
      status: status as 'Open' | 'In Progress' | 'Resolved' | 'Closed',
      source: item.report_type ? item.report_type.replace(/_/g, ' ') : (item.unit || 'System'),
      details: [
        { icon: 'flag-outline' as const, text: `Type: ${item.type || 'Unspecified'}` },
        { icon: 'person-outline' as const, text: `Reported by: ${item.creator?.firstname ? `${item.creator.firstname} ${item.creator.lastname || ''}`.trim() : 'Unknown'}` },
        ...(item.incident_location?.address ? [{ icon: 'location-outline' as const, text: item.incident_location.address }] : []),
      ],
      actions: [
        { text: 'Escalate to Admin', style: 'primary' as const, action: 'escalate' },
        { text: 'Reassign', style: 'secondary' as const, action: 'reassign' },
      ],
      ...icons,
    };
  });

  const escalations = activeFilter === 'All'
    ? allEscalations
    : allEscalations.filter(e => e.status === activeFilter);

  const stats = {
    open: allEscalations.filter(e => e.status === 'Open').length,
    inProgress: allEscalations.filter(e => e.status === 'In Progress').length,
    resolved: allEscalations.filter(e => e.status === 'Resolved').length,
    closed: allEscalations.filter(e => e.status === 'Closed').length,
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
              accessibilityLabel="Go back"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="chevron-back" size={24} color={theme.colors.white} />
            </TouchableOpacity>
            <View>
              <Text style={styles.headerTitle}>Escalation Inbox</Text>
              <Text style={styles.headerSubtitle}>Priority alerts & requests</Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.headerIconButton}
            onPress={() => router.push('/(app)/notifications')}
            accessibilityLabel="Notifications"
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="notifications" size={20} color={theme.colors.white} />
            <View style={styles.notificationDot} />
          </TouchableOpacity>
        </View>

        {/* Stats Cards */}
        <View style={styles.statsContainer}>
          <StatCard count={stats.open} label="Open" styles={styles} />
          <StatCard count={stats.inProgress} label="In Progress" styles={styles} />
          <StatCard count={stats.resolved} label="Resolved" styles={styles} />
          <StatCard count={stats.closed} label="Closed" styles={styles} />
        </View>

        {/* Filter Tabs */}
        <View style={styles.filtersSection}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtersContainer}>
            {filters.map((filter) => (
              <FilterTab
                key={filter}
                title={filter}
                isActive={activeFilter === filter}
                onPress={() => setActiveFilter(filter)}
                styles={styles}
              />
            ))}
          </ScrollView>
        </View>

        {/* Escalations List */}
        <View style={styles.escalationsSection}>
          {isLoading ? <ActivityIndicator size="large" color={theme.colors.primary} /> :
            escalations.length > 0 ?
            escalations.map((escalation, index) => (
              <EscalationCard 
                key={index} 
                escalation={escalation}
                onEscalate={handleEscalateToAdmin}
                onReassign={handleOpenReassignModal}
                styles={styles}
                theme={theme}
              />
            )) :
            <Text style={styles.emptyText}>No escalations available.</Text>
          }
        </View>
      </ScrollView>

      {/* Reassign Modal */}
      <Modal
        visible={reassignModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setReassignModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reassign Incident</Text>
              <TouchableOpacity
                onPress={() => setReassignModalVisible(false)}
                accessibilityLabel="Close"
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Ionicons name="close" size={24} color="#2C3E50" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>Select the role that should work this incident:</Text>

            <ScrollView style={styles.unitList}>
              {REASSIGN_ROLES.map(({ role, label }) => (
                <TouchableOpacity
                  key={role}
                  style={styles.unitItem}
                  onPress={() => handleReassignToRole(role, label)}
                  disabled={isReassigning}
                  accessibilityLabel={`Reassign to ${label}`}
                  accessibilityRole="button"
                >
                  <View style={styles.unitIcon}>
                    <Ionicons name="people" size={20} color="#4285F4" />
                  </View>
                  <View style={styles.unitInfo}>
                    <Text style={styles.unitName}>{label}</Text>
                    <Text style={styles.unitDescription} numberOfLines={1}>Shared queue — anyone in this role can claim it</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color="#BDC3C7" />
                </TouchableOpacity>
              ))}
            </ScrollView>

            {isReassigning && (
              <View style={styles.loadingOverlay}>
                <ActivityIndicator size="large" color={theme.colors.primary} />
              </View>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  // The top hero header + stats strip below it is an intentionally fixed
  // dark-navy surface (paired with theme.colors.white text/icons) regardless
  // of app theme - matches the fixed-light reassign sheet further down, and
  // isn't a themeable "background/card/border" surface. Left literal.
  safeArea: {
    flex: 1,
    backgroundColor: '#2C3E50',
  },
  container: {
    flexGrow: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    backgroundColor: '#2C3E50',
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
    backgroundColor: '#34495E',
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
  headerIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#34495E',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  notificationDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.error,
    position: 'absolute',
    top: 6,
    right: 6,
  },
  statsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingBottom: 20,
    backgroundColor: '#2C3E50',
    gap: 12,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#34495E',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  statCount: {
    fontSize: 24,
    fontWeight: 'bold',
    color: theme.colors.white,
  },
  statLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  filtersSection: {
    backgroundColor: theme.colors.background,
    paddingVertical: 20,
  },
  filtersContainer: {
    paddingHorizontal: 20,
  },
  filterTab: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 12,
    backgroundColor: theme.colors.card,
  },
  filterTabActive: {
    backgroundColor: theme.colors.primary,
  },
  filterTabText: {
    fontSize: 14,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  filterTabTextActive: {
    color: theme.colors.white,
  },
  escalationsSection: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  escalationCard: {
    backgroundColor: theme.colors.card,
    padding: 20,
    borderRadius: 12,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  escalationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  escalationLeft: {
    flexDirection: 'row',
    flex: 1,
  },
  escalationIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  escalationInfo: {
    flex: 1,
  },
  escalationTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  escalationTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  escalationTime: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  escalationDescription: {
    fontSize: 14,
    color: theme.colors.text,
    marginBottom: 4,
  },
  escalationTimeAgo: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginBottom: 8,
  },
  escalationTags: {
    flexDirection: 'row',
    gap: 8,
  },
  priorityTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  priorityTagText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sourceTag: {
    backgroundColor: theme.colors.border,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  sourceTagText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  escalationDetails: {
    marginBottom: 16,
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingTop: 16,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  detailText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginLeft: 8,
  },
  escalationActions: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  actionButtonPrimary: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  actionButtonTextPrimary: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.white,
  },
  actionButtonSecondary: {
    backgroundColor: theme.colors.border,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  actionButtonTextSecondary: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  emptyText: {
    textAlign: 'center',
    color: theme.colors.textSecondary,
    fontSize: 16,
    paddingVertical: 20,
  },
  // Modal styles
  // The whole reassign bottom sheet below (overlay dim aside) is an
  // intentionally fixed light surface - white fill, dark navy/grey text,
  // and a fixed blue accent - regardless of app theme. It does not adapt
  // like the rest of the screen, so every hex literal in this block
  // (modalContent, modalTitle, modalSubtitle, unitItem border, unitIcon bg,
  // unitName, unitDescription, loadingOverlay, and the inline Ionicons
  // colors used inside this modal in the JSX above) is a deliberate
  // exception, not a leftover - theming them would mismatch the fixed
  // white sheet (e.g. text would go white-on-white in dark mode).
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
    maxHeight: '70%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#2C3E50',
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#7F8C8D',
    marginBottom: 20,
  },
  unitList: {
    maxHeight: 400,
  },
  unitItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  unitIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E8F0FE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  unitInfo: {
    flex: 1,
  },
  unitName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2C3E50',
  },
  unitDescription: {
    fontSize: 13,
    color: '#7F8C8D',
    marginTop: 2,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
});

export default GideonEscalationScreen;
