import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, SafeAreaView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

const AICommandAssistantScreen = () => {
  
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: '#2D1F3D' }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Ionicons name="body" size={24} color="#FFFFFF" style={styles.aiIcon} />
          <Text style={styles.headerTitle}>AI Command Assistant</Text>
        </View>
        <TouchableOpacity style={styles.bellButton}>
          <Ionicons name="notifications-outline" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.greetingSection}>
          <Text style={styles.greetingText}>Hello James, Here&apos;s a focused status summary based on current operations.</Text>
        </View>

        <TouchableOpacity style={styles.shiftHighlights}>
          <Text style={styles.sectionTitle}>Shift at a Glance</Text>
          <View style={styles.statsRow}>
            <View style={[styles.statBadge, { backgroundColor: '#EF4444' }]}>
              <Text style={styles.statBadgeText}>1 UNRESOLVED RISK</Text>
            </View>
            <View style={[styles.statBadge, { backgroundColor: '#10B981' }]}>
              <Text style={styles.statBadgeText}>2 SUGGESTED ACTIONS</Text>
            </View>
            <View style={[styles.statBadge, { backgroundColor: '#F59E0B' }]}>
              <Text style={styles.statBadgeText}>2 ESCALATIONS</Text>
            </View>
          </View>
          <Text style={styles.updateTime}>Updated Now - Morning Shift 05:30 - 08:30</Text>
        </TouchableOpacity>

        <View style={styles.tabContainer}>
          <TouchableOpacity style={[styles.tab, styles.activeTab]}>
            <Text style={[styles.tabText, styles.activeTabText]}>DISPATCHERS</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.tab}>
            <Text style={styles.tabText}>COORDINATORS</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.tab}>
            <Text style={styles.tabText}>HANDOVERS</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.issueCard}>
          <View style={styles.issueHeader}>
            <Ionicons name="alert-circle" size={20} color="#EF4444" />
            <Text style={styles.issueTitle}>KEY ISSUE</Text>
          </View>
          
          <Text style={styles.issueSubject}>Capacity Shortage: Lugbe Express</Text>
          
          <View style={styles.tagRow}>
            <View style={[styles.issueTag, { backgroundColor: '#FEE2E2' }]}>
              <Text style={[styles.issueTagText, { color: '#EF4444' }]}>CRITICAL</Text>
            </View>
            <View style={[styles.issueTag, { backgroundColor: '#E0E7FF' }]}>
              <Text style={[styles.issueTagText, { color: '#4338CA' }]}>HIGH PRESSURE</Text>
            </View>
          </View>

          <Text style={styles.issueDescription}>
            Route consistently over capacity. Coordinator requested backup from Sani M. (Dispatcher), but no vehicle is yet assigned.
          </Text>
          
          <View style={styles.issueMeta}>
            <Ionicons name="time-outline" size={14} color="#9CA3AF" />
            <Text style={styles.issueMetaText}>Risk alert noted 14 min ago</Text>
          </View>
        </View>

        <View style={styles.suggestedActions}>
          <Text style={styles.sectionLabel}>Suggested Actions</Text>
          
          <TouchableOpacity style={styles.actionCard}>
            <View style={styles.actionIconContainer}>
              <Ionicons name="warning" size={16} color="#F59E0B" />
            </View>
            <Text style={styles.actionText}>
              Notify Daniel (Shift Lead) to assign backup vehicle promptly to Lugbe Express shortage.
            </Text>
            <Ionicons name="chevron-forward" size={16} color="#9CA3AF" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard}>
            <View style={styles.actionIconContainer}>
              <Ionicons name="car" size={16} color="#3B82F6" />
            </View>
            <Text style={styles.actionText}>
              Message Pere T. to see if he can re-route his idle vehicle to Lugbe Express.
            </Text>
            <Ionicons name="chevron-forward" size={16} color="#9CA3AF" />
          </TouchableOpacity>
        </View>

        <View style={styles.bottomButtons}>
          <TouchableOpacity style={styles.notifyButton}>
            <Ionicons name="notifications" size={18} color="#FFFFFF" />
            <Text style={styles.buttonText}>Notify SHIFT Lead</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.messageButton}>
            <Ionicons name="chatbubble" size={18} color="#FFFFFF" />
            <Text style={styles.buttonText}>Message Pere T.</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'space-between',
  },
  backButton: { padding: 4 },
  headerTitleContainer: { flexDirection: 'row', alignItems: 'center' },
  aiIcon: { marginRight: 8 },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: '#FFFFFF' },
  bellButton: { padding: 4 },
  content: { flex: 1, paddingHorizontal: 16 },
  greetingSection: { marginVertical: 16 },
  greetingText: { fontSize: 15, color: '#FFFFFF', opacity: 0.9, lineHeight: 22 },
  shiftHighlights: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  sectionTitle: { fontSize: 14, fontWeight: '600', color: '#FFFFFF', marginBottom: 12 },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  statBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  statBadgeText: { fontSize: 10, fontWeight: 'bold', color: '#FFFFFF' },
  updateTime: { fontSize: 12, color: '#9CA3AF' },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 8,
    padding: 4,
    marginBottom: 16,
  },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 },
  activeTab: { backgroundColor: 'rgba(255,255,255,0.2)' },
  tabText: { fontSize: 12, fontWeight: '600', color: '#9CA3AF' },
  activeTabText: { color: '#FFFFFF' },
  issueCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  issueHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  issueTitle: { fontSize: 12, fontWeight: 'bold', color: '#EF4444', marginLeft: 6 },
  issueSubject: { fontSize: 18, fontWeight: 'bold', color: '#1F2937', marginBottom: 8 },
  tagRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  issueTag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  issueTagText: { fontSize: 10, fontWeight: 'bold' },
  issueDescription: { fontSize: 14, color: '#4B5563', lineHeight: 20, marginBottom: 12 },
  issueMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  issueMetaText: { fontSize: 12, color: '#9CA3AF' },
  suggestedActions: { marginBottom: 24 },
  sectionLabel: { fontSize: 14, fontWeight: '600', color: '#FFFFFF', marginBottom: 12 },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    gap: 12,
  },
  actionIconContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionText: { flex: 1, fontSize: 13, color: '#FFFFFF', opacity: 0.8, lineHeight: 18 },
  bottomButtons: { flexDirection: 'row', gap: 12, marginBottom: 32 },
  notifyButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4338CA',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  messageButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#059669',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  buttonText: { fontSize: 13, fontWeight: 'bold', color: '#FFFFFF' },
});

export default AICommandAssistantScreen;
