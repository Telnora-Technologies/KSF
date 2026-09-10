import React, { useMemo } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  SafeAreaView, 
  TouchableOpacity, 
  ScrollView,
  Image
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';


// --- Reusable Components for this Screen ---

type Styles = ReturnType<typeof createStyles>;

const Header = ({ styles }: { styles: Styles }) => (
    <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>ID Management</Text>
        <TouchableOpacity style={styles.menuButton}>
            <Ionicons name="ellipsis-vertical" size={24} color="#FFFFFF" />
        </TouchableOpacity>
    </View>
);

const WorkerIdSystemCard = ({ styles }: { styles: Styles }) => (
    <LinearGradient
        colors={['#8A2BE2', '#4B0082']}
        style={styles.mainCard}
    >
        <View style={styles.mainCardHeader}>
            <Text style={styles.mainCardTitle}>Worker ID System</Text>
            <TouchableOpacity style={styles.calendarIcon}>
                <Ionicons name="calendar-outline" size={20} color="#FFFFFF" />
            </TouchableOpacity>
        </View>
        <Text style={styles.mainCardSubtitle}>Auto-generation & Management</Text>
        <View style={styles.mainCardStats}>
            <View style={styles.statItem}>
                <Text style={styles.statValue}>1,247</Text>
                <Text style={styles.statLabel}>Total IDs Generated</Text>
            </View>
            <View style={styles.statItem}>
                <Text style={styles.statValue}>15</Text>
                <Text style={styles.statLabel}>Overrides This Month</Text>
            </View>
        </View>
    </LinearGradient>
);

const CounterRow = ({ item, styles }: { item: any; styles: Styles }) => (
    <View style={styles.counterRow}>
        <View style={[styles.iconContainer, { backgroundColor: item.bgColor }]}>
            <Ionicons name={item.icon} size={24} color={item.color} />
        </View>
        <View style={styles.counterInfo}>
            <Text style={styles.counterTitle}>{item.title}</Text>
            <Text style={styles.counterSubtitle}>Next: {item.nextId}</Text>
        </View>
        <View style={styles.counterValueContainer}>
            <Text style={styles.counterValue}>{item.current}</Text>
            <Text style={styles.counterLabel}>Current</Text>
        </View>
    </View>
);

const QuickActionRow = ({ item, styles }: { item: any; styles: Styles }) => (
    <TouchableOpacity style={[styles.quickActionRow, { backgroundColor: item.bgColor }]}>
        <Ionicons name={item.icon} size={24} color={item.color} />
        <View style={styles.quickActionInfo}>
            <Text style={[styles.quickActionTitle, { color: item.color }]}>{item.title}</Text>
            <Text style={styles.quickActionSubtitle}>{item.subtitle}</Text>
        </View>
        <Ionicons name="chevron-forward" size={24} color={item.color} />
    </TouchableOpacity>
);

const RecentActivityRow = ({ item, styles }: { item: any; styles: Styles }) => (
    <View style={[styles.activityRow, { backgroundColor: item.bgColor }]}>
        <View style={[styles.activityIconContainer, { backgroundColor: item.iconBgColor }]}>
            <Ionicons name={item.icon} size={20} color={item.color} />
        </View>
        <View style={styles.activityInfo}>
            <Text style={[styles.activityTitle, { color: item.color }]}>{item.title}</Text>
            <Text style={styles.activitySubtitle}>{item.subtitle}</Text>
        </View>
        <Text style={styles.activityTime}>{item.time}</Text>
    </View>
);

const IdManagementScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
    const counters = [
        { title: 'Security', nextId: 'SEC-00046', current: 45, icon: 'shield-checkmark-outline', color: '#3B82F6', bgColor: '#DBEAFE' },
        { title: 'Media', nextId: 'MED-00029', current: 28, icon: 'mic-outline', color: '#8B5CF6', bgColor: '#F3E8FF' },
        { title: 'Ushering', nextId: 'USH-00063', current: 62, icon: 'leaf-outline', color: '#10B981', bgColor: '#D1FAE5' },
        { title: 'Welfare', nextId: 'WEL-00035', current: 34, icon: 'heart-outline', color: '#EF4444', bgColor: '#FEE2E2' },
    ];

    const quickActions = [
        { title: 'Generate New ID', subtitle: 'Auto-assign next available ID', icon: 'sparkles-outline', color: '#3B82F6', bgColor: '#FFFFFF' },
        { title: 'Override Counter', subtitle: 'Manually set counter value', icon: 'create-outline', color: '#B45309', bgColor: '#FFFBEB' },
        { title: 'Reset Counter', subtitle: 'Reset department counter to 1', icon: 'refresh-outline', color: '#B91C1C', bgColor: '#FEE2E2' },
    ];

    const recentActivities = [
        { title: 'New ID Generated', subtitle: 'SEC-00045 assigned to John Doe', time: '2 minutes ago', icon: 'add-outline', color: '#065F46', bgColor: '#ECFDF5', iconBgColor: '#A7F3D0' },
        { title: 'Counter Override', subtitle: 'Media counter set to 25 by Admin', time: '1 hour ago', icon: 'create-outline', color: '#92400E', bgColor: '#FEF3C7', iconBgColor: '#FDE68A' },
        { title: 'Bulk ID Generation', subtitle: '15 IDs generated for Ushering dept', time: '3 hours ago', icon: 'documents-outline', color: '#1E40AF', bgColor: '#EFF6FF', iconBgColor: '#BFDBFE' },
        { title: 'Counter Reset', subtitle: 'Sanitation counter reset to 1', time: 'Yesterday', icon: 'refresh-outline', color: '#991B1B', bgColor: '#FEF2F2', iconBgColor: '#FECACA' },
    ];
    
    return (
        <SafeAreaView style={styles.safeArea}>
            <Header styles={styles} />
            <ScrollView contentContainerStyle={styles.container}>
                <WorkerIdSystemCard styles={styles} />

                <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>Current ID Counters</Text>
                        <TouchableOpacity><Ionicons name="refresh" size={24} color={theme.colors.textSecondary} /></TouchableOpacity>
                    </View>
                    {counters.map((item, index) => <CounterRow key={index} item={item} styles={styles} />)}
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Quick Actions</Text>
                    {quickActions.map((item, index) => <QuickActionRow key={index} item={item} styles={styles} />)}
                </View>

                <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>Recent ID Activity</Text>
                        <TouchableOpacity><Text style={styles.viewAllText}>View All</Text></TouchableOpacity>
                    </View>
                    {recentActivities.map((item, index) => <RecentActivityRow key={index} item={item} styles={styles} />)}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

// --- Styles ---
const createStyles = (theme: AppTheme) => StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background },
    container: { backgroundColor: theme.colors.background, paddingBottom: 30 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10, backgroundColor: theme.colors.background },
    backButton: { padding: 4 },
    headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#FFFFFF' },
    menuButton: { padding: 4 },
    mainCard: { borderRadius: 16, padding: 20, margin: 16 },
    mainCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    mainCardTitle: { fontSize: 16, fontWeight: '600', color: 'rgba(255,255,255,0.8)' },
    calendarIcon: { backgroundColor: 'rgba(255,255,255,0.2)', padding: 8, borderRadius: 16 },
    mainCardSubtitle: { fontSize: 14, color: 'rgba(255,255,255,0.7)', marginTop: 4 },
    mainCardStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 24 },
    statItem: {},
    statValue: { fontSize: 32, fontWeight: 'bold', color: '#FFFFFF' },
    statLabel: { fontSize: 14, color: 'rgba(255,255,255,0.8)' },
    section: { marginHorizontal: 16, marginTop: 24 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    sectionTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text },
    viewAllText: { color: '#3B82F6', fontWeight: '600' },
    counterRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 12, borderRadius: 12, marginBottom: 8 },
    iconContainer: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    counterInfo: { flex: 1 },
    counterTitle: { fontSize: 16, fontWeight: '600', color: theme.colors.text },
    counterSubtitle: { color: theme.colors.textSecondary },
    counterValueContainer: { alignItems: 'center' },
    counterValue: { fontSize: 24, fontWeight: 'bold', color: theme.colors.text },
    counterLabel: { color: theme.colors.textSecondary, fontSize: 12 },
    quickActionRow: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
    quickActionInfo: { flex: 1, marginLeft: 16 },
    quickActionTitle: { fontSize: 16, fontWeight: 'bold' },
    quickActionSubtitle: { color: theme.colors.textSecondary, marginTop: 2 },
    activityRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 12, marginBottom: 8 },
    activityIconContainer: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    activityInfo: { flex: 1 },
    activityTitle: { fontSize: 16, fontWeight: 'bold' },
    activitySubtitle: { color: theme.colors.textSecondary },
    activityTime: { fontSize: 12, color: theme.colors.textSecondary },
});

export default IdManagementScreen;
