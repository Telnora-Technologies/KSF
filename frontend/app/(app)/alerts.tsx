import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  FlatList,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  useGetBroadcastsQuery,
  useGetUnacknowledgedGeofenceAlertsQuery,
  useGetEscalationsQuery,
  useAcknowledgeGeofenceAlertMutation
} from '../../src/state/features/apiSlice';

type AlertType = 'all' | 'broadcasts' | 'geofence' | 'escalations';

const Header = ({ activeTab, setActiveTab }: { activeTab: AlertType; setActiveTab: (tab: AlertType) => void }) => {
  const tabs: { key: AlertType; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'broadcasts', label: 'Broadcasts' },
    { key: 'geofence', label: 'Geofence' },
    { key: 'escalations', label: 'Escalations' },
  ];

  return (
    <View style={styles.headerContainer}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Alerts Center</Text>
        <View style={styles.headerRight}>
          <TouchableOpacity onPress={() => router.push('/(app)/notifications')}>
            <Ionicons name="notifications-outline" size={26} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.tabContainer}>
        {tabs.map((tab) => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.tab, activeTab === tab.key && styles.activeTab]}
            onPress={() => setActiveTab(tab.key)}
          >
            <Text style={[styles.tabText, activeTab === tab.key && styles.activeTabText]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const BroadcastAlertItem = ({ item }: { item: any }) => {
  const getTypeColor = (type: string) => {
    switch (type?.toLowerCase()) {
      case 'emergency': return '#EF4444';
      case 'audio': return '#8B5CF6';
      case 'text': return '#3B82F6';
      default: return '#6B7280';
    }
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${diffDays}d ago`;
  };

  return (
    <View style={styles.alertItem}>
      <View style={[styles.alertIcon, { backgroundColor: getTypeColor(item.type) + '20' }]}>
        <Ionicons name="megaphone" size={20} color={getTypeColor(item.type)} />
      </View>
      <View style={styles.alertContent}>
        <Text style={styles.alertTitle}>{item.title}</Text>
        <Text style={styles.alertMessage} numberOfLines={2}>{item.message}</Text>
        <Text style={styles.alertTime}>{formatTime(item.created_at)}</Text>
      </View>
    </View>
  );
};

const GeofenceAlertItem = ({ item, onAcknowledge }: { item: any; onAcknowledge: (id: number) => void }) => {
  const getSeverityColor = (severity: string) => {
    switch (severity?.toLowerCase()) {
      case 'high': return '#EF4444';
      case 'medium': return '#F59E0B';
      case 'low': return '#22C55E';
      default: return '#6B7280';
    }
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${diffDays}d ago`;
  };

  return (
    <View style={[styles.alertItem, styles.geofenceAlert]}>
      <View style={[styles.alertIcon, { backgroundColor: getSeverityColor(item.severity) + '20' }]}>
        <Ionicons name="location" size={20} color={getSeverityColor(item.severity)} />
      </View>
      <View style={styles.alertContent}>
        <View style={styles.alertHeader}>
          <Text style={styles.alertTitle}>{item.alert_type || 'Geofence Alert'}</Text>
          <View style={[styles.severityBadge, { backgroundColor: getSeverityColor(item.severity) + '20' }]}>
            <Text style={[styles.severityText, { color: getSeverityColor(item.severity) }]}>
              {item.severity || 'Medium'}
            </Text>
          </View>
        </View>
        <Text style={styles.alertMessage} numberOfLines={2}>{item.message || 'Geofence boundary breach detected'}</Text>
        <Text style={styles.alertTime}>{formatTime(item.created_at)}</Text>
      </View>
      {!item.acknowledged && (
        <TouchableOpacity style={styles.acknowledgeButton} onPress={() => onAcknowledge(item.id)}>
          <Text style={styles.acknowledgeText}>ACK</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const EscalationItem = ({ item }: { item: any }) => {
  const getPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'critical': return '#EF4444';
      case 'high': return '#F59E0B';
      case 'medium': return '#3B82F6';
      case 'low': return '#22C55E';
      default: return '#6B7280';
    }
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${diffDays}d ago`;
  };

  return (
    <View style={styles.alertItem}>
      <View style={[styles.alertIcon, { backgroundColor: getPriorityColor(item.priority) + '20' }]}>
        <Ionicons name="arrow-up-circle" size={20} color={getPriorityColor(item.priority)} />
      </View>
      <View style={styles.alertContent}>
        <View style={styles.alertHeader}>
          <Text style={styles.alertTitle}>{item.title || 'Escalation'}</Text>
          <View style={[styles.severityBadge, { backgroundColor: getPriorityColor(item.priority) + '20' }]}>
            <Text style={[styles.severityText, { color: getPriorityColor(item.priority) }]}>
              {item.priority || 'Medium'}
            </Text>
          </View>
        </View>
        <Text style={styles.alertMessage} numberOfLines={2}>{item.description}</Text>
        <Text style={styles.alertTime}>{formatTime(item.created_at)}</Text>
      </View>
    </View>
  );
};

const AlertsScreen = () => {
  const [activeTab, setActiveTab] = useState<AlertType>('all');
  
  const { data: broadcastsData, isLoading: isLoadingBroadcasts } = useGetBroadcastsQuery();
  const { data: geofenceAlerts, isLoading: isLoadingGeofence } = useGetUnacknowledgedGeofenceAlertsQuery();
  const { data: escalationsData, isLoading: isLoadingEscalations } = useGetEscalationsQuery();
  const [acknowledgeAlert] = useAcknowledgeGeofenceAlertMutation();

  const isLoading = isLoadingBroadcasts || isLoadingGeofence || isLoadingEscalations;

  const handleAcknowledge = async (alertId: number) => {
    try {
      await acknowledgeAlert(alertId).unwrap();
      Alert.alert('Success', 'Alert acknowledged successfully');
    } catch (error) {
      Alert.alert('Error', 'Failed to acknowledge alert');
    }
  };

  const allAlerts = useMemo(() => {
    const alerts: any[] = [];

    if (broadcastsData) {
      broadcastsData.forEach((bc: any) => {
        alerts.push({ ...bc, alertType: 'broadcast' });
      });
    }

    if (geofenceAlerts) {
      geofenceAlerts.forEach((alert: any) => {
        alerts.push({ ...alert, alertType: 'geofence' });
      });
    }

    if (escalationsData) {
      escalationsData.forEach((esc: any) => {
        alerts.push({ ...esc, alertType: 'escalation' });
      });
    }

    return alerts.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [broadcastsData, geofenceAlerts, escalationsData]);

  const filteredAlerts = useMemo(() => {
    if (activeTab === 'all') return allAlerts;
    if (activeTab === 'broadcasts') return allAlerts.filter(a => a.alertType === 'broadcast');
    if (activeTab === 'geofence') return allAlerts.filter(a => a.alertType === 'geofence');
    if (activeTab === 'escalations') return allAlerts.filter(a => a.alertType === 'escalation');
    return allAlerts;
  }, [allAlerts, activeTab]);

  const renderItem = ({ item }: { item: any }) => {
    if (item.alertType === 'broadcast') {
      return <BroadcastAlertItem item={item} />;
    }
    if (item.alertType === 'geofence') {
      return <GeofenceAlertItem item={item} onAcknowledge={handleAcknowledge} />;
    }
    if (item.alertType === 'escalation') {
      return <EscalationItem item={item} />;
    }
    return null;
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header activeTab={activeTab} setActiveTab={setActiveTab} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#3B82F6" />
          <Text style={styles.loadingText}>Loading alerts...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} >
      <Header activeTab={activeTab} setActiveTab={setActiveTab} />
      <View style={styles.statsBar}>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{broadcastsData?.length || 0}</Text>
          <Text style={styles.statLabel}>Broadcasts</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{geofenceAlerts?.length || 0}</Text>
          <Text style={styles.statLabel}>Geofence</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{escalationsData?.length || 0}</Text>
          <Text style={styles.statLabel}>Escalations</Text>
        </View>
      </View>
      <FlatList
        data={filteredAlerts}
        renderItem={renderItem}
        keyExtractor={(item, index) => `${item.alertType}-${item.id}-${index}`}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="checkmark-circle" size={60} color="#22C55E" />
            <Text style={styles.emptyTitle}>All Clear</Text>
            <Text style={styles.emptyText}>No alerts at this time</Text>
          </View>
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#1C1F24' },
  headerContainer: { backgroundColor: '#1C1F24' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: { padding: 8 },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#FFFFFF', marginLeft: 8 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16, marginLeft: 'auto' },
  tabContainer: { flexDirection: 'row', paddingHorizontal: 12, paddingBottom: 12 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  activeTab: { backgroundColor: '#3B82F6' },
  tabText: { fontSize: 13, color: '#9CA3AF', fontWeight: '500' },
  activeTabText: { color: '#FFFFFF' },
  statsBar: {
    flexDirection: 'row',
    backgroundColor: '#2D3139',
    paddingVertical: 12,
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 12,
  },
  statItem: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: 'bold', color: '#FFFFFF' },
  statLabel: { fontSize: 11, color: '#9CA3AF', marginTop: 2 },
  statDivider: { width: 1, backgroundColor: '#3D424B' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F4F6F8' },
  loadingText: { marginTop: 12, color: '#6B7280', fontSize: 14 },
  listContent: { padding: 16 },
  alertItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  geofenceAlert: { borderLeftWidth: 4, borderLeftColor: '#EF4444' },
  alertIcon: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  alertContent: { flex: 1 },
  alertHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  alertTitle: { fontSize: 15, fontWeight: '600', color: '#1F2937' },
  alertMessage: { fontSize: 13, color: '#6B7280', marginTop: 4 },
  alertTime: { fontSize: 11, color: '#9CA3AF', marginTop: 6 },
  severityBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  severityText: { fontSize: 10, fontWeight: '600' },
  acknowledgeButton: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    marginLeft: 8,
  },
  acknowledgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyTitle: { fontSize: 18, fontWeight: '600', color: '#1F2937', marginTop: 16 },
  emptyText: { fontSize: 14, color: '#6B7280', marginTop: 4 },
});

export default AlertsScreen;
