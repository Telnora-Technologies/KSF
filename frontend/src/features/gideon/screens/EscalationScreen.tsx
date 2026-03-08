import React, { useState , useMemo} from 'react';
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
import { 
  useGetEscalationsQuery,
  useGetUnitsQuery,
  useEscalateIncidentToAdminMutation,
  useReassignIncidentMutation
} from '../../../state/features/apiSlice';
import { theme } from '../../../theme/theme';
import { Unit } from '../../../types';

const StatCard = ({ count, label }: { count: number; label: string }) => (
  <View style={styles.statCard}>
    <Text style={styles.statCount}>{count}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
);

const FilterTab = ({ 
  title, 
  isActive, 
  onPress 
}: { 
  title: string; 
  isActive: boolean; 
  onPress: () => void;
}) => (
  <TouchableOpacity 
    style={[styles.filterTab, isActive && styles.filterTabActive]} 
    onPress={onPress}
  >
    <Text style={[styles.filterTabText, isActive && styles.filterTabTextActive]}>
      {title}
    </Text>
  </TouchableOpacity>
);

const EscalationCard = ({ 
  escalation,
  onEscalate,
  onReassign
}: { 
  escalation: {
    id: number;
    title: string;
    description: string;
    time: string;
    timeAgo: string;
    priority: 'URGENT' | 'HIGH' | 'MEDIUM' | 'INFO';
    source: string;
    details: { icon: keyof typeof Ionicons.glyphMap; text: string }[];
    actions: { text: string; style: 'primary' | 'secondary'; action: string }[];
    iconName: keyof typeof Ionicons.glyphMap;
    iconColor: string;
    iconBg: string;
  };
  onEscalate: (id: number, title: string) => void;
  onReassign: (id: number) => void;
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
                    escalation.priority === 'URGENT' ? '#FFE5E5' : 
                    escalation.priority === 'HIGH' ? '#FFFBEB' :
                    escalation.priority === 'MEDIUM' ? '#F3E8FF' : '#E0E7FF'
              }
            ]}>
              <Text style={[
                styles.priorityTagText,
                { 
                  color: 
                    escalation.priority === 'URGENT' ? '#DC3545' : 
                    escalation.priority === 'HIGH' ? '#D97706' :
                    escalation.priority === 'MEDIUM' ? '#8B5CF6' : '#4F46E5'
                }
              ]}>
                {escalation.priority}
              </Text>
            </View>
            <View style={styles.sourceTag}>
              <Text style={styles.sourceTagText}>{escalation.source}</Text>
            </View>
          </View>
        </View>
      </View>
      <TouchableOpacity>
        <Ionicons name="chevron-forward" size={20} color="#7F8C8D" />
      </TouchableOpacity>
    </View>

    <View style={styles.escalationDetails}>
        {escalation.details.map((detail, index) => (
            <View style={styles.detailRow} key={index}>
                <Ionicons name={detail.icon} size={16} color="#7F8C8D" />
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
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [activeFilter, setActiveFilter] = useState('All');
  const [reassignModalVisible, setReassignModalVisible] = useState(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState<number | null>(null);

  const filters = ['All', 'Urgent', 'SOS', 'Breach'];

  const { data: escalationsData, isLoading, refetch } = useGetEscalationsQuery();
  const { data: units } = useGetUnitsQuery();
  const [escalateToAdmin, { isLoading: isEscalating }] = useEscalateIncidentToAdminMutation();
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
            } catch (error) {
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

  const handleReassignToUnit = async (unitId: number, unitName: string) => {
    if (!selectedIncidentId) return;
    
    try {
      await reassignIncident({ incidentId: selectedIncidentId, unitId }).unwrap();
      Alert.alert('Success', `Incident has been reassigned to ${unitName}.`);
      setReassignModalVisible(false);
      setSelectedIncidentId(null);
      refetch();
    } catch (error) {
      Alert.alert('Error', 'Failed to reassign incident. Please try again.');
    }
  };

  const escalations = (escalationsData || []).map((item: any) => ({
    id: item.id || 0,
    title: item.title || 'Alert',
    description: item.description || 'Description not available',
    time: item.time || 'N/A',
    timeAgo: item.timeAgo || 'N/A',
    priority: item.priority || 'INFO',
    source: item.source || 'System',
    details: item.details || [],
    actions: [
      { text: 'Escalate to Admin', style: 'primary' as const, action: 'escalate' },
      { text: 'Reassign', style: 'secondary' as const, action: 'reassign' },
    ],
    iconName: item.iconName || 'alert-circle',
    iconColor: item.iconColor || '#DC3545',
    iconBg: item.iconBg || '#FFE5E5',
  }));

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity style={styles.backButton}>
              <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
            </TouchableOpacity>
            <View>
              <Text style={styles.headerTitle}>Escalation Inbox</Text>
              <Text style={styles.headerSubtitle}>Priority alerts & requests</Text>
            </View>
          </View>
          <TouchableOpacity style={styles.headerIconButton}>
            <Ionicons name="notifications" size={20} color="#FFFFFF" />
            <View style={styles.notificationDot} />
          </TouchableOpacity>
        </View>

        {/* Stats Cards */}
        <View style={styles.statsContainer}>
          <StatCard count={4} label="New" />
          <StatCard count={2} label="Urgent" />
          <StatCard count={6} label="Pending" />
          <StatCard count={12} label="Resolved" />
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
              <TouchableOpacity onPress={() => setReassignModalVisible(false)}>
                <Ionicons name="close" size={24} color="#2C3E50" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>Select a unit to reassign this incident to:</Text>
            
            <ScrollView style={styles.unitList}>
              {units?.map((unit: Unit) => (
                <TouchableOpacity 
                  key={unit.id}
                  style={styles.unitItem}
                  onPress={() => handleReassignToUnit(unit.id, unit.name)}
                  disabled={isReassigning}
                >
                  <View style={styles.unitIcon}>
                    <Ionicons name="people" size={20} color="#4285F4" />
                  </View>
                  <View style={styles.unitInfo}>
                    <Text style={styles.unitName}>{unit.name}</Text>
                    <Text style={styles.unitDescription} numberOfLines={1}>{unit.description || 'No description'}</Text>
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
    color: '#FFFFFF',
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
    backgroundColor: '#E74C3C',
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
    color: '#FFFFFF',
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
    backgroundColor: '#4285F4',
  },
  filterTabText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#7F8C8D',
  },
  filterTabTextActive: {
    color: '#FFFFFF',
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
    color: '#2C3E50',
  },
  escalationTime: {
    fontSize: 14,
    color: '#7F8C8D',
  },
  escalationDescription: {
    fontSize: 14,
    color: '#2C3E50',
    marginBottom: 4,
  },
  escalationTimeAgo: {
    fontSize: 12,
    color: '#7F8C8D',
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
    backgroundColor: '#E5E7EB',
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
    color: '#7F8C8D',
    marginLeft: 8,
  },
  escalationActions: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  actionButtonPrimary: {
    backgroundColor: '#4285F4',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  actionButtonTextPrimary: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  actionButtonSecondary: {
    backgroundColor: '#E5E7EB',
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
