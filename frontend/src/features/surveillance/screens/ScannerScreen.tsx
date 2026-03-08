import React, { useState, useEffect , useMemo} from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User } from '../../../types';
import { router } from 'expo-router';
// --- CORRECTED IMPORTS ---
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Reusable Components (No Changes) ---

const Header = ({ user }: { user: User | null }) => (
    <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={{flex: 1}}>
            <Text style={styles.headerTitle}>Badge Verification</Text>
            <Text style={styles.headerSubtitle}>Entry Verification System</Text>
        </View>
        <View style={styles.headerRight}>
            <TouchableOpacity>
                <Ionicons name="settings-outline" size={24} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity>
                <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
            </TouchableOpacity>
        </View>
    </View>
);

const Section = ({ title, children }: { title: string, children: React.ReactNode }) => (
    <View style={styles.section}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {children}
    </View>
);

const RecentVerificationItem = ({ item }: { item: any }) => {
    const statusIcons: Record<string, { name: keyof typeof Ionicons.glyphMap, color: string }> = {
        verified: { name: 'checkmark-circle' as const, color: '#2ECC71' },
        vip: { name: 'star' as const, color: '#F39C12' },
        denied: { name: 'alert-circle' as const, color: '#E74C3C' },
    };
    const currentStatus = statusIcons[item.status as string] || statusIcons.denied;

    return (
        <View style={styles.recentItem}>
            <Image source={{ uri: item.avatar }} style={styles.recentAvatar} />
            <View style={styles.recentInfo}>
                <Text style={styles.recentName}>{item.name}</Text>
                <Text style={styles.recentDetails}>{item.details}</Text>
                <Text style={styles.recentTime}>{item.time}</Text>
            </View>
            <Ionicons name={currentStatus.name} size={28} color={currentStatus.color} />
        </View>
    );
};

const AlertActionButton = ({ text, icon, color }: { text: string, icon: keyof typeof Ionicons.glyphMap, color: string }) => (
    <TouchableOpacity style={[styles.alertButton, { backgroundColor: color }]}>
        <Ionicons name={icon} size={24} color="#FFFFFF" />
        <Text style={styles.alertButtonText}>{text}</Text>
    </TouchableOpacity>
);

const ScannerScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
    const { user } = useSelector((state: RootState) => state.auth);
    // --- CORRECTED PERMISSION HANDLING ---
    const [permission, requestPermission] = useCameraPermissions();

    useEffect(() => {
        if (!permission) {
          requestPermission();
        }
    }, [permission, requestPermission]);


    const recentVerifications = [
        { name: 'John Smith', details: 'Staff Member • Engineering', time: 'Just now', avatar: 'https://i.pravatar.cc/150?u=smith', status: 'verified' },
        { name: 'Sarah Johnson', details: 'VIP Guest', time: '5 minutes ago', avatar: 'https://i.pravatar.cc/150?u=johnson', status: 'vip' },
        { name: 'Mike Davis', details: 'Vendor • Catering', time: '8 minutes ago', avatar: 'https://i.pravatar.cc/150?u=davis', status: 'denied' },
    ];

    const renderCameraView = () => {
        if (!permission) {
            return (
                <View style={styles.cameraFeedPlaceholder}>
                    <ActivityIndicator size="large" color="rgba(255,255,255,0.7)" />
                    <Text style={styles.cameraFeedText}>Requesting Camera...</Text>
                </View>
            );
        }
        if (!permission.granted) {
            return (
                <View style={styles.cameraFeedPlaceholder}>
                    <Ionicons name="warning-outline" size={40} color="rgba(255,255,255,0.7)" />
                    <Text style={styles.cameraFeedText}>No Camera Access</Text>
                    <TouchableOpacity onPress={requestPermission}>
                         <Text style={styles.permissionButtonText}>Grant Permission</Text>
                    </TouchableOpacity>
                </View>
            );
        }
        return (
            // --- CORRECTED COMPONENT AND PROP ---
            <CameraView style={styles.cameraFeed} facing="front" />
        );
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header user={user} />
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.scannerStatusCard}>
                    <View style={styles.scannerIconContainer}>
                        <Ionicons name="camera-outline" size={32} color="#10B981" />
                    </View>
                    <Text style={styles.scannerStatusTitle}>Scanner Active</Text>
                    <Text style={styles.scannerStatusSubtitle}>Position face within the frame for verification</Text>
                    <View style={styles.scannerReadyIndicator}>
                        <View style={styles.readyDot} />
                        <Text style={styles.readyText}>Ready to Scan</Text>
                    </View>
                </View>

                <View style={styles.cameraFeedCard}>
                    {renderCameraView()}
                    <View style={styles.cameraFeedActions}>
                        <TouchableOpacity style={styles.feedActionButton}>
                            <Ionicons name="camera" size={20} color="#FFFFFF" />
                            <Text style={styles.feedActionButtonText}>Capture</Text>
                        </TouchableOpacity>
                        <View style={{flexDirection: 'row', gap: 16}}>
                            <TouchableOpacity><Ionicons name="help-circle-outline" size={24} color="#FFFFFF" /></TouchableOpacity>
                            <TouchableOpacity><Ionicons name="refresh-outline" size={24} color="#FFFFFF" /></TouchableOpacity>
                        </View>
                    </View>
                </View>

                <View style={styles.verifyActions}>
                    <TouchableOpacity style={styles.autoVerifyButton}>
                        <Ionicons name="checkmark-circle-outline" size={22} color="#FFFFFF" />
                        <Text style={styles.verifyButtonText}>Auto Verify</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.manualCheckButton}>
                        <Ionicons name="person-add-outline" size={22} color="#FFFFFF" />
                        <Text style={styles.verifyButtonText}>Manual Check</Text>
                    </TouchableOpacity>
                </View>

                <Section title="Recent Verifications">
                    <View style={styles.card}>
                        {recentVerifications.map((item, i) => <RecentVerificationItem key={i} item={item} />)}
                    </View>
                </Section>

                <Section title="Alert Actions">
                    <View style={styles.alertActionsGrid}>
                        <AlertActionButton text="Unauthorized" icon="stop-circle-outline" color="#EF4444" />
                        <AlertActionButton text="VIP Access" icon="star-outline" color="#8B5CF6" />
                        <AlertActionButton text="Face Mismatch" icon="sad-outline" color="#F97316" />
                        <AlertActionButton text="Emergency" icon="warning-outline" color={theme.colors.card} />
                    </View>
                </Section>

                <Section title="Scanner Statistics">
                    <View style={styles.statsCard}>
                        <View style={styles.statsRow}>
                            <View style={styles.statItem}><Text style={styles.statNumber}>156</Text><Text style={styles.statLabel}>Verified</Text></View>
                            <View style={styles.statItem}><Text style={[styles.statNumber, {color: '#EF4444'}]}>8</Text><Text style={styles.statLabel}>Rejected</Text></View>
                            <View style={styles.statItem}><Text style={[styles.statNumber, {color: '#3B82F6'}]}>3</Text><Text style={styles.statLabel}>Manual</Text></View>
                        </View>
                        <View style={styles.accuracyRow}>
                            <Text style={styles.accuracyLabel}>Accuracy Rate:</Text>
                            <Text style={styles.accuracyValue}>95.2%</Text>
                            {/* Placeholder for progress circle */}
                            <View style={styles.progressCircle} />
                        </View>
                    </View>
                </Section>
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  container: { backgroundColor: theme.colors.background, padding: 16 },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: { padding: 8, marginRight: 8 },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#FFFFFF' },
  headerSubtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  scannerStatusCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 24, alignItems: 'center', marginBottom: 16 },
  scannerIconContainer: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#D1FAE5', justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  scannerStatusTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text },
  scannerStatusSubtitle: { color: theme.colors.textSecondary, marginTop: 4, textAlign: 'center' },
  scannerReadyIndicator: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 },
  readyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#10B981' },
  readyText: { color: '#065F46', fontWeight: '600' },
  cameraFeedCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 12, marginBottom: 16 },
  cameraFeed: { height: 200, borderRadius: 8, overflow: 'hidden' },
  cameraFeedPlaceholder: { height: 200, justifyContent: 'center', alignItems: 'center', borderRadius: 8, borderWidth: 2, borderColor: 'rgba(255,255,255,0.2)', borderStyle: 'dashed' },
  cameraFeedText: { color: 'rgba(255,255,255,0.9)', fontWeight: '600', marginTop: 8 },
  cameraFeedSubtitle: { color: 'rgba(255,255,255,0.7)', fontSize: 12 },
  permissionButtonText: { color: '#3B82F6', fontWeight: 'bold', marginTop: 12, fontSize: 16 },
  cameraFeedActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  feedActionButton: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.1)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20 },
  feedActionButtonText: { color: '#FFFFFF', fontWeight: '600' },
  verifyActions: { flexDirection: 'row', gap: 16, marginBottom: 16 },
  autoVerifyButton: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', backgroundColor: '#10B981', paddingVertical: 14, borderRadius: 12, gap: 8 },
  manualCheckButton: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', backgroundColor: '#F97316', paddingVertical: 14, borderRadius: 12, gap: 8 },
  verifyButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },
  section: { marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text, marginBottom: 12 },
  card: { backgroundColor: theme.colors.card, borderRadius: 12 },
  recentItem: { flexDirection: 'row', alignItems: 'center', padding: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  recentAvatar: { width: 48, height: 48, borderRadius: 24, marginRight: 12 },
  recentInfo: { flex: 1 },
  recentName: { fontSize: 16, fontWeight: 'bold' },
  recentDetails: { color: theme.colors.textSecondary, fontSize: 13, marginTop: 2 },
  recentTime: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 4 },
  alertActionsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  alertButton: { width: '48%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 16, borderRadius: 12, gap: 8, marginBottom: 12 },
  alertButtonText: { color: '#FFFFFF', fontWeight: 'bold' },
  statsCard: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-around', borderBottomWidth: 1, borderBottomColor: theme.colors.border, paddingBottom: 12 },
  statItem: { alignItems: 'center' },
  statNumber: { fontSize: 24, fontWeight: 'bold', color: theme.colors.text },
  statLabel: { color: theme.colors.textSecondary },
  accuracyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12 },
  accuracyLabel: { fontSize: 16, color: theme.colors.text },
  accuracyValue: { fontSize: 20, fontWeight: 'bold', color: '#10B981' },
  progressCircle: { width: 32, height: 32, borderRadius: 16, borderWidth: 4, borderColor: '#10B981', borderTopColor: '#DBEAFE' },
});

export default ScannerScreen;
