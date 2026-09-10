import React, { useState , useMemo} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  TextInput,
  ActivityIndicator,
  Alert,
  Share
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import { useGetBroadcastsQuery, useQueryAIMutation } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';

const AIIntelligenceScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const [queryAI, { isLoading: isQuerying }] = useQueryAIMutation();
    const [queryText, setQueryText] = useState('');
    const [aiResponse, setAiResponse] = useState<string | null>(null);

    const handleAIQuery = async () => {
        if (!queryText.trim()) return Alert.alert('Error', 'Enter query');
        try {
            const res = await queryAI({ query: queryText }).unwrap();
            setAiResponse(res.data?.answer || 'No response');
        } catch (err) { Alert.alert('Error', 'AI failed'); }
    };

    const handleExportInsight = async () => {
        if (!aiResponse) {
            Alert.alert('Nothing to Export', 'Ask a question first, then export the AI insight.');
            return;
        }
        try {
            await Share.share({ title: 'AI Insight', message: `Query: ${queryText}\n\nInsight: ${aiResponse}` });
        } catch {
            Alert.alert('Error', 'Could not share the insight.');
        }
    };

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="AI Intelligence" subtitle="Predictive Operational Logic" icon="analytics" showBackButton notificationCount={broadcasts?.length} userAvatar={user?.avatar} />

            <DashboardSection title="Command Query">
                <View style={styles.queryBox}>
                    <TextInput
                        style={styles.input}
                        placeholder="Ask about force status or patterns..."
                        placeholderTextColor={theme.colors.textSecondary}
                        value={queryText}
                        onChangeText={setQueryText}
                        multiline
                    />
                    <TouchableOpacity style={[styles.askBtn, isQuerying && { opacity: 0.6 }]} onPress={handleAIQuery} disabled={isQuerying}>
                        {isQuerying ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="sparkles" size={20} color="#FFFFFF" /><Text style={styles.askText}>ANALYZE</Text></>}
                    </TouchableOpacity>
                </View>
                {aiResponse && (
                    <View style={styles.resBox}>
                        <Text style={styles.resLabel}>AI INSIGHT:</Text>
                        <Text style={styles.resText}>{aiResponse}</Text>
                    </View>
                )}
            </DashboardSection>

            <DashboardSection title="Intelligence Tools">
                <ActionGrid items={[
                    { icon: "analytics", iconColor: "#3B82F6", title: "Analytics", subtitle: "Insights", href: "/(app)/analytics" },
                    { icon: "shield-checkmark", iconColor: "#10B981", title: "Compliance", subtitle: "Audit", href: "/(app)/compliance" },
                    { icon: "settings", iconColor: "#8B5CF6", title: "AI Config", subtitle: "Logic rules", href: "/(app)/settings" },
                    { icon: "download", iconColor: "#6B7280", title: "Export", subtitle: "Intel data", href: "#", onPress: handleExportInsight },
                ]} />
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  queryBox: { backgroundColor: theme.colors.card, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border },
  input: { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', borderRadius: 12, padding: 16, minHeight: 80, color: theme.colors.text, fontSize: 15, textAlignVertical: 'top' },
  askBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 14, borderRadius: 12, marginTop: 12 },
  askText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14, letterSpacing: 1 },
  resBox: { marginTop: 16, padding: 16, backgroundColor: theme.isDark ? 'rgba(74, 92, 255, 0.1)' : '#F0F2FF', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.primary },
  resLabel: { fontSize: 10, fontWeight: '900', color: theme.colors.primary, letterSpacing: 1, marginBottom: 8 },
  resText: { fontSize: 14, color: theme.colors.text, lineHeight: 20 },
});

export default AIIntelligenceScreen;
