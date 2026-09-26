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

const SOPsScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: trainings, isLoading: loadingTrainings } = useGetUnitTrainingsQuery();
    const [searchText, setSearchText] = useState('');
    const [activeTab, setActiveTab] = useState<'sops' | 'training'>('sops');

    const filteredTrainings = (trainings || []).filter(t => t.title.toLowerCase().includes(searchText.toLowerCase()));

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Training Center" subtitle="Standard Procedures" icon="school" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

            <View style={styles.tabBar}>
                {['sops', 'training'].map(t => (
                    <TouchableOpacity key={t} style={[styles.tab, activeTab === t && styles.tabActive]} onPress={() => setActiveTab(t as any)}>
                        <Text style={[styles.tabText, activeTab === t && styles.tabTextActive]}>{t.toUpperCase()}</Text>
                    </TouchableOpacity>
                ))}
            </View>

            <DashboardSection title={activeTab === 'sops' ? 'SOP Registry' : 'Training Materials'}>
                {activeTab === 'sops' ? (
                    // C10b: this tab used to show 3 hardcoded fake procedures and a
                    // fake "85% Compliance Score" - owner decided to hold off on
                    // building a real SOP-documents-plus-compliance feature (a real
                    // decision on what "compliance" even means is needed first) and
                    // show an honest "coming soon" placeholder instead, rather than
                    // fake data that looks real.
                    <View style={styles.comingSoonCard}>
                        <Ionicons name="construct-outline" size={28} color={theme.colors.textSecondary} />
                        <Text style={styles.comingSoonTitle}>Coming Soon</Text>
                        <Text style={styles.comingSoonText}>
                            A real SOP document library is planned but not built yet. Contact your team lead for the current procedures.
                        </Text>
                    </View>
                ) : (
                    <View style={styles.searchBar}>
                        <Ionicons name="search" size={20} color="#9CA3AF" />
                        <TextInput
                            placeholder="Search training materials..."
                            style={styles.searchInput}
                            value={searchText}
                            onChangeText={setSearchText}
                            placeholderTextColor="#9CA3AF"
                        />
                    </View>
                )}

                {activeTab === 'sops' ? null : loadingTrainings ? (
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
  comingSoonCard: {
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 16,
    paddingVertical: 32,
    paddingHorizontal: 20,
    gap: 8,
  },
  comingSoonTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text, marginTop: 4 },
  comingSoonText: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center', lineHeight: 18 },
});

export default SOPsScreen;
