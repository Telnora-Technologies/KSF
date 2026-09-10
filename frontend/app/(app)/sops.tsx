import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import { useGetBroadcastsQuery, useGetUnitTrainingsQuery } from '../../src/state/features/apiSlice';
import { useAppTheme } from '../../src/theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../src/features/shared/components/ScreenContainer';
import { AppHeader } from '../../src/features/shared/components/AppHeader';
import { DashboardSection } from '../../src/features/shared/components/DashboardSection';
import { StatCard } from '../../src/features/shared/components/StatCard';

const SOPList = [
    { id: 1, title: 'Emergency Protocols', desc: 'General security guidelines', sections: 12 },
    { id: 2, title: 'Incident Reporting', desc: 'Documentation standards', sections: 6 },
    { id: 3, title: 'Access Control', desc: 'Entry management', sections: 10 },
];

const SOPsScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: trainings, isLoading: loadingTrainings } = useGetUnitTrainingsQuery();
    const [searchText, setSearchText] = useState('');
    const [activeTab, setActiveTab] = useState<'sops' | 'training'>('sops');

    const filteredSOPs = SOPList.filter(s => s.title.toLowerCase().includes(searchText.toLowerCase()));
    const filteredTrainings = (trainings || []).filter(t => t.title.toLowerCase().includes(searchText.toLowerCase()));

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Training Center" subtitle="Standard Procedures" icon="school" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

            <View style={styles.statsRow}>
                <StatCard count={SOPList.length} label="SOPs Available" color="#3B82F6" />
                <StatCard count="85%" label="Comp Score" color="#10B981" />
                <StatCard count="4" label="Certifications" color="#F59E0B" />
            </View>

            <View style={styles.tabBar}>
                {['sops', 'training'].map(t => (
                    <TouchableOpacity key={t} style={[styles.tab, activeTab === t && styles.tabActive]} onPress={() => setActiveTab(t as any)}>
                        <Text style={[styles.tabText, activeTab === t && styles.tabTextActive]}>{t.toUpperCase()}</Text>
                    </TouchableOpacity>
                ))}
            </View>

            <DashboardSection title={activeTab === 'sops' ? 'SOP Registry' : 'Training Materials'}>
                <View style={styles.searchBar}>
                    <Ionicons name="search" size={20} color="#9CA3AF" />
                    <TextInput
                        placeholder={activeTab === 'sops' ? 'Search procedures...' : 'Search training materials...'}
                        style={styles.searchInput}
                        value={searchText}
                        onChangeText={setSearchText}
                        placeholderTextColor="#9CA3AF"
                    />
                </View>

                {activeTab === 'sops' ? (
                    filteredSOPs.map(sop => (
                        <TouchableOpacity
                            key={sop.id}
                            style={styles.sopCard}
                            onPress={() => Alert.alert(sop.title, `${sop.desc}\n\nFull procedure text isn't available in-app yet — ${sop.sections} modules referenced. Contact your Unit Head for the full document.`)}
                        >
                            <View style={styles.sopInfo}>
                                <Text style={styles.sopTitle}>{sop.title}</Text>
                                <Text style={styles.sopDesc}>{sop.desc}</Text>
                                <View style={styles.sopMeta}>
                                    <Ionicons name="document-text" size={14} color={theme.colors.primary} />
                                    <Text style={styles.sopMetaText}>{sop.sections} modules</Text>
                                </View>
                            </View>
                            <Ionicons name="chevron-forward" size={20} color="#D1D5DB" />
                        </TouchableOpacity>
                    ))
                ) : loadingTrainings ? (
                    <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 20 }} />
                ) : filteredTrainings.length > 0 ? (
                    filteredTrainings.map(item => (
                        <TouchableOpacity
                            key={item.id}
                            style={styles.sopCard}
                            onPress={() => Alert.alert(item.title, item.message)}
                        >
                            <View style={styles.sopInfo}>
                                <Text style={styles.sopTitle}>{item.title}</Text>
                                <Text style={styles.sopDesc} numberOfLines={2}>{item.message}</Text>
                                <View style={styles.sopMeta}>
                                    <Ionicons name={item.type === 'video' ? 'videocam' : item.type === 'audio' ? 'mic' : 'document-text'} size={14} color={theme.colors.primary} />
                                    <Text style={styles.sopMetaText}>{item.type}</Text>
                                </View>
                            </View>
                            <Ionicons name="chevron-forward" size={20} color="#D1D5DB" />
                        </TouchableOpacity>
                    ))
                ) : (
                    <Text style={{ color: theme.colors.textSecondary, textAlign: 'center', marginTop: 20 }}>No training materials posted for your unit yet.</Text>
                )}
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  tabBar: { flexDirection: 'row', paddingHorizontal: 20, gap: 10, marginBottom: 20 },
  tab: { flex: 1, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.card, alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border },
  tabActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  tabText: { fontWeight: '700', color: theme.colors.textSecondary, fontSize: 13 },
  tabTextActive: { color: '#FFFFFF' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, paddingHorizontal: 16, height: 48, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 16 },
  searchInput: { flex: 1, marginLeft: 12, fontSize: 15, color: theme.colors.text },
  sopCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 16, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  sopInfo: { flex: 1 },
  sopTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  sopDesc: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 4 },
  sopMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  sopMetaText: { fontSize: 12, fontWeight: '600', color: theme.colors.primary },
});

export default SOPsScreen;
